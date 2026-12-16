from pathlib import Path

path = Path(__file__).resolve().parents[2] / "frontend" / "src" / "App.jsx"
text = path.read_text(encoding="utf-8")
assert "dashboard-grid" not in text

title_idx = text.index("<h2>통합 검색")
section_idx = text.rindex('<section className="card">', 0, title_idx)
text = text[:section_idx] + '<div className="dashboard-grid"><div className="dash-side">\n' + text[section_idx:]

results_idx = text.index("{result && (", section_idx)
text = text[:results_idx] + '</div><div className="dash-main">\n' + text[results_idx:]

fragment_idx = text.index("</>", results_idx)
text = text[:fragment_idx] + "</div></div>\n          " + text[fragment_idx:]

assert text.count("dashboard-grid") == 1
assert text.count("dash-side") == 1
assert text.count("dash-main") == 1
path.write_text(text, encoding="utf-8")
print("dashboard wrapped")
