"""실시간 운행 이상(사고·지연·무정차 등) 수집과 경로 영향 판정.

원칙:
- 실제 API 응답만 알람으로 표시합니다. 데이터가 없으면 빈 목록과 상태만 반환합니다.
- 종료 시각이 지난 알림은 활성 목록에서 제외합니다.
- 사용자 경로와 겹치는 알림을 찾고, 겹치면 대안 추천에 쓸 역 목록을 제공합니다.
"""
from __future__ import annotations

import hashlib
import re
import threading
from datetime import datetime

from .clients import ClientError, NtceClient


def _parse_dt(value):
    if not value:
        return None
    text = str(value).strip()
    for fmt in ("%Y%m%d%H%M%S", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y%m%d%H%M", "%Y-%m-%d %H:%M"):
        try:
            return datetime.strptime(text[: len(fmt.replace("%Y", "0000").replace("%m", "00").replace("%d", "00").replace("%H", "00").replace("%M", "00").replace("%S", "00"))] if False else text, fmt)
        except ValueError:
            continue
    return None


def _incident_id(item: dict) -> str:
    raw = f"{item.get('title')}|{item.get('occurred_at')}|{item.get('started_at')}|{','.join(item.get('station_codes') or [])}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:12]



def _iso_or_none(value):
    dt = _parse_dt(value)
    return dt.isoformat() if dt else None


def _attach_stations(incident: dict):
    # 코드/텍스트 기반 역명은 클라이언트/갱신 시점에서 채워질 수 있음. 없으면 빈 리스트 유지.
    if not isinstance(incident.get("stations"), list):
        incident["stations"] = []
    codes = incident.get("station_codes") or []
    if codes and not incident["stations"]:
        # station_codes만 있고 이름 매핑이 없으면 그대로 비움(가상 이름 생성 금지)
        incident["stations"] = []
    return incident

def extract_station_mentions(texts: list[str], known_stations: set[str]) -> list[str]:
    found = []
    for text in texts:
        if not text:
            continue
        for token in re.findall(r"[가-힣A-Za-z0-9]+역", str(text)):
            base = token[:-1]
            for cand in (token, base):
                if cand in known_stations and cand not in found:
                    found.append(cand)
    return found


class IncidentStore:
    def __init__(self, client=None):
        self.client = client or NtceClient()
        self.incidents: list[dict] = []
        self.updated_at: float = 0.0
        self.version = 0
        self.source_status: dict = {"seoul_metro_ntce": {"ok": False, "message": "아직 조회하지 않았습니다."}}
        self._lock = threading.Lock()

    def refresh(self, now_ts: float, graph=None) -> None:
        if not self.client.enabled:
            self.source_status = {"seoul_metro_ntce": {"ok": False, "message": "공공데이터 서비스 키가 없습니다."}}
            self.updated_at = now_ts
            return
        try:
            raw_items = self.client.get_notices()
        except ClientError as exc:
            self.source_status = {"seoul_metro_ntce": {"ok": False, "message": str(exc)}}
            self.updated_at = now_ts
            return
        except Exception as exc:
            self.source_status = {"seoul_metro_ntce": {"ok": False, "message": f"조회 실패: {exc}"}}
            self.updated_at = now_ts
            return

        now_dt = datetime.now()
        known = set(graph.station_names) if graph is not None else set()
        code_to_station = {}
        if graph is not None:
            for name, codes in getattr(graph, "station_codes", {}).items():
                for code in codes:
                    code_to_station[str(code)] = name

        active = []
        for item in raw_items:
            ended = _parse_dt(item.get("ended_at"))
            if ended is not None and ended < now_dt:
                continue
            occurred = _parse_dt(item.get("occurred_at"))
            started = _parse_dt(item.get("started_at"))
            # 실시간 운행 알람: 종료시각이 없더라도 24시간 넘은 오래된 공지는 제외
            ref_time = occurred or started
            if ref_time is not None and (now_dt - ref_time).total_seconds() > 24 * 3600:
                continue
            incident = {
                "source": "seoul_metro_ntce",
                "title": item.get("title"),
                "message": item.get("message"),
                "type_code": item.get("type_code"),
                "occurred_at": (occurred or now_dt).isoformat(),
                "started_at": _iso_or_none(item.get("started_at")),
                "ended_at": _iso_or_none(item.get("ended_at")),
                "lines": item.get("lines") or [],
                "station_codes": item.get("station_codes") or [],
                "nonstop": item.get("nonstop"),
                "direction": item.get("direction"),
            }
            incident["id"] = _incident_id(incident)
            _attach_stations(incident)
            active.append(incident)

        with self._lock:
            new_ids = {i["id"] for i in active}
            old_ids = {i["id"] for i in self.incidents}
            self.incidents = active
            self.updated_at = now_ts
            self.source_status = {"seoul_metro_ntce": {"ok": True, "message": f"{len(active)}건의 활성 알림"}}
            if new_ids != old_ids:
                self.version += 1

    def ensure_fresh(self, now_ts: float, graph=None, ttl_sec: int = 60) -> None:
        if now_ts - self.updated_at >= ttl_sec:
            self.refresh(now_ts, graph)

    def match_route(self, stations: list[str], lines: list[str] | None = None) -> list[dict]:
        station_set = set(stations or [])
        line_set = set(lines or [])
        matched = []
        for incident in self.incidents:
            station_hit = [s for s in incident.get("stations") or [] if s in station_set]
            line_hit = [l for l in incident.get("lines") or [] if l in line_set]
            # 역이 특정되지 않은 경우 같은 노선의 알림은 해당으로 봅니다.
            if station_hit or (line_hit and not incident.get("stations")):
                matched.append({**incident, "matched_stations": station_hit, "matched_lines": line_hit})
        return matched
