import json
import urllib.parse
import urllib.request

BASE = "http://127.0.0.1:8000"


def get(path):
    try:
        with urllib.request.urlopen(BASE + path, timeout=30) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8"))


def post(path, payload):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8"))


print("health", get("/api/health")[1]["graph_source"])
s, inc = get("/api/incidents")
print("incidents_status", s, "count", len(inc.get("incidents") or []), "sources", inc.get("sources"))
s, cong = get("/api/congestion/history?station=" + urllib.parse.quote("강남") + "&day=weekday&time=08:15")
print("congestion_history", s, cong.get("available"), (cong.get("message") or "")[:80])
s, bus = get("/api/realtime/bus-positions?route=542&city_code=11")
print("bus_positions_status", s, "enabled", bus.get("enabled"), "count", len(bus.get("positions") or []), "detail", str(bus.get("detail") or bus.get("message") or "")[:120])

s, rec = post("/api/routes/recommend", {
    "engine": "auto",
    "origin": {"lat": 37.49808633653005, "lng": 127.02800140627488, "label": "강남역"},
    "destination": {"lat": 37.5568707448873, "lng": 126.923778562273, "label": "홍대입구역"},
    "origin_station": "강남",
    "destination_station": "홍대입구",
    "include_walk_taxi": True,
    "include_weather": True,
})
print("recommend_status", s, "routes", len(rec.get("routes") or []))
for r in rec.get("routes") or []:
    print(" route", r.get("source"), r.get("modes"), r.get("total_time_min"), r.get("fare_krw"), "segs", [(seg.get("mode"), seg.get("time_min")) for seg in (r.get("segments") or [])][:4])
print("warnings_count", len(rec.get("warnings") or []))
for w in rec.get("warnings") or []:
    print(" WARN", w[:160])
