import re
import urllib.request

for ds in ["15098533", "15098529"]:
    url = f"https://www.data.go.kr/data/{ds}/openapi.do"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
    names = sorted(set(re.findall(r"get[A-Z][A-Za-z]+", html)))
    print(ds, names)
