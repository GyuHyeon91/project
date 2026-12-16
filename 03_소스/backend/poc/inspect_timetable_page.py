import re
import urllib.request

for url in [
    "https://www.data.go.kr/data/15098251/fileData.do",
    "https://data.go.kr/catalog/15057982/openapi.json",
]:
    print("URL", url)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        body = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
    except Exception as exc:
        print("ERR", exc)
        continue
    print("len", len(body))
    for pat in [r"apis\.data\.go\.kr[^\"' <]+", r"[^\"']*download[^\"']*", r"[A-Za-z0-9_./%-]*15098251[^\"' <]*"]:
        found = sorted(set(re.findall(pat, body)))[:10]
        print(pat, found)
