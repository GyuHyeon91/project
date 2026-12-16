import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import config

out = Path(__file__).resolve().parents[3] / "05_문서" / "STEP4_PoC_기술검증" / "seoul_key_check.txt"
key = config.get("SEOUL_SUBWAY_API_KEY")
station = "강남"
results = {}
for service in ["realtimeStationArrival", "realtimePosition"]:
    line_or_station = station if service == "realtimeStationArrival" else "2호선"
    url = (
        "http://swopenAPI.seoul.go.kr/api/subway/"
        f"{key}/json/{service}/0/5/{urllib.parse.quote(line_or_station)}"
    )
    try:
        resp = urllib.request.urlopen(urllib.request.Request(url), timeout=15)
        body = resp.read().decode("utf-8", errors="ignore")
        data = json.loads(body)
        payload = data.get(service) or {}
        results[service] = {
            "http_status": resp.status,
            "top_keys": list(data.keys()),
            "code": data.get("code") or payload.get("code"),
            "message": data.get("message") or payload.get("message"),
            "rows": len(payload.get("row") or []),
        }
    except Exception as exc:
        results[service] = {"error": str(exc)}

out.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
print("written", out)
