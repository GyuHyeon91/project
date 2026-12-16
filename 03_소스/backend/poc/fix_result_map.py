import re
from pathlib import Path

path = Path(__file__).resolve().parents[2] / "frontend" / "src" / "App.jsx"
text = path.read_text(encoding="utf-8")
pat = re.compile(r"\{result\.routes\?\.length > 0 \? \(\s*\{mapData && \(")
m = pat.search(text)
assert m, "ternary+mapData pattern not found"
text = text[: m.start()] + "{result.routes?.length > 0 ? (\n                  <>\n                  {mapData && (" + text[m.end():]

idx = text.index("{mapData && (", m.start())
false_idx = text.index("\n                ) : (", idx)
text = text[:false_idx] + "\n                  </>" + text[false_idx:]
path.write_text(text, encoding="utf-8")
print("fixed result map fragment")
