"""FastAPI 진입점.

실행: uvicorn app.main:app --reload --port 8000 (03_소스/backend 폴더에서 실행)
"""
from __future__ import annotations

from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import time

from . import config
from .clients import BusPositionClient, ClientError, CongestionClient, KakaoLocalClient, SeoulArrivalClient, SeoulPositionClient
from .config import key_status
from .db import add_favorite, delete_favorite, list_favorites
from .incidents import IncidentStore
from .service import _load_graph, recommend

incident_store = IncidentStore()

app = FastAPI(title="교통 차질 우회 경로 비교 서비스")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.middleware("http")
async def no_cache_for_frontend(request, call_next):
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/assets/"):
        response.headers["Cache-Control"] = "no-store, max-age=0"
    return response


class Point(BaseModel):
    lat: Optional[float] = None
    lng: Optional[float] = None
    label: Optional[str] = None


class RecommendRequest(BaseModel):
    engine: str = "auto"
    origin: Point = Point()
    destination: Point = Point()
    origin_station: Optional[str] = None
    destination_station: Optional[str] = None
    deadline: Optional[str] = None
    disrupted_stations: list[str] = []
    include_walk_taxi: bool = True
    include_weather: bool = True


@app.get("/api/health")
def health():
    graph = _load_graph()
    return {
        "status": "ok",
        "keys_set": key_status(),
        "graph_stations": len(graph.station_names),
        "graph_is_sample": graph.is_sample,
        "graph_source": graph.source_label,
    }


@app.get("/api/stations")
def stations():
    graph = _load_graph()
    details = [
        {"name": name, "lat": lat, "lng": lng, "lines": graph.station_lines[name]}
        for name, (lat, lng) in sorted(graph.coords.items())
    ]
    return {
        "stations": graph.station_names,
        "is_sample": graph.is_sample,
        "source": graph.source_label,
        "details": details,
    }


def _day_code(day: str) -> str:
    from datetime import datetime

    mapping = {"weekday": "DAY", "saturday": "SAT", "sunday_holiday": "END", "DAY": "DAY", "SAT": "SAT", "END": "END"}
    if day in mapping:
        return mapping[day]
    weekday = datetime.now().weekday()
    if weekday == 5:
        return "SAT"
    if weekday == 6:
        return "END"
    return "DAY"


@app.get("/api/stations/timetable/all")
def stations_timetable_all(day: str = "auto"):
    graph = _load_graph()
    code = _day_code(day)
    return {
        "day_code": code,
        "available": bool(graph.timetable),
        "stations": graph.all_station_timetables(code),
        "message": None if graph.timetable else "실제 시간표 CSV가 없습니다. 공공데이터포털 15098251 파일을 04_데이터셋/raw/seoul_timetable.csv 에 저장하면 전체 역 운행시간이 활성화됩니다.",
    }


@app.get("/api/stations/{station}/timetable")
def station_timetable(station: str, day: str = "auto", time: str | None = None):
    from datetime import datetime

    graph = _load_graph()
    code = _day_code(day)
    now_min = None
    if time:
        try:
            hh, mm = time.split(":")[:2]
            now_min = int(hh) * 60 + int(mm)
        except Exception:
            raise HTTPException(status_code=400, detail="time은 HH:MM 형식이어야 합니다.")
    else:
        now = datetime.now()
        now_min = now.hour * 60 + now.minute
    result = graph.station_timetable(station, code, now_min)
    result["time"] = time
    result["day"] = day
    result["message"] = None if result["available"] else "이 역의 시간표 데이터가 없습니다. 실제 시간표 CSV를 적용하면 표시됩니다."
    return result


@app.get("/api/graph/mapdata")
def graph_mapdata():
    return _load_graph().map_data()


