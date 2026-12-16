import re
import urllib.request

url = "https://www.data.go.kr/data/15144070/openapi.do"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
idx = html.find("getNtceList")
snippet = html[idx: idx + 12000] if idx >= 0 else ""
for pat in [r'"([A-Za-z][A-Za-z0-9_]*)"\s*:\s*\{', r'"(ln[A-Za-z]+|stn[A-Za-z]+|line[A-Za-z]+)"']:
    print(pat, sorted(set(re.findall(pat, snippet)))[:60])
# 스웨거 구간에서 description이 한글 필드 설명인 키들을 순서대로 출력
props = re.findall(r'"([A-Za-z][A-Za-z0-9_]*)"\s*:\s*\{\s*"type"', snippet)
print("props order", props[:60])
