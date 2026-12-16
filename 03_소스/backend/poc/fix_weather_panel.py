from pathlib import Path

path = Path(__file__).resolve().parents[2] / "frontend" / "src" / "App.jsx"
text = path.read_text(encoding="utf-8")

old_open = "{result.routes?.length > 0 ? ("
assert text.count(old_open) == 1, text.count(old_open)
text = text.replace(old_open, "<>", 1)

old_cards = '<div className="route-cards">'
assert text.count(old_cards) == 1, text.count(old_cards)
text = text.replace(old_cards, '{result.routes?.length > 0 ? (\n                  <div className="route-cards">', 1)

old_end = "{result.recommendation && ("
assert text.count(old_end) == 1, text.count(old_end)
text = text.replace(old_end, "</>\n\n                {result.recommendation && (", 1)

path.write_text(text, encoding="utf-8")
print("patched")
