"""도보/택시 대안 추정.

- 도보: 직선 거리 x 우회 계수 / 도보 속도(4km/h)로 추정한 시간입니다.
- 택시: 도로 거리 추정 x 평균 속도(28km/h)로 시간을 구하고,
  서울 중형택시 신고요금(주간 기본 4,800원/1.6km, 131m당 100원,
  시속 15.72km 미만 구간 시간요금 30초당 100원, 심야 할증)으로
  요금을 추정합니다. 실제 배차가 아니라 비교용 추정치입니다.
"""
from __future__ import annotations

from datetime import datetime

from .graph import _haversine_km

WALK_SPEED_KMH = 4.0
WALK_DETOUR_FACTOR = 1.25
WALK_MAX_STRAIGHT_KM = 2.0
TAXI_ROAD_FACTOR = 1.3
TAXI_AVG_SPEED_KMH = 28.0
TAXI_SLOW_SPEED_KMH = 15.72


def _label(point: dict) -> str:
    return point.get("label") or "출발지/목적지"


def estimate_walk(origin: dict, destination: dict) -> dict | None:
    straight_km = _haversine_km(origin["lat"], origin["lng"], destination["lat"], destination["lng"])
    if straight_km > WALK_MAX_STRAIGHT_KM:
        return None
    walk_km = straight_km * WALK_DETOUR_FACTOR
    minutes = round(walk_km / WALK_SPEED_KMH * 60)
    return {
        "source": "walk_estimate",
        "total_time_min": minutes,
        "score_min": minutes,
        "transfers": 0,
        "walk_min": minutes,
        "distance_km": round(walk_km, 2),
        "stations": [],
        "lines": [],
        "modes": ["WALK"],
        "segments": [{
            "mode": "WALK", "line": "도보",
            "from": _label(origin), "to": _label(destination), "stations": [],
        }],
        "note": "직선 거리 기반 도보 추정치입니다.",
    }


def seoul_taxi_fare(distance_km: float, duration_min: float, hour: int) -> int:
    """서울 중형택시 추정 요금(원). 심야 할증 포함."""
    if 23 <= hour or hour < 2:
        base, unit = 6700, 140
    elif 22 <= hour or hour < 4:
        base, unit = 5800, 120
    else:
        base, unit = 4800, 100
    if distance_km <= 1.6:
        distance_fare = 0
    else:
        steps = int((distance_km - 1.6) * 1000 // 131) + 1
        distance_fare = steps * unit
    # 시속 15.72km 미만으로 주행한 시간에만 시간요금이 붙습니다.
    free_flow_min = distance_km / TAXI_SLOW_SPEED_KMH * 60 if TAXI_SLOW_SPEED_KMH else 0
    slow_min = max(0.0, duration_min - free_flow_min)
    time_fare = int(slow_min * 2) * (unit)  # 30초당 1단위, 심야 단위요금 적용
    return base + distance_fare + time_fare


def estimate_taxi(origin: dict, destination: dict, now: datetime) -> dict:
    straight_km = _haversine_km(origin["lat"], origin["lng"], destination["lat"], destination["lng"])
    road_km = straight_km * TAXI_ROAD_FACTOR
    minutes = round(road_km / TAXI_AVG_SPEED_KMH * 60)
    fare = seoul_taxi_fare(road_km, minutes, now.hour)
    return {
        "source": "taxi_estimate",
        "total_time_min": minutes,
        "score_min": minutes,
        "transfers": 0,
        "walk_min": 0,
        "fare_krw": fare,
        "distance_km": round(road_km, 2),
        "stations": [],
        "lines": [],
        "modes": ["TAXI"],
        "segments": [{
            "mode": "TAXI", "line": "택시",
            "from": _label(origin), "to": _label(destination), "stations": [],
        }],
        "note": "거리 기반 택시 요금·시간 추정치입니다. 실제 호출/배차가 아닙니다.",
    }
