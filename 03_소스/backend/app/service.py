"""대안 경로 추천 오케스트레이션.

흐름: 엔진 선택 -> 후보 확보 -> 실시간 보정 -> 지표 계산 -> 설명 생성.
각 외부 실패는 전체 실패가 아니라 경고로 남깁니다. 지어낸 데이터는 없습니다.
"""
from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path

from . import config
from .clients import (
    ClientError,
    CongestionClient,
    ODsayClient,
    SeoulArrivalClient,
    TMAPClient,
    TMAPDrivingClient,
    TrafficInfoClient,
)
from .modes import estimate_taxi, estimate_walk
from .explainer import LLMExplainer
from .graph import SubwayGraph
from .metrics import (
    congestion_label_from_rate,
    compute_metrics,
    public_candidate,
    traffic_coverage,
    traffic_label_from_speed,
)
from .sample_graph import build_sample_graph
from .weather import WeatherService, apply_weather_penalties, build_weather_guidance

_graph_cache: SubwayGraph | None = None


def _now() -> datetime:
    return datetime.now().astimezone()


def _load_graph() -> SubwayGraph:
    global _graph_cache
    if _graph_cache is not None:
        return _graph_cache
    csv_path = config.get("TIMETABLE_CSV_PATH")
    if csv_path and Path(csv_path).is_file():
        _graph_cache = SubwayGraph.from_timetable_csv(csv_path)
        return _graph_cache
    json_path = config.get("SEOUL_METRO_JSON_PATH") or str(
        Path(config.project_root()) / "04_데이터셋" / "raw" / "seoul_metro_lines.json"
    )
    if Path(json_path).is_file():
        _graph_cache = SubwayGraph.from_line_json(json_path)
        return _graph_cache
    _graph_cache = build_sample_graph()
    return _graph_cache


def _line_number(line_name: str) -> str | None:
    for token in str(line_name).replace("호선", " ").split():
        if token.isdigit():
            return token
    return None


