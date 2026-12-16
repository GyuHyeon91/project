import { useEffect, useMemo, useRef, useState } from "react";
const WEATHER_CITIES = [
  ["서울", 37.5665, 126.978],
  ["인천", 37.4563, 126.7052],
  ["수원", 37.2636, 127.0286],
  ["춘천", 37.8813, 127.7298],
  ["대전", 36.3504, 127.3845],
  ["대구", 35.8714, 128.6014],
  ["부산", 35.1796, 129.0756],
  ["울산", 35.5384, 129.3114],
  ["광주", 35.1595, 126.8526],
  ["전주", 35.8242, 127.1478],
  ["제주", 33.4996, 126.5312],
];

import MetroMap3D from "./MetroMap3D.jsx";
import SubwayLeafletMap from "./SubwayLeafletMap.jsx";

function loadJson(url, options) {
  return fetch(url, options).then(async (r) => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.detail || `요청 실패 (${r.status})`);
    return data;
  });
}

export default function App() {
  const [tab, setTab] = useState("search");
  const [stations, setStations] = useState([]);
  const [stationDetails, setStationDetails] = useState({});
  const [graphSource, setGraphSource] = useState("");
  const [isSample, setIsSample] = useState(true);

  const [engine, setEngine] = useState("graph");
  const [originStation, setOriginStation] = useState("");
  const [destinationStation, setDestinationStation] = useState("");
  const [originLat, setOriginLat] = useState("");
  const [originLng, setOriginLng] = useState("");
  const [destLat, setDestLat] = useState("");
  const [destLng, setDestLng] = useState("");
  const [deadline, setDeadline] = useState("");
  const [disrupted, setDisrupted] = useState("");
  const [includeModes, setIncludeModes] = useState(true);
  const [includeWeather, setIncludeWeather] = useState(true);
  const [cityWeather, setCityWeather] = useState(null);
  const [cityWeatherName, setCityWeatherName] = useState("");
  const [originQuery, setOriginQuery] = useState("");
  const [destQuery, setDestQuery] = useState("");
  const [placeResults, setPlaceResults] = useState({ origin: [], dest: [] });
  const [unifiedQuery, setUnifiedQuery] = useState("");
  const [unifiedTarget, setUnifiedTarget] = useState("origin");
  const [unifiedPlaces, setUnifiedPlaces] = useState([]);
  const [unifiedMsg, setUnifiedMsg] = useState("");
  const [mapQuery, setMapQuery] = useState("");
  const [placeMsg, setPlaceMsg] = useState({});
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [favorites, setFavorites] = useState([]);
  const [favLabel, setFavLabel] = useState("");

  const [mapData, setMapData] = useState(null);
  const [selectedStation, setSelectedStation] = useState("");
  const [mapMode, setMapMode] = useState("center");
  const [mapStyle, setMapStyle] = useState("3d");
  const [selectedLines, setSelectedLines] = useState(null);
  const [showAllLabels, setShowAllLabels] = useState(true);
  const [trainPositions, setTrainPositions] = useState([]);
  const [busStops, setBusStops] = useState([]);
  const [taxiStands, setTaxiStands] = useState([]);
  const [showBus, setShowBus] = useState(true);
  const [showTaxi, setShowTaxi] = useState(true);
  const [stopMessage, setStopMessage] = useState("");
  const [trainMessage, setTrainMessage] = useState("");

  const [health, setHealth] = useState(null);
  const [rtStation, setRtStation] = useState("");
  const [rtArrivals, setRtArrivals] = useState(null);
  const [rtLine, setRtLine] = useState("2");
  const [rtCongestion, setRtCongestion] = useState(null);

  useEffect(() => {
    loadJson("/api/stations")
      .then((data) => {
        setStations(data.stations || []);
        setIsSample(Boolean(data.is_sample));
        setGraphSource(data.source || "");
        const byName = {};
        (data.details || []).forEach((d) => (byName[d.name] = d));
        setStationDetails(byName);
        if ((data.stations || []).length >= 2) {
          setOriginStation(data.stations.includes("강남") ? "강남" : data.stations[0]);
          setDestinationStation(
            data.stations.includes("홍대입구") ? "홍대입구" : data.stations[data.stations.length - 1]
          );
        }
      })
      .catch(() => setError("역 목록을 불러오지 못했습니다. 백엔드 서버가 실행 중인지 확인하세요."));
    loadJson("/api/favorites")
      .then((d) => setFavorites(d.favorites || []))
      .catch(() => {});
    loadJson("/api/health")
      .then(setHealth)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if ((tab === "map" || tab === "search") && !mapData) {
      loadJson("/api/graph/mapdata")
        .then(setMapData)
        .catch(() => setError("지도 데이터를 불러오지 못했습니다."));
    }
  }, [tab, mapData]);

  function useGps() {
    if (!navigator.geolocation) {
      setError("이 브라우저는 위치 정보를 지원하지 않습니다.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOriginLat(String(pos.coords.latitude));
        setOriginLng(String(pos.coords.longitude));
      },
      () => setError("위치 권한이 없어 GPS를 가져오지 못했습니다. 좌표를 직접 입력하세요.")
    );
  }

  function nearestStation(latRaw, lngRaw) {
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
    let best = "";
    let bestDist = Infinity;
    Object.values(stationDetails).forEach((s) => {
      const d = (s.lat - lat) ** 2 + (s.lng - lng) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = s.name;
      }
    });
    return best;
  }

  function stationMatches(query) {
    const q = query.trim();
    if (!q) return [];
    const lower = q.toLowerCase();
    return stations
      .filter((name) => {
        const lines = stationDetails[name]?.lines || [];
        return name.toLowerCase().includes(lower) || lines.some((l) => l.toLowerCase().includes(lower));
      })
      .slice(0, 20);
  }

  async function runUnifiedSearch() {
    if (!unifiedQuery.trim()) return;
    try {
      const data = await loadJson(`/api/places/search?query=${encodeURIComponent(unifiedQuery)}`);
      if (!data.enabled) {
        setUnifiedPlaces([]);
        setUnifiedMsg(data.message || "장소 검색이 설정되지 않았습니다.");
        return;
      }
      setUnifiedPlaces(data.places || []);
      setUnifiedMsg((data.places || []).length ? "" : "장소 검색 결과가 없습니다. 역 이름 검색 결과도 확인해 보세요.");
    } catch (e) {
      setUnifiedMsg(e.message);
    }
  }

  function applyUnifiedStation(name) {
    const detail = stationDetails[name];
    if (unifiedTarget === "origin") {
      setOriginStation(name);
      if (detail) {
        setOriginLat(String(detail.lat));
        setOriginLng(String(detail.lng));
      }
      setOriginQuery(name);
    } else {
      setDestinationStation(name);
      if (detail) {
        setDestLat(String(detail.lat));
        setDestLng(String(detail.lng));
      }
      setDestQuery(name);
    }
  }

  async function searchPlace(target) {
    const query = target === "origin" ? originQuery : destQuery;
    if (!query.trim()) return;
    try {
      const data = await loadJson(`/api/places/search?query=${encodeURIComponent(query)}`);
      if (!data.enabled) {
        setPlaceMsg((m) => ({ ...m, [target]: data.message || "장소 검색이 설정되지 않았습니다." }));
        setPlaceResults((r) => ({ ...r, [target]: [] }));
        return;
      }
      setPlaceResults((r) => ({ ...r, [target]: data.places || [] }));
      setPlaceMsg((m) => ({ ...m, [target]: (data.places || []).length ? "" : "검색 결과가 없습니다." }));
    } catch (e) {
      setPlaceMsg((m) => ({ ...m, [target]: e.message }));
    }
  }

  function applyPlace(target, place) {
    const nearest = nearestStation(place.lat, place.lng);
    if (target === "origin") {
      setOriginLat(String(place.lat));
      setOriginLng(String(place.lng));
      setOriginQuery(place.label);
      if (nearest) setOriginStation(nearest);
    } else {
      setDestLat(String(place.lat));
      setDestLng(String(place.lng));
      setDestQuery(place.label);
      if (nearest) setDestinationStation(nearest);
    }
    setPlaceResults((r) => ({ ...r, [target]: [] }));
  }

  async function search() {
    setError("");
    setLoading(true);
    const payload = {
      engine,
      origin_station: originStation || undefined,
      destination_station: destinationStation || undefined,
      origin: {
        lat: originLat === "" ? undefined : Number(originLat),
        lng: originLng === "" ? undefined : Number(originLng),
        label: originQuery || undefined,
      },
      destination: {
        lat: destLat === "" ? undefined : Number(destLat),
        lng: destLng === "" ? undefined : Number(destLng),
        label: destQuery || undefined,
      },
      deadline: deadline || undefined,
      disrupted_stations: disrupted.split(",").map((s) => s.trim()).filter(Boolean),
      include_walk_taxi: includeModes,
      include_weather: includeWeather,
    };
    try {
      const data = await loadJson("/api/routes/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setResult(data);
      setTab("search");
    } catch (e) {
      setError(e.message || "백엔드에 연결하지 못했습니다.");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  async function saveFavorite() {
    const label = favLabel.trim() || destinationStation;
    if (!label) return;
    try {
      await loadJson("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, station: destinationStation || undefined }),
      });
      const data = await loadJson("/api/favorites");
      setFavorites(data.favorites || []);
      setFavLabel("");
    } catch (e) {
      setError(e.message);
    }
  }

  async function deleteFavorite(id) {
    await loadJson(`/api/favorites/${id}`, { method: "DELETE" }).catch(() => {});
    const data = await loadJson("/api/favorites").catch(() => ({ favorites: [] }));
    setFavorites(data.favorites || []);
  }

  async function loadStops(kind) {
    const center = stationDetails[selectedStation] || stationDetails[originStation] || { lat: 37.4979, lng: 127.0276 };
    const endpoint = kind === "bus" ? "bus-stops" : "taxi-stands";
    try {
      const data = await loadJson(`/api/places/${endpoint}?lat=${center.lat}&lng=${center.lng}&radius=2000`);
      if (!data.enabled) {
        setStopMessage(data.message || "주변 정보를 불러올 수 없습니다.");
        return;
      }
      if (kind === "bus") setBusStops(data.places || []);
      else setTaxiStands(data.places || []);
      setStopMessage(`${kind === "bus" ? "버스정류장" : "택시승강장"} ${data.places?.length || 0}곳을 불러왔습니다.`);
    } catch (e) {
      setStopMessage(e.message);
    }
  }

  async function queryArrivals() {
    try {
      setRtArrivals(await loadJson(`/api/realtime/arrivals?station=${encodeURIComponent(rtStation)}`));
    } catch (e) {
      setRtArrivals({ error: e.message });
    }
  }

  async function queryCongestion() {
    try {
      setRtCongestion(await loadJson(`/api/realtime/congestion?line=${encodeURIComponent(rtLine)}`));
    } catch (e) {
      setRtCongestion({ error: e.message });
    }
  }

  const stationList = (
    <datalist id="stations-list">
      {stations.map((s) => (
        <option key={s} value={s} />
      ))}
    </datalist>
  );

  const routeStations = useMemo(() => {
    const rec = result?.recommendation?.recommended_id;
    const route = (result?.routes || []).find((r) => r.id === rec) || result?.routes?.[0];
    return route?.stations || [];
  }, [result]);

  const lineNames = useMemo(() => {
    const names = [];
    (mapData?.lines || []).forEach((l) => {
      if (!names.includes(l.name)) names.push(l.name);
    });
    return names;
  }, [mapData]);
  const effectiveLines = selectedLines ?? lineNames;
  const toggleLine = (name) => {
    // 전체가 켜진 상태에서 노선을 누르면 그 노선만 표시하고, 다시 누르면 전체로 돌아갑니다.
    if (!selectedLines) {
      setSelectedLines([name]);
      return;
    }
    const cur = new Set(selectedLines);
    if (cur.has(name) && cur.size === 1) {
      setSelectedLines(null);
      return;
    }
    if (cur.has(name)) cur.delete(name);
    else cur.add(name);
    setSelectedLines(cur.size === 0 || cur.size === lineNames.length ? null : [...cur]);
  };

  return (
    <div className="app">
      <header className="hero">
        <h1>교통 차질 우회 경로 비교</h1>
        <p>
          전철이 멈췄을 때, 여러 우회 대안을 시간·환승·혼잡 기준으로 비교합니다.
          {isSample ? " 현재는 샘플 네트워크입니다." : " 실제 서울 지하철 데이터입니다."}
        </p>
        {health && (
          <p className="data-badge">
            연결된 데이터: {health.graph_is_sample ? "샘플 네트워크" : `실제 서울 지하철 (${health.graph_source})`} · 역{" "}
            {health.graph_stations}개
          </p>
        )}
        <nav className="tabs">
          {[
            ["search", "경로 찾기"],
            ["map", "노선도"],
            ["status", "데이터 상태"],
          ].map(([key, label]) => (
            <button key={key} className={tab === key ? "tab active" : "tab"} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="page">
        {stationList}
        {error && <p className="error box">{error}</p>}

        {tab === "search" && (
          <>
            <section className="hero3d-card">
              <div className="hero3d-head">
                <div>
                  <h2>실시간 노선 네트워크</h2>
                  <p>드래그해 회전하고 확대해 보세요. 경로를 찾으면 추천 경로가 3D로 강조됩니다.</p>
                </div>
                <span className="hero3d-badge">{isSample ? "샘플" : `실제 데이터 · 역 ${stations.length}개`}</span>
              </div>
              {mapData ? (
                <MetroMap3D
                  data={mapData}
                  routeStations={routeStations}
                  selected={selectedStation}
                  onSelect={setSelectedStation}
                  mode="center"
                  trains={trainPositions}
                  showAllLabels={false}
                  busStops={showBus ? busStops : []}
                  taxiStands={showTaxi ? taxiStands : []}
                  variant="hero"
                />
              ) : (
                <p className="note">3D 노선도를 불러오는 중...</p>
              )}
            </section>

            <section className="card">
              <h2>통합 검색 (역 · 주소 · 장소)</h2>
              <div className="map-controls">
                <button type="button" className={unifiedTarget === "origin" ? "secondary active-btn" : "secondary"} onClick={() => setUnifiedTarget("origin")}>
                  출발지로 검색
                </button>
                <button type="button" className={unifiedTarget === "dest" ? "secondary active-btn" : "secondary"} onClick={() => setUnifiedTarget("dest")}>
                  도착지로 검색
                </button>
              </div>
              <div className="fav-row">
                <input
                  value={unifiedQuery}
                  onChange={(e) => setUnifiedQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && runUnifiedSearch()}
                  placeholder="역 이름, 호선, 주소, 장소명 (예: 강남, 2호선, 홍대입구역)"
                />
                <button type="button" className="secondary" onClick={runUnifiedSearch}>
                  검색
                </button>
              </div>
              {unifiedMsg && <p className="note">{unifiedMsg}</p>}
              <div className="search-results">
                {stationMatches(unifiedQuery).map((name) => (
                  <button key={name} type="button" className="search-result" onClick={() => applyUnifiedStation(name)}>
                    <strong>{name}</strong>
                    <span>{(stationDetails[name]?.lines || []).join(" · ")}</span>
                  </button>
                ))}
                {unifiedPlaces.map((p, i) => (
                  <button key={i} type="button" className="search-result" onClick={() => applyPlace(unifiedTarget, p)}>
                    <span>
                      <strong>{p.label}</strong> {p.address || ""}
                    </span>
                    <span>장소</span>
                  </button>
                ))}
              </div>
              <p className="note">역 이름을 클릭하면 그 역이 {unifiedTarget === "origin" ? "출발역" : "도착역"}으로 입력되고 좌표까지 연결됩니다.</p>
            </section>

            <section className="card glass-card">
              <div className="steps">
                <span><b>1</b> 출발</span>
                <span><b>2</b> 도착</span>
                <span><b>3</b> 마감</span>
                <span><b>4</b> 대안 비교</span>
              </div>
              <label>
                경로 엔진
                <select value={engine} onChange={(e) => setEngine(e.target.value)}>
                  <option value="graph">자체 지하철 그래프</option>
                  <option value="auto">자동 (사용 가능한 엔진)</option>
                  <option value="odsay">ODsay (API 키 필요)</option>
                  <option value="tmap">TMAP 대중교통 (API 키 필요)</option>
                </select>
              </label>

              <div className="grid2">
                <label>
                  출발역
                  <input list="stations-list" value={originStation} onChange={(e) => setOriginStation(e.target.value)} placeholder="예: 강남" />
                </label>
                <label>
                  도착역
                  <input list="stations-list" value={destinationStation} onChange={(e) => setDestinationStation(e.target.value)} placeholder="예: 홍대입구" />
                </label>
              </div>

              <div className="grid2">
                <label>
                  출발지 주소·장소 검색
                  <div className="fav-row">
                    <input value={originQuery} onChange={(e) => setOriginQuery(e.target.value)} placeholder="예: 강남역, 서울특별시 강남구 ..." />
                    <button type="button" className="secondary" onClick={() => searchPlace("origin")}>검색</button>
                  </div>
                </label>
                <label>
                  도착지 주소·장소 검색
                  <div className="fav-row">
                    <input value={destQuery} onChange={(e) => setDestQuery(e.target.value)} placeholder="예: 홍대입구역, 마포구 ..." />
                    <button type="button" className="secondary" onClick={() => searchPlace("dest")}>검색</button>
                  </div>
                </label>
              </div>
              {["origin", "dest"].map((target) => (
                <div key={target}>
                  {placeMsg[target] && <p className="note">{placeMsg[target]}</p>}
                  {(placeResults[target] || []).map((p, i) => (
                    <button key={i} type="button" className="place-result" onClick={() => applyPlace(target, p)}>
                      <strong>{p.label}</strong>
                      <span>{p.address || ""}</span>
                    </button>
                  ))}
                </div>
              ))}
              {(nearestStation(originLat, originLng) || nearestStation(destLat, destLng)) && (
                <p className="note">
                  가장 가까운 역: 출발 {nearestStation(originLat, originLng) || "-"} · 도착 {nearestStation(destLat, destLng) || "-"}
                </p>
              )}

              <div className="grid2">
                <label>
                  출발 좌표 (위도)
                  <input value={originLat} onChange={(e) => setOriginLat(e.target.value)} placeholder="37.5665" />
                </label>
                <label>
                  출발 좌표 (경도)
                  <input value={originLng} onChange={(e) => setOriginLng(e.target.value)} placeholder="126.9780" />
                </label>
                <label>
                  도착 좌표 (위도)
                  <input value={destLat} onChange={(e) => setDestLat(e.target.value)} placeholder="37.4979" />
                </label>
                <label>
                  도착 좌표 (경도)
                  <input value={destLng} onChange={(e) => setDestLng(e.target.value)} placeholder="127.0276" />
                </label>
              </div>
              <button type="button" className="secondary" onClick={useGps}>
                현재 위치(GPS)로 출발 좌표 채우기
              </button>

              <div className="grid2">
                <label>
                  도착 마감 시간
                  <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                </label>
                <label>
                  차질이 발생한 역 (쉼표 구분)
                  <input value={disrupted} onChange={(e) => setDisrupted(e.target.value)} placeholder="예: 사당,교대" />
                </label>
              </div>

              <label className="checkline">
                <input type="checkbox" checked={includeModes} onChange={(e) => setIncludeModes(e.target.checked)} />
                도보·택시 대안 포함 (좌표를 넣었을 때, 택시는 추정치)
              </label>
              <label className="checkline">
                <input type="checkbox" checked={includeWeather} onChange={(e) => setIncludeWeather(e.target.checked)} />
                실시간 날씨 반영 (비·눈·폭염 등 안내와 도보 패널티)
              </label>

              <button type="button" className="primary" onClick={search} disabled={loading}>
                {loading ? "찾는 중..." : "우회 경로 찾기"}
              </button>
              <p className="note">위치는 경로 계산에만 사용하며 서버에 저장하지 않습니다.</p>
            </section>

            <section className="card">
              <h2>즐겨찾기 목적지</h2>
              <div className="fav-row">
                <input value={favLabel} onChange={(e) => setFavLabel(e.target.value)} placeholder="이름 (비우면 도착역 이름 사용)" />
                <button type="button" className="secondary" onClick={saveFavorite}>
                  현재 도착역 저장
                </button>
              </div>
              {favorites.length === 0 ? (
                <p className="note">아직 저장된 즐겨찾기가 없습니다.</p>
              ) : (
                <div className="chips">
                  {favorites.map((f) => (
                    <span key={f.id} className="chip">
                      <button type="button" onClick={() => f.station && setDestinationStation(f.station)}>
                        {f.label}
                      </button>
                      <button type="button" className="chip-x" onClick={() => deleteFavorite(f.id)}>
                        삭제
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </section>

            {result && (
              <section className="card">
                <h2>비교 결과</h2>
                {(result.warnings || []).map((w, i) => (
                  <p key={i} className="warning">
                    {w}
                  </p>
                ))}
                <>
                  {result.weather && (
                    <div className="weather-panel">
                      <h3>실시간 날씨</h3>
                      <div className="weather-points">
                        {[
                          ["출발지", result.weather.origin],
                          ["도착지", result.weather.destination],
                        ].map(([label, w]) =>
                          w ? (
                            <div key={label} className="weather-point">
                              <strong>{label}</strong>
                              <span>
                                {w.condition || "-"} · {w.temp_c ?? "-"}°C · 강수확률 {w.precip_prob_pct ?? "-"}% · 강수량{" "}
                                {w.precip_mm ?? "-"}mm · 습도 {w.humidity_pct ?? "-"}% · 바람 {w.wind_ms ?? "-"}m/s
                              </span>
                              <span className="note">출처: {w.source} · 기준: {w.forecast_time || w.fetched_at || "-"}</span>
                            </div>
                          ) : null
                        )}
                      </div>
                      {(result.weather.alerts || []).map((a, i) => (
                        <div key={i} className={`weather-alert level-${a.level}`}>
                          <strong>{a.title}</strong>
                          <span>{a.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {result.routes?.length > 0 ? (
                  <div className="route-cards">
                    {result.routes.map((r, idx) => {
                      const maxScore = Math.max(...result.routes.map((x) => x.score_min || x.total_time_min || 1), 1);
                      const score = r.score_min || r.total_time_min || 0;
                      const pct = Math.max(8, Math.round((score / maxScore) * 100));
                      const isRec = r.id === result.recommendation?.recommended_id;
                      return (
                        <article key={r.id} className={isRec ? "route-card recommended" : "route-card"}>
                          <div className="route-card-top">
                            <div>
                              <span className="route-rank">
                                #{idx + 1} {isRec && <span className="rec-badge">추천</span>}
                              </span>
                              <h3>{(r.lines || []).join(" → ") || r.source}</h3>
                              <p className="route-summary-line">
                                {(r.segments || []).map((s) => `${s.from}→${s.to}`).join(" · ") || (r.stations || []).slice(0, 4).join(" → ")}
                              </p>
                            </div>
                            <div className="route-time">
                              <strong>{r.total_time_min}분</strong>
                              <span>예상 도착 {r.expected_arrival || "-"}</span>
                            </div>
                          </div>
                          <div className="metric-chips">
                            <span>마감 여유 {r.deadline_buffer_min == null ? "-" : `${r.deadline_buffer_min}분`}</span>
                            <span>환승 {r.transfers}회</span>
                            <span>도보 {r.walk_min}분</span>
                            <span>혼잡도 {r.congestion_label || "정보 없음"}</span>
                            <span>요금 {r.fare_krw || r.fare ? `${(r.fare_krw || r.fare).toLocaleString()}원` : "-"}</span>
                            <span>교통 {r.traffic_label || "-"}</span>
                            <span>차질 포함 {r.includes_disrupted ? "예" : "아니오"}</span>
                            <span>점수 {score}분</span>
                            {r.weather_penalty_min > 0 && <span>날씨 패널티 +{r.weather_penalty_min}분</span>}
                          </div>
                          <div className="score-track">
                            <span style={{ width: `${pct}%` }} />
                          </div>
                          <details>
                            <summary>구간 상세</summary>
                            {(r.segments || []).map((seg, i) => (
                              <p key={i} className="segment">
                                <span className="line-badge" style={{ background: seg.line?.includes("2") ? "#00a84d" : "#2563eb" }}>
                                  {seg.line || seg.mode}
                                </span>{" "}
                                {seg.from} → {seg.to} ({(seg.stations || []).join(" → ")})
                              </p>
                            ))}
                            {r.realtime_arrivals && (
                              <div>
                                <h4>실시간 도착 정보</h4>
                                {Object.entries(r.realtime_arrivals).map(([station, arrs]) => (
                                  <p key={station} className="segment">
                                    {station}: {(arrs || []).map((a) => a.message || `${Math.round((a.arrival_sec || 0) / 60)}분`).join(", ") || "정보 없음"}
                                  </p>
                                ))}
                              </div>
                            )}
                            {r.traffic_coverage && (
                              <p className="note">
                                교통정보 커버리지 {Math.round((r.traffic_coverage.coverage || 0) * 100)}% · 평균 속도{" "}
                                {r.traffic_coverage.avg_speed_kmh ?? "-"} km/h
                              </p>
                            )}
                            {r.note && <p className="note">{r.note}</p>}
                          </details>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <p>찾은 대안 경로가 없습니다.</p>
                )}

                </>

                {result.recommendation && (
                  <div className="recommendation">
                    <h3>{result.recommendation.summary}</h3>
                    <ul>
                      {(result.recommendation.reasons || []).map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                    {(result.recommendation.caveats || []).length > 0 && (
                      <>
                        <h4>주의사항</h4>
                        <ul>
                          {result.recommendation.caveats.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </>
                    )}
                    <p className="note">
                      설명 방식: {result.recommendation.method} · 그래프 출처: {result.graph_source}
                    </p>
                  </div>
                )}

                <h3>데이터 출처</h3>
                <ul>
                  {(result.sources || []).map((s, i) => (
                    <li key={i}>
                      {s.name} — {s.fetched_at}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        {tab === "map" && (
          <section className="card">
            <h2>서울 지하철 노선도</h2>
            <p className="note">
              역을 클릭하면 출발역/도착역으로 지정할 수 있습니다. 경로를 찾으면 추천 경로가 굵게 표시됩니다.
            </p>
            <div className="map-controls">
              <button type="button" className={mapStyle === "3d" ? "secondary active-btn" : "secondary"} onClick={() => setMapStyle("3d")}>
                3D 지도
              </button>
              <button type="button" className={mapStyle === "leaflet" ? "secondary active-btn" : "secondary"} onClick={() => setMapStyle("leaflet")}>
                지도+노선
              </button>
              <button type="button" className={mapStyle === "2d" ? "secondary active-btn" : "secondary"} onClick={() => setMapStyle("2d")}>
                2D 노선도
              </button>
              <label className="checkline">
                <input type="checkbox" checked={showAllLabels} onChange={(e) => setShowAllLabels(e.target.checked)} />
                전체 역이름
              </label>
              <button type="button" className={mapMode === "center" ? "secondary active-btn" : "secondary"} onClick={() => setMapMode("center")}>
                서울 중심
              </button>
              <button type="button" className={mapMode === "all" ? "secondary active-btn" : "secondary"} onClick={() => setMapMode("all")}>
                전체 수도권
              </button>
              <button
                type="button"
                className="secondary"
                onClick={async () => {
                  try {
                    const data = await loadJson("/api/realtime/positions?lines=1,2,3,4,5,6,7,8,9");
                    if (data.enabled) {
                      setTrainPositions(data.positions || []);
                      setTrainMessage(
                        data.errors?.length
                          ? `${data.positions?.length || 0}대 조회됨 · 일부 오류: ${data.errors[0]}`
                          : `열차 ${data.positions?.length || 0}대 위치를 불러왔습니다.`
                      );
                    } else {
                      setTrainPositions([]);
                      setTrainMessage(data.message || "열차 위치를 불러올 수 없습니다.");
                    }
                  } catch (e) {
                    setTrainMessage(e.message);
                  }
                }}
              >
                실시간 열차 위치 불러오기
              </button>
              <button type="button" className="secondary" onClick={() => loadStops("bus")}>
                버스정류장 불러오기
              </button>
              <button type="button" className="secondary" onClick={() => loadStops("taxi")}>
                택시승강장 불러오기
              </button>
              <label className="checkline">
                <input type="checkbox" checked={showBus} onChange={(e) => setShowBus(e.target.checked)} />
                버스정류장 표시
              </label>
              <label className="checkline">
                <input type="checkbox" checked={showTaxi} onChange={(e) => setShowTaxi(e.target.checked)} />
                택시승강장 표시
              </label>
            </div>
            {mapData && (
              <div className="line-chips" aria-label="호선 표시 선택">
                <button
                  type="button"
                  className={!selectedLines ? "line-chip active" : "line-chip"}
                  onClick={() => setSelectedLines(null)}
                >
                  전체 노선
                </button>
                {lineNames.map((name) => {
                  const color = (mapData.lines || []).find((l) => l.name === name)?.color || "#64748b";
                  const active = effectiveLines.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      className={active ? "line-chip active" : "line-chip"}
                      onClick={() => toggleLine(name)}
                    >
                      <span className="line-dot" style={{ background: color }} />
                      {name}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="fav-row" style={{ marginTop: 10 }}>
              <input
                value={mapQuery}
                onChange={(e) => setMapQuery(e.target.value)}
                placeholder="지도에서 역 검색 (이름 또는 호선)"
              />
            </div>
            {mapQuery.trim() && (
              <div className="search-results">
                {stationMatches(mapQuery).map((name) => (
                  <button key={name} type="button" className="search-result" onClick={() => setSelectedStation(name)}>
                    <strong>{name}</strong>
                    <span>{(stationDetails[name]?.lines || []).join(" · ")}</span>
                  </button>
                ))}
                {stationMatches(mapQuery).length === 0 && <p className="note">일치하는 역이 없습니다.</p>}
              </div>
            )}
            {trainMessage && <p className="note">{trainMessage}</p>}
            {stopMessage && <p className="note">{stopMessage}</p>}
            {mapData ? (
              mapStyle === "3d" ? (
                <MetroMap3D
                  data={mapData}
                  routeStations={routeStations}
                  selected={selectedStation}
                  onSelect={setSelectedStation}
                  mode={mapMode} visibleLines={effectiveLines}
                  trains={trainPositions}
                  showAllLabels={showAllLabels}
                  busStops={showBus ? busStops : []}
                  taxiStands={showTaxi ? taxiStands : []}
                />
              ) : mapStyle === "leaflet" ? (
                <SubwayLeafletMap
                  data={mapData}
                  routeStations={routeStations}
                  selected={selectedStation}
                  onSelect={setSelectedStation}
                  mode={mapMode} visibleLines={effectiveLines}
                  trains={trainPositions}
                  showAllLabels={showAllLabels}
                  busStops={showBus ? busStops : []}
                  taxiStands={showTaxi ? taxiStands : []}
                />
              ) : (
                <MetroMap
                  data={mapData}
                  routeStations={routeStations}
                  details={stationDetails}
                  selected={selectedStation}
                  onSelect={setSelectedStation}
                  mode={mapMode} visibleLines={effectiveLines}
                  trains={trainPositions}
                  showAllLabels={showAllLabels}
                  busStops={showBus ? busStops : []}
                  taxiStands={showTaxi ? taxiStands : []}
                />
              )
            ) : (
              <p>지도 데이터를 불러오는 중...</p>
            )}
            {selectedStation && (
              <div className="selected-station">
                <strong>{selectedStation}</strong>
                <button type="button" className="secondary" onClick={() => { setOriginStation(selectedStation); setTab("search"); }}>
                  출발역으로
                </button>
                <button type="button" className="secondary" onClick={() => { setDestinationStation(selectedStation); setTab("search"); }}>
                  도착역으로
                </button>
              </div>
            )}
          </section>
        )}

        {tab === "status" && (
          <section className="card">
            <h2>데이터 상태</h2>
            {health ? (
              <>
                <p>
                  그래프 역 수: <strong>{health.graph_stations}</strong> · 출처: <strong>{health.graph_source || "-"}</strong> · 샘플 여부:{" "}
                  <strong>{health.graph_is_sample ? "샘플" : "실제 데이터"}</strong>
                </p>
                <h3>API 키 설정 여부 (값은 표시하지 않음)</h3>
                <ul>
                  {Object.entries(health.keys_set || {}).map(([name, set]) => (
                    <li key={name}>
                      {name}: {set ? "설정됨" : "미설정"}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>서버 상태를 불러오지 못했습니다.</p>
            )}

            <h3>실시간 도착 조회</h3>
            <div className="fav-row">
              <input list="stations-list" value={rtStation} onChange={(e) => setRtStation(e.target.value)} placeholder="역 이름" />
              <button type="button" className="secondary" onClick={queryArrivals}>
                조회
              </button>
            </div>
            {rtArrivals && (
              <pre className="json-box">{JSON.stringify(rtArrivals, null, 2)}</pre>
            )}

            <h3>실시간 혼잡도 조회</h3>
            <div className="fav-row">
              <select value={rtLine} onChange={(e) => setRtLine(e.target.value)}>
                {["2", "4", "5", "7"].map((n) => (
                  <option key={n} value={n}>
                    {n}호선
                  </option>
                ))}
              </select>
              <button type="button" className="secondary" onClick={queryCongestion}>
                조회
              </button>
            </div>
            {rtCongestion && <pre className="json-box">{JSON.stringify(rtCongestion, null, 2)}</pre>}

            <h3>전국 실시간 날씨</h3>
            <div className="line-chips">
              {WEATHER_CITIES.map(([name, lat, lng]) => (
                <button
                  key={name}
                  type="button"
                  className={cityWeatherName === name ? "line-chip active" : "line-chip"}
                  onClick={async () => {
                    setCityWeatherName(name);
                    try {
                      setCityWeather(await loadJson(`/api/weather?lat=${lat}&lng=${lng}`));
                    } catch (e) {
                      setCityWeather({ error: e.message });
                    }
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            {cityWeather?.weather && (
              <div className="weather-panel">
                <div className="weather-point">
                  <strong>{cityWeatherName}</strong>
                  <span>
                    {cityWeather.weather.condition || "-"} · {cityWeather.weather.temp_c ?? "-"}°C · 강수확률{" "}
                    {cityWeather.weather.precip_prob_pct ?? "-"}% · 강수량 {cityWeather.weather.precip_mm ?? "-"}mm · 습도{" "}
                    {cityWeather.weather.humidity_pct ?? "-"}% · 바람 {cityWeather.weather.wind_ms ?? "-"}m/s
                  </span>
                  <span className="note">
                    출처: {cityWeather.weather.source} · 기준: {cityWeather.weather.forecast_time || cityWeather.weather.fetched_at || "-"}
                  </span>
                </div>
                {(cityWeather.alerts || []).map((a, i) => (
                  <div key={i} className={`weather-alert level-${a.level}`}>
                    <strong>{a.title}</strong>
                    <span>{a.message}</span>
                  </div>
                ))}
              </div>
            )}
            {cityWeather?.error && <p className="error">{cityWeather.error}</p>}
          </section>
        )}
      </main>
    </div>
  );
}

function MetroMap({ data, routeStations, details, selected, onSelect, mode = "center", trains = [], showAllLabels = false, busStops = [], taxiStands = [], visibleLines = null }) {
  const allStations = data.stations || [];
  const stations = useMemo(() => {
    let list = mode === "center"
      ? allStations.filter((s) => s.lat >= 37.42 && s.lat <= 37.68 && s.lng >= 126.8 && s.lng <= 127.3)
      : allStations;
    if (visibleLines?.length) {
      list = list.filter((s) => (s.lines || []).some((l) => visibleLines.includes(l)));
    }
    return list;
  }, [allStations, mode, visibleLines]);
  const visibleNames = useMemo(() => new Set(stations.map((s) => s.name)), [stations]);
  const coords = useMemo(() => {
    const byName = {};
    allStations.forEach((s) => (byName[s.name] = s));
    return byName;
  }, [allStations]);

  const bounds = useMemo(() => {
    if (!stations.length) return { minLng: 126.7, maxLng: 127.2, minLat: 37.4, maxLat: 37.7 };
    const lngs = stations.map((s) => s.lng);
    const lats = stations.map((s) => s.lat);
    return {
      minLng: Math.min(...lngs),
      maxLng: Math.max(...lngs),
      minLat: Math.min(...lats),
      maxLat: Math.max(...lats),
    };
  }, [stations]);

  const W = 1000;
  const H = 620;
  const project = (name) => {
    const s = coords[name] || details[name];
    if (!s) return null;
    const lat = s.lat ?? s[0];
    const lng = s.lng ?? s[1];
    const x = ((lng - bounds.minLng) / Math.max(bounds.maxLng - bounds.minLng, 0.001)) * W;
    const y = H - ((lat - bounds.minLat) / Math.max(bounds.maxLat - bounds.minLat, 0.001)) * H;
    return [x, y];
  };
  const projectByCoords = (lat, lng) => {
    const x = ((lng - bounds.minLng) / Math.max(bounds.maxLng - bounds.minLng, 0.001)) * W;
    const y = H - ((lat - bounds.minLat) / Math.max(bounds.maxLat - bounds.minLat, 0.001)) * H;
    return [x, y];
  };

  const [view, setView] = useState({ zoom: 1, cx: W / 2, cy: H / 2 });
  const dragRef = useRef(null);
  useEffect(() => {
    setView({ zoom: 1, cx: W / 2, cy: H / 2 });
  }, [mode]);
  const zoom2dBy = (factor) => {
    setView((v) => ({ ...v, zoom: Math.min(8, Math.max(1, v.zoom * factor)) }));
  };
  const viewBox = `${view.cx - W / view.zoom / 2} ${view.cy - H / view.zoom / 2} ${W / view.zoom} ${H / view.zoom}`;

  const routePoints = (routeStations || [])
    .map((name) => project(name))
    .filter(Boolean)
    .map(([x, y]) => `${x},${y}`)
    .join(" ");

  return (
    <div className="map2d-wrap">
      <div className="map-zoom-controls">
        <button type="button" className="map-zoom-btn" onClick={() => zoom2dBy(1.4)} aria-label="확대">+</button>
        <button type="button" className="map-zoom-btn" onClick={() => zoom2dBy(1 / 1.4)} aria-label="축소">−</button>
        <button type="button" className="map-zoom-btn" style={{ fontSize: 12 }} onClick={() => setView({ zoom: 1, cx: W / 2, cy: H / 2 })} aria-label="원래 크기로">
          1:1
        </button>
      </div>
      <svg
        viewBox={viewBox}
        className="metro-map"
        role="img"
        aria-label="서울 지하철 노선도"
        onWheel={(e) => {
          e.preventDefault();
          zoom2dBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
        }}
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current || view.zoom <= 1) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const unitPerPx = W / view.zoom / Math.max(rect.width, 1);
          setView((v) => ({
            ...v,
            cx: Math.min(W, Math.max(0, dragRef.current.cx - (e.clientX - dragRef.current.x) * unitPerPx)),
            cy: Math.min(H, Math.max(0, dragRef.current.cy - (e.clientY - dragRef.current.y) * unitPerPx)),
          }));
        }}
        onPointerUp={() => { dragRef.current = null; }}
        onPointerCancel={() => { dragRef.current = null; }}
        style={{ cursor: view.zoom > 1 ? "grab" : "default", touchAction: "none" }}
      >
        {(data.lines || []).map((line) =>
          (visibleLines?.length && !visibleLines.includes(line.name) ? [] : (line.edges || [])).map(([a, b], i) => {
            if (!visibleNames.has(a) || !visibleNames.has(b)) return null;
            const pa = project(a);
            const pb = project(b);
            if (!pa || !pb) return null;
            return (
              <line
                key={`${line.name}-${i}`}
                x1={pa[0]}
                y1={pa[1]}
                x2={pb[0]}
                y2={pb[1]}
                stroke={line.color || "#64748b"}
                strokeWidth="2.5"
                opacity="0.75"
              />
            );
          })
        )}
        {routePoints && (
          <polyline points={routePoints} fill="none" stroke="#111827" strokeWidth="6" strokeLinejoin="round" opacity="0.9" />
        )}
        {(trains || []).map((t, i) => {
          if (!t.station || !visibleNames.has(t.station)) return null;
          const p = project(t.station);
          if (!p) return null;
          return (
            <rect
              key={`train-${i}`}
              x={p[0] - 5}
              y={p[1] - 5}
              width="10"
              height="10"
              fill="#dc2626"
              stroke="#ffffff"
              strokeWidth="1.6"
              transform={`rotate(45 ${p[0]} ${p[1]})`}
            >
              <title>{`${t.line || ""} ${t.train_no || ""} · ${t.station}`}</title>
            </rect>
          );
        })}
        {stations.map((s) => {
          const p = project(s.name);
          if (!p) return null;
          const isTransfer = (s.lines || []).length > 1;
          const isSelected = selected === s.name;
          const inRoute = (routeStations || []).includes(s.name);
          return (
            <circle
              key={s.name}
              cx={p[0]}
              cy={p[1]}
              r={isSelected ? 7 : isTransfer ? 5 : 3}
              fill={isSelected ? "#dc2626" : inRoute ? "#111827" : "#ffffff"}
              stroke="#334155"
              strokeWidth="1.6"
              style={{ cursor: "pointer" }}
              onClick={() => onSelect(s.name)}
            >
              <title>{s.name}</title>
            </circle>
          );
        })}
        {stations.map((s) => {
          const isTransfer = (s.lines || []).length > 1;
          const isSelected = selected === s.name;
          const inRoute = (routeStations || []).includes(s.name);
          if (!showAllLabels && !isTransfer && !isSelected && !inRoute) return null;
          const p = project(s.name);
          if (!p) return null;
          return (
            <text
              key={`label-${s.name}`}
              x={p[0] + 6}
              y={p[1] - 6}
              fontSize={showAllLabels && !isTransfer && !inRoute ? "8.5" : "11"}
              fontWeight="700"
              fill="#1e293b"
              stroke="#ffffff"
              strokeWidth="3"
              paintOrder="stroke"
              style={{ pointerEvents: "none" }}
            >
              {s.name}
            </text>
          );
        })}
        {(busStops || []).map((p, i) => {
          if (!p.lat || !p.lng) return null;
          const [x, y] = projectByCoords(p.lat, p.lng);
          return (
            <rect key={`bus-${i}`} x={x - 5} y={y - 5} width="10" height="10" fill="#3b82f6" stroke="#1e40af" strokeWidth="1.6">
              <title>{`${p.label || "버스정류장"}${p.address ? ` · ${p.address}` : ""}`}</title>
            </rect>
          );
        })}
        {(taxiStands || []).map((p, i) => {
          if (!p.lat || !p.lng) return null;
          const [x, y] = projectByCoords(p.lat, p.lng);
          const pts = `${x},${y - 8} ${x + 8},${y} ${x},${y + 8} ${x - 8},${y}`;
          return (
            <polygon key={`taxi-${i}`} points={pts} fill="#f59e0b" stroke="#92400e" strokeWidth="1.6">
              <title>{`${p.label || "택시승강장"}${p.address ? ` · ${p.address}` : ""}`}</title>
            </polygon>
          );
        })}
      </svg>
      <p className="note">역 {stations.length}개 · 노선 {data.lines?.length}개 · 출처: {data.source || "-"}</p>
    </div>
  );
}
