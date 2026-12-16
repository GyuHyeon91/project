import re
import urllib.request

url = "https://www.data.go.kr/data/15179296/openapi.do"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
for keyword in ["congestion", "B553766", "제공URL", "오퍼레이션", "apiUrl", "serviceUrl", "openApiInfo"]:
    idxs = [m.start() for m in re.finditer(keyword, html)]
    print(keyword, "count", len(idxs))
    for i in idxs[:3]:
        print(repr(html[max(0, i - 120): i + 220]))
    print("---")
