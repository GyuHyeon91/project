from datetime import datetime

from app.clients import TMAPDrivingClient
from app.modes import estimate_taxi, estimate_walk, seoul_taxi_fare


def test_walk_estimate_nearby():
    cand = estimate_walk(
        {"lat": 37.4979, "lng": 127.0276, "label": "강남"},
        {"lat": 37.5006, "lng": 127.0365, "label": "역삼"},
    )
    assert cand is not None
    assert cand["modes"] == ["WALK"]
    assert 1 <= cand["total_time_min"] <= 20


def test_walk_skipped_when_far():
    assert estimate_walk(
        {"lat": 37.4979, "lng": 127.0276},
        {"lat": 37.5572, "lng": 126.9245},
    ) is None


def test_taxi_fare_day_and_night():
    day = seoul_taxi_fare(8.0, 20, hour=14)
    night = seoul_taxi_fare(8.0, 20, hour=23)
    assert day >= 4800
    assert night > day


def test_taxi_estimate_candidate():
    cand = estimate_taxi(
        {"lat": 37.4979, "lng": 127.0276, "label": "강남"},
        {"lat": 37.5572, "lng": 126.9245, "label": "홍대입구"},
        datetime(2026, 12, 16, 15, 0),
    )
    assert cand["modes"] == ["TAXI"]
    assert cand["fare_krw"] > 0
    assert cand["total_time_min"] > 0


def test_tmap_driving_parse():
    import json

    def transport(method, url, headers, body):
        payload = {"features": [{"properties": {
            "totalDistance": 10500, "totalTime": 1500, "taxiFare": 12400, "totalFare": 12400,
        }}]}
        return 200, json.dumps(payload).encode("utf-8")

    client = TMAPDrivingClient(app_key="k", transport=transport)
    cand = client.get_taxi_estimate(127.0276, 37.4979, 126.9245, 37.5572)
    assert cand["total_time_min"] == 25
    assert cand["fare_krw"] == 12400
    assert cand["distance_km"] == 10.5
