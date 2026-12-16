import re
import urllib.request

url = "https://www.data.go.kr/data/15144070/openapi.do"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
print("len", len(html))
for pat in [
    r'"gwSvcNm"\s*:\s*"([^"]+)"',
    r'"operationId"\s*:\s*"([^"]+)"',
    r'"oprtinUrl"\s*:\s*"([^"]+)"',
    r'"/([A-Za-z]+)"\s*:\s*\{\s*"get"',
]:
    print(pat, sorted(set(re.findall(pat, html)))[:20])
# 응답 필드 후보: noft/xcse 관련 키
keys = sorted(set(re.findall(r'"(noft[A-Za-z]+|xcse[A-Za-z]+|nonstop[A-Za-z]+|upbdnb[A-Za-z]+)"', html)))
print("field keys", keys[:40])
