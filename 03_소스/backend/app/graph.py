"""자체 지하철 그래프 탐색 (EXP-1B).

서울 도시철도 시각표 CSV(공공데이터포털 15098251 형식) 또는
노선별 역 순서 목록으로 그래프를 만들고 다익스트라로 경로를 찾습니다.
실시간 API 호출 없이 파일 데이터만으로 동작하므로 호출 제한이 없습니다.
"""
from __future__ import annotations

import csv
import heapq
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


@dataclass
class SubwayGraph:
    # node id: (line, station)
    edges: dict[tuple[str, str], dict[tuple[str, str], float]] = field(default_factory=dict)
    station_lines: dict[str, list[str]] = field(default_factory=lambda: defaultdict(list))
    transfer_walk_min: float = 4.0
    is_sample: bool = False

    def _add_station(self, line: str, station: str) -> None:
        if line not in self.station_lines[station]:
            self.station_lines[station].append(line)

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
        for line, stations in sequences.items():
            for station in stations:
                graph._add_station(line, station)
            for a, b in zip(stations, stations[1:]):
                graph._add_edge((line, a), (line, b), edge_minutes)
        graph._add_transfers()
        return graph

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

        durations: dict[tuple[tuple[str, str], tuple[str, str]], list[float]] = defaultdict(list)
        graph = cls(transfer_walk_min=transfer_walk_min)
        for (line, _direction, _train, _day), stops in groups.items():
            stops = sorted(set(stops))
            ordered: list[tuple[int, str]] = []
            seen: set[str] = set()
            for t, station in stops:
                if station in seen:
                    continue
                seen.add(station)
                ordered.append((t, station))
                graph._add_station(line, station)
            for (t1, s1), (t2, s2) in zip(ordered, ordered[1:]):
                delta = float(t2 - t1)
                if delta > 0:
                    durations[((line, s1), (line, s2))].append(delta)

        for (a, b), values in durations.items():
            graph._add_edge(a, b, float(statistics.median(values)))
        graph._add_transfers()
        return graph

    @property
    def station_names(self) -> list[str]:
        return sorted(self.station_lines.keys())

    def _dijkstra(
        self,
        start: str,
        end: str,
        banned_stations: set[str] | None = None,
    ) -> tuple[list[tuple[str, str]], float] | None:
        if start not in self.station_lines or end not in self.station_lines:
            return None
        banned = banned_stations or set()
        dist: dict[tuple[str, str], float] = {}
        prev: dict[tuple[str, str], tuple[str, str]] = {}
        heap: list[tuple[float, tuple[str, str]]] = []
        for line in self.station_lines[start]:
            node = (line, start)
            dist[node] = 0.0
            heapq.heappush(heap, (0.0, node))
        found: tuple[str, str] | None = None
        while heap:
            cost, node = heapq.heappop(heap)
            if cost > dist.get(node, float("inf")):
                continue
            if node[1] == end:
                found = node
                break
            for nxt, w in self.edges.get(node, {}).items():
                if nxt[1] in banned and nxt[1] not in (start, end):
                    continue
                nc = cost + w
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
        return path, dist[found]

    def find_routes(self, start: str, end: str, k: int = 3) -> list[dict]:
        """최단 경로와 중간역을 피한 대안 경로들을 반환합니다."""
        if start == end:
            raise ValueError("출발역과 도착역이 같습니다.")
        results: list[dict] = []
        banned_sets: list[set[str]] = [set()]
        seen_signatures: set[tuple] = set()
        for _ in range(k):
            found_any = False
            for banned in banned_sets:
                got = self._dijkstra(start, end, banned)
                if got is None:
                    continue
                found_any = True
                path, total = got
                signature = tuple(path)
                if signature in seen_signatures:
                    continue
                seen_signatures.add(signature)
                results.append(self._to_candidate(path, total))
                stations_in_path = [n[1] for n in path[1:-1]]
                if stations_in_path:
                    mid = stations_in_path[len(stations_in_path) // 2]
                    banned_sets.append({mid})
                break
            if not found_any:
                break
        return results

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
        transfers = 0
        walk_min = 0.0
        for prev, cur in zip(path, path[1:]):
            if prev[1] == cur[1] and prev[0] != cur[0]:
                transfers += 1
                walk_min += self.transfer_walk_min
                segments.append({
                    "mode": "SUBWAY",
                    "line": current_line,
                    "from": seg_start,
                    "to": prev[1],
                    "stations": seg_stations,
                })
                current_line = cur[0]
                seg_start = cur[1]
                seg_stations = [cur[1]]
                continue
            if cur[1] != seg_stations[-1]:
                seg_stations.append(cur[1])
        segments.append({
            "mode": "SUBWAY",
            "line": current_line,
            "from": seg_start,
            "to": path[-1][1],
            "stations": seg_stations,
        })
        for line, _station in path:
            if line not in lines:
                lines.append(line)
        return {
            "source": "own_graph_sample" if self.is_sample else "own_graph",
            "total_time_min": round(total),
            "transfers": transfers,
            "walk_min": round(walk_min),
            "stations": stations,
            "lines": lines,
            "modes": ["SUBWAY"],
            "segments": segments,
        }