def recommend(request: dict, now: datetime | None = None, clients: dict | None = None) -> dict:
    now = now or _now()
    warnings: list[str] = []
    sources: list[dict] = []
    candidates: list[dict] = []

    engine = (request.get("engine") or "auto").lower()
    origin = request.get("origin") or {}
    destination = request.get("destination") or {}
    origin_station = request.get("origin_station")
    destination_station = request.get("destination_station")
    deadline_raw = request.get("deadline")
    deadline = None
    if deadline_raw:
        deadline = datetime.fromisoformat(str(deadline_raw).replace("Z", "+00:00"))
        if deadline.tzinfo is None:
            deadline = deadline.astimezone()
    disrupted = set(request.get("disrupted_stations") or [])

    clients = clients or {}
    odsay = clients.get("odsay") or ODsayClient()
    tmap = clients.get("tmap") or TMAPClient()
    seoul = clients.get("seoul") or SeoulArrivalClient()
    congestion_client = clients.get("congestion") or CongestionClient()
    traffic_client = clients.get("traffic") or TrafficInfoClient()
    explainer = clients.get("explainer") or LLMExplainer()

    def add_source(name: str) -> None:
        sources.append({"name": name, "fetched_at": now.isoformat()})

    # --- EXP-1B: 자체 그래프 (역 이름 입력 시) ---
    graph = _load_graph()
    if engine in ("auto", "graph") and origin_station and destination_station:
        try:
            graph_routes = graph.find_routes(origin_station, destination_station, k=3)
            candidates.extend(graph_routes)
            if graph_routes:
                add_source("자체 지하철 그래프" + (" (샘플 네트워크)" if graph.is_sample else " (시각표 파일)"))
                if graph.is_sample:
                    warnings.append("현재 그래프는 샘플 네트워크입니다. 실제 역 목록이 아닙니다.")
        except ValueError as exc:
            warnings.append(f"자체 그래프 탐색 실패: {exc}")

    # --- EXP-1A/1C: 좌표 기반 외부 엔진 ---
    def fetches_coords(client, label: str, fn) -> None:
        try:
            routes = fn()
            candidates.extend(routes)
            if routes:
                add_source(label)
        except ClientError as exc:
            warnings.append(f"{label} 실패: {exc}")

    has_coords = None not in (origin.get("lat"), origin.get("lng"), destination.get("lat"), destination.get("lng"))
    if has_coords and engine in ("auto", "odsay", "tmap"):
        if engine in ("auto", "odsay"):
            if odsay.enabled:
                fetches_coords(
                    odsay, "ODsay 경로탐색",
                    lambda: odsay.get_routes(origin["lng"], origin["lat"], destination["lng"], destination["lat"]),
                )
            elif engine == "odsay":
                warnings.append("ODsay API 키가 없어 경로를 조회할 수 없습니다.")
        if engine in ("auto", "tmap") and (engine == "tmap" or not odsay.enabled):
            if tmap.enabled:
                fetches_coords(
                    tmap, "TMAP 대중교통",
                    lambda: tmap.get_routes(origin["lng"], origin["lat"], destination["lng"], destination["lat"]),
                )
            elif engine == "tmap":
                warnings.append("TMAP 앱 키가 없어 경로를 조회할 수 없습니다.")

    # --- 도보/택시 대안 (좌표가 있을 때) ---
    if has_coords and request.get("include_walk_taxi", True):
        walk_cand = estimate_walk(origin, destination)
        if walk_cand:
            candidates.append(walk_cand)
            add_source("도보 대안 (거리 기반 추정)")
        driving = clients.get("driving") or TMAPDrivingClient()
        taxi_cand = None
        if driving.enabled:
            try:
                taxi_cand = driving.get_taxi_estimate(
                    origin["lng"], origin["lat"], destination["lng"], destination["lat"]
                )
                taxi_cand["segments"] = [{
                    "mode": "TAXI", "line": "택시",
                    "from": origin.get("label") or "출발지",
                    "to": destination.get("label") or "목적지", "stations": [],
                }]
                add_source("TMAP 자동차 경로 (택시 예상)")
            except ClientError as exc:
                warnings.append(f"TMAP 자동차 경로 실패로 택시 추정치를 사용합니다: {exc}")
        if taxi_cand is None:
            taxi_cand = estimate_taxi(origin, destination, now)
            add_source("택시 대안 (요금·거리 기반 추정)")
        candidates.append(taxi_cand)

    if not candidates:
        warnings.append("조건에 맞는 대안 경로를 찾지 못했습니다. 출발지·목적지 또는 엔진 설정을 확인하세요.")

    # --- EXP-2: 실시간 도착 보정 (정보 제공용, 시간 추정에는 사용하지 않음) ---
    if seoul.enabled:
        seen_stations: list[str] = []
        for cand in candidates:
            for station in cand.get("stations") or []:
                if station not in seen_stations:
                    seen_stations.append(station)
        for station in seen_stations[:10]:
            try:
                arrivals = seoul.get_arrivals(station, rows=3)
                add_source(f"서울 열린데이터 실시간 도착 ({station})")
                for cand in candidates:
                    if station in (cand.get("stations") or []):
                        cand.setdefault("realtime_arrivals", {})[station] = arrivals[:2]
            except ClientError as exc:
                warnings.append(f"실시간 도착 조회 실패({station}): {exc}")

    # --- EXP-3: 혼잡도 보정 ---
    if congestion_client.enabled:
        lines_seen: set[str] = set()
        for cand in candidates:
            for line_name in cand.get("lines") or []:
                num = _line_number(line_name)
                if num:
                    lines_seen.add(num)
        congestion_by_line: dict[str, dict] = {}
        for num in sorted(lines_seen):
            try:
                info = congestion_client.get_congestion(num)
                congestion_by_line[num] = info
                add_source(f"서울교통공사 혼잡도 {num}호선")
            except ClientError as exc:
                warnings.append(f"혼잡도 조회 실패({num}호선): {exc}")
        for cand in candidates:
            rates = []
            for line_name in cand.get("lines") or []:
                num = _line_number(line_name)
                rate = (congestion_by_line.get(num or "") or {}).get("avg_congestion_rate")
                if rate is not None:
                    rates.append(rate)
            if rates:
                cand["congestion_rate"] = round(sum(rates) / len(rates), 1)
                cand["congestion_label"] = congestion_label_from_rate(cand["congestion_rate"])

    # --- EXP-3 확장: 교통소통정보 커버리지 (링크 ID가 있는 후보만) ---
    if traffic_client.enabled:
        try:
            speeds = traffic_client.get_speeds()
            add_source("국토교통부 교통소통정보")
            for cand in candidates:
                link_ids = cand.get("link_ids") or []
                cov = traffic_coverage(link_ids, speeds)
                cand["traffic_coverage"] = cov
                cand["traffic_label"] = traffic_label_from_speed(cov.get("avg_speed_kmh"))
        except ClientError as exc:
            warnings.append(f"교통소통정보 조회 실패: {exc}")

    # --- 날씨 변수 반영 ---
    weather_report = None
    if request.get("include_weather", True):
        weather_service = clients.get("weather") or WeatherService()

        def point_coords(point, station_name):
            if point.get("lat") is not None and point.get("lng") is not None:
                return float(point["lat"]), float(point["lng"])
            coords = graph.coords.get(station_name or "")
            return coords

        origin_coords = point_coords(origin, origin_station)
        dest_coords = point_coords(destination, destination_station)
        fetched: dict[tuple[float, float], dict] = {}
        for label, coords in (("origin", origin_coords), ("destination", dest_coords)):
            if not coords:
                continue
            key = (round(coords[0], 4), round(coords[1], 4))
            try:
                if key not in fetched:
                    fetched[key] = weather_service.fetch_point(coords[0], coords[1], now)
                if label == "origin":
                    origin_weather = fetched[key]
                else:
                    dest_weather = fetched[key]
            except Exception as exc:
                warnings.append(f"날씨 조회 실패({label}): {exc}")
        else:
            pass
        try:
            origin_weather  # noqa: B018
        except NameError:
            origin_weather = None
        try:
            dest_weather  # noqa: B018
        except NameError:
            dest_weather = None
        if origin_weather or dest_weather:
            alerts = build_weather_guidance(origin_weather, dest_weather)
            apply_weather_penalties(candidates, origin_weather, dest_weather)
            weather_report = {
                "origin": origin_weather,
                "destination": dest_weather,
                "alerts": alerts,
            }
            add_source(f"날씨 ({(origin_weather or dest_weather).get('source')})")

    # --- 지표 계산 + 정렬 + 설명 ---
    enriched = compute_metrics(candidates, now=now, deadline=deadline, disrupted_stations=disrupted)
    explanation = explainer.explain(enriched)
    if weather_report:
        for alert in weather_report["alerts"]:
            if alert["message"] not in explanation["caveats"]:
                explanation["caveats"].append(alert["message"])

    return {
        "generated_at": now.isoformat(),
        "deadline": deadline.isoformat() if deadline else None,
        "routes": [public_candidate(c) for c in enriched],
        "recommendation": explanation,
        "warnings": list(dict.fromkeys(warnings)),
        "sources": sources,
        "graph_is_sample": bool(_load_graph().is_sample),
        "graph_source": _load_graph().source_label,
        "weather": weather_report,
    }