@app.get("/api/places/search")
def place_search(query: str):
    client = KakaoLocalClient()
    if not client.enabled:
        return {
            "enabled": False,
            "places": [],
            "message": "카카오 REST API 키가 설정되지 않았습니다. .env의 KAKAO_REST_API_KEY를 확인하세요.",
        }
    try:
        return {"enabled": True, "places": client.search_places(query)}
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@app.get("/api/places/bus-stops")
def bus_stops(lat: float, lng: float, radius: int = 2000):
    client = KakaoLocalClient()
    if not client.enabled:
        return {"enabled": False, "places": [], "message": "카카오 REST API 키가 설정되지 않았습니다."}
    try:
        places = client.search_nearby("버스정류장", lng, lat, radius)
        if not places:
            places = client.search_nearby("버스", lng, lat, radius)
        return {"enabled": True, "places": places}
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@app.get("/api/places/taxi-stands")
def taxi_stands(lat: float, lng: float, radius: int = 2000):
    client = KakaoLocalClient()
    if not client.enabled:
        return {"enabled": False, "places": [], "message": "카카오 REST API 키가 설정되지 않았습니다."}
    try:
        places = client.search_nearby("택시승강장", lng, lat, radius)
        if not places:
            places = client.search_nearby("택시", lng, lat, radius)
        return {"enabled": True, "places": places}
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@app.get("/api/incidents")
def list_incidents():
    incident_store.ensure_fresh(time.time(), _load_graph())
    return {
        "incidents": incident_store.incidents,
        "updated_at": incident_store.updated_at,
        "version": incident_store.version,
        "sources": incident_store.source_status,
    }


@app.websocket("/ws/incidents")
async def incidents_ws(websocket: WebSocket):
    import asyncio
    import json as _json

    await websocket.accept()
    context: dict = {}
    sent_reroute_ids: set[str] = set()
    last_version = -1
    try:
        incident_store.ensure_fresh(time.time(), _load_graph())
        await websocket.send_json({
            "type": "init",
            "incidents": incident_store.incidents,
            "sources": incident_store.source_status,
            "version": incident_store.version,
        })
        last_version = incident_store.version
        while True:
            try:
                raw = await asyncio.wait_for(websocket.receive_text(), timeout=5)
                try:
                    context = _json.loads(raw)
                except Exception:
                    context = {}
            except asyncio.TimeoutError:
                pass
            incident_store.ensure_fresh(time.time(), _load_graph())
            if incident_store.version != last_version:
                last_version = incident_store.version
                await websocket.send_json({
                    "type": "update",
                    "incidents": incident_store.incidents,
                    "sources": incident_store.source_status,
                    "version": incident_store.version,
                })
            stations = context.get("route_stations") or []
            lines = context.get("route_lines") or []
            if stations:
                matched = incident_store.match_route(stations, lines)
                fresh = [m for m in matched if m["id"] not in sent_reroute_ids]
                if fresh:
                    for m in fresh:
                        sent_reroute_ids.add(m["id"])
                    disrupted = sorted({s for m in fresh for s in (m.get("matched_stations") or m.get("stations") or [])})
                    if disrupted:
                        payload = {
                            "engine": context.get("engine") or "graph",
                            "origin_station": context.get("origin_station"),
                            "destination_station": context.get("destination_station"),
                            "origin": context.get("origin") or {},
                            "destination": context.get("destination") or {},
                            "include_walk_taxi": context.get("include_walk_taxi", True),
                            "include_weather": context.get("include_weather", True),
                            "disrupted_stations": disrupted,
                        }
                        result = recommend(payload)
                        await websocket.send_json({
                            "type": "reroute",
                            "incidents": fresh,
                            "disrupted_stations": disrupted,
                            "recommendation": result,
                        })
                    else:
                        await websocket.send_json({"type": "affected", "incidents": fresh})
    except WebSocketDisconnect:
        return


class MapRouteRequest(BaseModel):
    origin: Point
    destination: Point
    mode: str = "walk"


@app.post("/api/maps/route")
def map_route(req: MapRouteRequest):
    from .routing import get_map_route

    if req.origin.lat is None or req.origin.lng is None or req.destination.lat is None or req.destination.lng is None:
        raise HTTPException(status_code=400, detail="출발지와 도착지 좌표가 필요합니다.")
    if req.mode not in ("walk", "drive"):
        raise HTTPException(status_code=400, detail="mode는 walk 또는 drive만 가능합니다.")
    return get_map_route(
        {"lat": req.origin.lat, "lng": req.origin.lng, "label": req.origin.label},
        {"lat": req.destination.lat, "lng": req.destination.lng, "label": req.destination.label},
        req.mode,
    )


