"""자체 지하철 그래프 탐색 (EXP-1B).

서울 도시철도 시각표 CSV(공공데이터포털 15098251 형식) 또는
노선별 역 순서 목록으로 그래프를 만들고 다익스트라로 경로를 찾습니다.
실시간 API 호출 없이 파일 데이터만으로 동작하므로 호출 제한이 없습니다.
"""
from __future__ import annotations

import csv
import heapq
import json
import math
import statistics
from collections import defaultdict
from dataclasses import dataclass, field


def _parse_hms(value: str) -> int | None:
    """HH:MM:SS를 분으로 변환합니다. 24시 이후 표기(25:10 등)도 허용합니다."""
    parts = (value or "").strip().split(":")
    if len(parts) < 2:
        return None
    try:
        return int(parts[0]) * 60 + int(parts[1])
    except ValueError:
        return None


def estimate_subway_fare(distance_km: float) -> int:
    """수도권 지하철 교통카드 기준 요금 추정.

    기본요금 1,400원(10km), 10km 초과 구간은 5km당 100원,
    50km 초과 구간은 8km당 100원을 더합니다.
    """
    import math as _math

    if distance_km <= 10:
        return 1400
    if distance_km <= 50:
        return 1400 + int(_math.ceil((distance_km - 10) / 5)) * 100
    return 1400 + 800 + int(_math.ceil((distance_km - 50) / 8)) * 100


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


