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

const MODE_LABELS = {
  WALK: "도보",
  BUS: "버스",
  SUBWAY: "지하철",
  TAXI: "택시",
  EXPRESSBUS: "고속버스",
  TRAIN: "기차",
  AIRPLANE: "항공",
  FERRY: "페리",
};

const EXPRESS_LINES = new Set(["1호선", "4호선", "9호선", "경의중앙선", "수인분당선", "경춘선", "GTX-A"]);

function modeLabel(mode) {
  return MODE_LABELS[String(mode || "").toUpperCase()] || mode || "";
}

function modeColor(mode) {
  const m = String(mode || "").toUpperCase();
  if (m === "BUS") return "#2563eb";
  if (m === "TAXI") return "#d97706";
  if (m === "WALK") return "#059669";
  if (m === "SUBWAY") return "#00a84d";
  return "#475569";
}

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
  const [busRouteInput, setBusRouteInput] = useState("542");
  const [busPositions, setBusPositions] = useState([]);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [ttStation, setTtStation] = useState("");
  const [ttDay, setTtDay] = useState("weekday");
  const [ttData, setTtData] = useState(null);
  const [congStation, setCongStation] = useState("");
  const [congDay, setCongDay] = useState("weekday");
  const [congTime, setCongTime] = useState("");
  const [congData, setCongData] = useState(null);
  const [congTop, setCongTop] = useState(null);
  const [myLocation, setMyLocation] = useState(null);
  const [watchOn, setWatchOn] = useState(false);
  const [focusLoc, setFocusLoc] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [incidentSources, setIncidentSources] = useState(null);
  const [alarmNotice, setAlarmNotice] = useState("");
  const watchIdRef = useRef(null);
  const wsRef = useRef(null);
  const resultRef = useRef(null);
  const reroutedRef = useRef(new Set());
  const [simRouteId, setSimRouteId] = useState(null);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [simProgress, setSimProgress] = useState(0);
  const [simPlaying, setSimPlaying] = useState(false);
  const [simSpeed, setSimSpeed] = useState(1);
  const [navActive, setNavActive] = useState(false);
  const [navVoice, setNavVoice] = useState(true);
  const [navInfo, setNavInfo] = useState(null);
  const navStartRef = useRef(0);
  const lastAnnIdxRef = useRef(-1);
  const lastRerouteRef = useRef(0);
  const [heroRotate, setHeroRotate] = useState(true);
  const [mapRouteMode, setMapRouteMode] = useState("walk");
  const [mapRoute, setMapRoute] = useState(null);
  const [mapRouteMsg, setMapRouteMsg] = useState("");
  const [mapWhen, setMapWhen] = useState("");
  const [mapWeatherPoints, setMapWeatherPoints] = useState([]);
  const [mapCongPoints, setMapCongPoints] = useState([]);
  const [congSegments, setCongSegments] = useState([]);
  const [mapLayerMsg, setMapLayerMsg] = useState("");
  const [showStations, setShowStations] = useState(true);
  const [layerRtCong, setLayerRtCong] = useState(true);
  const [layerFcCong, setLayerFcCong] = useState(true);
  const [layerRtWeather, setLayerRtWeather] = useState(true);
  const [layerFcWeather, setLayerFcWeather] = useState(true);
  const [weatherForecast, setWeatherForecast] = useState([]);
  const [congForecast, setCongForecast] = useState(null);
  const [rtCongByLine, setRtCongByLine] = useState({});
  const [weatherSummary, setWeatherSummary] = useState([]);
  const [rtLineSummary, setRtLineSummary] = useState([]);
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
  const [rtCongStation, setRtCongStation] = useState("");
  const [rtCongData, setRtCongData] = useState(null);

  useEffect(() => {
    loadJson("/api/stations")
      .then((data) => {
        setStations(data.stations || []);
        setIsSample(Boolean(data.is_sample));
        setGraphSource(data.source || "");
        const byName = {};
        (data.details || []).forEach((d) => (byName[d.name] = d));
        setStationDetails(byName);
        // 출발역/도착역은 처음에는 선택하지 않습니다. 사용자가 직접 입력하거나 검색으로 채웁니다.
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
    if ((tab === "lines" || tab === "map" || tab === "search") && !mapData) {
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

  function toggleWatch() {
    if (watchOn) {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setWatchOn(false);
      setMyLocation(null);
      return;
    }
    if (!navigator.geolocation) {
      setError("이 브라우저는 위치 정보를 지원하지 않습니다.");
      return;
    }
    setWatchOn(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const loc = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading ?? null,
          ts: Date.now(),
        };
        setMyLocation((prev) => {
          if (prev && loc.heading == null && (prev.lat !== loc.lat || prev.lng !== loc.lng)) {
            const dy = Math.sin(((loc.lng - prev.lng) * Math.PI) / 180) * Math.cos((prev.lat * Math.PI) / 180);
            const dx = Math.cos((prev.lat * Math.PI) / 180) * Math.sin((loc.lat * Math.PI) / 180) -
              Math.sin((prev.lat * Math.PI) / 180) * Math.cos((loc.lat * Math.PI) / 180) * Math.cos(((loc.lng - prev.lng) * Math.PI) / 180);
            loc.heading = (Math.atan2(dy, dx) * 180) / Math.PI;
            if (loc.heading < 0) loc.heading += 360;
          }
          if (!prev) setFocusLoc(loc);
          return loc;
        });
      },
      () => {
        setError("위치 정보를 가져오지 못했습니다. 브라우저 위치 권한을 확인하세요.");
        setWatchOn(false);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
  }

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchIdRef.current);
    };
  }, []);

  async function search(overrideDisrupted = null, overrides = {}) {
    setError("");
    setLoading(true);
    const payload = {
      engine,
      origin_station: originStation || undefined,
      destination_station: destinationStation || undefined,
      origin: {
        lat: overrides.originLat ?? (originLat === "" ? undefined : Number(originLat)),
        lng: overrides.originLng ?? (originLng === "" ? undefined : Number(originLng)),
        label: originQuery || undefined,
      },
      destination: {
        lat: destLat === "" ? undefined : Number(destLat),
        lng: destLng === "" ? undefined : Number(destLng),
        label: destQuery || undefined,
      },
      deadline: deadline || undefined,
      disrupted_stations: overrideDisrupted ?? disrupted.split(",").map((s) => s.trim()).filter(Boolean),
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

  useEffect(() => {
    resultRef.current = result;
    const ws = wsRef.current;
    if (ws && ws.readyState === 1 && result) {
      const rec = result.routes?.find((r) => r.id === result.recommendation?.recommended_id) || result.routes?.[0];
      ws.send(JSON.stringify({
        route_stations: rec?.stations || [],
        route_lines: rec?.lines || [],
        origin_station: originStation || undefined,
        destination_station: destinationStation || undefined,
        engine,
        include_walk_taxi: includeModes,
        include_weather: includeWeather,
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
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  useEffect(() => {
    let pollTimer = null;
    let ws = null;
    const startPolling = () => {
      if (pollTimer) return;
      const poll = async () => {
        try {
          const data = await loadJson("/api/incidents");
          setIncidents(data.incidents || []);
          setIncidentSources(data.sources || null);
          const cur = resultRef.current;
          const rec = cur?.routes?.find((r) => r.id === cur.recommendation?.recommended_id) || cur?.routes?.[0];
          if (rec) {
            const affected = (data.incidents || []).filter(
              (inc) => !reroutedRef.current.has(inc.id) && (inc.stations || []).some((s) => (rec.stations || []).includes(s))
            );
            if (affected.length) {
              affected.forEach((i) => reroutedRef.current.add(i.id));
              const disrupted = [...new Set(affected.flatMap((i) => i.stations || []))];
              setAlarmNotice(`이동 경로에 영향을 주는 알림을 받아 대안 경로를 다시 추천했습니다: ${affected.map((i) => i.title).join(", ")}`);
              search(disrupted);
            }
          }
        } catch {}
      };
      poll();
      pollTimer = setInterval(poll, 30000);
    };
    try {
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(`${proto}//${location.host}/ws/incidents`);
      wsRef.current = ws;
      ws.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.type === "init" || data.type === "update") {
            setIncidents(data.incidents || []);
            setIncidentSources(data.sources || null);
          } else if (data.type === "reroute") {
            setResult(data.recommendation);
            setAlarmNotice(`이동 경로에 영향을 주는 알림을 받아 대안 경로를 다시 추천했습니다: ${(data.incidents || []).map((i) => i.title).join(", ")}`);
            (data.incidents || []).forEach((i) => reroutedRef.current.add(i.id));
            setTimeout(() => document.querySelector(".route-cards")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
          } else if (data.type === "affected") {
            setAlarmNotice(`이동 경로에 영향을 주는 알림: ${(data.incidents || []).map((i) => i.title).join(", ")}`);
          }
        } catch {}
      };
      ws.onerror = () => startPolling();
      ws.onclose = () => startPolling();
    } catch {
      startPolling();
    }
    return () => {
      if (pollTimer) clearInterval(pollTimer);
      if (ws) ws.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function computeMapRoute() {
    if (!originLat || !destLat) {
      setMapRouteMsg("출발지와 도착지를 먼저 검색해 선택하세요.");
      return;
    }
    try {
      if (mapRouteMode === "transit") {
        const data = await loadJson("/api/routes/recommend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            engine: "auto",
            origin: { lat: Number(originLat), lng: Number(originLng), label: originQuery || undefined },
            destination: { lat: Number(destLat), lng: Number(destLng), label: destQuery || undefined },
            origin_station: originStation || undefined,
            destination_station: destinationStation || undefined,
            include_walk_taxi: false,
            include_weather: false,
          }),
        });
        const rec = data.routes?.find((r) => r.id === data.recommendation?.recommended_id) || data.routes?.[0];
        const geometry = (rec?.stations || []).map((n) => stationDetails[n]).filter(Boolean).map((s) => [s.lat, s.lng]);
        setMapRoute({
          geometry,
          distance_km: rec?.distance_km || null,
          duration_min: rec?.total_time_min || null,
          source: rec?.source || "",
          fallback: false,
          mode: "transit",
          instructions: (rec?.segments || []).map((s) => ({
            instruction: `${modeLabel(s.mode)} ${s.line || ""} ${s.from} → ${s.to}`,
            distance_km: s.distance_km,
            time_min: s.time_min,
          })),
        });
        setResult(data);
      } else {
        const data = await loadJson("/api/maps/route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            origin: { lat: Number(originLat), lng: Number(originLng), label: originQuery || undefined },
            destination: { lat: Number(destLat), lng: Number(destLng), label: destQuery || undefined },
            mode: mapRouteMode,
          }),
        });
        setMapRoute(data);
      }
      setMapRouteMsg("");
    } catch (e) {
      setMapRouteMsg(e.message);
    }
  }

  async function loadMapWeatherCongestion() {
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
          try {
            const segData = await loadJson(`/api/congestion/segments?day=${day}&time=${encodeURIComponent(time)}&min_rate=80`);
            setCongSegments(segData.segments || []);
          } catch {
            setCongSegments([]);
          }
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

  useEffect(() => {
    if (!navActive || !myLocation || !result) return;
    const rec = result.routes?.find((r) => r.id === result.recommendation?.recommended_id) || result.routes?.[0];
    if (!rec?.stations?.length) return;
    const coords = rec.stations.map((n) => stationDetails[n]).filter(Boolean);
    if (coords.length !== rec.stations.length || coords.length < 2) return;
    const toXY = (lat, lng) => [
      (lng - myLocation.lng) * 111320 * Math.cos((myLocation.lat * Math.PI) / 180),
      (lat - myLocation.lat) * 110540,
    ];
    let nearestIdx = 0;
    let nearestDist = Infinity;
    coords.forEach((c, i) => {
      const [x, y] = toXY(c.lat, c.lng);
      const d = x * x + y * y;
      if (d < nearestDist) { nearestDist = d; nearestIdx = i; }
    });
    let deviation = Infinity;
    for (let i = 0; i < coords.length - 1; i++) {
      const [ax, ay] = toXY(coords[i].lat, coords[i].lng);
      const [bx, by] = toXY(coords[i + 1].lat, coords[i + 1].lng);
      const dx = bx - ax; const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.min(1, Math.max(0, (-ax * dx - ay * dy) / len2));
      const px = ax + dx * t; const py = ay + dy * t;
      deviation = Math.min(deviation, Math.hypot(px, py));
    }
    let remainingMin = rec.total_time_min || 0;
    const segs = rec.segments || [];
    if (segs.length) {
      remainingMin = 0;
      let started = false;
      for (const seg of segs) {
        const segStations = seg.stations || [];
        const posInSeg = segStations.indexOf(rec.stations[nearestIdx]);
        if (!started) {
          if (posInSeg < 0) continue;
          started = true;
          const intervals = Math.max(segStations.length - 1, 1);
          remainingMin += (seg.time_min ?? 0) * ((intervals - posInSeg) / intervals);
        } else {
          remainingMin += seg.time_min || 0;
        }
      }
      if (!started) remainingMin = rec.total_time_min || 0;
    }
    const nextStation = nearestIdx < rec.stations.length - 1 ? rec.stations[nearestIdx + 1] : null;
    const guidance = nextStation ? `다음 역은 ${nextStation}입니다.` : "도착역에 도착했습니다.";
    setNavInfo({
      current: rec.stations[nearestIdx],
      next: nextStation,
      remainingStations: Math.max(rec.stations.length - 1 - nearestIdx, 0),
      remainingMin: Math.round(remainingMin),
      deviationM: Math.round(deviation),
      guidance,
    });
    if (nearestIdx !== lastAnnIdxRef.current) {
      lastAnnIdxRef.current = nearestIdx;
      if (navVoice) {
        try {
          const u = new SpeechSynthesisUtterance(guidance);
          u.lang = "ko-KR";
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(u);
        } catch {}
      }
    }
    if (deviation > 300 && Date.now() - lastRerouteRef.current > 60000) {
      lastRerouteRef.current = Date.now();
      setAlarmNotice(`경로에서 약 ${Math.round(deviation)}m 벗어났습니다. 현재 위치에서 대안 경로를 다시 추천했습니다.`);
      search(null, { originLat: myLocation.lat, originLng: myLocation.lng });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myLocation, navActive, result, stationDetails, navVoice]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const picked = WEATHER_CITIES.filter((c) => ["서울", "부산", "대전", "제주"].includes(c[0]));
      const results = [];
      for (const [name, lat, lng] of picked) {
        try {
          const data = await loadJson(`/api/weather?lat=${lat}&lng=${lng}`);
          if (!cancelled && data.weather) results.push({ name, ...data.weather });
        } catch {}
      }
      if (!cancelled) setWeatherSummary(results);
      const lineResults = [];
      for (const line of ["2", "4", "5", "7"]) {
        try {
          const data = await loadJson(`/api/realtime/congestion?line=${line}`);
          lineResults.push({ line, rate: data.avg_congestion_rate ?? null });
        } catch {
          lineResults.push({ line, rate: null });
        }
      }
      if (!cancelled) setRtLineSummary(lineResults);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (result?.recommendation?.recommended_id) {
      setSelectedRouteId(result.recommendation.recommended_id);
    }
  }, [result?.recommendation?.recommended_id]);

  async function loadTimetable(station, day) {
    const target = (station || "").trim();
    if (!target) return;
    try {
      const data = await loadJson(`/api/stations/${encodeURIComponent(target)}/timetable?day=${day}`);
      setTtData(data);
    } catch (e) {
      setTtData({ station: target, available: false, message: e.message, lines: [] });
    }
  }

  async function loadCongestion() {
    if (!congStation.trim()) return;
    try {
      const qs = new URLSearchParams({ station: congStation.trim(), day: congDay });
      if (congTime) qs.set("time", congTime);
      setCongData(await loadJson(`/api/congestion/history?${qs.toString()}`));
    } catch (e) {
      setCongData({ available: false, message: e.message, rows: [] });
    }
  }

  async function loadCongestionTop() {
    try {
      const qs = new URLSearchParams({ day: congDay, limit: "10" });
      if (congTime) qs.set("time", congTime);
      setCongTop(await loadJson(`/api/congestion/history/top?${qs.toString()}`));
    } catch (e) {
      setCongTop({ available: false, message: e.message, stations: [] });
    }
  }

  async function loadTrainPositions() {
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
        setTrainMessage(data.message || data.errors?.[0] || "열차 위치를 불러올 수 없습니다.");
      }
    } catch (e) {
      setTrainMessage(e.message);
    }
  }

  async function loadBusPositions() {
    const route = busRouteInput.trim();
    if (!route) return;
    try {
      const data = await loadJson(`/api/realtime/bus-positions?route=${encodeURIComponent(route)}&city_code=11`);
      if (data.enabled) {
        setBusPositions(data.positions || []);
        setStopMessage(`버스 ${route}번 ${data.positions?.length || 0}대 위치를 불러왔습니다.`);
      } else {
        setStopMessage(data.message || "버스 위치를 불러올 수 없습니다.");
      }
    } catch (e) {
      setStopMessage(e.message);
    }
  }

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      loadTrainPositions();
      if (busRouteInput.trim()) loadBusPositions();
    }, 30000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh, busRouteInput]);

  useEffect(() => {
    if (!simPlaying) return;
    const timer = setInterval(() => {
      setSimProgress((p) => {
        const next = p + 0.1 / (12 / simSpeed);
        if (next >= 1) {
          setSimPlaying(false);
          return 1;
        }
        return next;
      });
    }, 100);
    return () => clearInterval(timer);
  }, [simPlaying, simSpeed]);

  function startSimulation(route) {
    setSimRouteId(route.id);
    setSimProgress(0);
    setSimPlaying(true);
    setTimeout(() => {
      document.getElementById("simulation-panel")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
  }

  async function loadStationCongestion() {
    if (!rtCongStation.trim()) return;
    try {
      const data = await loadJson(`/api/realtime/congestion/station?station=${encodeURIComponent(rtCongStation.trim())}&line=${rtLine}`);
      setRtCongData(data);
    } catch (e) {
      setRtCongData({ available: false, message: e.message, trains: [] });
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

  const simRoute = result?.routes?.find((r) => r.id === simRouteId) || null;
  const simSegments = simRoute?.segments || [];
  const simTotal = simRoute?.total_time_min || 0;
  const simElapsed = Math.round(simProgress * simTotal);
  let simCurrentSeg = simSegments[0] || null;
  {
    let acc = 0;
    for (const seg of simSegments) {
      const d = seg.time_min ?? (simTotal / Math.max(simSegments.length, 1));
      if (simElapsed < acc + d) {
        simCurrentSeg = seg;
        break;
      }
      acc += d;
      simCurrentSeg = seg;
    }
  }

  const navRoute = result?.routes?.find((r) => r.id === result.recommendation?.recommended_id) || result?.routes?.[0] || null;
  const selectedRoute = result?.routes?.find((r) => r.id === selectedRouteId) || navRoute;
  const selectedRouteStations = selectedRoute?.stations || [];

  return (
    <div className="app">
      <header className="hero">
        <h1>넥스트패스(NextPath)</h1>
        <p>
          <strong>새로운 경로를 탐색하여 희망의 길로 안내하다.</strong><br />다양한 변수로 교통 문제를, 여러 우회 대응방안을 자동 구성하여 시간·환승·혼잡 기준으로 비교합니다.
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
            ["lines", "노선도"],
            ["map", "지도 전용"],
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
                <button type="button" className="secondary" onClick={() => setHeroRotate((v) => !v)}>{heroRotate ? "회전 멈춤" : "회전 재개"}</button>
                <span className="hero3d-badge">{isSample ? "샘플" : `실제 데이터 · 역 ${stations.length}개`}</span>
              </div>
              {mapData ? (
                <MetroMap3D
                  data={mapData}
                  routeStations={routeStations}
                  selected={selectedStation}
                  onSelect={setSelectedStation}
                  mode="center"
                  trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc}
                  showAllLabels={showAllLabels}
                  busStops={showBus ? busStops : []}
                  taxiStands={showTaxi ? taxiStands : []}
                  variant="hero" autoRotate={heroRotate} congestionPoints={mapCongPoints} congestionSegments={congSegments}
                />
              ) : (
                <p className="note">3D 노선도를 불러오는 중...</p>
              )}
            </section>

            <section className="card incident-panel">
              <h2>실시간 운행 알람</h2>
              <p className="note">
                {incidentSources?.seoul_metro_ntce?.ok
                  ? `운행 알림 ${incidents.length}건 · ${incidentSources.seoul_metro_ntce.message}`
                  : `알림 소스 상태: ${incidentSources?.seoul_metro_ntce?.message || "연결 중..."}`}
              </p>
              {alarmNotice && <div className="weather-alert level-high"><strong>경로 영향</strong><span>{alarmNotice}</span></div>}
              {incidents.length === 0 ? (
                <p className="note">현재 활성 알림이 없습니다. 사고·지연이 발생하면 여기에 실시간으로 표시됩니다.</p>
              ) : (
                incidents.slice(0, 5).map((inc) => (
                  <div key={inc.id} className={`weather-alert ${/사고|중단/.test(inc.title || "") ? "level-high" : /지연/.test(inc.title || "") ? "level-warning" : "level-info"}`}>
                    <strong>{inc.title || "운행 알림"}</strong>
                    <span>
                      {inc.message || ""} {(inc.lines || []).join(" · ")} {(inc.stations || []).join(", ")}
                    </span>
                  </div>
                ))
              )}
            </section>

            <div className="dashboard-grid"><div className="dash-side">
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
                  <input list="stations-list" value={originStation} onChange={(e) => setOriginStation(e.target.value)} placeholder="출발역을 입력하세요 (예: 강남)" />
                </label>
                <label>
                  도착역
                  <input list="stations-list" value={destinationStation} onChange={(e) => setDestinationStation(e.target.value)} placeholder="도착역을 입력하세요 (예: 홍대입구)" />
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

              <button type="button" className="primary" onClick={() => search()} disabled={loading}>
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

            </div><div className="dash-main">
{!result && (
              <div className="data-panels">
                <section className="card data-panel-card">
                  <h3>실시간 날씨 요약</h3>
                  {weatherSummary.length ? (
                    weatherSummary.map((w) => (
                      <p key={w.name} className="segment">
                        <strong>{w.name}</strong> · {w.condition || "-"} {w.temp_c ?? "-"}°C · 강수확률 {w.precip_prob_pct ?? "-"}% · 바람 {w.wind_ms ?? "-"}m/s
                      </p>
                    ))
                  ) : (
                    <p className="note">날씨를 불러오는 중...</p>
                  )}
                  <p className="note">출처: {weatherSummary[0]?.source || "-"} · 전국 날씨는 데이터 상태 탭에서 확인하세요.</p>
                </section>
                <section className="card data-panel-card">
                  <h3>실시간 혼잡도 (노선별)</h3>
                  {rtLineSummary.length ? (
                    rtLineSummary.map((r) => (
                      <p key={r.line} className="segment">
                        <span className="cong-badge" style={{ background: r.rate == null ? "#94a3b8" : r.rate >= 150 ? "#dc2626" : r.rate >= 110 ? "#ea580c" : r.rate >= 80 ? "#d97706" : "#16a34a" }}>
                          {r.rate == null ? "정보 없음" : `${r.rate}%`}
                        </span>{" "}
                        {r.line}호선{r.rate == null ? " · 공공데이터 활용신청이 필요합니다" : ""}
                      </p>
                    ))
                  ) : (
                    <p className="note">혼잡도를 불러오는 중...</p>
                  )}
                  <p className="note">
                    실시간 혼잡도는{" "}
                    <a href="https://www.data.go.kr/data/15179296/openapi.do" target="_blank" rel="noreferrer">
                      서울교통공사 실시간 지하철 혼잡도(15179296)
                    </a>
                    에서 활용신청 후 표시됩니다. 이력 평균 혼잡도는{" "}
                    <a href="https://www.data.go.kr/data/15071311/fileData.do" target="_blank" rel="noreferrer">
                      지하철혼잡도정보(15071311)
                    </a>{" "}
                    파일을 받아 04_데이터셋/raw/seoul_congestion.csv 에 저장하면 지도에 표시됩니다.
                  </p>
                </section>
                <section className="card data-panel-card">
                  <h3>운행 알람 요약</h3>
                  {incidents.length ? (
                    incidents.slice(0, 4).map((inc) => (
                      <p key={inc.id} className="segment">
                        <strong>{inc.title || "운행 알림"}</strong> {(inc.lines || []).join(" · ")}
                      </p>
                    ))
                  ) : (
                    <p className="note">현재 활성 알림이 없습니다. {incidentSources?.seoul_metro_ntce?.message || ""}</p>
                  )}
                </section>
                <section className="card data-panel-card">
                  <h3>이동 데이터 안내</h3>
                  <p className="segment">왼쪽에서 출발역과 도착역을 입력하고 경로를 찾으면 대안 비교, 구간 시간, 요금, 시뮬레이션과 실시간 내비게이션을 사용할 수 있습니다.</p>
                  <p className="note">지도 전용 탭에서는 실제 보도·도로 경로와 방향 화살표를 확인할 수 있습니다.</p>
                </section>
              </div>
            )}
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
                  {simRoute && (
                    <section className="sim-panel" id="simulation-panel">
                      <div className="sim-head">
                        <div>
                          <h3>경로 시뮬레이션</h3>
                          <p>{(simRoute.lines || []).join(" → ") || simRoute.source} · 총 {simTotal}분 · {(simRoute.stations || []).length}개 역 경유</p>
                        </div>
                        <div className="sim-controls">
                          <button type="button" className="secondary" onClick={() => { if (simProgress >= 1) setSimProgress(0); setSimPlaying((p) => !p); }}>
                            {simPlaying ? "일시정지" : "재생"}
                          </button>
                          <button type="button" className="secondary" onClick={() => { setSimProgress(0); setSimPlaying(false); }}>처음부터</button>
                          {[1, 2, 4].map((s) => (
                            <button key={s} type="button" className={simSpeed === s ? "secondary active-btn" : "secondary"} onClick={() => setSimSpeed(s)}>{s}x</button>
                          ))}
                        </div>
                      </div>
                      <div className="sim-track">
                        <div className="sim-fill" style={{ width: `${simProgress * 100}%` }} />
                        {(simRoute.stations || []).map((st, i) => {
                          const left = (simRoute.stations.length > 1 ? (i / (simRoute.stations.length - 1)) * 100 : 0);
                          return (
                            <span key={i} className={i / Math.max(simRoute.stations.length - 1, 1) <= simProgress ? "sim-dot visited" : "sim-dot"} style={{ left: `${left}%` }} title={st} />
                          );
                        })}
                        <span className="sim-marker" style={{ left: `${simProgress * 100}%` }}>{modeLabel(simCurrentSeg?.mode)}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={Math.round(simProgress * 100)}
                        onChange={(e) => { setSimProgress(Number(e.target.value) / 100); setSimPlaying(false); }}
                      />
                      <p className="sim-status">
                        현재 구간: {modeLabel(simCurrentSeg?.mode)} {simCurrentSeg?.line || ""} {simCurrentSeg?.from || ""} → {simCurrentSeg?.to || ""} ·
                        경과 {simElapsed}분 · 남은 {Math.max(simTotal - simElapsed, 0)}분 · 예상 도착 {simRoute.expected_arrival || "-"}
                      </p>
                    </section>
                  )}
                  {result.routes?.length > 0 ? (
                  <>
                  {mapData && (
                  <>
                    <div className="result-map-head">
                      <h3>경로 지도</h3>
                      <span className="note">결과 카드를 클릭하면 해당 경로가 지도에 표시됩니다.</span>
                    </div>
                    <SubwayLeafletMap
                      data={mapData}
                      routeStations={selectedRouteStations}
                      selected={selectedStation}
                      onSelect={setSelectedStation}
                      mode={mapMode}
                      trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc}
                      showAllLabels={showAllLabels}
                      busStops={showBus ? busStops : []}
                      taxiStands={showTaxi ? taxiStands : []}
                      visibleLines={effectiveLines} congestionSegments={congSegments} congestionPoints={mapCongPoints}
                      weatherPoints={mapWeatherPoints}
                      compact
                    />
                  </>
                )}
                  <div className="route-cards">
                    {result.routes.map((r, idx) => {
                      const maxScore = Math.max(...result.routes.map((x) => x.score_min || x.total_time_min || 1), 1);
                      const score = r.score_min || r.total_time_min || 0;
                      const pct = Math.max(8, Math.round((score / maxScore) * 100));
                      const isRec = r.id === result.recommendation?.recommended_id;
                      return (
                        <article key={r.id} className={isRec ? "route-card recommended" : r.id === selectedRouteId ? "route-card selected" : "route-card"} onClick={() => setSelectedRouteId(r.id)} style={{ cursor: "pointer" }}>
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
                            <span>요금 {r.fare_krw || r.fare ? `${(r.fare_krw || r.fare).toLocaleString()}원` : "-"}{r.fare_estimated ? " (추정)" : ""}</span>
                            {r.distance_km != null && <span>거리 {r.distance_km}km</span>}
                            {r.time_estimated && <span>시간 추정</span>}
                            <span>교통 {r.traffic_label || "-"}</span>
                            <span>차질 포함 {r.includes_disrupted ? "예" : "아니오"}</span>
                            {r.modes?.length > 0 && <span>이동수단 {[...new Set(r.modes)].map(modeLabel).join("+")}</span>}
                            <span>점수 {score}분</span>
                            {r.weather_penalty_min > 0 && <span>날씨 패널티 +{r.weather_penalty_min}분</span>}
                          </div>
                          <div className="score-track">
                            <span style={{ width: `${pct}%` }} />
                          </div>
                          <button type="button" className="secondary sim-btn" onClick={() => startSimulation(r)}>시뮬레이션 재생</button><details>
                            <summary>구간 상세</summary>
                            {(r.segments || []).map((seg, i) => (
                              <p key={i} className="segment">
                                <span className="line-badge" style={{ background: seg.line?.includes("급행") ? "#dc2626" : modeColor(seg.mode) }}>
                                  {modeLabel(seg.mode)}{seg.line ? ` ${seg.line}` : ""}
                                </span>{" "}
                                {seg.from} → {seg.to} ({(seg.stations || []).join(" → ")}{seg.time_min != null && <span> · {seg.time_min}분</span>}{seg.distance_km != null && <span> · {seg.distance_km}km</span>})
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
                  </>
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
            </div></div>
          </>
        )}

        {tab === "map" && (
          <section className="card">
            <h2>지도 전용 · 위치 검색과 경로</h2>
            <p className="note">
              출발지와 도착지를 주소·장소로 검색하면 실제 보도·도로 경로가 지도 위에 표시되고, 방향 화살표가 이동 방향을 알려줍니다.
            </p>
            <div className="grid2">
              <label>
                출발지 검색
                <div className="fav-row">
                  <input value={originQuery} onChange={(e) => setOriginQuery(e.target.value)} placeholder="예: 강남역, 서울특별시 강남구 ..." />
                  <button type="button" className="secondary" onClick={() => searchPlace("origin")}>검색</button>
                </div>
              </label>
              <label>
                도착지 검색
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
            <div className="grid2">
              <label>
                출발역 (직접 입력)
                <input list="stations-list" value={originStation} onChange={(e) => setOriginStation(e.target.value)} placeholder="출발역을 입력하세요 (예: 강남)" />
              </label>
              <label>
                도착역 (직접 입력)
                <input list="stations-list" value={destinationStation} onChange={(e) => setDestinationStation(e.target.value)} placeholder="도착역을 입력하세요 (예: 홍대입구)" />
              </label>
            </div>
            <div className="map-controls">
              {[
                ["walk", "도보"],
                ["drive", "자동차·택시"],
                ["transit", "대중교통"],
              ].map(([key, label]) => (
                <button key={key} type="button" className={mapRouteMode === key ? "secondary active-btn" : "secondary"} onClick={() => setMapRouteMode(key)}>
                  {label}
                </button>
              ))}
              <button type="button" className="secondary" onClick={() => computeMapRoute()}>길찾기</button>
              <button type="button" className="secondary" onClick={toggleWatch}>{watchOn ? "내 위치 끄기" : "내 위치 켜기"}</button>
              <button type="button" className="secondary" disabled={!myLocation} onClick={() => myLocation && setFocusLoc({ ...myLocation, ts: Date.now() })}>
                내 위치로 이동
              </button>
              <label className="checkline">
                <input type="checkbox" checked={showAllLabels} onChange={(e) => setShowAllLabels(e.target.checked)} />
                전체 역이름
              </label>
              <input
                type="datetime-local"
                value={mapWhen}
                onChange={(e) => setMapWhen(e.target.value)}
                style={{ maxWidth: 220 }}
                aria-label="날씨 혼잡도 기준 시간"
              />
              <button type="button" className="secondary" onClick={() => loadMapWeatherCongestion()}>
                날씨·혼잡도 지도에 표시
              </button>
              <label className="checkline">
                <input type="checkbox" checked={showStations} onChange={(e) => setShowStations(e.target.checked)} />
                역 표시
              </label>
              <label className="checkline">
                <input type="checkbox" checked={layerRtCong} onChange={(e) => setLayerRtCong(e.target.checked)} />
                실시간 혼잡도
              </label>
              <label className="checkline">
                <input type="checkbox" checked={layerFcCong} onChange={(e) => setLayerFcCong(e.target.checked)} />
                시간별 혼잡도 예측
              </label>
              <label className="checkline">
                <input type="checkbox" checked={layerRtWeather} onChange={(e) => setLayerRtWeather(e.target.checked)} />
                실시간 날씨
              </label>
              <label className="checkline">
                <input type="checkbox" checked={layerFcWeather} onChange={(e) => setLayerFcWeather(e.target.checked)} />
                시간별 날씨 예측
              </label>
            </div>
            {myLocation && (
              <p className="note">
                내 위치 정확도 약 {Math.round(myLocation.accuracy || 0)}m · {new Date(myLocation.ts).toLocaleTimeString()}
                {myLocation.heading != null ? ` · 방향 ${Math.round(myLocation.heading)}°` : ""}
              </p>
            )}
            {mapRouteMsg && <p className="warning">{mapRouteMsg}</p>}
            {mapLayerMsg && <p className="note">{mapLayerMsg}</p>}
            {mapRoute && (
              <p className="note">
                경로 {mapRoute.distance_km ?? "-"}km · {mapRoute.duration_min ?? "-"}분 · 출처 {mapRoute.source}
                {mapRoute.fallback ? " (직선 대체 표시)" : ""}
                {mapRoute.warning ? ` · ${mapRoute.warning}` : ""}
              </p>
            )}
            {mapData ? (
              <SubwayLeafletMap
                data={mapData}
                routeStations={routeStations}
                selected={selectedStation}
                onSelect={setSelectedStation}
                mode={mapMode}
                trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc}
                showAllLabels={showAllLabels}
                busStops={showBus ? busStops : []}
                taxiStands={showTaxi ? taxiStands : []}
                visibleLines={effectiveLines} congestionSegments={congSegments} congestionPoints={mapCongPoints}
                showStations={showStations}
                rtCongestionByLine={rtCongByLine}
                routeGeometry={mapRoute?.geometry || null}
                routeMode={mapRoute?.mode || ""}
                weatherPoints={mapWeatherPoints}
              />
            ) : (
              <p>지도 데이터를 불러오는 중...</p>
            )}
            {weatherForecast.length > 0 && (
              <div className="tt-result">
                <h3>시간별 날씨 예측</h3>
                <div className="weather-forecast">
                  {weatherForecast.map((f, i) => (
                    <span key={i} className="forecast-chip">
                      {String(f.time || "").slice(11, 16)} · {f.condition || "-"} {f.temp_c ?? "-"}° · 강수 {f.precip_prob_pct ?? "-"}%
                    </span>
                  ))}
                </div>
              </div>
            )}
            {congForecast?.available && (
              <div className="tt-result">
                <h3>{congForecast.station} 시간별 혼잡도 예측 (이력 평균)</h3>
                {(congForecast.forecast || []).map((f, i) => (
                  <p key={i} className="segment">
                    <span className="cong-badge" style={{ background: f.congestion_rate >= 150 ? "#dc2626" : f.congestion_rate >= 110 ? "#ea580c" : f.congestion_rate >= 80 ? "#d97706" : "#16a34a" }}>
                      {f.congestion_rate}%
                    </span>{" "}
                    {f.slot} · {f.congestion_label} · {(f.lines || []).join(", ")}
                  </p>
                ))}
              </div>
            )}
            {mapCongPoints.length > 0 && (
              <p className="note">
                이 시간대 가장 혼잡한 역: {[...mapCongPoints].sort((a, b) => b.congestion_rate - a.congestion_rate).slice(0, 5).map((p) => `${p.station} ${p.congestion_rate}%`).join(" · ")}
              </p>
            )}
            {selectedStation && (
              <div className="selected-station">
                <strong>선택역: {selectedStation}</strong>
                <button type="button" className="secondary" onClick={() => setOriginStation(selectedStation)}>출발역으로</button>
                <button type="button" className="secondary" onClick={() => setDestinationStation(selectedStation)}>도착역으로</button>
              </div>
            )}
            {navRoute && (
              <div className="tt-result nav-panel">
                <h3>실시간 내비게이션</h3>
                <div className="map-controls">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      if (!navActive) {
                        navStartRef.current = Date.now();
                        lastAnnIdxRef.current = -1;
                      }
                      setNavActive((v) => !v);
                    }}
                  >
                    {navActive ? "내비게이션 종료" : "내비게이션 시작"}
                  </button>
                  <label className="checkline">
                    <input type="checkbox" checked={navVoice} onChange={(e) => setNavVoice(e.target.checked)} />
                    음성 안내
                  </label>
                </div>
                {navActive ? (
                  navInfo ? (
                    <p className="segment">
                      현재 {navInfo.current} · 다음 {navInfo.next || "도착"} · 남은 {navInfo.remainingStations}개 역 · 약 {navInfo.remainingMin}분
                      <br />
                      {navInfo.guidance} (경로 이탈 거리 약 {navInfo.deviationM}m)
                    </p>
                  ) : (
                    <p className="note">내 위치 실시간을 켜면 안내가 시작됩니다.</p>
                  )
                ) : (
                  <p className="note">먼저 경로를 검색한 뒤 시작하면 다음 역과 남은 시간을 실시간으로 안내합니다. 경로에서 300m 이상 벗어나면 자동으로 다시 추천합니다.</p>
                )}
              </div>
            )}
            {mapRoute?.instructions?.length > 0 && (
              <div className="tt-result">
                <h3>이동 안내</h3>
                {mapRoute.instructions.map((ins, i) => (
                  <p key={i} className="segment">
                    {i + 1}. {ins.instruction} {ins.distance_km != null ? `· ${ins.distance_km}km` : ""} {ins.time_min != null ? `· ${ins.time_min}분` : ""}
                    {ins.street ? ` · ${ins.street}` : ""}
                  </p>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "lines" && (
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
              <div className="fav-row" style={{ flexBasis: "100%" }}>
                <input value={busRouteInput} onChange={(e) => setBusRouteInput(e.target.value)} placeholder="버스 노선번호 (예: 542)" />
                <button type="button" className="secondary" onClick={() => loadBusPositions()}>버스 위치 조회</button>
              </div>
              <label className="checkline">
                <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
                실시간 위치 자동 갱신 (30초)
              </label>
              <button type="button" className="secondary" onClick={toggleWatch}>
                {watchOn ? "내 위치 실시간 끄기" : "내 위치 실시간 켜기"}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={!myLocation}
                onClick={() => myLocation && setFocusLoc({ ...myLocation, ts: Date.now() })}
              >
                내 위치로 이동
              </button>
              {myLocation && (
                <p className="note">
                  내 위치 갱신됨 · 정확도 약 {Math.round(myLocation.accuracy || 0)}m · {new Date(myLocation.ts).toLocaleTimeString()}
                </p>
              )}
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
                      <span className="line-dot" style={{ background: color }} />{EXPRESS_LINES.has(name) && <span className="train-type express">급행</span>}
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
                  mode={mapMode} visibleLines={effectiveLines} congestionSegments={congSegments} congestionPoints={mapCongPoints}
                  trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc}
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
                  mode={mapMode} visibleLines={effectiveLines} congestionSegments={congSegments} congestionPoints={mapCongPoints}
                  trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc}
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
                  mode={mapMode} visibleLines={effectiveLines} congestionSegments={congSegments} congestionPoints={mapCongPoints}
                  trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc}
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
                <button type="button" className="secondary" onClick={() => { setTtStation(selectedStation); loadTimetable(selectedStation, ttDay); }}>
                  운행시간 보기 ({ttDay === "weekday" ? "평일" : ttDay === "saturday" ? "토요일" : "일요일·공휴일"})
                </button>
              </div>
            )}
            {ttData?.station === selectedStation && (
              <div className="tt-result">
                <strong>{ttData.station} 운행시간</strong>
                {ttData.available ? (
                  (ttData.lines || []).map((l, i) => (
                    <p key={i} className="segment">
                      <span className={l.train_type === "express" ? "train-type express" : "train-type local"}>{l.train_type_label || "미구분"}</span> {l.line} {l.direction} · 첫차 {l.first} ~ 막차 {l.last} · {l.count}회
                      {l.next?.length ? ` · 다음 ${l.next.join(", ")}` : ""}
                    </p>
                  ))
                ) : (
                  <p className="note">{ttData.message || "운행시간 데이터가 없습니다."}</p>
                )}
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

            <h3>역사 실시간 혼잡도 (도착 열차 기준)</h3>
            <div className="fav-row">
              <input list="stations-list" value={rtCongStation} onChange={(e) => setRtCongStation(e.target.value)} placeholder="역 이름" />
              <button type="button" className="secondary" onClick={() => loadStationCongestion()}>역 혼잡도 조회</button>
            </div>
            {rtCongData && (
              <div className="tt-result">
                {rtCongData.trains?.length > 0 ? (
                  <>
                    <strong>{rtCongData.station} 도착 예정 열차 평균 혼잡도 {rtCongData.avg_congestion_rate}%</strong>
                    {(rtCongData.trains || []).map((t, i) => (
                      <p key={i} className="segment">
                        <span className="cong-badge" style={{ background: t.avg_rate >= 150 ? "#dc2626" : t.avg_rate >= 110 ? "#ea580c" : t.avg_rate >= 80 ? "#d97706" : "#16a34a" }}>
                          {t.avg_rate}%
                        </span>{" "}
                        {t.train_no || "열차"} · 현재 {t.station || "-"} → 다음 {t.next_station || "-"}
                        {t.car_grades?.length ? ` · 칸 등급 ${t.car_grades.join(", ")}` : ""}
                      </p>
                    ))}
                    <p className="note">{rtCongData.note}</p>
                  </>
                ) : (
                  <p className="note">{rtCongData.message || "조회된 열차가 없습니다. (혼잡도 API 활용신청이 필요할 수 있습니다)"}</p>
                )}
              </div>
            )}

            <h3>역별 운행시간</h3>
            <div className="map-controls">
              {[
                ["weekday", "평일"],
                ["saturday", "토요일"],
                ["sunday_holiday", "일요일·공휴일"],
              ].map(([key, label]) => (
                <button key={key} type="button" className={ttDay === key ? "secondary active-btn" : "secondary"} onClick={() => setTtDay(key)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="fav-row">
              <input list="stations-list" value={ttStation} onChange={(e) => setTtStation(e.target.value)} placeholder="역 이름" />
              <button type="button" className="secondary" onClick={() => loadTimetable(ttStation, ttDay)}>운행시간 조회</button>
            </div>
            {ttData && (
              <div className="tt-result">
                <strong>{ttData.station}</strong>
                {ttData.available ? (
                  (ttData.lines || []).map((l, i) => (
                    <p key={i} className="segment">
                      <span className={l.train_type === "express" ? "train-type express" : "train-type local"}>{l.train_type_label || "미구분"}</span> {l.line} {l.direction} · 첫차 {l.first} ~ 막차 {l.last} · {l.count}회
                      {l.next?.length ? ` · 다음 ${l.next.join(", ")}` : ""}
                    </p>
                  ))
                ) : (
                  <p className="note">{ttData.message || "운행시간 데이터가 없습니다."}</p>
                )}
              </div>
            )}

            <h3>요일·시간·역별 혼잡도</h3>
            <div className="map-controls">
              {[
                ["weekday", "평일"],
                ["saturday", "토요일"],
                ["sunday_holiday", "일요일·공휴일"],
              ].map(([key, label]) => (
                <button key={key} type="button" className={congDay === key ? "secondary active-btn" : "secondary"} onClick={() => setCongDay(key)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="fav-row">
              <input list="stations-list" value={congStation} onChange={(e) => setCongStation(e.target.value)} placeholder="역 이름" />
              <input type="time" value={congTime} onChange={(e) => setCongTime(e.target.value)} style={{ maxWidth: 150 }} />
              <button type="button" className="secondary" onClick={() => loadCongestion()}>혼잡도 조회</button>
              <button type="button" className="secondary" onClick={() => loadCongestionTop()}>가장 혼잡한 역</button>
            </div>
            {congData && (
              <div className="tt-result">
                {congData.available ? (
                  <>
                    <strong>{congData.station} · {congData.slot} 구간 평균 혼잡도</strong>
                    {(congData.rows || []).map((r, i) => (
                      <p key={i} className="segment">
                        <span className="cong-badge" style={{ background: r.congestion_rate >= 150 ? "#dc2626" : r.congestion_rate >= 110 ? "#ea580c" : r.congestion_rate >= 80 ? "#d97706" : "#16a34a" }}>
                          {r.congestion_rate}%
                        </span>{" "}
                        {r.line} {r.direction} · {r.congestion_label}
                      </p>
                    ))}
                  </>
                ) : (
                  <p className="note">{congData.message || "이 조건의 혼잡도 데이터가 없습니다."}</p>
                )}
              </div>
            )}
            {congTop?.available && (
              <div className="tt-result">
                <strong>가장 혼잡한 역 Top 10 ({congTop.day_code})</strong>
                {(congTop.stations || []).map((s, i) => (
                  <p key={i} className="segment">
                    {i + 1}. {s.station} · {s.congestion_rate}% ({s.congestion_label})
                  </p>
                ))}
              </div>
            )}
            {congTop && !congTop.available && <p className="note">{congTop.message}</p>}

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

function MetroMap({ data, routeStations, details, selected, onSelect, mode = "center", trains = [], showAllLabels = false, busStops = [], taxiStands = [], visibleLines = null, myLocation = null, focusLocation = null, congestionPoints = [], congestionSegments = [] }) {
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

  const myLocPoint = myLocation?.lat ? projectByCoords(myLocation.lat, myLocation.lng) : null;
  const myLocRadius = (() => {
    if (!myLocation?.lat) return 0;
    const rangeLng = Math.max(bounds.maxLng - bounds.minLng, 0.001);
    const metersPerDegLng = 111320 * Math.cos((myLocation.lat * Math.PI) / 180);
    const unitsPerMeter = W / Math.max(rangeLng * metersPerDegLng, 1);
    return Math.max(5, (myLocation.accuracy || 40) * unitsPerMeter);
  })();
  useEffect(() => {
    if (!focusLocation) return;
    const p = projectByCoords(focusLocation.lat, focusLocation.lng);
    setView((v) => ({ zoom: Math.max(v.zoom, 2.5), cx: p[0], cy: p[1] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusLocation]);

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
        {(congestionSegments || []).map((seg, i) => {
          if (!seg.from_lat || !seg.to_lat) return null;
          const pa = projectByCoords(seg.from_lat, seg.from_lng);
          const pb = projectByCoords(seg.to_lat, seg.to_lng);
          const rate = seg.congestion_rate || 0;
          const color = rate >= 150 ? "#dc2626" : rate >= 110 ? "#ea580c" : rate >= 80 ? "#d97706" : "#16a34a";
          return (
            <line key={`congseg-${i}`} x1={pa[0]} y1={pa[1]} x2={pb[0]} y2={pb[1]} stroke={color} strokeWidth="8" opacity="0.75" strokeLinecap="round">
              <title>{`${seg.line} ${seg.from}↔${seg.to} · 혼잡도 ${rate}%`}</title>
            </line>
          );
        })}
        {(congestionPoints || []).map((p, i) => {
          if (!p.lat || !p.lng) return null;
          const [x, y] = projectByCoords(p.lat, p.lng);
          const rate = p.congestion_rate || 0;
          const color = rate >= 150 ? "#dc2626" : rate >= 110 ? "#ea580c" : rate >= 80 ? "#d97706" : "#16a34a";
          return (
            <circle key={`congpt-${i}`} cx={x} cy={y} r={Math.min(4 + rate / 25, 13)} fill={color} opacity="0.55" stroke="#fff" strokeWidth="1.5">
              <title>{`${p.station} · 혼잡도 ${rate}%`}</title>
            </circle>
          );
        })}
        {routePoints && (
          <polyline points={routePoints} fill="none" stroke="#111827" strokeWidth="6" strokeLinejoin="round" opacity="0.9" />
        )}
        {(trains || []).map((t, i) => {
          const p = t.lat && t.lng ? projectByCoords(t.lat, t.lng) : t.station && visibleNames.has(t.station) ? project(t.station) : null;
          if (!p) return null;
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
      {myLocPoint && (
          <>
            <circle cx={myLocPoint[0]} cy={myLocPoint[1]} r={myLocRadius} fill="#3b82f6" opacity="0.15" stroke="#2563eb" strokeWidth="1.5" />
            <circle cx={myLocPoint[0]} cy={myLocPoint[1]} r="7" fill="#2563eb" stroke="#ffffff" strokeWidth="3" />
            <text x={myLocPoint[0] + 10} y={myLocPoint[1] - 10} fontSize="12" fontWeight="800" fill="#1d4ed8" stroke="#ffffff" strokeWidth="3" paintOrder="stroke">
              내 위치
            </text>
          </>
        )}
      </svg>
      <p className="note">역 {stations.length}개 · 노선 {data.lines?.length}개 · 출처: {data.source || "-"}</p>
    </div>
  );
}
