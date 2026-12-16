import json
import urllib.parse
import urllib.request
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import config

key = config.get("ODSAY_API_KEY")
params = {"SX": 126.9027, "SY": 37.5349, "EX": 126.9145, "EY": 37.5499, "apiKey": key}
url = "https://api.odsay.com/v1/api/searchPubTransPathT?" + urllib.parse.urlencode(params)
for label, headers in [
    ("no_referer", {}),
    ("with_referer", {"Referer": "http://127.0.0.1:8000/"}),
]:
    req = urllib.request.Request(url, headers=headers)
    try:
        resp = urllib.request.urlopen(req, timeout=15)
        data = json.loads(resp.read().decode("utf-8"))
        err = data.get("error")
        paths = ((data.get("result") or {}).get("path") or [])
        print(label, "status", resp.status, "error", err, "paths", len(paths))
    except Exception as exc:
        print(label, "EXCEPTION", exc)