@app.get("/api/congestion/segments")
def congestion_segments(day: str = "auto", time: str | None = None, min_rate: float = 80.0):
    from .congestion_history import load_default_history

    hist = load_default_history()
    code = _day_code(day)
    if not hist.loaded:
        return {
            "available": False,
            "day_code": code,
            "segments": [],
            "message": "혼잡도 이력 파일이 없습니다. 공공데이터포털 15071311 파일을 04_데이터셋/raw/seoul_congestion.csv 에 저장하세요.",
        }
    graph = _load_graph()
    edges: list[tuple[str, str, str]] = []
    seen = set()
    for line_name, line_data in (
        (entry["name"], entry) for entry in graph.map_data()["lines"]
    ):
        for a, b in line_data.get("edges") or []:
            key = (line_name, tuple(sorted([a, b])))
            if key in seen:
                continue
            seen.add(key)
            edges.append((line_name, a, b))
    time_min = _parse_time_min(time)
    segments = []
    for seg in hist.segments_for_edges(edges, code, time_min, min_rate):
        ca = graph.coords.get(seg["from"])
        cb = graph.coords.get(seg["to"])
        if ca and cb:
            segments.append({**seg, "from_lat": ca[0], "from_lng": ca[1], "to_lat": cb[0], "to_lng": cb[1]})
    return {"available": True, "day_code": code, "slot": f"{time_min // 60:02d}:{time_min % 60:02d}", "segments": segments}


@app.get("/api/weather/forecast")
def weather_forecast(lat: float, lng: float, hours: int = 12):
    from datetime import datetime

    from .weather import WeatherService

    try:
        return WeatherService().fetch_forecast_point(lat, lng, datetime.now().astimezone(), hours)
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@app.get("/api/congestion/history/forecast")
def congestion_history_forecast(station: str, day: str = "auto", time: str | None = None, slots: int = 6):
    from .congestion_history import load_default_history

    hist = load_default_history()
    code = _day_code(day)
    if not hist.loaded:
        return {
            "available": False,
            "station": station,
            "day_code": code,
            "forecast": [],
            "message": "혼잡도 이력 파일이 없습니다. 공공데이터포털 15071311 파일을 04_데이터셋/raw/seoul_congestion.csv 에 저장하세요.",
        }
    return {"available": True, **hist.forecast(station, code, _parse_time_min(time), slots)}


@app.get("/api/weather")
def weather(lat: float, lng: float):
    from datetime import datetime

    from .weather import WeatherService, build_weather_guidance

    try:
        point = WeatherService().fetch_point(lat, lng, datetime.now().astimezone())
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    return {"weather": point, "alerts": build_weather_guidance(point, None)}


@app.get("/api/realtime/arrivals")
def realtime_arrivals(station: str):
    client = SeoulArrivalClient()
    if not client.enabled:
        return {"enabled": False, "station": station, "arrivals": [], "message": "서울 열린데이터 인증키가 설정되지 않았습니다."}
    try:
        return {"enabled": True, "station": station, "arrivals": client.get_arrivals(station)}
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


_positions_cache: dict = {"at": 0.0, "key": "", "data": None}


@app.get("/api/realtime/positions")
def realtime_positions(lines: str = "1,2,3,4,5,6,7,8,9"):
    client = SeoulPositionClient()
    if not client.enabled:
        return {
            "enabled": False,
            "positions": [],
            "message": "서울 열린데이터 인증키가 설정되지 않았습니다. 키를 넣으면 실제 열차 위치가 표시됩니다.",
        }
    cache_key = lines
    now = time.time()
    if _positions_cache["key"] == cache_key and now - _positions_cache["at"] < 30 and _positions_cache["data"]:
        return _positions_cache["data"]
    positions = []
    errors = []
    for num in [s.strip() for s in lines.split(",") if s.strip()]:
        try:
            positions.extend(client.get_positions(f"{num}호선"))
        except ClientError as exc:
            errors.append(str(exc))
    if not positions and errors:
        return {
            "enabled": False,
            "positions": [],
            "errors": errors,
            "message": errors[0],
        }
    data = {"enabled": True, "positions": positions, "errors": errors, "fetched_at": now}
    _positions_cache.update({"at": now, "key": cache_key, "data": data})
    return data


@app.get("/api/realtime/bus-positions")
def realtime_bus_positions(route: str, city_code: str = "11"):
    client = BusPositionClient()
    if not client.enabled:
        return {"enabled": False, "positions": [], "message": "공공데이터 서비스 키가 설정되지 않았습니다."}
    try:
        return {"enabled": True, "positions": client.get_bus_positions(route, city_code)}
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


def _parse_time_min(value: str | None) -> int:
    from datetime import datetime

    if not value:
        now = datetime.now()
        return now.hour * 60 + now.minute
    try:
        hh, mm = value.split(":")[:2]
        return int(hh) * 60 + int(mm)
    except Exception:
        raise HTTPException(status_code=400, detail="time은 HH:MM 형식이어야 합니다.")


