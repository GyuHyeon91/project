import re
import urllib.request

url = "https://www.data.go.kr/data/15098251/fileData.do"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
html = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="ignore")
for m in re.finditer(r"download", html):
    s = html[max(0, m.start() - 200): m.start() + 300]
    if "href" in s or "uddi" in s or "fn_" in s:
        print(repr(s))
        print("---")
print("hrefs:")
for href in sorted(set(re.findall(r'href="([^"]+)"', html))):
    if "download" in href or "file" in href.lower() or "uddi" in href:
        print(href)
