"""FastAPI 진입점.

실행: uvicorn app.main:app --reload --port 8000 (03_소스/backend 폴더에서 실행)
"""
from __future__ import annotations

from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import time

from . import config
from .clients import ClientError, CongestionClient, KakaoLocalClient, SeoulArrivalClient, SeoulPositionClient
from .config import key_status
from .db import add_favorite, delete_favorite, list_favorites
from .service import _load_graph, recommend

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


@app.get("/api/realtime/congestion")
def realtime_congestion(line: str):
    client = CongestionClient()
    if not client.enabled:
        return {"enabled": False, "line": line, "message": "공공데이터 서비스 키가 설정되지 않았습니다."}
    try:
        return {"enabled": True, **client.get_congestion(line)}
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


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
