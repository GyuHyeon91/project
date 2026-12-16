import json
import urllib.parse
import urllib.request

BASE = "http://127.0.0.1:8000"


def get(path):
    with urllib.request.urlopen(BASE + path, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def post(path, payload):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        BASE + path, data=data, headers={"Content-Type": "application/json"}, method="POST"
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


health = get("/api/health")
print("health_source=", health.get("graph_source"), "stations=", health.get("graph_stations"))

places = get("/api/places/search?query=" + urllib.parse.quote("강남역"))
print("places_enabled=", places.get("enabled"), "count=", len(places.get("places") or []))
first = (places.get("places") or [{}])[0]
print("first_place=", first.get("label"), first.get("lat"), first.get("lng"))

origin = first
dest_places = get("/api/places/search?query=" + urllib.parse.quote("홍대입구역"))
dest = (dest_places.get("places") or [{}])[0]
print("dest_place=", dest.get("label"), dest.get("lat"), dest.get("lng"))

result = post("/api/routes/recommend", {
    "engine": "graph",
    "origin_station": "강남",
    "destination_station": "홍대입구",
    "origin": {"lat": origin.get("lat"), "lng": origin.get("lng"), "label": origin.get("label")},
    "destination": {"lat": dest.get("lat"), "lng": dest.get("lng"), "label": dest.get("label")},
    "include_walk_taxi": True,
})
print("routes=", len(result.get("routes") or []))
for r in result.get("routes") or []:
    print(r.get("source"), r.get("modes"), r.get("total_time_min"), r.get("fare_krw"))
print("warnings=", result.get("warnings"))
