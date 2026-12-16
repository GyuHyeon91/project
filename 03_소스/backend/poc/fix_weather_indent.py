from pathlib import Path

path = Path(__file__).resolve().parents[1] / "app" / "weather.py"
lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
start = next(i for i, l in enumerate(lines) if l.startswith("    def fetch_forecast"))
end = next(i for i, l in enumerate(lines) if l.startswith("class OpenMeteoClient"))
block = lines[start:end]
del lines[start:end]
wmo = next(i for i, l in enumerate(lines) if l.startswith("WMO_LABELS"))
lines[wmo:wmo] = block + ["\n\n"]
path.write_text("".join(lines), encoding="utf-8")
print("moved block lines", start + 1, "-", end)
