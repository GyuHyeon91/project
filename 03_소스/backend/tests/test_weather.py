import json
from datetime import datetime

from app.weather import (
    KMAWeatherClient,
    OpenMeteoClient,
    WeatherService,
    apply_weather_penalties,
    build_weather_guidance,
    latlng_to_grid,
)


def _transport(payload):
    def transport(method, url, headers, body):
        return 200, json.dumps(payload).encode("utf-8")
    return transport


def test_grid_conversion_seoul():
    assert latlng_to_grid(37.5665, 126.9780) == (60, 127)


def test_rain_guidance_umbrella():
    alerts = build_weather_guidance(
        {"temp_c": 12, "condition": "비", "precip_prob_pct": 80, "precip_mm": 2.0, "wind_ms": 3},
        None,
    )
    assert any(a["title"] == "우산 챙기기" for a in alerts)


def test_heat_and_snow_guidance():
    heat = build_weather_guidance({"temp_c": 35, "condition": "맑음", "wind_ms": 2}, None)
    assert any("폭염" in a["title"] for a in heat)
    snow = build_weather_guidance({"temp_c": -3, "condition": "눈", "snow_cm": 2.0, "wind_ms": 2}, None)
    assert any("눈길" in a["title"] for a in snow)


def test_walk_penalty_in_rain():
    candidates = [{"total_time_min": 30, "score_min": 30, "walk_min": 10}]
    apply_weather_penalties(candidates, {"condition": "비", "precip_mm": 1.0}, None)
    assert candidates[0]["weather_penalty_min"] == 5
    assert candidates[0]["score_min"] == 35


def test_kma_parser():
    now = datetime(2026, 12, 16, 15, 30)
    items = []
    for cat, val in [("TMP", "5"), ("POP", "80"), ("PTY", "1"), ("PCP", "2.5"), ("REH", "70"), ("WSD", "3.2"), ("SKY", "4")]:
        items.append({"category": cat, "fcstValue": val, "fcstDate": "20261216", "fcstTime": "1600"})
    payload = {"response": {"header": {"resultCode": "00"}, "body": {"items": {"item": items}}}}
    client = KMAWeatherClient(service_key="k", transport=_transport(payload))
    w = client.fetch(37.5665, 126.9780, now)
    assert w["temp_c"] == 5.0
    assert w["condition"] == "비"
    assert w["precip_prob_pct"] == 80.0


def test_openmeteo_parser_and_fallback():
    payload = {
        "current": {"time": "2026-12-16T15:30", "temperature_2m": 5.3, "weather_code": 55,
                    "precipitation": 0.28, "snowfall": 0.0, "relative_humidity_2m": 93, "wind_speed_10m": 6.5},
        "hourly": {"time": ["2026-12-16T15:00"], "precipitation_probability": [100]},
    }
    now = datetime(2026, 12, 16, 15, 30)

    class FailingKMA:
        enabled = True

        def fetch(self, lat, lng, now):
            raise RuntimeError("403")

    service = WeatherService(kma_client=FailingKMA(), openmeteo_client=OpenMeteoClient(transport=_transport(payload)))
    w = service.fetch_point(37.4979, 127.0276, now)
    assert w["source"] == "open_meteo"
    assert w["precip_prob_pct"] == 100.0
    assert "fallback_from" in w