@app.get("/api/congestion/history")
def congestion_history(station: str, day: str = "auto", time: str | None = None):
    from .congestion_history import load_default_history

    hist = load_default_history()
    code = _day_code(day)
    if not hist.loaded:
        return {
            "available": False,
            "station": station,
            "day_code": code,
            "rows": [],
            "message": "혼잡도 이력 파일이 없습니다. 공공데이터포털 15071311 파일을 04_데이터셋/raw/seoul_congestion.csv 에 저장하면 요일·시간·역별 혼잡도가 활성화됩니다.",
        }
    return {"available": True, **hist.query(station, code, _parse_time_min(time))}


@app.get("/api/congestion/history/top")
def congestion_history_top(day: str = "auto", time: str | None = None, limit: int = 20):
    from .congestion_history import load_default_history

    hist = load_default_history()
    code = _day_code(day)
    if not hist.loaded:
        return {
            "available": False,
            "day_code": code,
            "stations": [],
            "message": "혼잡도 이력 파일이 없습니다. 공공데이터포털 15071311 파일을 04_데이터셋/raw/seoul_congestion.csv 에 저장하세요.",
        }
    return {
        "available": True,
        "day_code": code,
        "stations": hist.top_stations(code, _parse_time_min(time), limit),
    }


@app.get("/api/congestion/history/map")
def congestion_history_map(day: str = "auto", time: str | None = None):
    from .congestion_history import load_default_history

    hist = load_default_history()
    code = _day_code(day)
    if not hist.loaded:
        return {
            "available": False,
            "day_code": code,
            "stations": [],
            "message": "혼잡도 이력 파일이 없습니다. 공공데이터포털 15071311 파일을 04_데이터셋/raw/seoul_congestion.csv 에 저장하세요.",
        }
    graph = _load_graph()
    points = []
    for row in hist.map_points(code, _parse_time_min(time)):
        coords = graph.coords.get(row["station"])
        if coords:
            points.append({**row, "lat": coords[0], "lng": coords[1]})
    return {"available": True, "day_code": code, "stations": points}


@app.get("/api/realtime/congestion/station")
def realtime_congestion_station(station: str, line: str = "2"):
    client = CongestionClient()
    if not client.enabled:
        return {"enabled": False, "station": station, "line": line, "trains": [], "message": "공공데이터 서비스 키가 설정되지 않았습니다."}
    try:
        return {"enabled": True, **client.get_station_congestion(line, station)}
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@app.get("/api/realtime/congestion")
def realtime_congestion(line: str):
    client = CongestionClient()
    if not client.enabled:
        return {"enabled": False, "line": line, "message": "공공데이터 서비스 키가 설정되지 않았습니다."}
    try:
        return {"enabled": True, **client.get_congestion(line)}
    except ClientError as exc:
        return {"enabled": False, "line": line, "avg_congestion_rate": None, "message": str(exc)}


@app.post("/api/routes/recommend")
def recommend_routes(req: RecommendRequest):
    payload = req.model_dump()
    has_station_pair = bool(req.origin_station and req.destination_station)
    has_coord_pair = None not in (req.origin.lat, req.origin.lng, req.destination.lat, req.destination.lng)
    if not has_station_pair and not has_coord_pair:
        raise HTTPException(status_code=400, detail="역 이름 쌍 또는 좌표 쌍 중 하나가 필요합니다.")
    try:
        return recommend(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


class FavoriteIn(BaseModel):
    label: str
    lat: Optional[float] = None
    lng: Optional[float] = None
    station: Optional[str] = None


@app.get("/api/favorites")
def get_favorites():
    return {"favorites": list_favorites()}


@app.post("/api/favorites")
def create_favorite(item: FavoriteIn):
    return add_favorite(item.label, item.lat, item.lng, item.station)


@app.delete("/api/favorites/{favorite_id}")
def remove_favorite(favorite_id: int):
    if not delete_favorite(favorite_id):
        raise HTTPException(status_code=404, detail="즐겨찾기를 찾지 못했습니다.")
    return {"deleted": favorite_id}


# 프론트엔드 빌드 산출물이 있으면 같은 서버에서 서빙합니다.
_front_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _front_dist.is_dir():
    app.mount("/", StaticFiles(directory=str(_front_dist), html=True), name="frontend")
