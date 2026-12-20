import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

function makeLabelSprite(text, small = false, tiny = false) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const font = tiny ? "bold 22px sans-serif" : small ? "bold 24px sans-serif" : "bold 26px sans-serif";
  ctx.font = font;
  const textW = Math.ceil(ctx.measureText(text).width);
  const padX = 18;
  const boxW = Math.min(244, Math.max(56, textW + padX * 2));
  const boxX = (256 - boxW) / 2;
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.beginPath();
  ctx.roundRect(boxX, 16, boxW, 32, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(37,99,235,0.30)";
  ctx.stroke();
  ctx.fillStyle = "#12315e";
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 33);
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(material);
  const w = Math.max(1.8, Math.min(tiny ? 4.6 : small ? 5.4 : 6.4, (boxW / 256) * (tiny ? 7.2 : small ? 8.2 : 9.2)));
  const h = tiny ? 1.0 : small ? 1.2 : 1.45;
  sprite.scale.set(w, h, 1);
  return sprite;
}

export default function MetroMap3D({ data, routeStations = [], selected = "", onSelect, mode = "center", trains = [], showAllLabels = false, busStops = [], taxiStands = [], variant = "full", visibleLines = null, myLocation = null, focusLocation = null, autoRotate = true, congestionPoints = [], congestionSegments = [] }) {
  const mountRef = useRef(null);
  const initRef = useRef(null);
  const routeCurveRef = useRef(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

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

  const projection = useMemo(() => {
    if (!stations.length) return null;
    const lngs = stations.map((s) => s.lng);
    const lats = stations.map((s) => s.lat);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const cLng = (minLng + maxLng) / 2;
    const cLat = (minLat + maxLat) / 2;
    const scaleX = 120 / Math.max(maxLng - minLng, 0.001);
    const scaleY = 78 / Math.max(maxLat - minLat, 0.001);
    return (name) => {
      const s = byName[name];
      if (!s) return null;
      return new THREE.Vector3((s.lng - cLng) * scaleX, 0, -(s.lat - cLat) * scaleY);
    };
  }, [stations, byName]);

  const projectionByCoords = (lat, lng) => {
    if (!stations.length) return null;
    const lngs = stations.map((s) => s.lng);
    const lats = stations.map((s) => s.lat);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const cLng = (minLng + maxLng) / 2;
    const cLat = (minLat + maxLat) / 2;
    const scaleX = 120 / Math.max(maxLng - minLng, 0.001);
    const scaleY = 78 / Math.max(maxLat - minLat, 0.001);
    return new THREE.Vector3((lng - cLng) * scaleX, 0, -(lat - cLat) * scaleY);
  };

  // 기본 씬 구축 (노선/역/라벨)
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !projection) return;
    const width = mount.clientWidth || 900;
    const height = mount.clientHeight || 560;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe8f4ff);
    scene.fog = new THREE.Fog(0xe8f4ff, 190, 340);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(0, variant === "hero" ? 62 : 95, variant === "hero" ? 82 : 115);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.autoRotate = variant === "hero" && autoRotate;
    controls.autoRotateSpeed = 0.65;
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.minDistance = 25;
    controls.maxDistance = 320;
    controls.target.set(0, 0, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const dir = new THREE.DirectionalLight(0xffffff, 1.6);
    dir.position.set(60, 110, 40);
    scene.add(dir);
    const point = new THREE.PointLight(0x60a5fa, 1800, 400);
    point.position.set(0, 60, 0);
    scene.add(point);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(150, 48),
      new THREE.MeshStandardMaterial({ color: 0xdcebff, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.4;
    scene.add(ground);
    const grid = new THREE.GridHelper(280, 56, 0x7fb2e5, 0xb9d7f2);
    grid.position.y = -0.2;
    grid.material.transparent = true;
    grid.material.opacity = 0.45;
    scene.add(grid);

    const visible = new Set(stations.map((s) => s.name));
    const materialByColor = new Map();
    const matFor = (color) => {
      const key = color || "#64748b";
      if (!materialByColor.has(key)) {
        materialByColor.set(key, new THREE.MeshStandardMaterial({ color: new THREE.Color(key), roughness: 0.45, metalness: 0.1 }));
      }
      return materialByColor.get(key);
    };

    const unitCylinder = new THREE.CylinderGeometry(0.17, 0.17, 1, 6);
    const up = new THREE.Vector3(0, 1, 0);
    (data?.lines || []).forEach((line) => {
      if (visibleLines?.length && !visibleLines.includes(line.name)) return;
      (line.edges || []).forEach(([a, b]) => {
        if (!visible.has(a) || !visible.has(b)) return;
        const pa = projection(a);
        const pb = projection(b);
        if (!pa || !pb) return;
        const mid = pa.clone().add(pb).multiplyScalar(0.5);
        const dirVec = pb.clone().sub(pa);
        const len = dirVec.length();
        if (len < 0.01) return;
        const mesh = new THREE.Mesh(unitCylinder, matFor(line.color));
        mesh.position.copy(mid);
        mesh.position.y = 0.35;
        mesh.scale.set(1, len, 1);
        mesh.quaternion.setFromUnitVectors(up, dirVec.normalize());
        scene.add(mesh);
      });
    });

    const regular = stations.filter((s) => (s.lines || []).length <= 1);
    const transfers = stations.filter((s) => (s.lines || []).length > 1);
    const dummy = new THREE.Object3D();
    const makeInstanced = (list, radius, color) => {
      const geo = new THREE.SphereGeometry(radius, 12, 10);
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, emissive: color, emissiveIntensity: 0.25 });
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(list.length, 1));
      list.forEach((s, i) => {
        const p = projection(s.name);
        dummy.position.set(p.x, 0.6, p.z);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.count = list.length;
      mesh.userData.names = list.map((s) => s.name);
      scene.add(mesh);
      return mesh;
    };
    const regularMesh = makeInstanced(regular, 0.45, 0xe2e8f0);
    const transferMesh = makeInstanced(transfers, 0.75, 0xf8fafc);

    const labelCell = new Set();
    const routeSet = new Set(routeStations || []);
    const allMode = mode === "all";
    const cellSize = allMode ? 12 : 5;
    stations.forEach((s) => {
      const isTransfer = (s.lines || []).length > 1;
      const isRoute = routeSet.has(s.name);
      const isSelected = s.name === selected;
      if (!showAllLabels && !isTransfer && !isRoute && !isSelected) return;
      const p = projection(s.name);
      if (!p) return;
      // 전체 모드 전체역 표시 시 겹침 완화
      if (showAllLabels && allMode && !isTransfer && !isRoute && !isSelected) {
        const key = `${Math.round(p.x / cellSize)}_${Math.round(p.z / cellSize)}`;
        if (labelCell.has(key)) return;
        labelCell.add(key);
      }
      const label = makeLabelSprite(s.name, !isTransfer && !isSelected, showAllLabels && allMode && !isTransfer && !isRoute && !isSelected);
      label.position.set(p.x, isTransfer ? 4.2 : 2.8, p.z);
      scene.add(label);
    });

    const selectedMarker = new THREE.Mesh(
      new THREE.TorusGeometry(1.5, 0.22, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    selectedMarker.rotation.x = Math.PI / 2;
    selectedMarker.position.y = 0.9;
    selectedMarker.visible = false;
    scene.add(selectedMarker);

    const routeGroup = new THREE.Group();
    scene.add(routeGroup);
    const trainGroup = new THREE.Group();
    scene.add(trainGroup);
    const stopsGroup = new THREE.Group();
    scene.add(stopsGroup);
    const myLocGroup = new THREE.Group();
    scene.add(myLocGroup);
    const congGroup = new THREE.Group();
    scene.add(congGroup);

    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.4 })
    );
    marker.visible = false;
    scene.add(marker);

    initRef.current = {
      scene, camera, renderer, controls,
      regularMesh, transferMesh, routeGroup, trainGroup, stopsGroup, myLocGroup, congGroup, marker, selectedMarker,
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = null;
    const onPointerDown = (e) => { downPos = [e.clientX, e.clientY]; };
    const onPointerUp = (e) => {
      if (!downPos) return;
      const moved = Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]);
      downPos = null;
      if (moved > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([regularMesh, transferMesh], false);
      if (hits.length && hits[0].instanceId !== undefined) {
        const name = hits[0].object.userData.names[hits[0].instanceId];
        if (name) onSelect(name);
      }
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const clock = new THREE.Clock();
    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      if (routeCurveRef.current && marker.visible) {
        const u = (t * 0.045) % 1;
        const p = routeCurveRef.current.getPointAt(u);
        marker.position.copy(p);
        marker.position.y += 1.6;
      }
      const sel = selectedRef.current;
      if (sel && projection(sel)) {
        const p = projection(sel);
        selectedMarker.visible = true;
        selectedMarker.position.set(p.x, 0.9 + Math.sin(t * 3) * 0.25, p.z);
      } else {
        selectedMarker.visible = false;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObs = new ResizeObserver(() => {
      const w = mount.clientWidth || width;
      const h = mount.clientHeight || height;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(mount);

    return () => {
      cancelAnimationFrame(raf);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      initRef.current = null;
      routeCurveRef.current = null;
    };
  }, [data, mode, projection, stations, onSelect, showAllLabels, variant]);

  // 추천 경로 하이라이트
  useEffect(() => {
    const init = initRef.current;
    if (!init || !projection) return;
    const group = init.routeGroup;
    while (group.children.length) {
      const child = group.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
      group.remove(child);
    }
    routeCurveRef.current = null;
    init.marker.visible = false;
    const points = (routeStations || []).map((name) => projection(name)).filter(Boolean);
    if (points.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, 1.1, p.z)), false, "catmullrom", 0.08);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 220, 0.55, 10, false),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.9, roughness: 0.3 })
    );
    group.add(tube);
    routeCurveRef.current = curve;
    init.marker.visible = true;
  }, [routeStations, projection, data, mode]);

  // 실시간 열차 위치 마커
  useEffect(() => {
    const init = initRef.current;
    if (!init || !projection) return;
    const group = init.trainGroup;
    while (group.children.length) {
      const child = group.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
      group.remove(child);
    }
    const geo = new THREE.BoxGeometry(1.7, 1.1, 1.7);
    const mat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 1.1 });
    (trains || []).forEach((t) => {
      const p = t.lat && t.lng ? projectionByCoords(t.lat, t.lng) : t.station ? projection(t.station) : null;
      if (!p) return;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(p.x, 1.6, p.z);
      mesh.rotation.y = Math.PI / 4;
      mesh.name = `${t.line || ""} ${t.train_no || ""} · ${t.station}`;
      group.add(mesh);
    });
  }, [trains, projection, data, mode]);

  // 버스정류장(파란 상자)/택시승강장(노란 다이아몬드) 마커
  useEffect(() => {
    const init = initRef.current;
    if (!init || !projection) return;
    const group = init.stopsGroup;
    while (group.children.length) {
      const child = group.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
      group.remove(child);
    }
    const busGeo = new THREE.BoxGeometry(1.4, 1.4, 1.4);
    const busMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x1d4ed8, emissiveIntensity: 0.7 });
    (busStops || []).forEach((p) => {
      if (!p.lat || !p.lng) return;
      const pt = projectionByCoords(p.lat, p.lng);
      if (!pt) return;
      const mesh = new THREE.Mesh(busGeo, busMat);
      mesh.position.set(pt.x, 1.2, pt.z);
      mesh.name = p.label || "버스정류장";
      group.add(mesh);
    });
    const taxiGeo = new THREE.OctahedronGeometry(1.1);
    const taxiMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.9 });
    (taxiStands || []).forEach((p) => {
      if (!p.lat || !p.lng) return;
      const pt = projectionByCoords(p.lat, p.lng);
      if (!pt) return;
      const mesh = new THREE.Mesh(taxiGeo, taxiMat);
      mesh.position.set(pt.x, 1.4, pt.z);
      mesh.name = p.label || "택시승강장";
      group.add(mesh);
    });
  }, [busStops, taxiStands, projection, data, mode]);

  useEffect(() => {
    const init = initRef.current;
    if (!init) return;
    const group = init.myLocGroup;
    while (group.children.length) {
      const child = group.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
      group.remove(child);
    }
    if (!myLocation?.lat) return;
    const p = projectionByCoords(myLocation.lat, myLocation.lng);
    if (!p) return;
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.25, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x1d4ed8, emissiveIntensity: 1.6 })
    );
    sphere.position.set(p.x, 1.6, p.z);
    group.add(sphere);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 11, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    beam.position.set(p.x, 6.5, p.z);
    group.add(beam);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.1, 0.22, 10, 40),
      new THREE.MeshBasicMaterial({ color: 0x60a5fa })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(p.x, 0.8, p.z);
    group.add(ring);
  }, [myLocation, data, mode]);

  useEffect(() => {
    const init = initRef.current;
    if (!init || !focusLocation) return;
    const p = projectionByCoords(focusLocation.lat, focusLocation.lng);
    if (!p) return;
    const { camera, controls } = init;
    const offset = camera.position.clone().sub(controls.target);
    if (offset.length() < 0.01) offset.set(0, 70, 60);
    offset.setLength(70);
    controls.target.set(p.x, 0, p.z);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }, [focusLocation, data, mode]);

  useEffect(() => {
    const init = initRef.current;
    if (init) init.controls.autoRotate = variant === "hero" && autoRotate;
  }, [autoRotate, variant]);

  useEffect(() => {
    const init = initRef.current;
    if (!init) return;
    const group = init.congGroup;
    while (group.children.length) {
      const child = group.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
      group.remove(child);
    }
    const up = new THREE.Vector3(0, 1, 0);
    (congestionSegments || []).forEach((seg) => {
      if (!seg.from_lat || !seg.to_lat) return;
      const pa = projectionByCoords(seg.from_lat, seg.from_lng);
      const pb = projectionByCoords(seg.to_lat, seg.to_lng);
      if (!pa || !pb) return;
      const rate = seg.congestion_rate || 0;
      const color = rate >= 150 ? 0xdc2626 : rate >= 110 ? 0xea580c : rate >= 80 ? 0xd97706 : 0x16a34a;
      const dirVec = pb.clone().sub(pa);
      const len = dirVec.length();
      if (len < 0.01) return;
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 1, 8),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, transparent: true, opacity: 0.9 })
      );
      mesh.position.copy(pa.clone().add(pb).multiplyScalar(0.5));
      mesh.position.y = 1.1;
      mesh.scale.set(1, len, 1);
      mesh.quaternion.setFromUnitVectors(up, dirVec.normalize());
      mesh.name = `${seg.line} ${seg.from}↔${seg.to} ${rate}%`;
      group.add(mesh);
    });
    (congestionPoints || []).forEach((p) => {
      if (!p.lat || !p.lng) return;
      const pt = projectionByCoords(p.lat, p.lng);
      if (!pt) return;
      const rate = p.congestion_rate || 0;
      const color = rate >= 150 ? 0xdc2626 : rate >= 110 ? 0xea580c : rate >= 80 ? 0xd97706 : 0x16a34a;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(Math.min(0.8 + rate / 60, 2.2), 12, 10),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, transparent: true, opacity: 0.85 })
      );
      mesh.position.set(pt.x, 1.5, pt.z);
      mesh.name = `${p.station} ${rate}%`;
      group.add(mesh);
    });
  }, [congestionPoints, congestionSegments, data, mode]);

  const zoomBy = (factor) => {
    const init = initRef.current;
    if (!init) return;
    const { camera, controls } = init;
    const offset = camera.position.clone().sub(controls.target);
    offset.multiplyScalar(factor);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  };

  return (
    <div ref={mountRef} className={variant === "hero" ? "map3d-wrap map3d-hero" : "map3d-wrap"}>
      <div className="map-zoom-controls">
        <button type="button" className="map-zoom-btn" onClick={() => zoomBy(0.72)} aria-label="확대">+</button>
        <button type="button" className="map-zoom-btn" onClick={() => zoomBy(1.35)} aria-label="축소">−</button>
      </div>
    </div>
  );
}