@dataclass
class SubwayGraph:
    # node id: (line, station)
    edges: dict[tuple[str, str], dict[tuple[str, str], float]] = field(default_factory=dict)
    station_lines: dict[str, list[str]] = field(default_factory=lambda: defaultdict(list))
    transfer_walk_min: float = 4.0
    transfer_penalty_min: float = 5.0
    is_sample: bool = False
    coords: dict[str, tuple[float, float]] = field(default_factory=dict)
    station_codes: dict[str, set[str]] = field(default_factory=lambda: defaultdict(set))
    line_colors: dict[str, str] = field(default_factory=dict)
    source_label: str = ""
    # (station, line, day_code, direction) -> 정렬된 출발 분 목록
    timetable: dict[tuple[str, str, str, str], list[int]] = field(default_factory=dict)
    # (station, line, day_code, direction, train_type) -> 출발 분 목록 (express/local)
    timetable_by_type: dict[tuple[str, str, str, str, str], list[int]] = field(default_factory=dict)
    # (line, station_a, station_b) 정렬 쌍 -> (소요시간 분, 거리 km)
    segment_times: dict[tuple[str, str, str], tuple[float, float]] = field(default_factory=dict)
    segment_times_source: str = ""

    def _add_station(self, line: str, station: str, lat: float | None = None, lng: float | None = None, codes: list[str] | None = None) -> None:
        if line not in self.station_lines[station]:
            self.station_lines[station].append(line)
        if lat is not None and lng is not None and station not in self.coords:
            self.coords[station] = (float(lat), float(lng))
        for code in codes or []:
            if code:
                self.station_codes[station].add(str(code))

    def _add_edge(self, a: tuple[str, str], b: tuple[str, str], minutes: float) -> None:
        if minutes <= 0:
            return
        self.edges.setdefault(a, {})
        old = self.edges[a].get(b)
        if old is None or minutes < old:
            self.edges[a][b] = minutes
        self.edges.setdefault(b, {})
        old = self.edges[b].get(a)
        if old is None or minutes < old:
            self.edges[b][a] = minutes

    @classmethod
    def from_sequences(
        cls,
        sequences: dict[str, list[str]],
        edge_minutes: float = 3.0,
        transfer_walk_min: float = 4.0,
        is_sample: bool = False,
    ) -> "SubwayGraph":
        graph = cls(transfer_walk_min=transfer_walk_min, is_sample=is_sample)
        graph.source_label = "sample_graph" if is_sample else "sequences"
        for line, stations in sequences.items():
            for station in stations:
                graph._add_station(line, station)
            for a, b in zip(stations, stations[1:]):
                graph._add_edge((line, a), (line, b), edge_minutes)
        graph._add_transfers()
        return graph

    @classmethod
    def from_line_json(cls, path: str, transfer_walk_min: float = 4.0, avg_speed_kmh: float = 35.0) -> "SubwayGraph":
        """노선별 역 연결 JSON(DATA[].node[].station 쌍)에서 그래프를 만듭니다.

        간선 시간은 두 역 좌표 거리 / 평균 속도(기본 35km/h)로 추정한 값입니다.
        실제 운행 시간은 시간표 CSV 그래프가 더 정확합니다.
        """
        with open(path, encoding="utf-8") as f:
            payload = json.load(f)
        graph = cls(transfer_walk_min=transfer_walk_min)
        graph.source_label = "seoul_metro_json"
        for group in payload.get("DATA") or []:
            line = str(group.get("line") or "").strip()
            if not line:
                continue
            color = group.get("color")
            if color:
                graph.line_colors[line] = str(color)
            for node in group.get("node") or []:
                pair = node.get("station") or []
                if len(pair) != 2:
                    continue
                a, b = pair
                name_a, name_b = a.get("name"), b.get("name")
                if not name_a or not name_b:
                    continue
                line_a = str(a.get("line") or line)
                line_b = str(b.get("line") or line)
                graph._add_station(line_a, name_a, a.get("lat"), a.get("lng"), [a.get("station_cd"), a.get("fr_code")])
                graph._add_station(line_b, name_b, b.get("lat"), b.get("lng"), [b.get("station_cd"), b.get("fr_code")])
                minutes = 2.0
                if None not in (a.get("lat"), a.get("lng"), b.get("lat"), b.get("lng")):
                    dist = _haversine_km(float(a["lat"]), float(a["lng"]), float(b["lat"]), float(b["lng"]))
                    minutes = max(1.0, round(dist / avg_speed_kmh * 60, 1))
                graph._add_edge((line_a, name_a), (line_b, name_b), minutes)
        graph._add_transfers()
        return graph

    def map_data(self) -> dict:
        """지도 렌더링용 역 좌표와 노선 간선 목록."""
        lines_map: dict[str, dict] = {}
        for (line, station), neighbors in self.edges.items():
            entry = lines_map.setdefault(line, {"name": line, "color": self.line_colors.get(line), "edges": set()})
            for (nline, nstation) in neighbors:
                if nline == line and station < nstation:
                    entry["edges"].add((station, nstation))
        return {
            "stations": [
                {"name": name, "lat": lat, "lng": lng, "lines": self.station_lines[name]}
                for name, (lat, lng) in sorted(self.coords.items())
            ],
            "lines": [
                {"name": v["name"], "color": v["color"], "edges": sorted(list(e) for e in v["edges"])}
                for v in lines_map.values()
            ],
            "source": self.source_label,
            "is_sample": self.is_sample,
        }

    def _add_transfers(self) -> None:
        for station, lines in self.station_lines.items():
            for i in range(len(lines)):
                for j in range(i + 1, len(lines)):
                    a = (lines[i], station)
                    b = (lines[j], station)
                    self._add_edge(a, b, self.transfer_walk_min)

    @classmethod
    def from_timetable_csv(cls, path: str, transfer_walk_min: float = 4.0) -> "SubwayGraph":
        """공공데이터 시각표 CSV 형식에서 그래프를 만듭니다.

        열차코드별로 정차 순서를 정렬해 연속 정차역을 간선으로 만들고,
        간선 시간은 같은 구간을 달리는 열차들의 시간 차이 중앙값으로 계산합니다.
        """
        groups: dict[tuple, list[tuple[int, str]]] = defaultdict(list)
        group_types: dict[tuple, str] = {}
        with open(path, newline="", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            for row in reader:
                line = (row.get("호선") or "").strip()
                station = (row.get("역사명") or "").strip()
                if not line or not station:
                    continue
                t = _parse_hms(row.get("열차출발시간", "")) or _parse_hms(row.get("열차도착시간", ""))
                if t is None:
                    t = _parse_hms(row.get("열차도착시간", ""))
                if t is None:
                    continue
                key = (
                    line,
                    (row.get("방향") or "").strip(),
                    (row.get("열차코드") or "").strip(),
                    (row.get("주중주말") or "").strip(),
                )
                groups[key].append((t, station))
                express_raw = str(row.get("급행여부") or "").strip()
                group_types[key] = "express" if express_raw in ("1", "Y", "y", "급행", "True", "true") else "local"

        durations: dict[tuple[tuple[str, str], tuple[str, str]], list[float]] = defaultdict(list)
        graph = cls(transfer_walk_min=transfer_walk_min)
        graph.source_label = "timetable_csv"
        for (line, _direction, _train, _day), stops in groups.items():
            day_code = (_day or "DAY").strip() or "DAY"
            direction = (_direction or "").strip()
            stops = sorted(set(stops))
            ordered: list[tuple[int, str]] = []
            seen: set[str] = set()
            for t, station in stops:
                if station in seen:
                    continue
                seen.add(station)
                ordered.append((t, station))
                graph._add_station(line, station)
                graph.timetable.setdefault((station, line, day_code, direction), []).append(int(t))
                train_type = group_types.get((line, direction, _train, _day), "local")
                graph.timetable_by_type.setdefault((station, line, day_code, direction, train_type), []).append(int(t))
            for (t1, s1), (t2, s2) in zip(ordered, ordered[1:]):
                delta = float(t2 - t1)
                if delta > 0:
                    durations[((line, s1), (line, s2))].append(delta)

        for (a, b), values in durations.items():
            graph._add_edge(a, b, float(statistics.median(values)))
        for key in graph.timetable:
            graph.timetable[key] = sorted(set(graph.timetable[key]))
        for key in graph.timetable_by_type:
            graph.timetable_by_type[key] = sorted(set(graph.timetable_by_type[key]))
        graph._add_transfers()
        return graph

    @staticmethod
    def _fmt_minutes(minutes: int) -> str:
        return f"{minutes // 60:02d}:{minutes % 60:02d}"

    def station_timetable(self, station: str, day_code: str = "DAY", now_min: int | None = None) -> dict:
        rows = []
        if self.timetable_by_type:
            for (st, line, day, direction, train_type), times in sorted(self.timetable_by_type.items()):
                if st != station or day != day_code or not times:
                    continue
                upcoming = [self._fmt_minutes(t) for t in times if now_min is None or t >= now_min][:5]
                rows.append({
                    "line": line,
                    "direction": direction,
                    "train_type": train_type,
                    "train_type_label": "급행" if train_type == "express" else "일반",
                    "first": self._fmt_minutes(times[0]),
                    "last": self._fmt_minutes(times[-1]),
                    "count": len(times),
                    "next": upcoming,
                })
        else:
            for (st, line, day, direction), times in sorted(self.timetable.items()):
                if st != station or day != day_code or not times:
                    continue
                upcoming = [self._fmt_minutes(t) for t in times if now_min is None or t >= now_min][:5]
                rows.append({
                    "line": line,
                    "direction": direction,
                    "train_type": "all",
                    "train_type_label": "미구분",
                    "first": self._fmt_minutes(times[0]),
                    "last": self._fmt_minutes(times[-1]),
                    "count": len(times),
                    "next": upcoming,
                })
        return {
            "station": station,
            "day_code": day_code,
            "available": bool(rows),
            "lines": rows,
        }

    def all_station_timetables(self, day_code: str = "DAY") -> list[dict]:
        result = []
        for station in self.station_names:
            summary = self.station_timetable(station, day_code)
            if not summary["available"]:
                continue
            firsts = [r["first"] for r in summary["lines"]]
            lasts = [r["last"] for r in summary["lines"]]
            result.append({
                "station": station,
                "lines": sorted({r["line"] for r in summary["lines"]}),
                "train_types": sorted({r.get("train_type_label", "미구분") for r in summary["lines"]}),
                "has_express": any(r.get("train_type") == "express" for r in summary["lines"]),
                "first": min(firsts),
                "last": max(lasts),
                "count": sum(r["count"] for r in summary["lines"]),
            })
        return result

    def apply_station_times_csv(self, path: str) -> int:
        """서울교통공사 역간거리 및 소요시간 CSV를 적용합니다.

        CSV 형식(EUC-KR): 연번, 호선, 역명, 소요시간(MM:SS), 역간거리(km), 호선별누계(km)
        행 순서가 노선 순서이며, 각 행의 소요시간은 이전 역에서 이 역까지의 시간입니다.
        """
        applied = 0
        prev_by_line: dict[str, str] = {}
        with open(path, newline="", encoding="cp949") as f:
            reader = csv.DictReader(f)
            fields = reader.fieldnames or []
            line_col = next((c for c in fields if "호선" in c), None)
            station_col = next((c for c in fields if "역명" in c), None)
            time_col = next((c for c in fields if "소요시간" in c or "운행시간" in c), None)
            dist_col = next((c for c in fields if "역간거리" in c), None)
            if not (line_col and station_col and time_col):
                return 0
            for row in reader:
                raw_line = (row.get(line_col) or "").strip()
                if not raw_line:
                    continue
                line = f"{raw_line}호선" if raw_line.isdigit() else raw_line
                station = (row.get(station_col) or "").strip()
                prev_station = prev_by_line.get(line)
                if prev_station and station and prev_station != station:
                    mmss = (row.get(time_col) or "").strip()
                    minutes = None
                    if ":" in mmss:
                        mm, ss = mmss.split(":", 1)
                        try:
                            minutes = int(mm) + int(ss) / 60
                        except ValueError:
                            minutes = None
                    else:
                        try:
                            minutes = float(mmss)
                        except ValueError:
                            minutes = None
                    dist = None
                    if dist_col:
                        try:
                            dist = float((row.get(dist_col) or "").strip())
                        except ValueError:
                            dist = None
                    if minutes:
                        key = (line, *sorted([prev_station, station]))
                        self.segment_times[key] = (round(float(minutes), 2), dist or 0.0)
                        a = (line, prev_station)
                        b = (line, station)
                        if a in self.edges and b in self.edges.get(a, {}):
                            self.edges[a][b] = float(minutes)
                            self.edges[b][a] = float(minutes)
                            applied += 1
                if station:
                    prev_by_line[line] = station
        if applied:
            self.segment_times_source = "station_times"
        return applied

    @property
    def station_names(self) -> list[str]:
        return sorted(self.station_lines.keys())

    def _edge_cost(self, a: tuple[str, str], b: tuple[str, str]) -> float:
        w = self.edges.get(a, {}).get(b)
        if w is None:
            return float("inf")
        penalty = self.transfer_penalty_min if a[1] == b[1] and a[0] != b[0] else 0.0
        return w + penalty

    def _path_cost(self, path: list[tuple[str, str]]) -> float:
        return sum(self._edge_cost(a, b) for a, b in zip(path, path[1:]))

    def _path_ride_minutes(self, path: list[tuple[str, str]]) -> float:
        total = 0.0
        for a, b in zip(path, path[1:]):
            total += self.edges.get(a, {}).get(b, 0.0)
        return total

    def _dijkstra_from(
        self,
        start_node: tuple[str, str],
        end_station: str,
        banned_nodes: set[tuple[str, str]] | None = None,
        banned_edges: set[tuple[tuple[str, str], tuple[str, str]]] | None = None,
        banned_lines: set[str] | None = None,
        banned_station_names: set[str] | None = None,
    ) -> tuple[list[tuple[str, str]], float] | None:
        banned_nodes = banned_nodes or set()
        banned_edges = banned_edges or set()
        banned_lines = banned_lines or set()
        banned_station_names = banned_station_names or set()
        dist: dict[tuple[str, str], float] = {start_node: 0.0}
        prev: dict[tuple[str, str], tuple[str, str]] = {}
        heap: list[tuple[float, tuple[str, str]]] = [(0.0, start_node)]
        found: tuple[str, str] | None = None
        while heap:
            cost, node = heapq.heappop(heap)
            if cost > dist.get(node, float("inf")):
                continue
            if node[1] == end_station:
                found = node
                break
            for nxt in self.edges.get(node, {}):
                if nxt in banned_nodes or node in banned_nodes:
                    continue
                if nxt[0] in banned_lines or node[0] in banned_lines:
                    continue
                if (nxt[1] in banned_station_names and nxt[1] != end_station) or (node[1] in banned_station_names and node[1] != start_node[1]):
                    continue
                if (node, nxt) in banned_edges:
                    continue
                nc = cost + self._edge_cost(node, nxt)
                if nc < dist.get(nxt, float("inf")):
                    dist[nxt] = nc
                    prev[nxt] = node
                    heapq.heappush(heap, (nc, nxt))
        if found is None:
            return None
        path = [found]
        while path[-1] in prev:
            path.append(prev[path[-1]])
        path.reverse()
        if any(n[0] in banned_lines for n in path):
            return None
        if any(n[1] in banned_station_names and n[1] not in (start_node[1], end_station) for n in path):
            return None
        return path, dist[found]

    def _shortest_path(
        self, start: str, end: str,
        banned_nodes: set[tuple[str, str]] | None = None,
        banned_edges: set[tuple[tuple[str, str], tuple[str, str]]] | None = None,
        banned_lines: set[str] | None = None,
        banned_station_names: set[str] | None = None,
    ) -> tuple[list[tuple[str, str]], float] | None:
        if start not in self.station_lines or end not in self.station_lines:
            return None
        best = None
        for line in self.station_lines[start]:
            if banned_lines and line in banned_lines:
                continue
            got = self._dijkstra_from((line, start), end, banned_nodes, banned_edges, banned_lines=banned_lines, banned_station_names=banned_station_names)
            if got and (best is None or got[1] < best[1]):
                best = got
        return best

    def find_routes(self, start: str, end: str, k: int = 3, disrupted_stations: list[str] | None = None, disrupted_lines: list[str] | None = None) -> list[dict]:
        """Yen 알고리즘으로 비용 기준 상위 k개 경로를 반환합니다."""
        if start == end:
            raise ValueError("출발역과 도착역이 같습니다.")
        banned_lines = {str(x).strip() for x in (disrupted_lines or []) if str(x).strip()}
        banned_station_names = {str(x).strip() for x in (disrupted_stations or []) if str(x).strip() and str(x).strip() not in (start, end)}
        first = self._shortest_path(start, end, banned_lines=banned_lines, banned_station_names=banned_station_names)
        if first is None:
            return []
        accepted: list[list[tuple[str, str]]] = [first[0]]
        candidates: list[tuple[float, list[tuple[str, str]]]] = []
        seen = {tuple(first[0])}

        for _ in range(1, k):
            prev_path = accepted[-1]
            for i in range(len(prev_path) - 1):
                spur_node = prev_path[i]
                root_path = prev_path[: i + 1]
                banned_edges = set()
                for path in accepted:
                    if len(path) > i + 1 and path[: i + 1] == root_path:
                        banned_edges.add((path[i], path[i + 1]))
                banned_nodes = set(root_path[:-1])
                spur = self._dijkstra_from(spur_node, end, banned_nodes, banned_edges, banned_lines=banned_lines, banned_station_names=banned_station_names)
                if spur is None:
                    continue
                total_path = root_path[:-1] + spur[0]
                signature = tuple(total_path)
                if signature in seen:
                    continue
                if any(n[0] in banned_lines for n in total_path):
                    continue
                if any(n[1] in banned_station_names and n[1] not in (start, end) for n in total_path):
                    continue
                seen.add(signature)
                candidates.append((self._path_cost(total_path), total_path))
            if not candidates:
                break
            candidates.sort(key=lambda x: x[0])
            cost, path = candidates.pop(0)
            accepted.append(path)
        return [self._to_candidate(p, self._path_ride_minutes(p)) for p in accepted]

    def _to_candidate(self, path: list[tuple[str, str]], total: float) -> dict:
        stations: list[str] = []
        for _line, station in path:
            if not stations or stations[-1] != station:
                stations.append(station)
        lines: list[str] = []
        segments: list[dict] = []
        current_line = path[0][0]
        seg_start = path[0][1]
        seg_stations = [path[0][1]]
        seg_minutes = 0.0
        seg_distance = 0.0
        seg_has_coords = True
        seg_all_station_times = True
        transfers = 0
        walk_min = 0.0

        def close_segment(to_station):
            segments.append({
                "mode": "SUBWAY",
                "line": current_line,
                "from": seg_start,
                "to": to_station,
                "stations": list(seg_stations),
                "time_min": round(seg_minutes),
                "distance_km": round(seg_distance, 2) if seg_has_coords else None,
                "time_source": (
                    "timetable" if self.source_label == "timetable_csv"
                    else "station_times" if seg_all_station_times and self.segment_times
                    else "distance_estimate"
                ),
            })

        for prev, cur in zip(path, path[1:]):
            if prev[1] == cur[1] and prev[0] != cur[0]:
                transfers += 1
                walk_min += self.transfer_walk_min
                close_segment(prev[1])
                current_line = cur[0]
                seg_start = cur[1]
                seg_stations = [cur[1]]
                seg_minutes = 0.0
                seg_distance = 0.0
                seg_has_coords = True
                seg_all_station_times = True
                continue
            seg_minutes += self.edges.get(prev, {}).get(cur, 0.0)
            seg_key = (current_line, *sorted([prev[1], cur[1]]))
            if seg_key not in self.segment_times:
                seg_all_station_times = False
            if seg_key in self.segment_times:
                seg_distance += self.segment_times[seg_key][1]
            else:
                ca = self.coords.get(prev[1])
                cb = self.coords.get(cur[1])
                if ca and cb:
                    seg_distance += _haversine_km(ca[0], ca[1], cb[0], cb[1])
                else:
                    seg_has_coords = False
            if cur[1] != seg_stations[-1]:
                seg_stations.append(cur[1])
        close_segment(path[-1][1])
        for line, _station in path:
            if line not in lines:
                lines.append(line)
        total_distance = sum(s["distance_km"] or 0 for s in segments)
        has_distance = any(s["distance_km"] is not None for s in segments)
        fare = estimate_subway_fare(total_distance) if has_distance and total_distance > 0 else None
        return {
            "source": "own_graph_sample" if self.is_sample else "own_graph",
            "total_time_min": round(total),
            "score_min": round(total + transfers * self.transfer_penalty_min),
            "transfers": transfers,
            "walk_min": round(walk_min),
            "distance_km": round(total_distance, 2) if has_distance else None,
            "fare_krw": fare,
            "fare_estimated": fare is not None,
            "time_estimated": any(s.get("time_source") == "distance_estimate" for s in segments),
            "stations": stations,
            "lines": lines,
            "modes": ["SUBWAY"],
            "segments": segments,
        }
