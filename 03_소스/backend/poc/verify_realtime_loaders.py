import json
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:8000"


def get(path):
    try:
        with urllib.request.urlopen(BASE + path, timeout=30) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8"))
        except Exception:
            return e.code, {}


checks = [
    ("train_positions_line2", "/api/realtime/positions?lines=2"),
    ("bus_stops_gangnam", "/api/places/bus-stops?lat=37.4979&lng=127.0276&radius=2000"),
    ("taxi_stands_gangnam", "/api/places/taxi-stands?lat=37.4979&lng=127.0276&radius=2000"),
    ("bus_positions_542", "/api/realtime/bus-positions?route=542&city_code=11"),
]
for name, path in checks:
    status, data = get(path)
    places = data.get("places") or data.get("positions") or []
    msg = data.get("message") or data.get("detail") or ""
    first = places[0] if places else None
    print(name, "status=", status, "enabled=", data.get("enabled"), "count=", len(places), "first=", first, "msg=", str(msg)[:140])
