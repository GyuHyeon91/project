import re
import urllib.request

url = "https://data.seoul.go.kr/dataList/OA-12034/S/1/datasetView.do"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
print("len", len(html))
for m in re.finditer(r"downloadFile", html):
    s = html[max(0, m.start() - 200): m.start() + 400]
    if "function" in s or "location" in s or "href" in s:
        print(repr(s))
        print("---")
    if m.start() > 20000:
        break
urls = sorted(set(re.findall(r"[\"']([^\"']*download[^\"']*)[\"']", html)))
for u in urls[:30]:
    print(u)
