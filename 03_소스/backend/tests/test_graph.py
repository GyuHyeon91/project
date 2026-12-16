import csv
import json

from app.graph import SubwayGraph
from app.sample_graph import build_sample_graph


def test_shortest_route_no_transfer():
    graph = build_sample_graph()
    routes = graph.find_routes("가온", "라온", k=1)
    assert len(routes) == 1
    route = routes[0]
    assert route["stations"] == ["가온", "나래", "다온", "라온"]
    assert route["transfers"] == 0
    assert route["total_time_min"] == 9


def test_route_with_transfer():
    graph = build_sample_graph()
    routes = graph.find_routes("가온", "카온", k=3)
    # 샘플 네트워크는 선형 노선이라 경로가 하나뿐입니다.
    assert len(routes) >= 1
    first = routes[0]
    assert first["transfers"] == 1
    assert "다온" in first["stations"]


def test_loop_line_provides_alternative_routes():
    graph = SubwayGraph.from_sequences(
        {"순환선": ["가", "나", "다", "라", "가"]}, edge_minutes=3.0
    )
    routes = graph.find_routes("가", "다", k=2)
    assert len(routes) == 2
    signatures = {tuple(r["stations"]) for r in routes}
    assert len(signatures) == 2


def test_build_from_line_json(tmp_path):
    path = tmp_path / "lines.json"
    payload = {"DATA": [{
        "line": "2호선", "color": "#00A84D",
        "node": [
            {"station": [{"line": "2호선", "name": "강남", "lat": 37.4979, "lng": 127.0276},
                         {"line": "2호선", "name": "역삼", "lat": 37.5006, "lng": 127.0365}]},
            {"station": [{"line": "2호선", "name": "역삼", "lat": 37.5006, "lng": 127.0365},
                         {"line": "2호선", "name": "선릉", "lat": 37.5045, "lng": 127.0489}]},
        ],
    }]}
    path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    graph = SubwayGraph.from_line_json(str(path))
    routes = graph.find_routes("강남", "선릉", k=1)
    assert routes and routes[0]["stations"] == ["강남", "역삼", "선릉"]
    data = graph.map_data()
    assert graph.coords["강남"] == (37.4979, 127.0276)
    assert data["lines"][0]["color"] == "#00A84D"
    assert len(data["lines"][0]["edges"]) == 2


def test_no_path_raises_station_not_found_routes_empty():
    graph = build_sample_graph()
    assert graph.find_routes("가온", "없는역", k=1) == []


def test_build_from_timetable_csv(tmp_path):
    path = tmp_path / "timetable.csv"
    rows = [
        # 호선, 역사명, 방향, 열차코드, 주중주말, 도착, 출발
        ("T1", "가온", "UP", "DAY", "08:00:00", "08:00:00"),
        ("T1", "나래", "UP", "DAY", "08:03:00", "08:03:00"),
        ("T1", "다온", "UP", "DAY", "08:06:00", "08:06:00"),
    ]
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.writer(f)
        writer.writerow(["고유번호", "호선", "역사코드", "역사명", "주중주말", "방향", "급행여부", "열차코드", "열차도착시간", "열차출발시간", "출발역", "도착역"])
        for i, (code, station, direction, day, arr, dep) in enumerate(rows, start=1):
            writer.writerow([i, "샘플1호선", f"X-{station}", station, day, direction, 0, code, arr, dep, "가온", "다온"])
    graph = SubwayGraph.from_timetable_csv(str(path))
    routes = graph.find_routes("가온", "다온", k=1)
    assert routes and routes[0]["stations"] == ["가온", "나래", "다온"]
    assert routes[0]["total_time_min"] == 6
