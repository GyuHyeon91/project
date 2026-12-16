from pathlib import Path

path = Path(__file__).resolve().parents[2] / "frontend" / "src" / "App.jsx"
lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
assert 'tab === "status"' in lines[1524], lines[1524]
assert 'tab === "status"' in lines[2045], lines[2045]
assert "dashboard-grid" in "".join(lines[1524:2045])
# 1525번째 줄부터 2045번째 줄까지(잘못 삽입된 중복 구간) 삭제
del lines[1524:2045]
text = "".join(lines)
assert "dashboard-grid" not in text
path.write_text(text, encoding="utf-8")
print("removed misplaced chunk, lines now", len(lines))
