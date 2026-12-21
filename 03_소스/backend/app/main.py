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
from .clients import BusPositionClient, CandidateRouteError, ClientError, CongestionClient, KakaoLocalClient, SeoulArrivalClient, SeoulPositionClient
from .config import key_status
from .db import add_favorite, delete_favorite, list_favorites
from .incidents import IncidentStore
from .clients import SafetyAlertClient
from .service import _load_graph, recommend

incident_store = IncidentStore()

app = FastAPI(title="교통 차질 우회 경로 비교 서비스")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "capacitor://localhost",
        "http://localhost",
    ],
    allow_origin_regex=r"^(https?://(localhost|127\.0\.0\.1|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[0-1])\..*)(:\d+)?|capacitor://localhost|ionic://localhost)$",
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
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
    disrupted_lines: list[str] = []
    disrupted_modes: list[str] = []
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



@app.get("/api/stations/{station}/indoor")
def station_indoor(station: str):
    """역사 내부 실내/편의시설/공사현황 안내. 로컬 JSON + 실시간 공공API(가능 시) 병합."""
    import json as _json
    from pathlib import Path as _Path
    import re as _re

    name = station.strip()
    safe = _re.sub(r'[\\/:*?"<>|]', '_', name)
    data_dir = _Path(__file__).resolve().parents[3] / "04_데이터셋" / "raw" / "indoor"
    candidates = [
        data_dir / f"{safe}.json",
        data_dir / f"{name}.json",
    ]

    indoor = None
    source = None
    local_message = None
    for pth in candidates:
        if pth.exists():
            try:
                indoor = _json.loads(pth.read_text(encoding="utf-8"))
                source = str(pth.name)
            except Exception as exc:
                local_message = f"실내 데이터 읽기 실패: {exc}"
            break
    if indoor is None and local_message is None:
        local_message = "역사 내부 실내 지도 데이터가 없습니다. 04_데이터셋/raw/indoor/<역명>.json 파일을 추가하면 안내를 표시할 수 있습니다."

    # 실데이터 API 병합(키/권한 없으면 상태만 반환)
    facility_result = {"enabled": False, "message": "미조회", "items": [], "source": "data_go_kr_15143841"}
    construction_result = {"enabled": False, "message": "미조회", "items": [], "source": "data_go_kr_15144071"}
    try:
        from .clients import StationFacilityClient
        facility_result = StationFacilityClient().fetch_station(name)
    except Exception as exc:
        facility_result = {"enabled": False, "message": str(exc), "items": [], "source": "data_go_kr_15143841"}
    try:
        from .clients import StationConstructionClient
        construction_result = StationConstructionClient().fetch_station(name)
    except Exception as exc:
        construction_result = {"enabled": False, "message": str(exc), "items": [], "source": "data_go_kr_15144071"}

    # 추가 소스(설정 기반): 빠른하차/휠체어리프트/정적 CSV
    quick_exit = {"enabled": False, "message": "QUICK_EXIT_API_URL 미설정(서울 열린데이터광장 빠른하차정보 API 연결 필요)", "items": [], "source": "seoul_quick_exit"}
    wheelchair = {"enabled": False, "message": "WHEELCHAIR_ROUTE_API_URL 미설정(국가철도공단 이동동선 API 연결 필요)", "items": [], "source": "kric_wheelchair_route"}
    static_meta = {"enabled": False, "message": "정적 CSV/JSON 메타데이터 없음", "items": [], "source": "local_csv"}
    try:
        from . import config as _config
        qurl = (_config.get("QUICK_EXIT_API_URL") or "").strip()
        wurl = (_config.get("WHEELCHAIR_ROUTE_API_URL") or "").strip()
        if qurl:
            quick_exit = {"enabled": False, "message": "QUICK_EXIT_API_URL 설정됨(전용 파서/파라미터 매핑 필요)", "items": [], "source": qurl}
        if wurl:
            wheelchair = {"enabled": False, "message": "WHEELCHAIR_ROUTE_API_URL 설정됨(전용 파서/파라미터 매핑 필요)", "items": [], "source": wurl}
        # local csv/json meta
        meta_candidates = [data_dir / f"{safe}.meta.json", data_dir / f"{name}.meta.json", data_dir / "station_exits.csv", data_dir / "facility_status.csv"]
        found = [str(pth.name) for pth in meta_candidates if pth.exists()]
        if found:
            static_meta = {"enabled": True, "message": "정적 메타 파일 감지(파서 확장 가능)", "items": found, "source": "local_csv_json"}
    except Exception:
        pass

    available = bool(indoor) or bool(facility_result.get("items")) or bool(construction_result.get("items"))
    return {
        "available": available,
        "station": name,
        "source": source,
        "indoor": indoor,
        "facilities": facility_result,
        "constructions": construction_result,
        "quick_exit": quick_exit,
        "wheelchair_routes": wheelchair,
        "static_meta": static_meta,
        "message": None if available else local_message,
        "required_schema": {
            "station": "역명",
            "floors": [{"level": "B1", "name": "대합실"}],
            "pois": [{"id": "gate-1", "type": "gate|exit|platform|elevator|stairs|toilet", "name": "1번 출구", "floor": "1F", "lat": 0, "lng": 0}],
            "paths": [{"from": "gate-1", "to": "platform-1", "time_sec": 90, "accessible": True}],
        },
        "notes": [
            "실내 도면/좌표(IndoorGML/GeoJSON) 원본이 없으면 층/시설/공사현황 텍스트 데이터만 표시됩니다.",
            "빠른하차/휠체어리프트 이동동선은 API URL/키/파라미터 확인 후 파서 연동이 필요합니다.",
            "역사운영현황/면적/출구별 장소 CSV는 04_데이터셋/raw/indoor/에 배치하면 확장 가능합니다.",
        ],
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



@app.get("/api/map/admin-dong")
def admin_dong_geojson():
    """무료 행정동 경계 GeoJSON(로컬 파일). 없으면 안내만 반환(가상 데이터 없음)."""
    import json as _json
    from pathlib import Path as _Path
    data_dir = _Path(__file__).resolve().parents[3] / "04_데이터셋" / "raw"
    candidates = [
        data_dir / "seoul_admin_dong.geojson",
        data_dir / "hangjeongdong_seoul.geojson",
        data_dir / "admin_dong.geojson",
    ]
    for p in candidates:
        if p.exists():
            try:
                data = _json.loads(p.read_text(encoding="utf-8"))
                return {"available": True, "source": str(p.name), "geojson": data}
            except Exception as exc:
                return {"available": False, "message": f"행정동 GeoJSON 읽기 실패: {exc}", "geojson": None}
    return {
        "available": False,
        "message": "행정동 GeoJSON 파일이 없습니다. SGIS/브이월드에서 무료 다운로드 후 04_데이터셋/raw/seoul_admin_dong.geojson 으로 저장하세요.",
        "geojson": None,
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


@app.get("/api/incidents")
def list_incidents():
    incident_store.ensure_fresh(time.time(), _load_graph())
    return {
        "incidents": incident_store.incidents,
        "updated_at": incident_store.updated_at,
        "version": incident_store.version,
        "sources": incident_store.source_status,
    }



_congestion_map_cache: dict = {"at": 0.0, "key": "", "data": None}

@app.get("/api/congestion/map")
def congestion_map(
    lat: float = 37.5665,
    lng: float = 126.978,
    lines: str = "2,4,5,7",
    include_weather: bool = True,
    include_incidents: bool = True,
):
    """무료 공공데이터 기반 통합 혼잡/상황 레이어(실데이터만, 추정값은 is_estimated로 구분)."""
    from datetime import datetime
    from .weather import WeatherService, build_weather_guidance

    key = f"{round(lat,3)}:{round(lng,3)}:{lines}:{int(include_weather)}:{int(include_incidents)}"
    now = time.time()
    if _congestion_map_cache["key"] == key and now - _congestion_map_cache["at"] < 60 and _congestion_map_cache["data"]:
        return _congestion_map_cache["data"]

    line_list = [x.strip() for x in lines.split(",") if x.strip()]
    line_layers = []
    line_errors = []
    client = CongestionClient()
    if not client.enabled:
        for line in line_list:
            line_layers.append({
                "line": line,
                "source": "data_go_kr_15179296",
                "is_estimated": False,
                "observed_at": None,
                "avg_congestion_rate": None,
                "trains": 0,
                "message": "DATA_GO_KR_SERVICE_KEY 미설정/미승인",
            })
    else:
        for line in line_list:
            try:
                data = client.get_congestion(line) or {}
                avg = data.get("avg_congestion_rate")
                msg = data.get("message") or data.get("note") or data.get("error")
                if avg is None and not msg:
                    msg = "실시간 혼잡도 데이터 없음(해당 호선 미지원/응답 없음)"
                line_layers.append({
                    "line": line,
                    "source": "data_go_kr_15179296",
                    "is_estimated": False,
                    "observed_at": data.get("updated_at") or data.get("observed_at"),
                    "avg_congestion_rate": avg,
                    "trains": len(data.get("trains") or []),
                    "message": msg,
                })
            except Exception as exc:
                line_errors.append({"line": line, "message": str(exc)})
                line_layers.append({
                    "line": line,
                    "source": "data_go_kr_15179296",
                    "is_estimated": False,
                    "observed_at": None,
                    "avg_congestion_rate": None,
                    "trains": 0,
                    "message": str(exc),
                })

    weather_point = None
    weather_alerts = []
    weather_error = None
    if include_weather:
        try:
            weather_point = WeatherService().fetch_point(lat, lng, datetime.now().astimezone())
            weather_alerts = build_weather_guidance(weather_point, None)
        except Exception as exc:
            weather_error = str(exc)

    incident_store.ensure_fresh(time.time(), _load_graph())
    incident_items = list(getattr(incident_store, 'incidents', []) or []) if include_incidents else []
    incident_sources = dict(getattr(incident_store, 'source_status', {}) or {}) if include_incidents else {}

    result = {
        "generated_at": datetime.now().astimezone().isoformat(),
        "center": {"lat": lat, "lng": lng},
        "layers": {
            "subway_congestion": {"type": "realtime", "is_estimated": False, "items": line_layers, "errors": line_errors},
            "weather": {"type": "realtime", "is_estimated": False, "item": weather_point, "alerts": weather_alerts, "error": weather_error},
            "incidents": {"type": "realtime", "is_estimated": False, "items": incident_items, "sources": incident_sources},
            "road_traffic": {"type": "realtime", "is_estimated": False, "items": [], "message": "ITS/국가교통정보센터 연동 필요(무료 API)"},
            "bus_flow": {"type": "realtime", "is_estimated": False, "items": [], "message": "BIS/구간 소통정보 연동 필요(무료 API)"},
            "admin_dong_population": {"type": "quasi_realtime", "is_estimated": True, "items": [], "message": "SGIS/생활인구 통계+행정동 GeoJSON 연동 필요(무료)"},
            "citydata_hotspots": {"type": "realtime", "is_estimated": False, "items": [], "message": "서울 실시간 도시데이터 API 연동 필요(무료)"},
        },
    }
    _congestion_map_cache["key"] = key
    _congestion_map_cache["at"] = now
    _congestion_map_cache["data"] = result
    return result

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
                    disrupted_lines = sorted({l for m in fresh for l in (m.get("matched_lines") or m.get("lines") or []) if l})
                    disrupted_modes = sorted({str(md).upper() for m in fresh for md in (m.get("matched_modes") or m.get("modes") or []) if md})
                    # 현재 위치가 전달되면 출발 좌표로 사용해 우회 경로를 재계산
                    origin = context.get("origin") or {}
                    cur = context.get("current_location") or {}
                    if cur.get("lat") is not None and cur.get("lng") is not None:
                        origin = {**origin, "lat": cur.get("lat"), "lng": cur.get("lng"), "label": origin.get("label") or "현재 위치"}
                    if disrupted or disrupted_lines or disrupted_modes:
                        payload = {
                            "engine": context.get("engine") or "graph",
                            "origin_station": context.get("origin_station"),
                            "destination_station": context.get("destination_station"),
                            "origin": origin,
                            "destination": context.get("destination") or {},
                            "include_walk_taxi": context.get("include_walk_taxi", True),
                            "include_weather": context.get("include_weather", True),
                            "disrupted_stations": disrupted,
                            "disrupted_lines": disrupted_lines,
                            "disrupted_modes": disrupted_modes,
                        }
                        result = recommend(payload)
                        await websocket.send_json({
                            "type": "reroute",
                            "incidents": fresh,
                            "disrupted_stations": disrupted,
                            "disrupted_lines": disrupted_lines,
                            "disrupted_modes": disrupted_modes,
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

@app.get("/api/weather/forecast")
def weather_forecast(lat: float, lng: float, hours: int = 12):
    from datetime import datetime

    from .weather import WeatherService

    try:
        data = WeatherService().fetch_forecast_point(lat, lng, datetime.now().astimezone(), max(1, min(int(hours), 24)))
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    return data


@app.get("/api/realtime/arrivals")
def realtime_arrivals(station: str):
    client = SeoulArrivalClient()
    now_iso = time.strftime('%Y-%m-%dT%H:%M:%S%z')
    if not client.enabled:
        return {"enabled": False, "station": station, "arrivals": [], "fetched_at": now_iso, "server_time": now_iso, "message": "서울 열린데이터포털 실시간 도착정보 키/권한이 설정되지 않았습니다."}
    try:
        return {"enabled": True, "station": station, "arrivals": client.get_arrivals(station), "fetched_at": now_iso, "server_time": now_iso}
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
    now_iso = time.strftime('%Y-%m-%dT%H:%M:%S%z')
    if not client.enabled:
        return {"enabled": False, "positions": [], "fetched_at": now_iso, "server_time": now_iso, "message": "버스 실시간 위치 API 키/권한이 설정되지 않았습니다."}
    try:
        return {"enabled": True, "positions": client.get_bus_positions(route, city_code), "fetched_at": now_iso, "server_time": now_iso}
    except CandidateRouteError as exc:
        return {"enabled": True, "positions": [], "candidates": exc.candidates, "message": str(exc), "fetched_at": now_iso, "server_time": now_iso}
    except ClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@app.get("/api/realtime/board")
def realtime_board(station: str = "", lines: str = "2", bus_route: str = "", city_code: str = "11"):
    """실시간 시간 기준 조회 보드(지하철 도착/위치, 버스 위치). 실데이터만 반환."""
    now_iso = time.strftime('%Y-%m-%dT%H:%M:%S%z')
    board = {"server_time": now_iso, "fetched_at": now_iso, "station": station, "lines": lines, "bus_route": bus_route}

    # arrivals
    arr_client = SeoulArrivalClient()
    if station:
        if not arr_client.enabled:
            board["arrivals"] = {"enabled": False, "station": station, "arrivals": [], "message": "서울 실시간 도착정보 키/권한이 설정되지 않았습니다."}
        else:
            try:
                board["arrivals"] = {"enabled": True, "station": station, "arrivals": arr_client.get_arrivals(station)}
            except ClientError as exc:
                board["arrivals"] = {"enabled": False, "station": station, "arrivals": [], "message": str(exc)}
    else:
        board["arrivals"] = {"enabled": bool(arr_client.enabled), "station": "", "arrivals": [], "message": "조회할 역 이름을 입력하세요."}

    # positions
    pos_client = SeoulPositionClient()
    if not pos_client.enabled:
        board["positions"] = {"enabled": False, "positions": [], "message": "서울 실시간 열차 위치 키/권한이 설정되지 않았습니다."}
    else:
        positions=[]; errors=[]
        for num in [s.strip() for s in lines.split(',') if s.strip()]:
            try:
                positions.extend(pos_client.get_positions(f"{num}호선"))
            except ClientError as exc:
                errors.append(str(exc))
        board["positions"] = {"enabled": True if positions or not errors else False, "positions": positions[:120], "count": len(positions), "errors": errors, "message": (errors[0] if (errors and not positions) else None)}

    # bus
    bus_client = BusPositionClient()
    if bus_route:
        if not bus_client.enabled:
            board["bus"] = {"enabled": False, "positions": [], "message": "버스 실시간 위치 API 키/권한이 설정되지 않았습니다."}
        else:
            try:
                board["bus"] = {"enabled": True, "positions": bus_client.get_bus_positions(bus_route, city_code)}
            except CandidateRouteError as exc:
                board["bus"] = {"enabled": True, "positions": [], "candidates": exc.candidates, "message": str(exc)}
            except ClientError as exc:
                board["bus"] = {"enabled": False, "positions": [], "message": str(exc)}
    else:
        board["bus"] = {"enabled": bool(bus_client.enabled), "positions": [], "message": "조회할 버스 노선을 입력하세요."}

    return board


@app.get("/api/realtime/safety-alerts")
def realtime_safety_alerts(region: str = "서울", size: int = 20):
    """행정안전부 재난문자(안전안내문자) 실시간 조회. 실데이터만 반환."""
    client = SafetyAlertClient()
    now_iso = time.strftime('%Y-%m-%dT%H:%M:%S%z')
    if not client.enabled:
        return {
            "enabled": False,
            "alerts": [],
            "region": region,
            "fetched_at": now_iso,
            "server_time": now_iso,
            "message": "공공데이터포털 서비스 키(DATA_GO_KR_SERVICE_KEY)가 없어 안전안내문자를 조회할 수 없습니다.",
            "source": "mois_disaster_msg",
        }
    try:
        alerts = client.get_alerts(region=region, size=max(1, min(int(size), 50)))
        return {
            "enabled": True,
            "alerts": alerts,
            "count": len(alerts),
            "region": region,
            "fetched_at": now_iso,
            "server_time": now_iso,
            "source": "mois_disaster_msg",
        }
    except ClientError as exc:
        return {
            "enabled": False,
            "alerts": [],
            "region": region,
            "fetched_at": now_iso,
            "server_time": now_iso,
            "message": str(exc),
            "source": "mois_disaster_msg",
        }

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
