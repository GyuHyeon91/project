"""실시간 날씨 연동과 날씨별 안내 규칙.

데이터 출처:
- 기상청 단기예보 조회서비스 (공공데이터포털, 서비스 키 필요)
- Open-Meteo (키 불필요, 기상청 호출 실패 시 대체)

날씨 안내는 코드 규칙으로 결정합니다. LLM이 날씨를 지어내지 않습니다.
"""
from __future__ import annotations

import json
import math
import urllib.parse
import urllib.request
from datetime import datetime, timedelta

from . import config
from .clients import ClientError


def _default_transport(method, url, headers, body, timeout=15):
    req = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.read()


def latlng_to_grid(lat: float, lng: float) -> tuple[int, int]:
    """위/경도 -> 기상청 5km 격자(nx, ny)."""
    RE = 6371.00877
    GRID = 5.0
    SLAT1 = 30.0
    SLAT2 = 60.0
    OLON = 126.0
    OLAT = 38.0
    X0 = 43
    Y0 = 136
    deg = math.pi / 180.0
    re = RE / GRID
    slat1 = SLAT1 * deg
    slat2 = SLAT2 * deg
    olon = OLON * deg
    olat = OLAT * deg
    sn = math.log(math.cos(slat1) / math.cos(slat2)) / math.log(
        math.tan(math.pi / 4 + slat2 / 2) / math.tan(math.pi / 4 + slat1 / 2)
    )
    sf = math.pow(math.tan(math.pi / 4 + slat1 / 2), sn) * math.cos(slat1) / sn
    ro = re * sf / math.pow(math.tan(math.pi / 4 + olat / 2), sn)
    ra = re * sf / math.pow(math.tan(math.pi / 4 + (lat * deg) / 2), sn)
    theta = sn * (lng * deg - olon)
    x = X0 + ra * math.sin(theta)
    y = Y0 + ro - ra * math.cos(theta)
    return int(x + 0.5), int(y + 0.5)


def _latest_base(now: datetime) -> tuple[str, str]:
    """단기예보 발표 시각(02,05,...,23시) 중 조회 가능한 최신 값을 반환합니다."""
    times = ["0200", "0500", "0800", "1100", "1400", "1700", "2000", "2300"]
    current = now.hour * 100 + now.minute
    available = now - timedelta(minutes=10)
    current_avail = available.hour * 100 + available.minute
    chosen = None
    for t in times:
        if int(t) <= current_avail:
            chosen = t
    if chosen is None:
        yesterday = now - timedelta(days=1)
        return yesterday.strftime("%Y%m%d"), "2300"
    return now.strftime("%Y%m%d"), chosen


def _to_float(value) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


PTY_LABELS = {0: "없음", 1: "비", 2: "비/눈", 3: "눈", 4: "소나기"}


def _condition_from_pty_sky(pty, sky):
    if pty == 1:
        return "비"
    if pty == 2:
        return "비/눈"
    if pty == 3:
        return "눈"
    if pty == 4:
        return "소나기"
    if str(sky) == "3":
        return "구름많음"
    if str(sky) == "4":
        return "흐림"
    return "맑음"


