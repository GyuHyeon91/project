import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/**
 * 실제 지도(OpenStreetMap 타일) 위에 지하철 노선/역을 겹쳐 표시합니다.
 * - 노선: 노선별 폴리라인
 * - 역: 원형 마커, 환승역은 크게, 역이름은 상시 표기(환승역/추천 경로/선택역)
 * - 추천 경로: 주황색 굵은 폴리라인
 * - 실시간 열차: 붉은 원형 마커 (키가 있을 때만 데이터가 옴)
 */
export default function SubwayLeafletMap({ data, routeStations = [], selected = "", onSelect, mode = "center", trains = [] }) {
  const mountRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);

  const stations = useMemo(() => {
    const all = data?.stations || [];
    if (mode !== "center") return all;
    return all.filter((s) => s.lat >= 37.42 && s.lat <= 37.68 && s.lng >= 126.8 && s.lng <= 127.3);
  }, [data, mode]);

  const byName = useMemo(() => {
    const map = {};
    (data?.stations || []).forEach((s) => (map[s.name] = s));
    return map;
  }, [data]);

  useEffect(() => {
    if (!mountRef.current || mapRef.current) return;
    const map = L.map(mountRef.current).setView([37.5665, 126.978], 12);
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
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const visible = new Set(stations.map((s) => s.name));
    const routeSet = new Set(routeStations || []);

    (data?.lines || []).forEach((line) => {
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

    stations.forEach((s) => {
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
      if (isTransfer || isRoute || isSelected) {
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

    (trains || []).forEach((t) => {
      const s = byName[t.station];
      if (!s) return;
      L.circleMarker([s.lat, s.lng], {
        radius: 7,
        color: "#ffffff",
        weight: 2,
        fillColor: "#dc2626",
        fillOpacity: 1,
      })
        .bindTooltip(`${t.line || ""} ${t.train_no || ""} · ${t.station}`, { direction: "top", offset: [0, -8] })
        .addTo(layer);
    });
  }, [data, mode, stations, byName, routeStations, trains, selected, onSelect]);

  return (
    <div>
      <div ref={mountRef} className="leaflet-map" />
      <p className="note">지도 위에 노선과 역을 겹쳐 표시합니다. 지도 © OpenStreetMap contributors · 역 {stations.length}개 표시 중</p>
    </div>
  );
}
