from pathlib import Path

path = Path(__file__).resolve().parents[2] / "frontend" / "src" / "App.jsx"
lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
idx = next(i for i, l in enumerate(lines) if l.strip() == "</div></div>")
del lines[idx]
insert_at = None
for i in range(idx, len(lines) - 1):
    if lines[i].strip() == "</section>" and lines[i + 1].strip() == ")}":
        insert_at = i + 2
        break
assert insert_at is not None
lines.insert(insert_at, "            </div></div>\n")
path.write_text("".join(lines), encoding="utf-8")
print("moved dashboard closing to line", insert_at + 1)
