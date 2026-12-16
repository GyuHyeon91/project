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

from . import config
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


@app.get("/api/health")
def health():
    graph = _load_graph()
    return {
        "status": "ok",
        "keys_set": key_status(),
        "graph_stations": len(graph.station_names),
        "graph_is_sample": graph.is_sample,
    }


@app.get("/api/stations")
def stations():
    graph = _load_graph()
    return {"stations": graph.station_names, "is_sample": graph.is_sample}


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
