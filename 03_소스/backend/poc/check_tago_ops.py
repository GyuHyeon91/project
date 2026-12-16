import json
import urllib.parse
import urllib.request
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import config

key = config.get("DATA_GO_KR_SERVICE_KEY")
tests = [
    ("route_list", "https://apis.data.go.kr/1613000/BusRouteInfoInqireService/getRouteInfoList"),
    ("bus_pos", "https://apis.data.go.kr/1613000/BusLcInfoInqireService/getRouteAcctoBusLcList"),
    ("bus_pos_old", "https://apis.data.go.kr/1613000/BusLcInfoInqireService/getBusRoutePosInfo"),
]
for label, base in tests:
    params = {"serviceKey": key, "_type": "json", "pageNo": 1, "numOfRows": 5, "cityCode": "11", "routeNo": "542", "routeId": "100100001"}
    url = base + "?" + urllib.parse.urlencode(params)
    try:
        resp = urllib.request.urlopen(urllib.request.Request(url), timeout=15)
        body = resp.read().decode("utf-8", errors="ignore")
        print(label, "HTTP", resp.status, body[:300])
    except urllib.error.HTTPError as e:
        print(label, "HTTP", e.code, e.read().decode("utf-8", errors="ignore")[:300])
    except Exception as e:
        print(label, "ERR", e)
