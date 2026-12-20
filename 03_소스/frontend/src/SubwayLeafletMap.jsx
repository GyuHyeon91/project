import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/**
 * 실제 지도(OpenStreetMap 타일) 위에 지하철 노선/역을 겹쳐 표시합니다.
 * - 노선: 노선별 폴리라인
 * - 역: 원형 마커, 환승역은 크게, 역이름은 상시 표기(환승역/추천 경로/선택역)
 * - 추천 경로: 주황색 굵은 폴리라인
 * - 실시간 열차: 붉은 원형 마커 (키가 있을 때만 데이터가 옴)
 */
export default function SubwayLeafletMap({ data, routeStations = [], selected = "", onSelect, mode = "center", trains = [], showAllLabels = false, busStops = [], taxiStands = [], visibleLines = null, myLocation = null, focusLocation = null, routeGeometry = null, routeMode = "", weatherPoints = [], congestionPoints = [], congestionSegments = [], showStations = true, rtCongestionByLine = {}, compact = false, simMarker = null, adminDongGeojson = null }) {
  const mountRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const [zoom, setZoom] = useState(13);

  const stations = useMemo(() => {
    const all = data?.stations || [];
    let list = mode === "center"
      ? all.filter((s) => s.lat >= 37.42 && s.lat <= 37.68 && s.lng >= 126.8 && s.lng <= 127.3)
      : all;
    if (visibleLines?.length) {
      list = list.filter((s) => (s.lines || []).some((l) => visibleLines.includes(l)));
    }
    return list;
  }, [data, mode, visibleLines]);

  const byName = useMemo(() => {
    const map = {};
    (data?.stations || []).forEach((s) => (map[s.name] = s));
    return map;
  }, [data]);

  useEffect(() => {
    if (!mountRef.current || mapRef.current) return;
    const map = L.map(mountRef.current, { zoomControl: true }).setView([37.5665, 126.978], 13);
    map.on("zoomend", () => setZoom(map.getZoom()));
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    const t = setTimeout(() => map.invalidateSize(), 50);
    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mapRef.current && focusLocation) {
      mapRef.current.flyTo([focusLocation.lat, focusLocation.lng], Math.max(mapRef.current.getZoom(), 13));
    }
  }, [focusLocation]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const visible = new Set(stations.map((s) => s.name));
    const routeSet = new Set(routeStations || []);

    (data?.lines || []).forEach((line) => {
      if (visibleLines?.length && !visibleLines.includes(line.name)) return;
      (line.edges || []).forEach(([a, b]) => {
        if (!visible.has(a) || !visible.has(b)) return;
        const sa = byName[a];
        const sb = byName[b];
        if (!sa || !sb) return;
        L.polyline(
          [
            [sa.lat, sa.lng],
            [sb.lat, sb.lng],
          ],
          { color: line.color || "#64748b", weight: 4, opacity: 0.85 }
        ).addTo(layer);
      });
    });

    const routeLatLngs = (routeStations || []).map((name) => byName[name]).filter(Boolean).map((s) => [s.lat, s.lng]);
    if (routeLatLngs.length > 1) {
      L.polyline(routeLatLngs, { color: "#f59e0b", weight: 8, opacity: 0.95 }).addTo(layer);
    }

    if (routeGeometry?.length > 1) {
      const routeColor = routeMode === "walk" ? "#16a34a" : routeMode === "drive" ? "#2563eb" : "#dc2626";
      L.polyline(routeGeometry, { color: routeColor, weight: 6, opacity: 0.95 }).addTo(layer);
      const step = Math.max(1, Math.floor(routeGeometry.length / 14));
      for (let i = 0; i < routeGeometry.length - 1; i += step) {
        const [lat1, lng1] = routeGeometry[i];
        const [lat2, lng2] = routeGeometry[i + 1];
        const ang = (Math.atan2((lng2 - lng1) * Math.cos((lat1 * Math.PI) / 180), lat2 - lat1) * 180) / Math.PI;
        L.marker([lat1, lng1], {
          icon: L.divIcon({
            className: "route-arrow-wrap",
            html: `<span class="route-arrow" style="transform: rotate(${ang}deg)">▲</span>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          }),
          interactive: false,
        }).addTo(layer);
      }
    }

    if (adminDongGeojson) {
      try {
        L.geoJSON(adminDongGeojson, {
          style: () => ({
            color: "#7c9dd6",
            weight: 1,
            fillColor: "#9ec5ff",
            fillOpacity: 0.10,
          }),
          onEachFeature: (feature, featureLayer) => {
            const p = feature?.properties || {};
            const name = p.adm_nm || p.ADM_NM || p.name || p.adm_dr_nm || p.TEMP || p.adm_cd || "행정동";
            if (name) featureLayer.bindTooltip(String(name), { sticky: true, direction: "top" });
          },
        }).addTo(layer);
      } catch {
        // 잘못된 GeoJSON은 지도 표시만 생략
      }
    }

    (congestionSegments || []).forEach((seg) => {
      if (!seg.from_lat || !seg.to_lat) return;
      const rate = seg.congestion_rate || 0;
      const color = rate >= 150 ? "#dc2626" : rate >= 110 ? "#ea580c" : rate >= 80 ? "#d97706" : "#16a34a";
      L.polyline(
        [
          [seg.from_lat, seg.from_lng],
          [seg.to_lat, seg.to_lng],
        ],
        { color, weight: 9, opacity: 0.8 }
      ).bindTooltip(`${seg.line} ${seg.from}↔${seg.to} · 혼잡도 ${rate}% (${seg.congestion_label || ""})`, { direction: "top" }).addTo(layer);
    });

    (congestionPoints || []).forEach((p) => {
      if (!p.lat || !p.lng) return;
      const rate = p.congestion_rate || 0;
      const color = rate >= 150 ? "#dc2626" : rate >= 110 ? "#ea580c" : rate >= 80 ? "#d97706" : "#16a34a";
      L.circleMarker([p.lat, p.lng], {
        radius: Math.min(4 + rate / 25, 13),
        color,
        weight: 1.5,
        fillColor: color,
        fillOpacity: 0.55,
      }).bindTooltip(`${p.station} · ${rate}% (${p.congestion_label || ""})`, { direction: "top", offset: [0, -8] }).addTo(layer);
    });

    (weatherPoints || []).forEach((p) => {
      if (!p.lat || !p.lng || !p.weather) return;
      const w = p.weather;
      const icon = /비/.test(w.condition || "") ? "☔" : /눈/.test(w.condition || "") ? "❄" : /구름|흐림/.test(w.condition || "") ? "☁" : "☀";
      L.marker([p.lat, p.lng], {
        icon: L.divIcon({
          className: "weather-pin-wrap",
          html: `<span class="weather-pin">${icon} ${w.temp_c ?? "-"}°</span>`,
          iconSize: [64, 26],
          iconAnchor: [32, 13],
        }),
      }).bindTooltip(`${p.label || ""} ${w.condition || ""} · 강수확률 ${w.precip_prob_pct ?? "-"}%`, { direction: "top", offset: [0, -14] }).addTo(layer);
    });

    if (showStations) stations.forEach((s) => {
      const isTransfer = (s.lines || []).length > 1;
      const isRoute = routeSet.has(s.name);
      const isSelected = selected === s.name;
      const marker = L.circleMarker([s.lat, s.lng], {
        radius: isSelected ? 9 : isTransfer ? 7 : 4,
        color: "#334155",
        weight: 1.6,
        fillColor: isSelected ? "#dc2626" : isRoute ? "#f59e0b" : "#ffffff",
        fillOpacity: 1,
      }).addTo(layer);
      marker.on("click", () => onSelect?.(s.name));
      if ((showAllLabels && zoom >= 13) || isTransfer || isRoute || isSelected) {
        marker.bindTooltip(s.name, {
          permanent: true,
          direction: "top",
          offset: [0, -8],
          className: "station-label",
        });
      } else {
        marker.bindTooltip(s.name, { direction: "top", offset: [0, -6] });
      }
    });

    if (showStations) {
      stations.forEach((s) => {
        (s.lines || []).forEach((lineName) => {
          const num = (String(lineName).match(/\d+/) || [null])[0];
          const rate = num ? rtCongestionByLine?.[num] : null;
          if (rate === null || rate === undefined) return;
          const color = rate >= 150 ? "#dc2626" : rate >= 110 ? "#ea580c" : rate >= 80 ? "#d97706" : "#16a34a";
          L.circleMarker([s.lat, s.lng], {
            radius: Math.min(6 + rate / 22, 15),
            color,
            weight: 2,
            fillColor: color,
            fillOpacity: 0.3,
          }).bindTooltip(`${s.name} · ${lineName} 실시간 혼잡도 ${rate}%`, { direction: "top", offset: [0, -10] }).addTo(layer);
        });
      });
    }

    (busStops || []).forEach((p) => {
      if (!p.lat || !p.lng) return;
      L.circleMarker([p.lat, p.lng], {
        radius: 6, color: "#1e40af", weight: 2, fillColor: "#3b82f6", fillOpacity: 1,
      }).bindTooltip(`${p.label || "버스정류장"}${p.address ? ` · ${p.address}` : ""}`, { direction: "top", offset: [0, -8] }).addTo(layer);
    });

    (taxiStands || []).forEach((p) => {
      if (!p.lat || !p.lng) return;
      L.circleMarker([p.lat, p.lng], {
        radius: 6, color: "#92400e", weight: 2, fillColor: "#f59e0b", fillOpacity: 1,
      }).bindTooltip(`${p.label || "택시승강장"}${p.address ? ` · ${p.address}` : ""}`, { direction: "top", offset: [0, -8] }).addTo(layer);
    });

    if (myLocation?.lat) {
      L.circle([myLocation.lat, myLocation.lng], {
        radius: myLocation.accuracy || 50,
        color: "#2563eb",
        weight: 1,
        fillColor: "#3b82f6",
        fillOpacity: 0.12,
      }).addTo(layer);
      L.circleMarker([myLocation.lat, myLocation.lng], {
        radius: 9,
        color: "#ffffff",
        weight: 3,
        fillColor: "#2563eb",
        fillOpacity: 1,
      }).bindTooltip("내 위치", { permanent: true, direction: "top", offset: [0, -10], className: "station-label" }).addTo(layer);
      if (myLocation.heading !== null && myLocation.heading !== undefined) {
        L.marker([myLocation.lat, myLocation.lng], {
          icon: L.divIcon({
            className: "route-arrow-wrap",
            html: `<span class="route-arrow my-heading" style="transform: rotate(${myLocation.heading}deg)">▲</span>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          }),
          interactive: false,
        }).addTo(layer);
      }
    }

    if (simMarker?.lat && simMarker?.lng) {
      const mode = String(simMarker.mode || "WALK").toUpperCase();
      const icon = mode === "BUS" ? "🚌" : mode === "TAXI" ? "🚕" : mode === "WALK" ? "🚶" : (mode === "KTX" || mode === "TRAIN" || mode === "EXPRESSBUS") ? "🚄" : "🚇";
      const label = simMarker.label || (mode === "BUS" ? "버스 이동중" : mode === "TAXI" ? "택시 이동중" : mode === "WALK" ? "도보 이동중" : "열차 이동중");
      L.circleMarker([simMarker.lat, simMarker.lng], {
        radius: 11,
        color: "#ffffff",
        weight: 3,
        fillColor: "#0f766e",
        fillOpacity: 1,
      }).bindTooltip(`${icon} ${label}`, { permanent: true, direction: "top", offset: [0, -12], className: "station-label" }).addTo(layer);
      L.marker([simMarker.lat, simMarker.lng], {
        icon: L.divIcon({ className: "weather-pin-wrap", html: `<span class="weather-pin" style="font-size:16px">${icon}</span>`, iconSize: [28,28], iconAnchor: [14,28] }),
        interactive: false,
      }).addTo(layer);
    }

    (trains || []).forEach((t) => {
      const s = t.lat && t.lng ? { lat: t.lat, lng: t.lng } : byName[t.station];
      if (!s) return;
      L.circleMarker([s.lat, s.lng], {
        radius: 7,
        color: "#ffffff",
        weight: 2,
        fillColor: "#dc2626",
        fillOpacity: 1,
      })
        .bindTooltip(`${t.mode === "BUS" ? "버스" : t.line || ""} ${t.train_no || t.vehicle_no || t.route || ""} · ${t.station || ""}`, { direction: "top", offset: [0, -8] })
        .addTo(layer);
    });
  }, [data, mode, stations, byName, routeStations, trains, selected, onSelect, showAllLabels, zoom, busStops, taxiStands, visibleLines, myLocation, routeGeometry, routeMode, weatherPoints, congestionPoints, congestionSegments, showStations, rtCongestionByLine, simMarker, adminDongGeojson]);

  return (
    <div>
      <div ref={mountRef} className={compact ? "leaflet-map compact" : "leaflet-map"} />
      <p className="note">지도 위에 노선과 역을 겹쳐 표시합니다. 지도 © OpenStreetMap contributors · 역 {stations.length}개 표시 중</p>
    </div>
  );
}
