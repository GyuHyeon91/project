import re
import urllib.request

url = "https://www.data.go.kr/data/15179296/openapi.do"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
print("len", len(html))
urls = sorted(set(re.findall(r"apis\.data\.go\.kr/B553766/congestion[^\"' <]+", html)))
print("urls", urls[:30])
ops = sorted(set(re.findall(r"[A-Za-z]*[Cc]ongestion[A-Za-z0-9_]*", html)))
print("ops", ops[:30])
