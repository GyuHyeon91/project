"""요일·시간·역별 평균 혼잡도 이력 (서울교통공사 지하철혼잡도정보 형식).

공공데이터 CSV 컬럼: 구분(평일/토요일/일요일), 호선, 역번호, 역명, 상하구분,
30분 단위 시간 컬럼(예: 8시00분, 8시30분, ..., 00시00분=24시).
파일을 04_데이터셋/raw/seoul_congestion.csv 에 두면 활성화됩니다.
"""
from __future__ import annotations

import csv
import os
import re
from pathlib import Path

from . import config
from .metrics import congestion_label_from_rate

DAY_MAP = {"평일": "weekday", "토요일": "saturday", "일요일": "sunday_holiday", "공휴일": "sunday_holiday"}
SLOT_RE = re.compile(r"(\d+)시\s*(\d+)분")


def default_history_path() -> Path:
    env = config.get("CONGESTION_CSV_PATH")
    if env:
        return Path(env)
    return Path(config.project_root()) / "04_데이터셋" / "raw" / "seoul_congestion.csv"


def _slot_minutes(header: str) -> int | None:
    m = SLOT_RE.search(header or "")
    if not m:
        return None
    hour = int(m.group(1))
    minute = int(m.group(2))
    # 00시00분 열은 24시 구간을 뜻합니다 (공식 설명 기준).
    if hour == 0:
        hour = 24
    return hour * 60 + minute


