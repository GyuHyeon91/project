import re
import urllib.request

for dataset in ["15098533", "15098529"]:
    url = f"https://www.data.go.kr/data/{dataset}/openapi.do"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
    ops = sorted(set(re.findall(r'"paths":\{', html)))
    names = sorted(set(re.findall(r'"(/[A-Za-z]+)"\s*:\s*\{\s*"(?:get|post)"', html)))
    gw = sorted(set(re.findall(r'"gwSvcNm"\s*:\s*"([^"]+)"', html)))
    print(dataset, "paths", names, "gwSvcNm", gw)
