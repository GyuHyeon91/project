"""실시간 운행 이상(사고·지연·무정차 등) 수집과 경로 영향 판정.

원칙:
- 실제 API 응답만 알람으로 표시합니다. 데이터가 없으면 빈 목록과 상태만 반환합니다.
- 종료 시각이 지난 알림은 활성 목록에서 제외합니다.
- 사용자 경로와 겹치는 알림을 찾고, 겹치면 대안 추천에 쓸 역/노선/모드 정보를 제공합니다.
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
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    return None


def _incident_id(item: dict) -> str:
    raw = f"{item.get('source')}|{item.get('title')}|{item.get('occurred_at')}|{item.get('started_at')}|{','.join(item.get('station_codes') or [])}|{','.join(item.get('lines') or [])}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:12]


def _iso_or_none(value):
    dt = _parse_dt(value)
    return dt.isoformat() if dt else None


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
        # 괄호/공백 구분 토큰도 검사
        for token in re.findall(r"[가-힣A-Za-z0-9]{2,}", str(text)):
            if token in known_stations and token not in found:
                found.append(token)
    return found


def _infer_modes(incident: dict) -> list[str]:
    modes = []
    text = " ".join(str(incident.get(k) or "") for k in ("title", "message", "type_code"))
    line_text = " ".join(incident.get("lines") or [])
    if incident.get("lines") or "호선" in text or "지하철" in text or "열차" in text or "호선" in line_text:
        modes.append("SUBWAY")
    if "버스" in text:
        modes.append("BUS")
    if "택시" in text:
        modes.append("TAXI")
    # 기본값: 지하철 알림 소스
    if not modes and incident.get("source") == "seoul_metro_ntce":
        modes.append("SUBWAY")
    return sorted(set(modes))


def _infer_severity(incident: dict) -> str:
    text = " ".join(str(incident.get(k) or "") for k in ("title", "message", "type_code")).lower()
    high = ["중단", "운행중단", "통제", "사고", "화재", "탈선", "파업", "침수"]
    medium = ["지연", "무정차", "우회", "혼잡", "단전", "고장", "점검"]
    if any(k.lower() in text for k in high):
        return "high"
    if any(k.lower() in text for k in medium):
        return "medium"
    return "info"


class IncidentStore:
    def __init__(self, client=None):
        self.client = client or NtceClient()
        self.incidents: list[dict] = []
        self.updated_at: float = 0.0
        self.version = 0
        self.source_status: dict = {"seoul_metro_ntce": {"ok": False, "message": "아직 조회하지 않았습니다.", "updated_at": None, "count": 0}}
        self._lock = threading.Lock()

    def refresh(self, now_ts: float, graph=None) -> None:
        now_iso = datetime.now().isoformat()
        if not self.client.enabled:
            self.source_status = {"seoul_metro_ntce": {"ok": False, "message": "공공데이터 서비스 키가 없습니다.", "updated_at": now_iso, "count": len(self.incidents)}}
            self.updated_at = now_ts
            return
        try:
            raw_items = self.client.get_notices()
        except ClientError as exc:
            self.source_status = {"seoul_metro_ntce": {"ok": False, "message": str(exc), "updated_at": now_iso, "count": len(self.incidents), "last_error_at": now_iso}}
            self.updated_at = now_ts
            return
        except Exception as exc:
            self.source_status = {"seoul_metro_ntce": {"ok": False, "message": f"조회 실패: {exc}", "updated_at": now_iso, "count": len(self.incidents), "last_error_at": now_iso}}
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
            ref_time = occurred or started
            # 종료 시각이 없고 24시간 넘은 오래된 공지는 제외 (종료 예정이 미래면 유지)
            if ended is None and ref_time is not None and (now_dt - ref_time).total_seconds() > 24 * 3600:
                continue
            incident = {
                "source": "seoul_metro_ntce",
                "title": item.get("title"),
                "message": item.get("message"),
                "type_code": item.get("type_code"),
                "occurred_at": (occurred or now_dt).isoformat(),
                "started_at": _iso_or_none(item.get("started_at")),
                "ended_at": _iso_or_none(item.get("ended_at")),
                "lines": [str(x).strip() for x in (item.get("lines") or []) if str(x).strip()],
                "station_codes": [str(x).strip() for x in (item.get("station_codes") or []) if str(x).strip()],
                "nonstop": item.get("nonstop"),
                "direction": item.get("direction"),
            }
            # 역 코드 -> 역명 매핑 (실데이터 기반)
            stations = []
            for code in incident["station_codes"]:
                name = code_to_station.get(str(code))
                if name and name not in stations:
                    stations.append(name)
            # 제목/메시지에서 역명 추출 (실제 텍스트 기반)
            for name in extract_station_mentions([incident.get("title"), incident.get("message")], known):
                if name not in stations:
                    stations.append(name)
            incident["stations"] = stations
            incident["modes"] = _infer_modes(incident)
            incident["severity"] = _infer_severity(incident)
            incident["id"] = _incident_id(incident)
            active.append(incident)

        # id 중복 제거
        deduped = []
        seen = set()
        for inc in active:
            if inc["id"] in seen:
                continue
            seen.add(inc["id"])
            deduped.append(inc)

        with self._lock:
            new_ids = {i["id"] for i in deduped}
            old_ids = {i["id"] for i in self.incidents}
            self.incidents = deduped
            self.updated_at = now_ts
            self.source_status = {
                "seoul_metro_ntce": {
                    "ok": True,
                    "message": f"{len(deduped)}건의 활성 알림",
                    "updated_at": now_iso,
                    "count": len(deduped),
                    "last_success_at": now_iso,
                }
            }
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
            station_unknown = not (incident.get("stations") or [])
            if station_hit or (line_hit and station_unknown):
                matched.append({
                    **incident,
                    "matched_stations": station_hit,
                    "matched_lines": line_hit,
                    "matched_modes": incident.get("modes") or [],
                    "match_reason": "station" if station_hit else "line",
                })
        # 영향 큰 사건 우선
        sev_rank = {"high": 0, "medium": 1, "info": 2}
        matched.sort(key=lambda x: (sev_rank.get(x.get("severity"), 9), x.get("occurred_at") or ""))
        return matched
