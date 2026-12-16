import re
import urllib.request

url = "https://data.seoul.go.kr/dataList/OA-12034/S/1/datasetView.do"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
idx = html.find('name="frmFile"')
print(html[idx - 200: idx + 1800] if idx >= 0 else "frmFile not found")
