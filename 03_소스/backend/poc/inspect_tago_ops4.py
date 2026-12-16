import re
import urllib.request

for ds in ["15098529", "15098533"]:
    url = f"https://www.data.go.kr/data/{ds}/openapi.do"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
    print("DATASET", ds)
    for pat in [r"['\"](/get[A-Za-z]+)['\"]", r"oprtinUrl[^\n]{0,120}", r"gwSvcNm[^\n]{0,80}"]:
        print(pat, sorted(set(re.findall(pat, html)))[:20])
    idx = html.find('"paths"')
    print("paths idx", idx)
    if idx >= 0:
        print(repr(html[idx: idx + 600]))