class KMAWeatherClient:
    """기상청 단기예보 조회서비스."""

    BASE = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst"

    def __init__(self, service_key: str = "", transport=None):
        self.service_key = service_key or config.get("DATA_GO_KR_SERVICE_KEY")
        self.transport = transport or _default_transport

    @property
    def enabled(self) -> bool:
        return bool(self.service_key)

    def fetch(self, lat: float, lng: float, now: datetime) -> dict:
        if not self.enabled:
            raise ClientError("기상청 서비스 키가 없습니다.")
        nx, ny = latlng_to_grid(lat, lng)
        base_date, base_time = _latest_base(now)
        params = {
            "serviceKey": self.service_key,
            "pageNo": 1,
            "numOfRows": 60,
            "dataType": "JSON",
            "base_date": base_date,
            "base_time": base_time,
            "nx": nx,
            "ny": ny,
        }
        url = self.BASE + "?" + urllib.parse.urlencode(params)
        try:
            status, raw = self.transport("GET", url, {}, None)
        except Exception as exc:
            raise ClientError(f"기상청 요청 실패: {exc}") from exc
        if status >= 400:
            raise ClientError(f"기상청 HTTP {status}")
        data = json.loads(raw.decode("utf-8"))
        response = data.get("response") or {}
        header = response.get("header") or {}
        if str(header.get("resultCode")) != "00":
            raise ClientError(f"기상청 오류 {header.get('resultCode')}: {header.get('resultMsg')}")
        items = ((response.get("body") or {}).get("items") or {}).get("item") or []
        if not items:
            raise ClientError("기상청 응답에 예보 항목이 없습니다.")
        now_key = now.strftime("%Y%m%d%H")
        future = [i for i in items if f"{i.get('fcstDate')}{i.get('fcstTime')}"[:10] >= now_key]
        chosen_time = None
        slot = {}
        pool = future or items
        pool.sort(key=lambda i: f"{i.get('fcstDate')}{i.get('fcstTime')}")
        if pool:
            chosen_time = f"{pool[0].get('fcstDate')} {pool[0].get('fcstTime')}"
            for item in pool:
                if f"{item.get('fcstDate')} {item.get('fcstTime')}" == chosen_time:
                    slot[item.get("category")] = item.get("fcstValue")
        pty = _to_float(slot.get("PTY"))
        return {
            "source": "kma_vilage_fcst",
            "fetched_at": now.isoformat(),
            "forecast_time": chosen_time,
            "temp_c": _to_float(slot.get("TMP")),
            "condition": ("비/눈/소나기" if pty in (1, 2, 4) and pty == 2 else
                          "비" if pty == 1 else "눈" if pty == 3 else "소나기" if pty == 4 else
                          "구름많음" if str(slot.get("SKY")) == "3" else "흐림" if str(slot.get("SKY")) == "4" else "맑음"),
            "precip_prob_pct": _to_float(slot.get("POP")),
            "precip_mm": _to_float(slot.get("PCP")),
            "snow_cm": _to_float(slot.get("SNO")),
            "humidity_pct": _to_float(slot.get("REH")),
            "wind_ms": _to_float(slot.get("WSD")),
        }


    def fetch_forecast(self, lat: float, lng: float, now: datetime, hours: int = 12) -> list[dict]:
        import urllib.parse as _up

        nx, ny = latlng_to_grid(lat, lng)
        base_date, base_time = _latest_base(now)
        params = {
            "serviceKey": self.service_key,
            "pageNo": 1,
            "numOfRows": 300,
            "dataType": "JSON",
            "base_date": base_date,
            "base_time": base_time,
            "nx": nx,
            "ny": ny,
        }
        url = self.BASE + "?" + _up.urlencode(params)
        try:
            status, raw = self.transport("GET", url, {}, None)
        except Exception as exc:
            raise ClientError(f"기상청 요청 실패: {exc}") from exc
        if status >= 400:
            raise ClientError(f"기상청 HTTP {status}")
        data = json.loads(raw.decode("utf-8"))
        response = data.get("response") or {}
        header = response.get("header") or {}
        if str(header.get("resultCode")) != "00":
            raise ClientError(f"기상청 오류 {header.get('resultCode')}: {header.get('resultMsg')}")
        items = ((response.get("body") or {}).get("items") or {}).get("item") or []
        now_key = now.strftime("%Y%m%d%H")
        slots: dict[str, dict] = {}
        for item in items:
            key = f"{item.get('fcstDate')}{item.get('fcstTime')}"
            if key[:10] < now_key:
                continue
            slots.setdefault(key, {})[item.get("category")] = item.get("fcstValue")
        result = []
        for key in sorted(slots)[:hours]:
            slot = slots[key]
            result.append({
                "time": f"{key[:4]}-{key[4:6]}-{key[6:8]}T{key[8:10]}:00",
                "temp_c": _to_float(slot.get("TMP")),
                "condition": _condition_from_pty_sky(_to_float(slot.get("PTY")), slot.get("SKY")),
                "precip_prob_pct": _to_float(slot.get("POP")),
                "precip_mm": _to_float(slot.get("PCP")),
                "snow_cm": _to_float(slot.get("SNO")),
                "humidity_pct": _to_float(slot.get("REH")),
                "wind_ms": _to_float(slot.get("WSD")),
            })
        return result




WMO_LABELS = {
    0: "맑음", 1: "대체로 맑음", 2: "부분적 흐림", 3: "흐림",
    45: "안개", 48: "성에 안개",
    51: "이슬비", 53: "이슬비", 55: "이슬비",
    56: "동결 이슬비", 57: "동결 이슬비",
    61: "비", 63: "비", 65: "비", 66: "동결비", 67: "동결비",
    71: "눈", 73: "눈", 75: "눈", 77: "눈 알갱이",
    80: "소나기", 81: "소나기", 82: "소나기",
    85: "눈 소나기", 86: "눈 소나기",
    95: "뇌우", 96: "뇌우와 우박", 99: "뇌우와 우박",
}


