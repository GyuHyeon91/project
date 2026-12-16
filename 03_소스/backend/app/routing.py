"""실제 도로/보도 경로 기하(직선이 아닌 경로선) 조회.

Valhalla(OpenStreetMap 기반 라우팅)를 사용해 도보(인도·횡단보도 포함)와
자동차 경로를 조회합니다. 실패하면 직선 대체안을 명시적으로 표시합니다.
"""
from __future__ import annotations

import json
import urllib.request

from .clients import ClientError
from .graph import _haversine_km


def decode_polyline(encoded: str, precision: float = 1e6) -> list[list[float]]:
    """인코딩된 폴리라인을 [lat, lng] 목록으로 디코딩합니다."""
    points: list[list[float]] = []
    idx = 0
    lat = 0
    lng = 0
    length = len(encoded)
    while idx < length:
        for is_lng in (False, True):
            shift = 0
            result = 0
            while idx < length:
                byte = ord(encoded[idx]) - 63
                idx += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            delta = ~(result >> 1) if result & 1 else result >> 1
            if is_lng:
                lng += delta
            else:
                lat += delta
        points.append([round(lat / precision, 6), round(lng / precision, 6)])
    return points


def _default_transport(method, url, headers, body, timeout=20):
    req = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.read()


class ValhallaRouteClient:
    BASE = "https://valhalla1.openstreetmap.de/route"

    def __init__(self, transport=None):
        self.transport = transport or _default_transport

    @property
    def enabled(self) -> bool:
        return True

    def get_route(self, origin: dict, destination: dict, mode: str) -> dict:
        costing = "pedestrian" if mode == "walk" else "auto"
        payload = {
            "locations": [
                {"lat": float(origin["lat"]), "lon": float(origin["lng"])},
                {"lat": float(destination["lat"]), "lon": float(destination["lng"])},
            ],
            "costing": costing,
            "directions_options": {"units": "km"},
        }
        body = json.dumps(payload).encode("utf-8")
        try:
            status, raw = self.transport(
                "POST", self.BASE, {"Content-Type": "application/json"}, body
            )
        except Exception as exc:
            raise ClientError(f"라우팅 요청 실패: {exc}") from exc
        if status >= 400:
            raise ClientError(f"라우팅 HTTP {status}")
        data = json.loads(raw.decode("utf-8"))
        trip = data.get("trip") or {}
        if trip.get("status") not in (None, 0) and not trip.get("legs"):
            raise ClientError(f"라우팅 실패: {trip.get('status_message')}")
        geometry: list[list[float]] = []
        instructions = []
        for leg in trip.get("legs") or []:
            shape = leg.get("shape") or ""
            decoded = decode_polyline(shape, precision=1e6) if shape else []
            if geometry and decoded and geometry[-1] == decoded[0]:
                decoded = decoded[1:]
            geometry.extend(decoded)
            for man in leg.get("maneuvers") or []:
                instructions.append({
                    "instruction": man.get("instruction"),
                    "street": (man.get("street_names") or [""])[0],
                    "distance_km": round((man.get("length") or 0), 2),
                    "time_min": round((man.get("time") or 0) / 60, 1),
                })
        summary = trip.get("summary") or {}
        return {
            "mode": mode,
            "geometry": geometry,
            "distance_km": round(summary.get("length") or 0, 2),
            "duration_min": round((summary.get("time") or 0) / 60),
            "instructions": instructions,
            "source": "valhalla_osm",
            "fallback": False,
        }


def get_map_route(origin: dict, destination: dict, mode: str, client=None) -> dict:
    """도보/자동차 경로. 실패 시 직선 대체안과 fallback=True를 반환합니다."""
    client = client or ValhallaRouteClient()
    try:
        return client.get_route(origin, destination, mode)
    except Exception as exc:
        straight_km = _haversine_km(
            float(origin["lat"]), float(origin["lng"]),
            float(destination["lat"]), float(destination["lng"]),
        )
        factor = 1.25 if mode == "walk" else 1.3
        speed = 4.0 if mode == "walk" else 28.0
        distance_km = round(straight_km * factor, 2)
        return {
            "mode": mode,
            "geometry": [
                [float(origin["lat"]), float(origin["lng"])],
                [float(destination["lat"]), float(destination["lng"])],
            ],
            "distance_km": distance_km,
            "duration_min": round(distance_km / speed * 60),
            "instructions": [],
            "source": "straight_fallback",
            "fallback": True,
            "warning": f"실제 경로를 가져오지 못해 직선으로 표시했습니다. ({exc})",
        }
