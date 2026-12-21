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


const WEB_ARTICLES = [
  {
    title: "네이버지도, 대중교통·내비 '이동탭'으로 통합…실시간 도착 정보 확인",
    source: "뉴시스",
    date: "2026-12-18",
    url: "https://www.newsis.com/view/NISX20261218_0003915336",
    summary: "목적지 기준 자동차/대중교통 소요시간 비교, 즐겨찾기 노선 실시간 도착 정보 확인 기능 사례."
  },
  {
    title: "서울 버스 위치 카카오맵으로 실시간 본다(초정밀 버스)",
    source: "파이낸셜뉴스",
    date: "2026-12-09",
    url: "https://www.fnnews.com/news/202612091653382213",
    summary: "지도에서 버스 실시간 이동 위치를 표시하는 초정밀 버스 서비스의 서울 확대 계획 기사."
  },
  {
    title: "카카오맵, 초정밀 한강버스 위치 정보 제공",
    source: "카카오",
    date: "2025-09-18",
    url: "https://www.kakaocorp.com/page/detail/11709",
    summary: "수상 대중교통 실시간 위치·도착 정보·내비게이션 연계 사례."
  },
  {
    title: "비짓서울, 대중교통 길안내 기능 등 원클릭 여행 정보 제공",
    source: "서울관광재단",
    date: "2026-08-04",
    url: "https://www.sto.or.kr/press/%EB%94%94%EC%A7%80%ED%84%B8%EB%A7%88%EC%BC%80%ED%8C%85%ED%8C%80-%EC%83%88%EB%A1%AD%EA%B2%8C-%EB%B3%80%EC%8B%A0%ED%95%9C-%EB%B9%84%EC%A7%93%EC%84%9C%EC%9A%B8-%ED%99%88%ED%8E%98%EC%9D%B4%EC%A7%80--%EC%9B%90%ED%81%B4%EB%A6%AD-%EC%84%9C%EC%9A%B8%EC%97%AC%ED%96%89-%ED%94%8C%EB%9E%AB%ED%8F%BC%EC%9C%BC%EB%A1%9C-%EB%8F%84%EC%95%BD_/16498",
    summary: "관광지 상세화면에서 대중교통 길안내·실시간 정보·주변 추천을 연결한 웹 서비스 사례."
  }
];

