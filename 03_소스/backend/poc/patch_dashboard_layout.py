from pathlib import Path

path = Path(__file__).resolve().parents[2] / "frontend" / "src" / "App.jsx"
text = path.read_text(encoding="utf-8")

search_start = text.index('{tab === "search" && (')
incident_start = text.index('<section className="card incident-panel">', search_start)
integrated_start = text.index('<h2>통합 검색', incident_start)
integrated_section_start = text.rindex('<section className="card">', integrated_start)
results_start = text.index("{result && (", integrated_start)
fragment_end_marker = "          </>\n        )}"
fragment_end = text.index(fragment_end_marker, results_start)

hero_segment = text[search_start:incident_start]
incident_segment = text[incident_start:integrated_section_start]
side_segment = text[integrated_section_start:results_start]
main_segment = text[results_start:fragment_end]

reassembled = (
    hero_segment
    + incident_segment
    + '<div className="dashboard-grid">\n              <div className="dash-side">\n'
    + side_segment
    + "              </div>\n"
    + '              <div className="dash-main">\n'
    + main_segment
    + "              </div>\n            </div>\n"
)

new_text = text[:search_start] + reassembled + text[fragment_end:]
path.write_text(new_text, encoding="utf-8")
print("patched dashboard layout")