class OpenMeteoClient:
    """Open-Meteo 현재 날씨 (키 불필요)."""

    BASE = "https://api.open-meteo.com/v1/forecast"

    def __init__(self, transport=None):
        self.transport = transport or _default_transport

    @property
    def enabled(self) -> bool:
        return True

    def fetch(self, lat: float, lng: float, now: datetime) -> dict:
        params = {
            "latitude": lat,
            "longitude": lng,
            "current": "temperature_2m,relative_humidity_2m,weather_code,precipitation,rain,snowfall,wind_speed_10m",
            "hourly": "precipitation_probability",
            "forecast_days": 1,
            "timezone": "Asia/Seoul",
        }
        url = self.BASE + "?" + urllib.parse.urlencode(params)
        try:
            status, raw = self.transport("GET", url, {}, None)
        except Exception as exc:
            raise ClientError(f"Open-Meteo 요청 실패: {exc}") from exc
        if status >= 400:
            raise ClientError(f"Open-Meteo HTTP {status}")
        data = json.loads(raw.decode("utf-8"))
        current = data.get("current") or {}
        code = current.get("weather_code")
        precip_prob = None
        hourly = data.get("hourly") or {}
        times = hourly.get("time") or []
        probs = hourly.get("precipitation_probability") or []
        for t, p in zip(times, probs):
            if str(t)[:13] == now.strftime("%Y-%m-%dT%H"):
                precip_prob = _to_float(p)
                break
        return {
            "source": "open_meteo",
            "fetched_at": now.isoformat(),
            "forecast_time": current.get("time"),
            "temp_c": _to_float(current.get("temperature_2m")),
            "condition": WMO_LABELS.get(code, f"날씨 코드 {code}"),
            "weather_code": code,
            "precip_prob_pct": precip_prob,
            "precip_mm": _to_float(current.get("precipitation")),
            "snow_cm": _to_float(current.get("snowfall")),
            "humidity_pct": _to_float(current.get("relative_humidity_2m")),
            "wind_ms": _to_float(current.get("wind_speed_10m")),
        }


    def fetch_forecast(self, lat: float, lng: float, now: datetime, hours: int = 12) -> list[dict]:
        import urllib.parse as _up

        params = {
            "latitude": lat,
            "longitude": lng,
            "hourly": "temperature_2m,weather_code,precipitation_probability,precipitation,snowfall,relative_humidity_2m,wind_speed_10m",
            "forecast_days": 2,
            "timezone": "Asia/Seoul",
        }
        url = self.BASE + "?" + _up.urlencode(params)
        try:
            status, raw = self.transport("GET", url, {}, None)
        except Exception as exc:
            raise ClientError(f"Open-Meteo 요청 실패: {exc}") from exc
        if status >= 400:
            raise ClientError(f"Open-Meteo HTTP {status}")
        data = json.loads(raw.decode("utf-8"))
        hourly = data.get("hourly") or {}
        times = hourly.get("time") or []
        now_key = now.strftime("%Y-%m-%dT%H")
        result = []
        for i, t in enumerate(times):
            if str(t)[:13] < now_key:
                continue
            code = (hourly.get("weather_code") or [None] * len(times))[i]
            result.append({
                "time": t,
                "temp_c": _to_float((hourly.get("temperature_2m") or [None] * len(times))[i]),
                "condition": WMO_LABELS.get(code, f"날씨 코드 {code}"),
                "weather_code": code,
                "precip_prob_pct": _to_float((hourly.get("precipitation_probability") or [None] * len(times))[i]),
                "precip_mm": _to_float((hourly.get("precipitation") or [None] * len(times))[i]),
                "snow_cm": _to_float((hourly.get("snowfall") or [None] * len(times))[i]),
                "humidity_pct": _to_float((hourly.get("relative_humidity_2m") or [None] * len(times))[i]),
                "wind_ms": _to_float((hourly.get("wind_speed_10m") or [None] * len(times))[i]),
            })
            if len(result) >= hours:
                break
        return result


