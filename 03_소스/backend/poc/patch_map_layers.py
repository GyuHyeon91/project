from pathlib import Path

path = Path(__file__).resolve().parents[2] / "frontend" / "src" / "App.jsx"
text = path.read_text(encoding="utf-8")
start = text.index("  async function loadMapWeatherCongestion() {")
end = text.index("  async function loadTimetable", start)
old_block = text[start:end]
assert "congestion/history/map" in old_block

new_block = '''  async function loadMapWeatherCongestion() {
    const when = mapWhen ? new Date(mapWhen) : new Date();
    const day = when.getDay() === 0 ? "sunday_holiday" : when.getDay() === 6 ? "saturday" : "weekday";
    const time = `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}`;
    const points = [];
    if (originLat && originLng) points.push({ lat: Number(originLat), lng: Number(originLng), label: originQuery || "출발지" });
    if (destLat && destLng) points.push({ lat: Number(destLat), lng: Number(destLng), label: destQuery || "도착지" });
    const sel = stationDetails[selectedStation];
    if (sel) points.push({ lat: sel.lat, lng: sel.lng, label: selectedStation });
    if (!points.length) points.push({ lat: 37.4979, lng: 127.0276, label: "강남" });

    const weatherPoints = [];
    if (layerRtWeather) {
      for (const p of points) {
        try {
          const data = await loadJson(`/api/weather?lat=${p.lat}&lng=${p.lng}`);
          weatherPoints.push({ ...p, weather: data.weather });
        } catch {}
      }
    }
    setMapWeatherPoints(weatherPoints);

    let fcCount = 0;
    if (layerFcWeather) {
      try {
        const fc = await loadJson(`/api/weather/forecast?lat=${points[0].lat}&lng=${points[0].lng}&hours=12`);
        setWeatherForecast(fc.forecast || []);
        fcCount = fc.forecast?.length || 0;
      } catch {
        setWeatherForecast([]);
      }
    } else {
      setWeatherForecast([]);
    }

    let congCount = 0;
    let congMsg = "";
    if (layerFcCong) {
      try {
        const cong = await loadJson(`/api/congestion/history/map?day=${day}&time=${encodeURIComponent(time)}`);
        if (cong.available) {
          setMapCongPoints(cong.stations || []);
          congCount = cong.stations?.length || 0;
        } else {
          setMapCongPoints([]);
          congMsg = cong.message || "혼잡도 이력 데이터가 없습니다.";
        }
      } catch (e) {
        setMapCongPoints([]);
        congMsg = e.message;
      }
      const forecastStation = selectedStation || originStation;
      if (forecastStation) {
        try {
          const fc = await loadJson(`/api/congestion/history/forecast?station=${encodeURIComponent(forecastStation)}&day=${day}&time=${encodeURIComponent(time)}&slots=6`);
          setCongForecast(fc);
        } catch {
          setCongForecast(null);
        }
      }
    } else {
      setMapCongPoints([]);
      setCongForecast(null);
    }

    let rtCount = 0;
    if (layerRtCong) {
      const byLine = {};
      for (const line of ["2", "4", "5", "7"]) {
        try {
          const data = await loadJson(`/api/realtime/congestion?line=${line}`);
          if (data.enabled && data.avg_congestion_rate != null) {
            byLine[line] = data.avg_congestion_rate;
            rtCount += 1;
          }
        } catch {}
      }
      setRtCongByLine(byLine);
    } else {
      setRtCongByLine({});
    }

    setMapLayerMsg(
      `실시간 날씨 ${weatherPoints.length}곳 · 날씨 예측 ${fcCount}시간 · 혼잡도 예측 ${congCount}개 역 · 실시간 혼잡도 ${rtCount}개 노선` +
        (congMsg ? ` · ${congMsg}` : "")
    );
  }

'''
text = text[:start] + new_block + text[end:]
path.write_text(text, encoding="utf-8")
print("patched loadMapWeatherCongestion")
