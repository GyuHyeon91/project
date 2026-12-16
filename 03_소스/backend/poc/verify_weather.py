import json
import urllib.request

BASE = "http://127.0.0.1:8000"


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def post(path, payload):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


w = get("/api/weather?lat=37.4979&lng=127.0276")
print("weather_source=", (w.get("weather") or {}).get("source"))
print("weather_condition=", (w.get("weather") or {}).get("condition"))
print("weather_temp=", (w.get("weather") or {}).get("temp_c"))
print("alerts=", [a.get("title") for a in w.get("alerts") or []])

result = post("/api/routes/recommend", {
    "engine": "graph",
    "origin_station": "강남",
    "destination_station": "홍대입구",
    "include_weather": True,
    "include_walk_taxi": False,
})
weather = result.get("weather") or {}
print("recommend_weather_source=", (weather.get("origin") or {}).get("source"))
print("recommend_alerts=", [a.get("title") for a in weather.get("alerts") or []])
print("routes=", len(result.get("routes") or []))
print("caveats=", (result.get("recommendation") or {}).get("caveats"))