const LINE_MAP_DIFF = [
  { category: "핵심 목적", nextpath: "이동 중 사고/지연/통제/기상 변수 감지 시 우회 경로 재추천", general: "일반적인 출발-도착 경로 탐색/길찾기 중심" },
  { category: "실시간 대응", nextpath: "실시간 알림 폴링+WebSocket, 영향 경로 감지 시 자동/수동 재추천", general: "실시간 도착/교통 정보 제공은 강하지만 우회 재추천 흐름은 서비스별로 제한적" },
  { category: "노선도 활용", nextpath: "호선 선택 시 지도 표시 + 역 이름을 연결 순서대로 텍스트 출력", general: "노선도 보기/역 검색 중심, 연결 순서 텍스트 안내는 제한적" },
  { category: "데이터 투명성", nextpath: "실데이터 우선, 없으면 데이터 없음/권한 필요/승인 필요 상태 표시(목업 대체 없음)", general: "정상 데이터 중심 UI가 많고, 데이터 부재/권한 상태를 사용자에게 상세 구분 표시하지 않는 경우가 있음" },
  { category: "운영/관리", nextpath: "관리자 모드에서 데이터 상태/소스 확인, 옵션 탭에서 사용자 설정 분리", general: "일반 사용자용 설정 중심, 데이터 소스 상태 진단은 보통 비공개" },
  { category: "접근성/제어", nextpath: "음성 명령/TTS, 글자/화면 크기 조절, 모바일 최적화", general: "앱별 지원 차이 있음(음성/화면 크기 제어 범위 상이)" }
];
export default function App() {
  const [tab, setTab] = useState("search");
  const [showGuide, setShowGuide] = useState(() => {
    try { return localStorage.getItem("np_guide_dismissed") !== "1"; } catch { return true; }
  });
  const [dontShowGuideAgain, setDontShowGuideAgain] = useState(false);
  const [stations, setStations] = useState([]);
  const [stationDetails, setStationDetails] = useState({});
  const [graphSource, setGraphSource] = useState("");
  const [isSample, setIsSample] = useState(true);

  const [engine, setEngine] = useState("auto");
  const [originStation, setOriginStation] = useState("");
  const [destinationStation, setDestinationStation] = useState("");
  const [originLat, setOriginLat] = useState("");
  const [originLng, setOriginLng] = useState("");
  const [destLat, setDestLat] = useState("");
  const [destLng, setDestLng] = useState("");
  const [deadline, setDeadline] = useState("");
  const [disrupted, setDisrupted] = useState("");
  const [disruptedLines, setDisruptedLines] = useState("");
  const [disruptedModes, setDisruptedModes] = useState("");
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
  const [busCandidates, setBusCandidates] = useState([]);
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
  const [boardStation, setBoardStation] = useState("강남");
  const [boardLines, setBoardLines] = useState("2");
  const [boardBusRoute, setBoardBusRoute] = useState("");
  const [boardData, setBoardData] = useState(null);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardAuto, setBoardAuto] = useState(false);
  const [boardMsg, setBoardMsg] = useState("");
  const [safetyAlerts, setSafetyAlerts] = useState([]);
  const [safetyMsg, setSafetyMsg] = useState("");
  const [safetyUpdatedAt, setSafetyUpdatedAt] = useState("");
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceText, setVoiceText] = useState("");
  const [voiceMsg, setVoiceMsg] = useState("");
  const recognitionRef = useRef(null);
  const [alarmNotice, setAlarmNotice] = useState("");
  const [navMode, setNavMode] = useState(false);
  const [userPos, setUserPos] = useState(null);
  const [rerouteSuggestion, setRerouteSuggestion] = useState(null);
  const [autoApplyReroute, setAutoApplyReroute] = useState(true);
  const lastAutoRerouteAtRef = useRef(0);
  const autoApplyRef = useRef(true);
  useEffect(() => { autoApplyRef.current = autoApplyReroute; }, [autoApplyReroute]);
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
  const [showRouteBrief, setShowRouteBrief] = useState(false);
  const navStartRef = useRef(0);
  const lastAnnIdxRef = useRef(-1);
  const lastRerouteRef = useRef(0);
  const [heroRotate, setHeroRotate] = useState(true);
  const [mapRouteMode, setMapRouteMode] = useState("walk");
  const [mapRoute, setMapRoute] = useState(null);
  const [mapRouteMsg, setMapRouteMsg] = useState("");
  const [mapWhen, setMapWhen] = useState("");
  const [mapWeatherPoints, setMapWeatherPoints] = useState([]);
  const [forecastPoints, setForecastPoints] = useState([]);
  const [forecastSource, setForecastSource] = useState("");
  const [voiceOn, setVoiceOn] = useState(false);
  const [congestionMap, setCongestionMap] = useState(null);
  const [adminDong, setAdminDong] = useState(null);
  const [showUnifiedLayer, setShowUnifiedLayer] = useState(true);
  const [indoorData, setIndoorData] = useState(null);
  const [mobileMode, setMobileMode] = useState(() => window.matchMedia && window.matchMedia('(max-width: 900px)').matches);
  const [uiScale, setUiScale] = useState(() => {
    const v = Number(localStorage.getItem('np_ui_scale') || '100');
    return [90,100,110,120].includes(v) ? v : 100;
  });
  useEffect(() => { localStorage.setItem('np_ui_scale', String(uiScale)); }, [uiScale]);
  const [adminMode, setAdminMode] = useState(() => sessionStorage.getItem('np_admin') === '1');
  function toggleAdminMode() {
    if (adminMode) {
      sessionStorage.removeItem('np_admin');
      setAdminMode(false);
      if (tab === 'status') setTab('search');
      return;
    }
    const pin = window.prompt('관리자 PIN을 입력하세요.');
    const expected = import.meta.env.VITE_ADMIN_PIN || 'nextpath2026';
    if (pin && pin === expected) {
      sessionStorage.setItem('np_admin', '1');
      setAdminMode(true);
    } else if (pin != null) {
      alert('관리자 PIN이 올바르지 않습니다.');
    }
  }
  const [mapCongPoints, setMapCongPoints] = useState([]);
  const [followMe, setFollowMe] = useState(false);

  useEffect(() => { if (followMe) setNavMode(true); }, [followMe]);
  useEffect(() => {
    if (followMe && userPos) setFocusLoc({ lat: userPos.lat, lng: userPos.lng, ts: Date.now() });
  }, [followMe, userPos?.lat, userPos?.lng, userPos?.ts]);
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
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude, heading: pos.coords.heading, accuracy: pos.coords.accuracy };
        setMyLocation(next);
        setOriginLat(String(next.lat));
        setOriginLng(String(next.lng));
      },
      () => {},
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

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

  useEffect(() => {
    if (tab === "map" || tab === "search") {
      loadMapWeatherCongestion();
      loadUnifiedCongestion();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (!selectedStation) { setIndoorData(null); return; }
    let cancelled = false;
    loadJson(`/api/stations/${encodeURIComponent(selectedStation)}/indoor`)
      .then((d) => { if (!cancelled) setIndoorData(d); })
      .catch((e) => { if (!cancelled) setIndoorData({ available:false, station:selectedStation, message:e.message }); });
    return () => { cancelled = true; };
  }, [selectedStation]);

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

  function distKm(aLat, aLng, bLat, bLng) {
    const R = 6371;
    const toRad = (x) => (x * Math.PI) / 180;
    const dLat = toRad(bLat - aLat);
    const dLng = toRad(bLng - aLng);
    const s1 = Math.sin(dLat / 2) ** 2;
    const s2 = Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s1 + s2));
  }

  function minDistToRouteKm(pos, route) {
    if (!pos || !route) return null;
    const pts = [];
    (route.segments || []).forEach((seg) => {
      if (seg.from_lat != null && seg.from_lng != null) pts.push([Number(seg.from_lat), Number(seg.from_lng)]);
      if (seg.to_lat != null && seg.to_lng != null) pts.push([Number(seg.to_lat), Number(seg.to_lng)]);
      (seg.path || []).forEach((p) => { if (p?.lat != null && p?.lng != null) pts.push([Number(p.lat), Number(p.lng)]); });
    });
    if (!pts.length && route.stations?.length) return null;
    if (!pts.length) return null;
    let min = Infinity;
    for (const [lat, lng] of pts) {
      const d = distKm(pos.lat, pos.lng, lat, lng);
      if (d < min) min = d;
    }
    return Number.isFinite(min) ? min : null;
  }

  async function applyRerouteSuggestion() {
    if (!rerouteSuggestion) return;
    if (rerouteSuggestion.recommendation) {
      setResult(rerouteSuggestion.recommendation);
      setAlarmNotice(`우회 경로를 적용했습니다: ${(rerouteSuggestion.incidents || []).map((i)=>i.title).join(", ")}`);
    } else {
      await search(rerouteSuggestion.disruptedStations || [], {
        disruptedLines: (rerouteSuggestion.disruptedLines || []).join(","),
        disruptedModes: (rerouteSuggestion.disruptedModes || []).join(","),
      });
    }
    setRerouteSuggestion(null);
  }

  function dismissRerouteSuggestion() {
    setRerouteSuggestion(null);
  }

  useEffect(() => {
    if (!navMode) return;
    if (!navigator.geolocation) {
      setAlarmNotice("이 브라우저는 위치 추적을 지원하지 않습니다.");
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, heading: pos.coords.heading, ts: Date.now() };
        setUserPos(next);
        const cur = resultRef.current;
        const rec = cur?.routes?.find((r) => r.id === cur?.recommendation?.recommended_id) || cur?.routes?.[0];
        const d = minDistToRouteKm(next, rec);
        const now = Date.now();
        const accuracyOk = !next.accuracy || next.accuracy <= 120;
        if (accuracyOk && d != null && d > 0.6 && now - lastAutoRerouteAtRef.current > 120000) {
          lastAutoRerouteAtRef.current = now;
          const suggestion = {
            reason: "route_deviation",
            message: `현재 위치가 추천 경로에서 약 ${d.toFixed(2)}km 벗어났습니다. 현재 위치 기준으로 경로를 다시 추천할 수 있습니다.`,
            disruptedStations: [],
            disruptedLines: [],
            disruptedModes: [],
          };
          setRerouteSuggestion(suggestion);
          setAlarmNotice(suggestion.message);
          if (navigator.vibrate) try { navigator.vibrate([120, 60, 120]); } catch {}
          if (autoApplyReroute) {
            // 현재 위치를 출발지로 반영해 자동 재추천
            search(undefined, { originLat: next.lat, originLng: next.lng });
          }
        }
      },
      () => setAlarmNotice("위치 권한을 확인할 수 없어 이동 중 자동 안내를 사용할 수 없습니다."),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [navMode, autoApplyReroute]);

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
      disrupted_lines: (overrides.disruptedLines ?? disruptedLines).split(",").map((s) => s.trim()).filter(Boolean),
      disrupted_modes: (overrides.disruptedModes ?? disruptedModes).split(",").map((s) => s.trim()).filter(Boolean),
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
      setShowRouteBrief(true);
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

  function speakText(text) {
    try {
      if (!("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ko-KR";
      window.speechSynthesis.speak(u);
    } catch {}
  }

  function handleVoiceCommand(raw) {
    const text = String(raw || "").trim();
    if (!text) return;
    setVoiceText(text);
    const t = text.replace(/\s+/g, " ").trim();
    const lower = t.toLowerCase();

    const routeMatch = t.match(/(.+?)(?:에서|부터)\s*(.+?)(?:까지|로|으로)?$/);
    if (routeMatch) {
      const o = routeMatch[1].replace(/출발지?|에서|부터/g, "").trim();
      const d = routeMatch[2].replace(/도착지?|까지|로|으로/g, "").trim();
      if (o) setOriginStation(o);
      if (d) setDestinationStation(d);
      setVoiceMsg(`음성 인식: 출발 ${o || '-'} / 도착 ${d || '-'}`);
      speakText(`출발지 ${o || '미인식'}, 도착지 ${d || '미인식'}로 설정했습니다.`);
      return;
    }

    const mOrigin = t.match(/(?:출발지|출발)\s*(?:은|는|:)?\s*(.+)/);
    if (mOrigin) { const v = mOrigin[1].trim(); setOriginStation(v); setVoiceMsg(`출발지 설정: ${v}`); speakText(`출발지를 ${v}로 설정했습니다.`); return; }
    const mDest = t.match(/(?:도착지|도착)\s*(?:은|는|:)?\s*(.+)/);
    if (mDest) { const v = mDest[1].trim(); setDestinationStation(v); setVoiceMsg(`도착지 설정: ${v}`); speakText(`도착지를 ${v}로 설정했습니다.`); return; }

    if (/(경로\s*추천|경로\s*검색|추천해줘|검색해줘)/.test(t)) { setVoiceMsg("음성 명령: 경로 추천 실행"); speakText("경로를 추천합니다."); search(); return; }
    if (/(실시간\s*조회|도착\s*조회|버스\s*조회)/.test(t)) { setVoiceMsg("음성 명령: 실시간 조회 실행"); speakText("실시간 정보를 조회합니다."); loadRealtimeBoard(true); return; }
    if (/(노선도|노선\s*도)/.test(t)) { setTab("lines"); setVoiceMsg("음성 명령: 노선도 탭 이동"); speakText("노선도 탭으로 이동합니다."); return; }
    if (/(지도|맵)/.test(t)) { setTab("map"); setVoiceMsg("음성 명령: 지도 탭 이동"); speakText("지도 탭으로 이동합니다."); return; }
    if (/(옵션|설정)/.test(t)) { setTab("options"); setVoiceMsg("음성 명령: 옵션 탭 이동"); speakText("옵션 탭으로 이동합니다."); return; }
    if (/(데이터\s*상태|상태\s*탭)/.test(t)) { if (adminMode) { setTab("status"); setVoiceMsg("음성 명령: 데이터 상태 탭 이동"); speakText("데이터 상태 탭으로 이동합니다."); } else { setVoiceMsg("데이터 상태는 관리자만 볼 수 있습니다."); speakText("데이터 상태는 관리자만 볼 수 있습니다."); } return; }
    if (/(우회\s*적용)/.test(t)) { setVoiceMsg("음성 명령: 우회 적용"); applyRerouteSuggestion(); speakText("우회 경로를 적용합니다."); return; }
    if (/(우회\s*무시)/.test(t)) { setVoiceMsg("음성 명령: 우회 무시"); dismissRerouteSuggestion(); speakText("우회 안내를 무시합니다."); return; }
    if (/(자동\s*갱신\s*켜|자동\s*갱신\s*시작)/.test(t)) { setBoardAuto(true); setVoiceMsg("실시간 자동 갱신 ON"); speakText("실시간 자동 갱신을 켰습니다."); return; }
    if (/(자동\s*갱신\s*꺼|자동\s*갱신\s*중지)/.test(t)) { setBoardAuto(false); setVoiceMsg("실시간 자동 갱신 OFF"); speakText("실시간 자동 갱신을 껐습니다."); return; }
    if (/(읽어줘|안내해줘|요약해줘)/.test(t)) {
      const cur = resultRef.current;
      const rec = cur?.routes?.find((r) => r.id === cur?.recommendation?.recommended_id) || cur?.routes?.[0];
      if (!rec) { setVoiceMsg("읽어줄 추천 경로가 없습니다."); speakText("읽어줄 추천 경로가 없습니다."); return; }
      const msg = `추천 경로는 ${rec.total_time_min ?? '-'}분, 환승 ${rec.transfer_count ?? rec.transfers ?? 0}회입니다.`;
      setVoiceMsg(msg); speakText(msg); return;
    }

    setVoiceMsg(`인식됨: ${t} (지원 명령: 강남에서 서울역, 경로 추천, 실시간 조회, 노선도/지도/옵션, 읽어줘)`);
    speakText("명령을 이해하지 못했습니다. 출발지와 도착지를 말하거나 경로 추천이라고 말해 주세요.");
  }

  function stopVoiceRecognition() {
    try { recognitionRef.current?.stop?.(); } catch {}
    setVoiceListening(false);
  }

  function startVoiceRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setVoiceMsg("이 브라우저는 음성 인식을 지원하지 않습니다. Chrome 계열 + HTTPS 환경에서 사용해 주세요.");
      return;
    }
    try {
      const rec = new SR();
      recognitionRef.current = rec;
      rec.lang = 'ko-KR';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onstart = () => { setVoiceListening(true); setVoiceMsg("음성 인식 중... 말씀해 주세요."); };
      rec.onerror = (e) => { setVoiceListening(false); setVoiceMsg(`음성 인식 오류: ${e?.error || 'unknown'}`); };
      rec.onend = () => { setVoiceListening(false); };
      rec.onresult = (e) => {
        const text = e?.results?.[0]?.[0]?.transcript || "";
        handleVoiceCommand(text);
      };
      rec.start();
    } catch (e) {
      setVoiceListening(false);
      setVoiceMsg("음성 인식을 시작하지 못했습니다. 마이크 권한/HTTPS를 확인해 주세요.");
    }
  }

  async function loadRealtimeBoard(manual=false) {
    if (manual) setBoardMsg("");
    setBoardLoading(true);
    try {
      const params = new URLSearchParams();
      if (boardStation.trim()) params.set('station', boardStation.trim());
      if (boardLines.trim()) params.set('lines', boardLines.trim());
      if (boardBusRoute.trim()) params.set('bus_route', boardBusRoute.trim());
      const data = await loadJson(`/api/realtime/board?${params.toString()}`);
      setBoardData(data);
      const arr = data?.arrivals?.arrivals || [];
      const soon = arr.filter((a) => Number(a.arrival_sec) > 0 && Number(a.arrival_sec) <= 120);
      if (soon.length) {
        const msg = `${data?.arrivals?.station || boardStation} 도착 임박: ` + soon.slice(0,2).map((a)=>`${a.line} ${a.destination || ''} ${Math.round(Number(a.arrival_sec)/60)}분`).join(', ');
        setBoardMsg(msg);
        if (manual && "Notification" in window) {
          try {
            if (Notification.permission === 'granted') new Notification('NextPath 실시간 도착 알림', { body: msg });
            else if (Notification.permission !== 'denied') {
              const perm = await Notification.requestPermission();
              if (perm === 'granted') new Notification('NextPath 실시간 도착 알림', { body: msg });
            }
          } catch {}
        }
      } else if (manual) {
        setBoardMsg('조회 완료: 현재 2분 내 도착 임박 열차는 없습니다.');
      }
    } catch (e) {
      setBoardMsg(e.message || '실시간 조회에 실패했습니다.');
    } finally {
      setBoardLoading(false);
    }
  }

  useEffect(() => {
    if (!boardAuto) return;
    loadRealtimeBoard(false);
    const t = setInterval(() => loadRealtimeBoard(false), 30000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardAuto, boardStation, boardLines, boardBusRoute]);

  async function loadSafetyAlerts() {
    try {
      const data = await loadJson(`/api/realtime/safety-alerts?region=${encodeURIComponent('서울')}&size=10`);
      setSafetyAlerts(Array.isArray(data.alerts) ? data.alerts : []);
      setSafetyUpdatedAt(data.fetched_at || data.server_time || '');
      setSafetyMsg(data.message || (data.enabled ? '' : '안전안내문자 조회 상태를 확인할 수 없습니다.'));
    } catch (e) {
      setSafetyMsg(e.message || '안전안내문자 조회 실패');
    }
  }

  useEffect(() => {
    loadSafetyAlerts();
    const t = setInterval(loadSafetyAlerts, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        current_location: userPos ? { lat: userPos.lat, lng: userPos.lng, accuracy: userPos.accuracy } : undefined,
        nav_mode: navMode,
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
              const disruptedNow = [...new Set(affected.flatMap((i) => i.stations || []))];
              const disruptedLinesNow = [...new Set(affected.flatMap((i) => i.lines || (i.line ? [i.line] : [])).filter(Boolean))];
              const disruptedModesNow = [...new Set(affected.flatMap((i) => i.modes || (i.mode ? [i.mode] : [])).filter(Boolean))];
              if (disruptedLinesNow.length) setDisruptedLines((prev) => [...new Set([...String(prev||"").split(",").map((s)=>s.trim()).filter(Boolean), ...disruptedLinesNow])].join(","));
              if (disruptedModesNow.length) setDisruptedModes((prev) => [...new Set([...String(prev||"").split(",").map((s)=>s.trim()).filter(Boolean), ...disruptedModesNow])].join(","));
              const msg = `자동 감지된 사고/통제 알림으로 경로를 다시 추천합니다: ${affected.map((i) => i.title).join(", ")}`;
              setAlarmNotice(msg);
              setRerouteSuggestion({ reason: 'incident', message: msg, incidents: affected, disruptedStations: disruptedNow, disruptedLines: disruptedLinesNow, disruptedModes: disruptedModesNow });
              if (navigator.vibrate) try { navigator.vibrate([100,50,100]); } catch {}
              if (autoApplyReroute) {
                search(disruptedNow, { disruptedLines: disruptedLinesNow.join(","), disruptedModes: disruptedModesNow.join(",") });
              }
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
            const msg = `이동 경로에 영향을 주는 알림을 받아 대안 경로를 다시 추천했습니다: ${(data.incidents || []).map((i) => i.title).join(", ")}`;
            setAlarmNotice(msg);
            (data.incidents || []).forEach((i) => reroutedRef.current.add(i.id));
            setRerouteSuggestion({ reason: 'incident_ws', message: msg, incidents: data.incidents || [], recommendation: data.recommendation, disruptedStations: data.disrupted_stations || [], disruptedLines: data.disrupted_lines || [], disruptedModes: data.disrupted_modes || [] });
            if (navigator.vibrate) try { navigator.vibrate([120,60,120]); } catch {}
            if (autoApplyRef.current) {
              setResult(data.recommendation);
              setTimeout(() => document.querySelector(".route-cards")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
            }
          } else if (data.type === "affected") {
            const msg = `이동 경로에 영향을 주는 알림: ${(data.incidents || []).map((i) => i.title).join(", ")}`;
            setAlarmNotice(msg);
            setRerouteSuggestion({ reason: 'incident_affected', message: msg, incidents: data.incidents || [] });
            if (navigator.vibrate) try { navigator.vibrate([80]); } catch {}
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

  async function loadUnifiedCongestion() {
    try {
      const center = (originLat && originLng)
        ? { lat: Number(originLat), lng: Number(originLng) }
        : (myLocation?.lat ? { lat: myLocation.lat, lng: myLocation.lng } : { lat: 37.5665, lng: 126.978 });
      const data = await loadJson(`/api/congestion/map?lat=${center.lat}&lng=${center.lng}&lines=1,2,3,4,5,6,7,8,9&include_weather=true&include_incidents=true`);
      setCongestionMap(data);
    } catch (e) {
      setCongestionMap({ error: e.message, layers: {} });
    }
    try {
      const g = await loadJson('/api/map/admin-dong');
      setAdminDong(g);
    } catch (e) {
      setAdminDong({ available: false, message: e.message, geojson: null });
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

    // 일기예보 (선택 지점/출발지 기준 실제 API)
    try {
      const fp = points[0] || { lat: 37.4979, lng: 127.0276, label: "강남" };
      const f = await loadJson(`/api/weather/forecast?lat=${fp.lat}&lng=${fp.lng}&hours=8`);
      setForecastPoints(Array.isArray(f?.forecast) ? f.forecast.slice(0, 8) : []);
      setForecastSource(f?.source || "");
    } catch (_) {
      setForecastPoints([]);
      setForecastSource("");
    }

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

  async function loadBusPositions(routeOverride) {
    const route = String(routeOverride ?? busRouteInput).trim();
    if (!route) return;
    try {
      const data = await loadJson(`/api/realtime/bus-positions?route=${encodeURIComponent(route)}&city_code=11`);
      if (data.enabled) {
        setBusPositions(data.positions || []);
        setBusCandidates(data.candidates || []);
        if ((data.candidates || []).length > 0) {
          setStopMessage(data.message || `노선 ${route} 후보를 선택하세요.`);
        } else {
          setStopMessage(`버스 ${route}의 ${ (data.positions || []).length }대 위치를 불러왔습니다.`);
        }
      } else {
        setBusCandidates([]);
        setStopMessage(data.message || "버스 위치를 불러올 수 없습니다.");
      }
    } catch (e) {
      setBusCandidates([]);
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

  function lineStationOrder(lineName) {
    const line = (mapData?.lines || []).find((l) => l.name === lineName);
    const edges = line?.edges || [];
    if (!edges.length) return [];
    const adj = new Map();
    for (const [a,b] of edges) {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push(b);
      adj.get(b).push(a);
    }
    for (const [k,v] of adj.entries()) adj.set(k, [...new Set(v)].sort((x,y)=>x.localeCompare(y,'ko')));
    // endpoint 우선(분기 노선은 가장 끝점 같은 노드에서 시작)
    const nodes = [...adj.keys()].sort((a,b)=>a.localeCompare(b,'ko'));
    const endpoints = nodes.filter((n) => (adj.get(n) || []).length === 1);
    const start = endpoints[0] || nodes[0];
    const ordered = [];
    const seen = new Set();
    let cur = start;
    let prev = null;
    while (cur && !seen.has(cur)) {
      ordered.push(cur);
      seen.add(cur);
      const nexts = (adj.get(cur) || []).filter((n) => n !== prev);
      const next = nexts.find((n) => !seen.has(n)) || null;
      prev = cur;
      cur = next;
    }
    // 남은 노드(순환/분기) 추가
    for (const n of nodes) {
      if (seen.has(n)) continue;
      // 연결된 미방문 체인 이어붙이기
      const stack = [n];
      while (stack.length) {
        const x = stack.shift();
        if (seen.has(x)) continue;
        seen.add(x); ordered.push(x);
        for (const y of (adj.get(x) || [])) if (!seen.has(y)) stack.push(y);
      }
    }
    return ordered;
  }

  const selectedLineOrders = (selectedLines && selectedLines.length ? selectedLines : []).map((name) => ({
    name,
    color: (mapData?.lines || []).find((l) => l.name === name)?.color || "#64748b",
    stations: lineStationOrder(name),
  }));

  const navGuidance = useMemo(() => {
    const cur = resultRef.current;
    const rec = cur?.routes?.find((r) => r.id === cur?.recommendation?.recommended_id) || cur?.routes?.[0];
    if (!rec || !userPos) return null;
    const pts = [];
    (rec.segments || []).forEach((seg, idx) => {
      const candidates = [];
      if (seg.from_lat != null && seg.from_lng != null) candidates.push({ lat: Number(seg.from_lat), lng: Number(seg.from_lng), label: seg.from || seg.from_station || `구간 ${idx+1} 시작` });
      (seg.path || []).forEach((p) => { if (p?.lat != null && p?.lng != null) candidates.push({ lat:Number(p.lat), lng:Number(p.lng), label: seg.to || seg.to_station || seg.line || `구간 ${idx+1}` }); });
      if (seg.to_lat != null && seg.to_lng != null) candidates.push({ lat: Number(seg.to_lat), lng: Number(seg.to_lng), label: seg.to || seg.to_station || `구간 ${idx+1} 도착` });
      candidates.forEach((p) => pts.push({ ...p, segIndex: idx, seg }));
    });
    if (!pts.length) return null;
    let best = null;
    for (const p of pts) {
      const d = distKm(userPos.lat, userPos.lng, p.lat, p.lng);
      if (!best || d < best.distanceKm) best = { ...p, distanceKm: d };
    }
    if (!best) return null;
    const seg = best.seg || {};
    const nextSeg = (rec.segments || [])[Math.min(best.segIndex + 1, (rec.segments || []).length - 1)] || seg;
    return {
      distanceKm: best.distanceKm,
      currentLabel: best.label,
      nextLabel: nextSeg?.to || nextSeg?.to_station || nextSeg?.line || '목적지',
      line: seg.line || seg.mode || '',
      mode: seg.mode || '',
      instruction: `${seg.line || (seg.mode ? modeLabel(seg.mode) : '이동')} 구간 진행 중 · 다음 목표: ${nextSeg?.to || nextSeg?.to_station || '목적지'}`,
    };
  }, [userPos, result]);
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
  let simSegProgress = 0;
  {
    let acc = 0;
    for (const seg of simSegments) {
      const d = seg.time_min ?? (simTotal / Math.max(simSegments.length, 1));
      if (simElapsed < acc + d) {
        simCurrentSeg = seg;
        simSegProgress = d > 0 ? Math.max(0, Math.min(1, (simElapsed - acc) / d)) : 0;
        break;
      }
      acc += d;
      simCurrentSeg = seg;
      simSegProgress = 1;
    }
  }

  const simPosition = useMemo(() => {
    if (!simRoute) return null;
    // 경로 좌표 포인트 구성 (세그먼트의 from/to 역 좌표 기반)
    const points = [];
    const pushPt = (name, mode) => {
      const st = stationDetails[name];
      if (st && st.lat && st.lng) points.push({ lat: st.lat, lng: st.lng, name, mode });
    };
    for (const seg of simSegments) {
      if (points.length === 0 && seg.from) pushPt(seg.from, seg.mode);
      if (Array.isArray(seg.stations) && seg.stations.length > 0) {
        for (const sn of seg.stations) pushPt(sn, seg.mode);
      }
      if (seg.to) pushPt(seg.to, seg.mode);
    }
    if (points.length < 2) {
      // fallback: route.stations
      for (const sn of (simRoute.stations || [])) pushPt(sn, simCurrentSeg?.mode);
    }
    // dedupe consecutive
    const compact = [];
    for (const p of points) {
      const last = compact[compact.length - 1];
      if (!last || last.name !== p.name) compact.push(p);
    }
    if (compact.length === 0) return null;
    if (compact.length === 1) return { ...compact[0], mode: simCurrentSeg?.mode || "WALK" };
    const total = Math.max(0.0001, simProgress) * (compact.length - 1);
    const idx = Math.min(compact.length - 2, Math.floor(total));
    const t = Math.max(0, Math.min(1, total - idx));
    const a = compact[idx], b = compact[idx + 1];
    return {
      lat: a.lat + (b.lat - a.lat) * t,
      lng: a.lng + (b.lng - a.lng) * t,
      name: t < 0.5 ? a.name : b.name,
      mode: simCurrentSeg?.mode || b.mode || a.mode || "WALK",
    };
  }, [simRoute, simSegments, simProgress, simCurrentSeg, stationDetails]);

  const navRoute = result?.routes?.find((r) => r.id === result.recommendation?.recommended_id) || result?.routes?.[0] || null;
  const selectedRoute = result?.routes?.find((r) => r.id === selectedRouteId) || navRoute;
  const selectedRouteStations = selectedRoute?.stations || [];
  const closeGuide = (persist = dontShowGuideAgain) => {
    if (persist) {
      try { localStorage.setItem("np_guide_dismissed", "1"); } catch {}
    }
    setShowGuide(false);
  };

  return (
    <div className={`app shell-v2 ${mobileMode ? "mobile-mode" : ""}`} style={{ fontSize: `${uiScale}%` }}>
      {showGuide && (
        <div className="guide-overlay" role="dialog" aria-modal="true" aria-label="NextPath 사용 안내">
          <div className="guide-modal">
            <div className="guide-head">
              <div>
                <p className="eyebrow">WELCOME TO NEXTPATH</p>
                <h2>NextPath 사용 안내</h2>
                <p className="guide-sub">NextPath는 이동 중 갑자기 발생할 수 있는 사고·지연·통제·기상 변수에 대비해, 실시간 데이터를 바탕으로 <strong>빠른 대체 경로를 안내</strong>하는 서비스입니다.</p>
              </div>
              <button type="button" className="guide-close" onClick={() => closeGuide(false)} aria-label="닫기">×</button>
            </div>

            <div className="guide-grid">
              <section className="guide-card">
                <div className="guide-step">1</div>
                <h3>빠른 대체 경로 안내 (핵심)</h3>
                <p>이동 중 사고·지연·통제·운행 중단·기상 악화 같은 변수가 생기면, 현재 경로 영향을 확인하고 <strong>우회 가능한 대체 경로를 빠르게 다시 추천</strong>합니다.</p>
              </section>
              <section className="guide-card">
                <div className="guide-step">2</div>
                <h3>기본 경로 추천</h3>
                <p>출발지/도착지와 도착 희망 시각을 입력하면 <strong>소요시간·환승·도보·날씨/혼잡 반영 점수</strong>를 비교해 추천 경로와 이유/주의사항/출처를 안내합니다.</p>
              </section>
              <section className="guide-card">
                <div className="guide-step">3</div>
                <h3>실시간 변수 감지·자동 우회</h3>
                <p>사고/지연/통제 알림이 현재 경로에 영향을 주면 자동으로 감지해 <strong>차질 역·노선·이동수단을 반영한 우회 경로를 재추천</strong>합니다. 사용자가 차질 조건을 직접 입력해 재조회할 수도 있습니다.</p>
              </section>
              <section className="guide-card">
                <div className="guide-step">4</div>
                <h3>실시간 조회/알림</h3>
                <p><strong>지하철 도착정보·열차 위치·버스 위치</strong>를 서버 시간 기준으로 조회하고 자동 갱신할 수 있습니다. 도착 임박 시 안내 메시지/브라우저 알림(권한 허용 시)도 제공합니다.</p>
              </section>
              <section className="guide-card">
                <div className="guide-step">5</div>
                <h3>노선도/역 순서 보기</h3>
                <p>노선도 모드에서 호선을 선택하면 지도에 해당 노선을 표시하고, <strong>선택한 호선의 역 이름을 연결 순서대로 텍스트</strong>로 함께 출력합니다.</p>
              </section>
              <section className="guide-card">
                <div className="guide-step">6</div>
                <h3>안전안내문자/기상·혼잡</h3>
                <p>행정안전부 재난문자(안전안내문자)와 기상/혼잡/운행 알림을 실데이터로 조회해 표시합니다. 데이터가 없거나 권한이 없으면 <strong>목업 없이 상태 메시지</strong>로 안내합니다.</p>
              </section>
              <section className="guide-card">
                <div className="guide-step">7</div>
                <h3>지도/실내 안내</h3>
                <p>지도에서 경로, 날씨, 혼잡, 알림 레이어를 확인할 수 있습니다. 역사 내부 안내는 <strong>실내 지도/시설/경로 실데이터가 있을 때만</strong> 표시됩니다.</p>
              </section>
              <section className="guide-card">
                <div className="guide-step">8</div>
                <h3>모바일/PWA/화면 설정</h3>
                <p>모바일 화면에 맞춘 레이아웃을 제공하며, <strong>글자/화면 크기 조절(A-/A+)</strong>, PWA 설치, 알림 권한 설정으로 앱처럼 사용할 수 있습니다.</p>
              </section>
            </div>

            <div className="guide-tips">
              <span className="guide-tip">실데이터 원칙: 데이터 없음/권한 필요 시 가상 데이터 대신 상태를 표시</span>
              <span className="guide-tip">자동 우회: 알림 감지 + 수동 차질 입력(역/노선/모드) 지원</span>
              <span className="guide-tip">조회 기준: 실시간 패널은 서버 시간/갱신 시각을 함께 표시</span>
            </div>

            <div className="guide-foot">
              <label className="guide-check">
                <input type="checkbox" checked={dontShowGuideAgain} onChange={(e) => setDontShowGuideAgain(e.target.checked)} />
                다시 보지 않기
              </label>
              <div className="guide-actions">
                <button type="button" className="secondary" onClick={() => closeGuide(false)}>닫기</button>
                <button type="button" className="primary" onClick={() => closeGuide(true)}>시작하기</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showRouteBrief && result && (() => {
        const recRoute = result?.routes?.find((r) => r.id === result?.recommendation?.recommended_id) || result?.routes?.[0] || null;
        const rec = result?.recommendation || {};
        const explain = rec.llm_explanation || rec.explanation || {};
        const caveats = rec.caveats || [];
        const sources = result?.sources || [];
        return (
          <div className="guide-overlay" role="dialog" aria-modal="true" aria-label="추천 경로 안내">
            <div className="guide-modal" style={{maxWidth: 760}}>
              <div className="guide-head">
                <div>
                  <p className="eyebrow">ROUTE BRIEF</p>
                  <h2>추천 경로 안내</h2>
                  <p className="guide-sub">선택된 추천 경로의 요약, 주의사항, 데이터 출처를 확인합니다.</p>
                </div>
                <button type="button" className="guide-close" onClick={() => setShowRouteBrief(false)} aria-label="닫기">×</button>
              </div>

              <div className="guide-card" style={{marginBottom: 14}}>
                <h3 style={{marginTop:0}}>추천 경로: {(recRoute?.lines || []).filter(Boolean).join(", ") || recRoute?.name || "정보 없음"}</h3>
                <p style={{margin:"8px 0"}}>추천 경로는 총 <strong>{recRoute?.total_time_min ?? "-"}분</strong>이 걸립니다.</p>
                <p style={{margin:"8px 0"}}>환승은 <strong>{recRoute?.transfer_count ?? recRoute?.transfers ?? 0}회</strong>입니다.</p>
                <p className="note" style={{marginTop:10}}>출발: {result?.request?.origin_station || result?.request?.origin || "-"} / 도착: {result?.request?.destination_station || result?.request?.destination || "-"}</p>
              </div>

              <div className="guide-grid" style={{gridTemplateColumns:"repeat(2,minmax(0,1fr))"}}>
                <section className="guide-card">
                  <h3 style={{marginTop:0}}>주의사항</h3>
                  {(caveats.length > 0 || (result?.warnings || []).length > 0) ? (
                    <ul style={{margin:0, paddingLeft:18, color:"#56708f", lineHeight:1.7}}>
                      {caveats.map((c, i) => <li key={`c-${i}`}>{c}</li>)}
                      {(result?.warnings || []).map((w, i) => <li key={`w-${i}`}>{w}</li>)}
                    </ul>
                  ) : <p className="note" style={{margin:0}}>주의사항 없음</p>}
                </section>
                {adminMode && (<section className="guide-card">
                  <h3 style={{marginTop:0}}>데이터 출처</h3>
                  <p className="note" style={{marginTop:0}}>설명 방식: {explain.method || rec.method || "-"} · 그래프 출처: {result?.graph_source || "-"}</p>
                  {sources.length ? (
                    <ul style={{margin:0, paddingLeft:18, color:"#56708f", lineHeight:1.7}}>
                      {sources.map((s, i) => <li key={i}>{s.name} — {s.fetched_at || "-"}</li>)}
                    </ul>
                  ) : <p className="note" style={{margin:0}}>출처 정보 없음</p>}
                </section>)}
              </div>

              <div className="guide-foot">
                <span className="note">실제 계산/조회 결과 기반 안내입니다.</span>
                <div className="guide-actions">
                  <button type="button" className="primary" onClick={() => setShowRouteBrief(false)}>확인</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
      <header className="hero topbar-v2">
        <div className="brand-block">
          <div className="brand-mark">NP</div>
          <div className="brand-copy">
            <p className="eyebrow">SMART ROUTE DASHBOARD</p>
            <h1>넥스트패스 <span className="brand-en">(NextPath)</span></h1>
            <p className="brand-tagline">새로운 경로를 탐색하여 희망의 길로 안내하다</p>
          </div>
        </div>
                <div className="topbar-side">
          {health && adminMode && (
            <div style={{display:"flex", gap:8, alignItems:"center", flexWrap:"wrap"}}>
              <p className="data-badge">
                {health.graph_is_sample ? "샘플 네트워크" : `실제 노선 데이터 ${health.graph_stations}개역`}
              </p>
            </div>
          )}
                    <nav className="tabs">
            {[
              ["search", "경로 찾기"],
              ["lines", "노선도"],
              ["map", "지도 활용"],
              ["options", "옵션"],
              ...(adminMode ? [["status", "데이터 상태"]] : []),
            ].map(([key, label]) => (
              <button key={key} className={tab === key ? "tab active" : "tab"} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="page page-v2">
        {stationList}
        {error && <p className="error box">{error}</p>}

        {tab === "search" && (
          <div className="workspace-bento">
            <section className="hero3d-card bento-hero">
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
                  trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc} simMarker={simPosition && simRouteId ? { ...simPosition, label: ((simCurrentSeg?.line ? simCurrentSeg.line + " " : "") + (modeLabel(simCurrentSeg?.mode) || "이동")) } : null}
                  showAllLabels={showAllLabels}
                  busStops={showBus ? busStops : []}
                  taxiStands={showTaxi ? taxiStands : []}
                  variant="hero" autoRotate={heroRotate} congestionPoints={mapCongPoints} congestionSegments={congSegments} adminDongGeojson={showUnifiedLayer && adminDong?.available ? adminDong.geojson : null}
                />
              ) : (
                <p className="note">3D 노선도를 불러오는 중...</p>
              )}

                        </section>

            <section className="card incident-panel bento-incident alarm-3d">
              <div className="alarm3d-head">
                <div>
                  <p className="eyebrow">REALTIME INCIDENT MONITOR</p>
                  <h2>실시간 운행 알람</h2>
                  <p className="note">실제 알림 소스 상태와 활성 알림만 표시합니다.</p>
                </div>
                {adminMode && (<div className={`alarm-live-pill ${incidentSources?.seoul_metro_ntce?.ok ? "ok" : "warn"}`}>
                  <span className="alarm-live-dot" />
                  {incidentSources?.seoul_metro_ntce?.ok ? "LIVE" : "SOURCE CHECK"}
                </div>)}
              </div>

              <div className="alarm-kpis">
                <div className="alarm-kpi">
                  <span className="alarm-kpi-label">활성 알림</span>
                  <strong className="alarm-kpi-value">{incidents.length}</strong>
                </div>
                <div className="alarm-kpi">
                  <span className="alarm-kpi-label">데이터 소스</span>
                  <strong className="alarm-kpi-value small">{adminMode ? (incidentSources?.seoul_metro_ntce?.ok ? "정상" : "점검 필요") : "관리자 전용"}</strong>
                </div>
                <div className="alarm-kpi">
                  <span className="alarm-kpi-label">마지막 확인</span>
                  <strong className="alarm-kpi-value small">{new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</strong>
                </div>
              </div>

              <div className="alarm-source-bar">
                <span className="alarm-source-name">서울교통공사 지하철알림정보</span>
                {adminMode && (<span className="alarm-source-msg">{incidentSources?.seoul_metro_ntce?.message || "상태 확인 중..."}</span>)}
              </div>

              {alarmNotice && <div className="weather-alert level-high"><strong>경로 알림</strong><span>{alarmNotice}</span></div>}

              <div className="alarm-timeline">
                {incidents.length === 0 ? (
                  <div className="alarm-empty-3d">
                    <div className="alarm-empty-orb" />
                    <div>
                      <strong>현재 활성 알림 없음</strong>
                      <p className="note">실시간 소스에서 사고/지연 알림이 들어오면 이 영역에 즉시 표시됩니다.</p>
                    </div>
                  </div>
                ) : (
                  incidents.slice(0, 20).map((inc, idx) => {
                    const level = /중단|사고|화재/.test(inc.title || "") ? "level-high" : /지연|주의/.test(inc.title || "") ? "level-warning" : "level-info";
                    return (
                      <div key={inc.id} className={`alarm-item-3d ${level}`}>
                        <div className="alarm-item-rail"><span className="alarm-item-dot" /> {idx < Math.min(incidents.length, 20) - 1 && <span className="alarm-item-line" />}</div>
                        <div className="alarm-item-body">
                          <div className="alarm-item-top">
                            <strong>{inc.title || "운행 알림"}</strong>
                            <span className="alarm-item-time">{inc.occurred_at ? new Date(inc.occurred_at).toLocaleString("ko-KR", { month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit" }) : "시간 정보 없음"}</span>
                          </div>
                          <p>{inc.message || "상세 내용 없음"}</p>
                          <div className="alarm-item-meta">
                            {(inc.lines || []).map((l) => <span key={l} className="alarm-chip">{l}</span>)}
                            {(inc.stations || []).slice(0,4).map((st) => <span key={st} className="alarm-chip muted">{st}</span>)}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            

            <section className="card" style={{marginTop:0}}>
              <div className="alarm3d-head">
                <div>
                  <p className="eyebrow">SAFETY ALERTS</p>
                  <h2 style={{margin:'4px 0 6px'}}>실시간 안전 안내문자</h2>
                  <p className="note" style={{margin:0}}>행정안전부 재난문자(공공데이터) 실시간 조회 결과를 표시합니다. {safetyUpdatedAt ? `갱신: ${new Date(safetyUpdatedAt).toLocaleString()}` : ''}</p>
                </div>
                <button type="button" className="secondary" onClick={loadSafetyAlerts}>새로고침</button>
              </div>
              {safetyMsg && <p className="note" style={{marginTop:10}}>{safetyMsg}</p>}
              <div className="alarm-3d-list">
                {safetyAlerts.length === 0 ? (
                  <div className="alarm-empty-3d"><strong>표시할 안전 안내문자가 없습니다.</strong><span className="note">지역/시간 조건에 맞는 실데이터가 없거나 API 권한/응답 상태를 확인해야 합니다.</span></div>
                ) : safetyAlerts.slice(0,6).map((a, idx) => (
                  <div key={a.id || idx} className="alarm-item-3d level-warning">
                    <div className="alarm-item-rail"><span className="alarm-item-dot" />{idx < Math.min(safetyAlerts.length,6)-1 && <span className="alarm-item-line" />}</div>
                    <div className="alarm-item-body">
                      <div className="alarm-item-top"><strong>{a.location || '안전 안내'}</strong><span className="alarm-item-time">{a.created_at || ''}</span></div>
                      <p>{a.message}</p>
                      <div className="alarm-item-meta"><span className="alarm-chip">재난문자</span>{a.step ? <span className="alarm-chip muted">{a.step}</span> : null}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="card" style={{marginTop:0}}>
              <div className="alarm3d-head">
                <div>
                  <p className="eyebrow">WEB ARTICLES</p>
                  <h2 style={{margin:'4px 0 6px'}}>관련 웹 기사/서비스 사례</h2>
                  <p className="note" style={{margin:0}}>웹/지도 서비스 관련 공개 기사 링크를 스크롤해서 확인할 수 있습니다. (외부 사이트 이동)</p>
                </div>
                <span className="count-badge">{WEB_ARTICLES.length}건</span>
              </div>
              <div className="web-articles-scroll" style={{maxHeight:280, overflowY:'auto', display:'grid', gap:10, paddingRight:4}}>
                {WEB_ARTICLES.map((a, idx) => (
                  <article key={idx} className="guide-card" style={{margin:0}}>
                    <div style={{display:'flex', justifyContent:'space-between', gap:8, alignItems:'flex-start', flexWrap:'wrap'}}>
                      <strong style={{lineHeight:1.4}}>{a.title}</strong>
                      <span className="alarm-chip muted">{a.source} · {a.date}</span>
                    </div>
                    <p className="note" style={{margin:'8px 0 10px'}}>{a.summary}</p>
                    <a href={a.url} target="_blank" rel="noreferrer noopener" className="route-link-btn" style={{display:'inline-block', textDecoration:'none'}}>기사 보기</a>
                  </article>
                ))}
              </div>
            </section>

            <section className="card" style={{marginTop:0}}>
              <div className="alarm3d-head">
                <div>
                  <p className="eyebrow">LIVE GUIDANCE</p>
                  <h2 style={{margin:'4px 0 6px'}}>이동 중 안내</h2>
                  <p className="note" style={{margin:0}}>위치 권한을 허용하고 이동 중 안내를 켜면 현재 위치 기준으로 경로 이탈 감지 및 재추천을 수행합니다.</p>
                </div>
                <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                  <button type="button" className={navMode ? "secondary active-btn" : "secondary"} onClick={()=>setNavMode(v=>!v)}>{navMode ? '이동 중 안내 끄기' : '이동 중 안내 켜기'}</button>
                  <button type="button" className={followMe ? "secondary active-btn" : "secondary"} onClick={()=>setFollowMe(v=>!v)}>{followMe ? '3D 내 위치 따라가기 끄기' : '3D 내 위치 따라가기'}</button>
                  <label className="checkline"><input type="checkbox" checked={autoApplyReroute} onChange={(e)=>setAutoApplyReroute(e.target.checked)} />자동 우회 적용</label>
                </div>
              </div>
              {navMode && !userPos && <p className="note">현재 위치를 확인하는 중입니다. 브라우저 위치 권한을 허용해 주세요.</p>}
              {userPos && <p className="note">현재 위치: {userPos.lat.toFixed(5)}, {userPos.lng.toFixed(5)} (정확도 {Math.round(userPos.accuracy||0)}m)</p>}
              {navGuidance && (
                <div className="weather-alert level-info" style={{marginTop:10}}>
                  <strong>다음 안내</strong>
                  <span>{navGuidance.instruction} (현재 위치에서 약 {navGuidance.distanceKm.toFixed(2)}km)</span>
                </div>
              )}
              {rerouteSuggestion && (
                <div className="weather-alert level-warning" style={{marginTop:10}}>
                  <strong>우회 안내</strong>
                  <span>{rerouteSuggestion.message}</span>
                  <div style={{display:'flex',gap:8,marginTop:8,flexWrap:'wrap'}}>
                    <button type="button" className="primary" style={{width:'auto',padding:'8px 12px'}} onClick={applyRerouteSuggestion}>우회 적용</button>
                    <button type="button" className="secondary" style={{margin:0}} onClick={dismissRerouteSuggestion}>무시</button>
                  </div>
                </div>
              )}
            </section>

            <section className="card" style={{marginTop:0}}>
              <div className="alarm3d-head">
                <div>
                  <p className="eyebrow">REALTIME BOARD</p>
                  <h2 style={{margin:'4px 0 6px'}}>실시간 도착/위치 조회</h2>
                  <p className="note" style={{margin:0}}>현재 서버 시간 기준으로 지하철 도착·열차 위치·버스 위치를 조회합니다. {boardData?.server_time ? `서버 시간: ${new Date(boardData.server_time).toLocaleString()}` : ''}</p>
                </div>
                <label className="checkline"><input type="checkbox" checked={boardAuto} onChange={(e)=>setBoardAuto(e.target.checked)} />30초 자동 갱신</label>
              </div>
              <div className="grid2" style={{marginTop:12}}>
                <label>지하철 역<input value={boardStation} onChange={(e)=>setBoardStation(e.target.value)} placeholder="예: 강남" /></label>
                <label>호선(쉼표 구분)<input value={boardLines} onChange={(e)=>setBoardLines(e.target.value)} placeholder="예: 2,4" /></label>
              </div>
              <div className="grid2">
                <label>버스 노선(선택)<input value={boardBusRoute} onChange={(e)=>setBoardBusRoute(e.target.value)} placeholder="예: 146" /></label>
                <div style={{display:'flex',alignItems:'end'}}><button type="button" className="primary" onClick={()=>loadRealtimeBoard(true)} disabled={boardLoading}>{boardLoading ? '조회 중...' : '실시간 조회'}</button></div>
              </div>
              {boardMsg && <p className="note" style={{marginTop:8}}>{boardMsg}</p>}
              <div className="grid2" style={{marginTop:12}}>
                <div className="guide-card">
                  <h3 style={{marginTop:0}}>지하철 도착 정보</h3>
                  {boardData?.arrivals?.enabled ? (
                    (boardData.arrivals.arrivals||[]).length ? (
                      <div style={{display:'grid',gap:8}}>
                        {(boardData.arrivals.arrivals||[]).slice(0,6).map((a,i)=>(
                          <div key={i} style={{border:'1px solid #e5eaf2',borderRadius:10,padding:'8px 10px'}}>
                            <strong>{a.line || '노선'}</strong> {a.destination ? `→ ${a.destination}` : ''} <span className="note">{a.arrival_sec ? `${Math.max(0,Math.round(a.arrival_sec/60))}분 후` : (a.arrival_msg || '시간 정보 없음')}</span>
                          </div>
                        ))}
                      </div>
                    ) : <p className="note">도착 정보가 없습니다(실시간 응답 없음/권한 확인 필요).</p>
                  ) : <p className="note">{boardData?.arrivals?.message || '역을 입력하고 실시간 조회를 눌러주세요.'}</p>}
                </div>
                <div className="guide-card">
                  <h3 style={{marginTop:0}}>버스/열차 위치</h3>
                  <p className="note" style={{marginTop:0}}>열차 위치: {boardData?.positions?.enabled ? `${boardData.positions.count ?? (boardData.positions.positions||[]).length}건` : (boardData?.positions?.message || '미조회')}</p>
                  {boardData?.bus?.enabled ? (
                    (boardData.bus.positions||[]).length ? (
                      <div style={{display:'grid',gap:8}}>
                        {(boardData.bus.positions||[]).slice(0,5).map((b,i)=>(
                          <div key={i} style={{border:'1px solid #e5eaf2',borderRadius:10,padding:'8px 10px'}}>
                            <strong>{b.route_name || b.route || b.route_id || '버스'}</strong>{b.vehicle_no ? ` ${b.vehicle_no}` : ''} <span className="note">{b.station ? `정류장ID ${b.station}` : ''}{b.nodeord ? ` · ${b.nodeord}번째` : ''}{b.remain_sec ? ` · 약 ${Math.round(b.remain_sec/60)}분` : ''}{b.congestion ? ` · 혼잡도 ${b.congestion}` : ''}</span>
                          </div>
                        ))}
                      </div>
                    ) : <p className="note">{boardData?.bus?.message || '버스 위치 데이터가 없습니다.'}</p>
                  ) : <p className="note">{boardData?.bus?.message || '버스 노선을 입력하면 조회합니다.'}</p>}
                </div>
              </div>
            </section>

            <div className="dashboard-grid bento-main"><div className="dash-side panel-form">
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
                <span><b>1</b> 출발지</span>
                <span><b>2</b> 도착지</span>
                <span><b>3</b> 도착 마감 시각</span>
                <span><b>4</b> 경로 추천</span>
              </div>
              <label>
                경로 엔진
                <select value={engine} onChange={(e) => setEngine(e.target.value)}>
                  
                  <option value="auto">자동 (표준/권장: 사용 가능한 엔진 자동 선택)</option>
                  <option value="odsay">ODsay (API 키 필요)</option>
                  <option value="tmap">TMAP 대중교통 (API 키 필요)</option>
                  <option value="graph">자체 지하철 그래프 (보조/대체)</option>
                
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
                  도착 마감 시각 (도착 희망 시간)
                  <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                </label>
                <label>
                  차질이 발생한 역 (쉼표 구분)
                  <input value={disrupted} onChange={(e) => setDisrupted(e.target.value)} placeholder="예: 사당,교대" />
                </label>
              </div>
              <div className="grid2">
                <label>
                  통제/중단 노선 (쉼표 구분)
                  <input value={disruptedLines} onChange={(e) => setDisruptedLines(e.target.value)} placeholder="예: 2호선,4호선" />
                </label>
                <label>
                  중단 이동수단 (쉼표 구분)
                  <input value={disruptedModes} onChange={(e) => setDisruptedModes(e.target.value)} placeholder="예: BUS,SUBWAY" />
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

            </div><div className="dash-main panel-results">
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
                    <p className="note">현재 활성 알림이 없습니다. {adminMode ? (incidentSources?.seoul_metro_ntce?.message || "") : ""}</p>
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
                <div style={{display:"flex", justifyContent:"space-between", gap:12, alignItems:"center", flexWrap:"wrap"}}>
                  <h2 style={{margin:0}}>비교 결과</h2>
                  <button type="button" className="secondary" onClick={() => setShowRouteBrief(true)}>안내 팝업 보기</button>
                </div>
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
                      trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc} simMarker={simPosition && simRouteId ? { ...simPosition, label: ((simCurrentSeg?.line ? simCurrentSeg.line + " " : "") + (modeLabel(simCurrentSeg?.mode) || "이동")) } : null}
                      showAllLabels={showAllLabels}
                      busStops={showBus ? busStops : []}
                      taxiStands={showTaxi ? taxiStands : []}
                      visibleLines={effectiveLines} congestionSegments={congSegments} congestionPoints={mapCongPoints}
                      weatherPoints={mapWeatherPoints}
                      adminDongGeojson={showUnifiedLayer && adminDong?.available ? adminDong.geojson : null}
                      compact
                    />
                  </>
                )}
                  <section className="card" style={{ marginBottom: 16 }}>
            <div className="hero3d-head">
              <div>
                <h2>경로 지도 (실시간)</h2>
                <p className="note">선택한 경로가 지도에 계속 표시됩니다. 경로 카드를 클릭하면 해당 경로로 바뀝니다.</p>
              </div>
              <div className="map-controls" style={{ margin: 0 }}>
                <label className="checkline"><input type="checkbox" checked={layerRtWeather} onChange={(e) => setLayerRtWeather(e.target.checked)} />날씨 표시</label>
                <button type="button" className="secondary" onClick={loadMapWeatherCongestion}>날씨/혼잡 새로고침</button>
              </div>
            </div>
            {mapData ? (
              <SubwayLeafletMap
                data={mapData}
                routeStations={selectedRouteStations}
                selected={selectedStation}
                onSelect={setSelectedStation}
                mode={mapMode}
                trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc} simMarker={simPosition && simRouteId ? { ...simPosition, label: ((simCurrentSeg?.line ? simCurrentSeg.line + " " : "") + (modeLabel(simCurrentSeg?.mode) || "이동")) } : null}
                showAllLabels={showAllLabels}
                busStops={showBus ? busStops : []}
                taxiStands={showTaxi ? taxiStands : []}
                visibleLines={effectiveLines}
                weatherPoints={layerRtWeather ? mapWeatherPoints : []}
                congestionPoints={mapCongPoints}
                congestionSegments={congSegments}
                adminDongGeojson={showUnifiedLayer && adminDong?.available ? adminDong.geojson : null}
              />
            ) : <p className="note">지도를 불러오는 중...</p>}
            {selectedRoute && (
              <div className="note" style={{ marginTop: 8 }}>
                <strong>선택 경로:</strong> {selectedRoute.name || selectedRoute.id} · {selectedRoute.total_time_min}분 · 환승 {selectedRoute.transfer_count}회 · {selectedRoute.fare_won}원
              </div>
            )}
          </section>
          {selectedRoute && (() => {
            const segs = selectedRoute.segments || [];
            const weatherLine = weatherSummary.length
              ? weatherSummary.map((w) => `${w.name}: ${w.condition || "-"} ${w.temp_c ?? "-"}°C, 강수확률 ${w.precip_prob_pct ?? "-"}%`).join(" / ")
              : "날씨 데이터 없음";
            const congLine = rtLineSummary.length
              ? rtLineSummary.map((r) => `${r.line}호선 ${r.rate == null ? "혼잡도 데이터 없음" : `혼잡도 ${r.rate}%`}`).join(", ")
              : "실시간 혼잡도 데이터 없음";
            const incidentLine = incidents.length
              ? incidents.slice(0, 3).map((i) => `[${(i.lines||[]).join(",") || "알림"}] ${i.title || i.message || "특이사항"}`).join(" | ")
              : (adminMode ? (incidentSources?.seoul_metro_ntce?.ok ? "현재 특이사항 없음" : `특이사항 소스 확인 필요: ${incidentSources?.seoul_metro_ntce?.message || "상태 미확인"}`) : "특이사항 정보는 관리자 확인 후 표시됩니다.");
            const reasons = result?.recommendation?.reasons || [];
            const explain = result?.recommendation?.llm_explanation || result?.recommendation?.explanation || "";
            const guidanceText = [
              `선택 경로 ${selectedRoute.name || selectedRoute.id}. 총 ${selectedRoute.total_time_min}분, 환승 ${selectedRoute.transfer_count}회, 요금 ${selectedRoute.fare_won}원.`,
              ...segs.map((seg, i) => `${i+1}단계 ${modeLabel(seg.mode)} ${seg.line ? seg.line + " " : ""}${seg.from || ""}에서 ${seg.to || ""}까지 ${seg.time_min ?? "-"}분, 거리 ${seg.distance_m ?? "-"}미터${seg.fare_won ? ", 요금 " + seg.fare_won + "원" : ""}.`),
              `날씨: ${weatherLine}.`,
              `혼잡/특이사항: ${congLine}. ${incidentLine}.`,
              explain ? `안내: ${explain}` : "",
            ].filter(Boolean).join(" ");
            const speak = () => {
              if (!("speechSynthesis" in window)) { alert("이 브라우저는 음성 안내를 지원하지 않습니다."); return; }
              window.speechSynthesis.cancel();
              const u = new SpeechSynthesisUtterance(guidanceText);
              u.lang = "ko-KR";
              u.rate = 1;
              u.onend = () => setVoiceOn(false);
              u.onerror = () => setVoiceOn(false);
              window.speechSynthesis.speak(u);
              setVoiceOn(true);
            };
            const stopSpeak = () => { window.speechSynthesis?.cancel(); setVoiceOn(false); };
            return (
              <section className="card" style={{ marginBottom: 16 }}>
                <div className="hero3d-head">
                  <div>
                    <p className="eyebrow">ROUTE GUIDANCE</p>
                    <h2 style={{ margin: 0 }}>상세 경로 안내</h2>
                    <p className="note">선택한 경로의 단계별 이동 안내와 날씨·혼잡·특이사항을 함께 표시합니다.</p>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <label className="checkline"><input type="checkbox" checked={voiceOn} onChange={(e) => { if (e.target.checked) speak(); else stopSpeak(); }} />음성 안내(옵션)</label>
                    <button type="button" className="secondary" onClick={voiceOn ? stopSpeak : speak}>{voiceOn ? "음성 중지" : "음성 재생"}</button>
                  </div>
                </div>

                <div className="grid2" style={{ marginTop: 12 }}>
                  <div>
                    <h3 style={{ marginTop: 0 }}>단계별 이동 경로</h3>
                    {segs.length ? segs.map((seg, i) => (
                      <div key={i} className="segment" style={{ alignItems: "flex-start" }}>
                        <div style={{ minWidth: 28, height: 28, borderRadius: 999, background: "#eaf6ff", color: "#1d5f99", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 800, marginRight: 8 }}>{i+1}</div>
                        <div>
                          <strong>{modeLabel(seg.mode)}{seg.line ? ` · ${seg.line}` : ""}</strong>
                          <div className="note">{seg.from || "출발"} → {seg.to || "도착"} · {seg.time_min ?? "-"}분 · {seg.distance_m ?? "-"}m{seg.fare_won ? ` · ${seg.fare_won}원` : ""}</div>
                          {Array.isArray(seg.stations) && seg.stations.length > 0 && <div className="note">경유: {seg.stations.slice(0, 12).join(" → ")}{seg.stations.length > 12 ? " …" : ""}</div>}
                          {seg.note && <div className="note">{seg.note}</div>}
                        </div>
                      </div>
                    )) : <p className="note">세부 구간 데이터가 없습니다.</p>}
                    {reasons.length > 0 && <p className="note" style={{ marginTop: 8 }}><strong>추천 이유:</strong> {reasons.join(" / ")}</p>}
                  </div>
                  <div>
                    <h3 style={{ marginTop: 0 }}>날씨 · 혼잡 · 특이사항</h3>
                    <div className="segment"><strong>날씨</strong> <span className="note">{weatherLine}</span></div>
                    <div className="segment"><strong>혼잡</strong> <span className="note">{congLine}</span></div>
                    <div className="segment"><strong>특이사항</strong> <span className="note">{incidentLine}</span></div>
                    {explain && <div className="segment"><strong>안내 설명</strong> <span className="note">{explain}</span></div>}
                    <div className="note" style={{ marginTop: 10 }}>
                      <strong>모드별 소요시간:</strong> {(() => { const by={}; for(const seg of segs){ const k=modeLabel(seg.mode)||"기타"; by[k]=(by[k]||0)+(Number(seg.time_min)||0); } const parts=Object.entries(by).map(([k,v])=>`${k} ${v}분`); return parts.length?parts.join(" · "):"정보 없음"; })()}
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

          <section className="card" style={{ marginBottom: 16 }}>
            <div className="hero3d-head">
              <div>
                <p className="eyebrow">WEATHER FORECAST</p>
                <h2 style={{ margin: 0 }}>일기예보</h2>
                <p className="note">선택 지점 기준 실제 예보 데이터(시간대별)를 표시합니다. {forecastSource ? `출처: ${forecastSource}` : ""}</p>
              </div>
              <button type="button" className="secondary" onClick={loadMapWeatherCongestion}>예보 새로고침</button>
            </div>
            {forecastPoints.length ? (
              <div style={{ marginTop: 12 }}>
                {(() => {
                  const cond = (forecastPoints[0]?.condition || "").toLowerCase();
                  const sceneKind = cond.includes("눈") ? "snow" : cond.includes("비") || cond.includes("rain") ? "rain" : cond.includes("구름") || cond.includes("흐") || cond.includes("cloud") ? "cloud" : "sun";
                  const icon = sceneKind === "snow" ? "❄️" : sceneKind === "rain" ? "🌧️" : sceneKind === "cloud" ? "☁️" : "☀️";
                  return (
                    <div className={`forecast-3d-scene ${sceneKind}`}>
                      <div className="forecast-3d-floor" />
                      <div className="forecast-3d-skyfx" aria-hidden="true">
                        <span className="sky-orb" />
                        <span className="sky-cloud c1" />
                        <span className="sky-cloud c2" />
                        {sceneKind === "rain" && Array.from({length:10}).map((_,i)=><span key={i} className="sky-drop" style={{left:`${8+i*9}%`, animationDelay:`${i*0.15}s`}} />)}
                        {sceneKind === "snow" && Array.from({length:10}).map((_,i)=><span key={i} className="sky-snow" style={{left:`${6+i*9}%`, animationDelay:`${i*0.2}s`}} />)}
                      </div>
                      <div className="forecast-3d-head">
                        <div className="forecast-now">
                          <span className="forecast-now-icon">{icon}</span>
                          <div>
                            <div className="forecast-now-title">날씨 맞춤 3D 예보</div>
                            <div className="note">{forecastPoints[0]?.condition || "-"} · {forecastPoints[0]?.temp_c ?? "-"}°C · 강수 {forecastPoints[0]?.precip_prob_pct ?? "-"}%</div>
                          </div>
                        </div>
                      </div>
                      {forecastPoints.map((f, idx) => {
                        const temp = Number(f.temp_c ?? 0);
                        const pop = Number(f.precip_prob_pct ?? 0);
                        const h = Math.max(18, Math.min(150, (temp + 10) * 3.4));
                        const ph = Math.max(6, Math.min(130, pop * 1.2));
                        const c = String(f.condition || "").toLowerCase();
                        const kind = c.includes("눈") ? "snow" : c.includes("비") || c.includes("rain") ? "rain" : c.includes("구름") || c.includes("흐") || c.includes("cloud") ? "cloud" : "sun";
                        const ic = kind === "snow" ? "❄" : kind === "rain" ? "☔" : kind === "cloud" ? "☁" : "☀";
                        return (
                          <div key={idx} className={`forecast-3d-barwrap ${kind}`} style={{ animationDelay: `${idx * 0.04}s` }}>
                            <div className="forecast-3d-bars">
                              <div className={`forecast-3d-bar temp ${kind}`} style={{ height: `${h}px` }} title={`기온 ${f.temp_c ?? "-"}°C`}>
                                <span className="forecast-3d-val">{f.temp_c ?? "-"}°</span>
                              </div>
                              <div className={`forecast-3d-bar pop ${kind}`} style={{ height: `${ph}px` }} title={`강수확률 ${f.precip_prob_pct ?? "-"}%`}>
                                <span className="forecast-3d-val small">{f.precip_prob_pct ?? "-"}%</span>
                              </div>
                            </div>
                            <div className="forecast-3d-label">
                              <div className="forecast-3d-icon">{ic}</div>
                              <div>{f.time ? new Date(f.time).toLocaleString("ko-KR", { hour: "2-digit", minute: "2-digit" }) : "-"}</div>
                              <div className="note">{f.condition || "-"}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                <div className="forecast-3d-legend note">
                  <span><i className="lg temp" />기온(°C)</span>
                  <span><i className="lg pop" />강수확률(%)</span>
                  <span>실제 예보 데이터 기반 / 날씨 상태별 색상·아이콘 자동 반영</span>
                </div>
              </div>
            ) : (
              <p className="note" style={{ marginTop: 12 }}>예보 데이터가 없습니다. (지도/날씨 새로고침 후 확인)</p>
            )}
          </section>

          <section className="card" style={{ marginBottom: 16 }}>
            <div className="hero3d-head">
              <div>
                <p className="eyebrow">FREE PUBLIC DATA LAYERS</p>
                <h2 style={{ margin: 0 }}>통합 혼잡도/상황 레이어 (전체)</h2>
                <p className="note">실제 공공데이터만 표시합니다. 미연동 소스는 상태만 표시합니다(가상 데이터 없음).</p>
              </div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap", alignItems:"center" }}>
                <label className="checkline"><input type="checkbox" checked={showUnifiedLayer} onChange={(e)=>setShowUnifiedLayer(e.target.checked)} />레이어 표시</label>
                <button type="button" className="secondary" onClick={loadUnifiedCongestion}>통합 레이어 새로고침</button>
              </div>
            </div>
            {showUnifiedLayer && (
              <div className="grid2" style={{ marginTop: 12 }}>
                <div>
                  <h3 style={{ marginTop: 0 }}>실시간 소스 상태</h3>
                  {(() => {
                    const layers = congestionMap?.layers || {};
                    const rows = [
                      ["지하철 혼잡도", layers.subway_congestion],
                      ["날씨", layers.weather],
                      ["운행 알림", layers.incidents],
                      ["도로 소통(ITS)", layers.road_traffic],
                      ["버스 흐름(BIS)", layers.bus_flow],
                      ["행정동 인구(준실시간)", layers.admin_dong_population],
                      ["도시데이터 핫스팟", layers.citydata_hotspots],
                    ];
                    return rows.map(([name, layer]) => {
                      const hasItems = Array.isArray(layer?.items)
                        ? layer.items.some((it) => it && (it.avg_congestion_rate != null || it.rate != null || it.value != null || it.status === "ok"))
                        : !!layer?.item;
                      const sourceOk = !!(layer?.sources?.seoul_metro_ntce?.ok);
                      const ok = hasItems || sourceOk;
                      let msg = layer?.message || layer?.error || "";
                      if (!msg) {
                        if (hasItems) msg = "정상/데이터 수신";
                        else if (sourceOk) msg = layer?.sources?.seoul_metro_ntce?.message || "연동됨(현재 활성 데이터 없음)";
                        else if (Array.isArray(layer?.items) && layer.items.length > 0) msg = "연동은 됐으나 현재 값 없음/미지원 호선 포함";
                        else msg = "데이터 없음/연동 필요";
                      }
                      return <div key={name} className="segment"><strong>{name}</strong> <span className="note">{msg}{layer?.is_estimated ? " (추정)" : ""}</span></div>;
                    });
                  })()}
                </div>
                <div>
                  <h3 style={{ marginTop: 0 }}>지하철 혼잡도(실시간)</h3>
                  {(congestionMap?.layers?.subway_congestion?.items || []).length ? (
                    (congestionMap.layers.subway_congestion.items || []).map((it) => (
                      <div key={it.line} className="segment">
                        <span className="cong-badge" style={{ background: it.avg_congestion_rate == null ? "#94a3b8" : it.avg_congestion_rate >= 150 ? "#dc2626" : it.avg_congestion_rate >= 110 ? "#ea580c" : it.avg_congestion_rate >= 80 ? "#d97706" : "#16a34a" }}>
                          {it.avg_congestion_rate == null ? "정보 없음" : `${Math.round(it.avg_congestion_rate)}%`}
                        </span>{" "}
                        {it.line}호선 <span className="note">{it.message || ""}</span>
                      </div>
                    ))
                  ) : <p className="note">혼잡도 데이터가 없습니다.</p>}
                  <div className="segment" style={{ marginTop: 10 }}><strong>행정동 경계</strong> <span className="note">{adminDong?.available ? `로드됨 (${adminDong.source})` : (adminDong?.message || "확인 중...")}</span></div>
                  <p className="note" style={{ marginTop: 8 }}>통합 API: <code>/api/congestion/map</code> · 행정동 경계: <code>/api/map/admin-dong</code></p>
                </div>
              </div>
            )}
          </section>

          <section className="card" style={{ marginBottom: 16 }}>
            <div className="hero3d-head">
              <div>
                <p className="eyebrow">INDOOR NAVIGATION</p>
                <h2 style={{ margin: 0 }}>역사 내부 안내</h2>
                <p className="note">선택한 역의 실내 지도/시설/경로 데이터가 있으면 안내를 표시합니다. (가상 데이터 없음)</p>
              </div>
            </div>
            {!selectedStation ? (
              <p className="note" style={{ marginTop: 12 }}>역을 선택하면 역사 내부 안내 정보를 확인할 수 있습니다.</p>
            ) : indoorData?.available ? (
              <div style={{ marginTop: 12 }}>
                <p className="note"><strong>{indoorData.station}</strong> · 출처: {indoorData.source}</p>
                <pre className="note" style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(indoorData.indoor, null, 2)}</pre>
              </div>
            ) : (
              <div style={{ marginTop: 12 }}>
                <p className="note"><strong>{selectedStation}</strong> · {indoorData?.message || "실내 데이터 확인 중..."}</p>
                {indoorData?.required_schema && (
                  <details>
                    <summary className="note">필요 데이터 스키마 보기</summary>
                    <pre className="note" style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(indoorData.required_schema, null, 2)}</pre>
                  </details>
                )}
              </div>
            )}
          </section>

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
          </div>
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
                trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc} simMarker={simPosition && simRouteId ? { ...simPosition, label: ((simCurrentSeg?.line ? simCurrentSeg.line + " " : "") + (modeLabel(simCurrentSeg?.mode) || "이동")) } : null}
                showAllLabels={showAllLabels}
                busStops={showBus ? busStops : []}
                taxiStands={showTaxi ? taxiStands : []}
                visibleLines={effectiveLines} congestionSegments={congSegments} congestionPoints={mapCongPoints}
                showStations={showStations}
                rtCongestionByLine={rtCongByLine}
                routeGeometry={mapRoute?.geometry || null}
                routeMode={mapRoute?.mode || ""}
                weatherPoints={mapWeatherPoints}
                adminDongGeojson={showUnifiedLayer && adminDong?.available ? adminDong.geojson : null}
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

            <div className="guide-card" style={{marginBottom:12}}>
              <h3 style={{marginTop:0}}>일반 지도앱/웹과의 차이점 (노선도 기준)</h3>
              <div className="compare-table-wrap" style={{overflowX:'auto'}}>
                <table className="compare-table" style={{width:'100%', borderCollapse:'collapse', minWidth:720}}>
                  <thead>
                    <tr>
                      <th style={{textAlign:'left', padding:'10px 8px', borderBottom:'1px solid #dbe5f3'}}>구분</th>
                      <th style={{textAlign:'left', padding:'10px 8px', borderBottom:'1px solid #dbe5f3'}}>NextPath</th>
                      <th style={{textAlign:'left', padding:'10px 8px', borderBottom:'1px solid #dbe5f3'}}>일반 지도앱/웹</th>
                    </tr>
                  </thead>
                  <tbody>
                    {LINE_MAP_DIFF.map((row, i) => (
                      <tr key={i}>
                        <td style={{padding:'10px 8px', borderBottom:'1px solid #edf2f8', fontWeight:700, whiteSpace:'nowrap'}}>{row.category}</td>
                        <td style={{padding:'10px 8px', borderBottom:'1px solid #edf2f8'}}>{row.nextpath}</td>
                        <td style={{padding:'10px 8px', borderBottom:'1px solid #edf2f8'}}>{row.general}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="note" style={{marginTop:10}}>※ 일반 지도앱/웹은 서비스별 기능이 다를 수 있으며, 위 내용은 일반적인 경로 탐색/노선도 제공 서비스와의 기능 관점 비교입니다.</p>
            </div>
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
                <input value={busRouteInput} onChange={(e) => setBusRouteInput(e.target.value)} placeholder="버스 노선번호 (예: 360, 472)" />
                <button type="button" className="secondary" onClick={() => loadBusPositions()}>버스 위치 조회</button>
              </div>
              {busCandidates.length > 0 && (
                <div className="note" style={{ flexBasis: "100%" }}>
                  <strong>노선 후보:</strong>{" "}
                  {busCandidates.map((c) => (
                    <button key={c.routeId || c.name} type="button" className="secondary" style={{ margin: "4px 6px 0 0" }} onClick={() => { setBusRouteInput(c.abbr || c.name); loadBusPositions(c.abbr || c.name); }}>
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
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
            {selectedLines && selectedLines.length > 0 && (
              <div className="card" style={{ marginTop: 12, padding: 16 }}>
                <h3 style={{ marginTop: 0, marginBottom: 8 }}>선택한 노선 역 순서</h3>
                <p className="note" style={{ marginTop: 0 }}>선택한 호선의 역 이름을 노선 연결 순서대로 표시합니다. 분기 노선은 연결 순서를 기준으로 이어서 표시됩니다.</p>
                <div style={{ display: "grid", gap: 12 }}>
                  {selectedLineOrders.map((line) => (
                    <div key={line.name} style={{ border: "1px solid #e5eaf2", borderRadius: 12, padding: 12, background: "#fff" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                        <span className="line-dot" style={{ background: line.color, width: 12, height: 12, borderRadius: 999, display: "inline-block" }} />
                        <strong>{line.name}</strong>
                        <span className="note" style={{ margin: 0 }}>({line.stations.length}개 역)</span>
                      </div>
                      <div style={{ fontSize: 14, lineHeight: 1.8, color: "#243b53", overflowWrap: "anywhere" }}>
                        {line.stations.length ? line.stations.join(" → ") : "역 순서 정보를 표시할 수 없습니다."}
                      </div>
                    </div>
                  ))}
                </div>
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
                  trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc} simMarker={simPosition && simRouteId ? { ...simPosition, label: ((simCurrentSeg?.line ? simCurrentSeg.line + " " : "") + (modeLabel(simCurrentSeg?.mode) || "이동")) } : null}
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
                  trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc} simMarker={simPosition && simRouteId ? { ...simPosition, label: ((simCurrentSeg?.line ? simCurrentSeg.line + " " : "") + (modeLabel(simCurrentSeg?.mode) || "이동")) } : null}
                  showAllLabels={showAllLabels}
                  busStops={showBus ? busStops : []}
                  taxiStands={showTaxi ? taxiStands : []}
                  weatherPoints={layerRtWeather ? mapWeatherPoints : []}
                  adminDongGeojson={showUnifiedLayer && adminDong?.available ? adminDong.geojson : null}
                />
              ) : (
                <MetroMap
                  data={mapData}
                  routeStations={routeStations}
                  details={stationDetails}
                  selected={selectedStation}
                  onSelect={setSelectedStation}
                  mode={mapMode} visibleLines={effectiveLines} congestionSegments={congSegments} congestionPoints={mapCongPoints}
                  trains={[...trainPositions, ...busPositions]} myLocation={myLocation} focusLocation={focusLoc} simMarker={simPosition && simRouteId ? { ...simPosition, label: ((simCurrentSeg?.line ? simCurrentSeg.line + " " : "") + (modeLabel(simCurrentSeg?.mode) || "이동")) } : null}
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

        {tab === "options" && (
          <section className="card">
            <p className="eyebrow">OPTIONS</p>
            <h2 style={{marginTop:4}}>옵션</h2>
            <p className="note">화면/안내/관리자 설정을 조절합니다.</p>

            <div className="grid2" style={{marginTop:12}}>
              <div className="guide-card">
                <h3 style={{marginTop:0}}>화면 설정</h3>
                <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginBottom:12}}>
                  <button type="button" className="secondary" onClick={() => setMobileMode(v=>!v)}>{mobileMode ? "데스크톱 보기" : "모바일 보기"}</button>
                </div>
                <div className="ui-scale-controls" aria-label="화면 크기 조절">
                  <span className="ui-scale-label">글자/화면</span>
                  <button type="button" className="secondary" onClick={() => setUiScale((v) => Math.max(90, v - 10))}>A-</button>
                  <span className="ui-scale-value">{uiScale}%</span>
                  <button type="button" className="secondary" onClick={() => setUiScale((v) => Math.min(130, v + 10))}>A+</button>
                </div>
              </div>

              <div className="guide-card">
                <h3 style={{marginTop:0}}>안내/알림 설정</h3>
                <div style={{display:'grid',gap:10}}>
                  <button type="button" className="secondary" onClick={() => { try { localStorage.removeItem('np_guide_dismissed'); } catch {} setShowGuide(true); }}>사용 안내 다시 보기</button>
                  <label className="checkline"><input type="checkbox" checked={autoApplyReroute} onChange={(e)=>setAutoApplyReroute(e.target.checked)} />우회 경로 자동 적용</label>
                  <label className="checkline"><input type="checkbox" checked={boardAuto} onChange={(e)=>setBoardAuto(e.target.checked)} />실시간 조회 30초 자동 갱신</label>
                </div>
              </div>
            </div>

            <div className="guide-card" style={{marginTop:12}}>
              <h3 style={{marginTop:0}}>음성 인식 제어</h3>
              <p className="note">마이크 권한을 허용한 뒤 음성 명령을 말해 주세요. (Chrome 계열 권장, HTTPS 환경에서 가장 안정적)</p>
              <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:10}}>
                <button type="button" className={voiceListening ? "primary" : "secondary"} style={{width:'auto'}} onClick={voiceListening ? stopVoiceRecognition : startVoiceRecognition}>{voiceListening ? '음성 인식 중지' : '음성 인식 시작'}</button>
                <button type="button" className="secondary" onClick={() => speakText('NextPath 음성 안내입니다. 출발지와 도착지를 말하거나 경로 추천이라고 말해 주세요.')}>음성 안내 테스트</button>
              </div>
              {voiceText && <p className="note" style={{marginTop:10}}><strong>인식된 문장:</strong> {voiceText}</p>}
              {voiceMsg && <p className="note" style={{marginTop:6}}><strong>상태:</strong> {voiceMsg}</p>}
              <div className="note" style={{marginTop:10}}>
                예시 명령: "강남에서 서울역", "출발지 강남", "도착지 서울역", "경로 추천", "실시간 조회", "노선도/지도/옵션", "읽어줘", "우회 적용"
              </div>
            </div>

            <div className="guide-card" style={{marginTop:12}}>
              <h3 style={{marginTop:0}}>관리자</h3>
              <p className="note">데이터 상태/출처 정보는 관리자 모드에서만 표시됩니다.</p>
              <button type="button" className="secondary" onClick={toggleAdminMode}>{adminMode ? '관리자 모드 종료' : '관리자 모드 진입'}</button>
            </div>
          </section>
        )}

        {tab === "status" && adminMode && (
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