def _fmt_slot(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


class CongestionHistory:
    def __init__(self):
        # (station, line, day_code, direction) -> {slot_min: rate}
        self.data: dict[tuple[str, str, str, str], dict[int, float]] = {}
        self.loaded = False

    @classmethod
    def load(cls, path: str | Path) -> "CongestionHistory":
        hist = cls()
        with open(path, newline="", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            if not reader.fieldnames:
                return hist
            slot_cols = {}
            for name in reader.fieldnames:
                slot = _slot_minutes(name or "")
                if slot is not None:
                    slot_cols[name] = slot
            day_col = next((c for c in reader.fieldnames if "구분" in c or "요일" in c), None)
            line_col = next((c for c in reader.fieldnames if "호선" in c), None)
            station_col = next((c for c in reader.fieldnames if "역명" in c), None)
            dir_col = next((c for c in reader.fieldnames if "상하" in c), None)
            if not (day_col and line_col and station_col):
                return hist
            for row in reader:
                station = (row.get(station_col) or "").strip()
                line = (row.get(line_col) or "").strip()
                day_raw = (row.get(day_col) or "").strip()
                direction = (row.get(dir_col) or "").strip() if dir_col else ""
                day_code = DAY_MAP.get(day_raw, day_raw)
                if not station or not line:
                    continue
                values = {}
                for col, slot in slot_cols.items():
                    raw = (row.get(col) or "").strip()
                    try:
                        values[slot] = float(raw)
                    except ValueError:
                        continue
                if values:
                    hist.data[(station, line, day_code, direction)] = values
        hist.loaded = bool(hist.data)
        return hist

    @staticmethod
    def _slot_for(time_min: int) -> int:
        return (time_min // 30) * 30

    def query(self, station: str, day_code: str, time_min: int) -> dict:
        slot = self._slot_for(time_min)
        rows = []
        for (st, line, day, direction), values in sorted(self.data.items()):
            if st != station or day != day_code:
                continue
            rate = values.get(slot)
            if rate is None:
                continue
            rows.append({
                "line": line,
                "direction": direction,
                "slot": _fmt_slot(slot),
                "congestion_rate": rate,
                "congestion_label": congestion_label_from_rate(rate),
            })
        return {
            "station": station,
            "day_code": day_code,
            "slot": _fmt_slot(slot),
            "available": bool(rows),
            "rows": rows,
        }

    def top_stations(self, day_code: str, time_min: int, limit: int = 20) -> list[dict]:
        slot = self._slot_for(time_min)
        by_station: dict[str, list[float]] = {}
        for (st, _line, day, _direction), values in self.data.items():
            if day != day_code or slot not in values:
                continue
            by_station.setdefault(st, []).append(values[slot])
        ranked = []
        for station, rates in by_station.items():
            avg = round(sum(rates) / len(rates), 1)
            ranked.append({
                "station": station,
                "congestion_rate": avg,
                "congestion_label": congestion_label_from_rate(avg),
                "slot": _fmt_slot(slot),
            })
        ranked.sort(key=lambda x: x["congestion_rate"], reverse=True)
        return ranked[:limit]

    def forecast(self, station: str, day_code: str, time_min: int, slots: int = 6) -> dict:
        """선택 시각부터 이후 슬롯들의 역별 평균 혼잡도 예측(이력 평균)."""
        start = self._slot_for(time_min)
        rows = []
        for offset in range(slots):
            slot = start + offset * 30
            rates = []
            lines = set()
            for (st, line, day, _direction), values in self.data.items():
                if st != station or day != day_code or slot not in values:
                    continue
                rates.append(values[slot])
                lines.add(line)
            if rates:
                avg = round(sum(rates) / len(rates), 1)
                rows.append({
                    "slot": _fmt_slot(slot),
                    "congestion_rate": avg,
                    "congestion_label": congestion_label_from_rate(avg),
                    "lines": sorted(lines),
                })
        return {
            "station": station,
            "day_code": day_code,
            "available": bool(rows),
            "forecast": rows,
        }

    def map_points(self, day_code: str, time_min: int) -> list[dict]:
        """지도 표시용 역별 평균 혼잡도 (좌표는 호출자가 그래프에서 붙입니다)."""
        slot = self._slot_for(time_min)
        by_station: dict[str, list[float]] = {}
        for (st, _line, day, _direction), values in self.data.items():
            if day != day_code or slot not in values:
                continue
            by_station.setdefault(st, []).append(values[slot])
        result = []
        for station in sorted(by_station):
            avg = round(sum(by_station[station]) / len(by_station[station]), 1)
            result.append({
                "station": station,
                "congestion_rate": avg,
                "congestion_label": congestion_label_from_rate(avg),
                "slot": _fmt_slot(slot),
            })
        return result

    def station_rate(self, station: str, line: str, day_code: str, time_min: int) -> float | None:
        slot = self._slot_for(time_min)
        rates = []
        for (st, ln, day, _direction), values in self.data.items():
            if st == station and ln == line and day == day_code and slot in values:
                rates.append(values[slot])
        if not rates:
            return None
        return round(sum(rates) / len(rates), 1)

    def segments_for_edges(self, edges: list[tuple[str, str, str]], day_code: str, time_min: int, min_rate: float = 80.0) -> list[dict]:
        """간선(역-역)별 혼잡 구간 목록. 혼잡도는 양 끝 역 평균입니다."""
        result = []
        for line, a, b in edges:
            ra = self.station_rate(a, line, day_code, time_min)
            rb = self.station_rate(b, line, day_code, time_min)
            if ra is None or rb is None:
                continue
            avg = round((ra + rb) / 2, 1)
            if avg < min_rate:
                continue
            result.append({
                "line": line,
                "from": a,
                "to": b,
                "congestion_rate": avg,
                "congestion_label": congestion_label_from_rate(avg),
            })
        result.sort(key=lambda x: x["congestion_rate"], reverse=True)
        return result

    def avg_rate_for_stations(self, stations: list[str], day_code: str, time_min: int) -> float | None:
        slot = self._slot_for(time_min)
        rates = []
        wanted = set(stations)
        for (st, _line, day, _direction), values in self.data.items():
            if st in wanted and day == day_code and slot in values:
                rates.append(values[slot])
        if not rates:
            return None
        return round(sum(rates) / len(rates), 1)


_cache: dict[str, CongestionHistory] = {}


def load_default_history() -> CongestionHistory:
    path = str(default_history_path())
    if path not in _cache:
        if os.path.isfile(path):
            try:
                _cache[path] = CongestionHistory.load(path)
            except Exception:
                _cache[path] = CongestionHistory()
        else:
            _cache[path] = CongestionHistory()
    return _cache[path]
