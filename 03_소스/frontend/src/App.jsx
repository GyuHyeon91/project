import { useEffect, useMemo, useState } from "react";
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
  const [originQuery, setOriginQuery] = useState("");
  const [destQuery, setDestQuery] = useState("");
  const [placeResults, setPlaceResults] = useState({ origin: [], dest: [] });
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
  const [trainPositions, setTrainPositions] = useState([]);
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
    if (tab === "map" && !mapData) {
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
            <section className="card">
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
                {result.routes?.length > 0 ? (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>경로</th>
                          <th>예상 도착</th>
                          <th>마감 여유</th>
                          <th>소요</th>
                          <th>환승</th>
                          <th>도보</th>
                          <th>혼잡도</th><th>요금</th>
                          <th>교통</th>
                          <th>차질 포함</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.routes.map((r) => (
                          <tr key={r.id} className={r.id === result.recommendation?.recommended_id ? "recommended" : ""}>
                            <td>{(r.lines || []).join(" → ") || r.source}</td>
                            <td>{r.expected_arrival || "-"}</td>
                            <td>{r.deadline_buffer_min == null ? "-" : `${r.deadline_buffer_min}분`}</td>
                            <td>{r.total_time_min}분</td>
                            <td>{r.transfers}회</td>
                            <td>{r.walk_min}분</td>
                            <td>{r.congestion_label || "정보 없음"}</td>
                            <td>{r.fare_krw || r.fare ? `${(r.fare_krw || r.fare).toLocaleString()}원` : "-"}</td>
                            <td>{r.traffic_label || "-"}</td>
                            <td>{r.includes_disrupted ? "예" : "아니오"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p>찾은 대안 경로가 없습니다.</p>
                )}

                <div className="route-details">
                  {(result.routes || []).map((r) => (
                    <details key={r.id}>
                      <summary>
                        {r.id}: {(r.lines || []).join(" → ")} · {r.total_time_min}분 · 환승 {r.transfers}회
                      </summary>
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
                    </details>
                  ))}
                </div>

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
            </div>
            {trainMessage && <p className="note">{trainMessage}</p>}
            {mapData ? (
              mapStyle === "3d" ? (
                <MetroMap3D
                  data={mapData}
                  routeStations={routeStations}
                  selected={selectedStation}
                  onSelect={setSelectedStation}
                  mode={mapMode}
                  trains={trainPositions}
                />
              ) : mapStyle === "leaflet" ? (
                <SubwayLeafletMap
                  data={mapData}
                  routeStations={routeStations}
                  selected={selectedStation}
                  onSelect={setSelectedStation}
                  mode={mapMode}
                  trains={trainPositions}
                />
              ) : (
                <MetroMap
                  data={mapData}
                  routeStations={routeStations}
                  details={stationDetails}
                  selected={selectedStation}
                  onSelect={setSelectedStation}
                  mode={mapMode}
                  trains={trainPositions}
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
          </section>
        )}
      </main>
    </div>
  );
}

function MetroMap({ data, routeStations, details, selected, onSelect, mode = "center", trains = [] }) {
  const allStations = data.stations || [];
  const stations = useMemo(() => {
    if (mode !== "center") return allStations;
    // 서울 중심 상자: 강남·홍대·왕십리·서울역 일대를 크게 보기 위한 기본 화면
    return allStations.filter((s) => s.lat >= 37.42 && s.lat <= 37.68 && s.lng >= 126.8 && s.lng <= 127.3);
  }, [allStations, mode]);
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

  const routePoints = (routeStations || [])
    .map((name) => project(name))
    .filter(Boolean)
    .map(([x, y]) => `${x},${y}`)
    .join(" ");

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="metro-map" role="img" aria-label="서울 지하철 노선도">
        {(data.lines || []).map((line) =>
          (line.edges || []).map(([a, b], i) => {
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
          if (!isTransfer && !isSelected && !inRoute) return null;
          const p = project(s.name);
          if (!p) return null;
          return (
            <text
              key={`label-${s.name}`}
              x={p[0] + 8}
              y={p[1] - 8}
              fontSize="11"
              fontWeight="700"
              fill="#1e293b"
              style={{ pointerEvents: "none" }}
            >
              {s.name}
            </text>
          );
        })}
      </svg>
      <p className="note">역 {stations.length}개 · 노선 {data.lines?.length}개 · 출처: {data.source || "-"}</p>
    </div>
  );
}