class WeatherService:
    """기상청 우선, 실패하면 Open-Meteo로 대체합니다."""

    def __init__(self, kma_client=None, openmeteo_client=None):
        self.kma = kma_client or KMAWeatherClient()
        self.openmeteo = openmeteo_client or OpenMeteoClient()

    def fetch_point(self, lat: float, lng: float, now: datetime) -> dict:
        errors = []
        if self.kma.enabled:
            try:
                return self.kma.fetch(lat, lng, now)
            except Exception as exc:  # 키 미등록 등 모든 실패를 대체 경로로 넘깁니다
                errors.append(f"기상청 실패: {exc}")
        result = self.openmeteo.fetch(lat, lng, now)
        if errors:
            result["fallback_from"] = errors[0]
        return result

    def fetch_forecast_point(self, lat: float, lng: float, now: datetime, hours: int = 12) -> dict:
        """시간별 날씨 예측. 기상청 우선, 실패하면 Open-Meteo로 대체합니다."""
        errors = []
        if self.kma.enabled:
            try:
                forecast = self.kma.fetch_forecast(lat, lng, now, hours)
                if forecast:
                    return {"source": "kma_vilage_fcst", "forecast": forecast}
            except Exception as exc:
                errors.append(str(exc))
        forecast = self.openmeteo.fetch_forecast(lat, lng, now, hours)
        return {"source": "open_meteo", "forecast": forecast, **({"fallback_from": errors[0]} if errors else {})}


def _is_rain(w: dict) -> bool:
    return bool(
        (w.get("precip_prob_pct") or 0) >= 50
        or (w.get("precip_mm") or 0) > 0
        or w.get("condition") in ("비", "비/눈", "소나기", "이슬비", "동결 이슬비", "동결비")
    )


def _is_snow(w: dict) -> bool:
    return bool(
        (w.get("snow_cm") or 0) > 0
        or w.get("condition") in ("눈", "눈 알갱이", "눈 소나기")
    )


def build_weather_guidance(origin_w: dict | None, dest_w: dict | None) -> list[dict]:
    """날씨 변수에 따른 안내 규칙. 모든 안내는 이 규칙에서만 생성됩니다."""
    points = [w for w in (origin_w, dest_w) if w]
    if not points:
        return []
    alerts: list[dict] = []

    def add(level, title, message):
        item = {"level": level, "title": title, "message": message}
        if item not in alerts:
            alerts.append(item)

    rainy = [w for w in points if _is_rain(w)]
    snowy = [w for w in points if _is_snow(w)]
    temps = [w["temp_c"] for w in points if w.get("temp_c") is not None]
    winds = [w["wind_ms"] for w in points if w.get("wind_ms") is not None]
    conditions = {w.get("condition") for w in points}

    if snowy:
        add("high", "눈길 주의", "눈이 예보되어 있습니다. 미끄럼에 주의하고 평소보다 여유 시간을 더 두세요. 버스 지연 가능성이 있습니다.")
    elif rainy:
        add("warning", "우산 챙기기", "비 예보가 있습니다. 우산이나 우비를 챙기고, 도보 구간이 긴 대안은 피하는 것이 좋습니다.")
    if "뇌우" in str(conditions) or any("뇌우" in str(c) for c in conditions if c):
        add("high", "낙뢰 주의", "뇌우가 예보되어 있습니다. 실외에서 오래 대기하지 마세요.")
    if "안개" in str(conditions) or any("안개" in str(c) for c in conditions if c):
        add("warning", "안개 주의", "안개로 가시성이 낮습니다. 버스 지연 가능성이 있으니 여유 시간을 두세요.")
    if temps and max(temps) >= 33:
        add("warning", "폭염 주의", "기온이 높습니다. 물을 챙기고 장시간 도보나 야외 대기는 피하세요. 실내 이동수단을 우선하세요.")
    if temps and min(temps) <= -10:
        add("warning", "한파 주의", "기온이 매우 낮습니다. 방한을 철저히 하고 승강장 대기 시간을 줄이세요.")
    if winds and max(winds) >= 10:
        add("info", "강풍 주의", "바람이 강합니다. 우산이 뒤집힐 수 있으니 주의하세요.")
    if not alerts and temps:
        add("info", "이동하기 좋은 날씨", "현재 날씨 조건은 이동에 큰 지장이 없어 보입니다.")
    return alerts


def apply_weather_penalties(candidates: list[dict], origin_w: dict | None, dest_w: dict | None) -> list[dict]:
    """비/눈일 때 도보 노출 시간이 긴 후보에 점수 패널티를 붙입니다."""
    points = [w for w in (origin_w, dest_w) if w]
    rainy = any(_is_rain(w) for w in points)
    snowy = any(_is_snow(w) for w in points)
    if not rainy and not snowy:
        return candidates
    for cand in candidates:
        walk = cand.get("walk_min") or 0
        if walk <= 0:
            continue
        factor = 0.8 if snowy else 0.5
        penalty = round(walk * factor)
        if penalty > 0:
            cand["weather_penalty_min"] = penalty
            cand["score_min"] = (cand.get("score_min") or cand.get("total_time_min") or 0) + penalty
    return candidates
