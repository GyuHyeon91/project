import re
import urllib.request

for ds in ["15098533", "15098529"]:
    url = f"https://www.data.go.kr/data/{ds}/openapi.do"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
    print("DATASET", ds, "len", len(html))
    for pat in [
        r"BusLcInfoInqireService/([A-Za-z]+)",
        r"BusRouteInfoInqireService/([A-Za-z]+)",
        r'"gwSvcNm":"([^"]+)"',
        r'"operationId":"([^"]+)"',
        r'"/(get[A-Za-z]+)"\s*:\s*\{',
    ]:
        print(pat, sorted(set(re.findall(pat, html)))[:20])
