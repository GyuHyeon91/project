"""경로 시뮬레이션 영상(GIF) 생성.

실제 지하철 그래프 데이터(04_데이터셋/raw/seoul_metro_lines.json)로
강남→홍대입구 경로를 계산하고, 차량 마커가 구간을 따라 이동하는
애니메이션 GIF를 만듭니다. ffmpeg가 없어 GIF로 출력합니다.

사용법:
  python -m poc.generate_simulation_video
출력:
  06_배포_및_시연영상/simulation_route.gif
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from PIL import Image, ImageDraw, ImageFont

from app.graph import SubwayGraph, _haversine_km

ROOT = Path(__file__).resolve().parents[3]
DATA_PATH = ROOT / "04_데이터셋" / "raw" / "seoul_metro_lines.json"
OUT_PATH = ROOT / "06_배포_및_시연영상" / "simulation_route.gif"
START, END = "강남", "홍대입구"
W, H = 1280, 720
FPS = 10
DURATION_SEC = 12

def load_font(size: int):
    for candidate in [r"C:\Windows\Fonts\malgunbd.ttf", r"C:\Windows\Fonts\malgun.ttf"]:
        if Path(candidate).is_file():
            try:
                return ImageFont.truetype(candidate, size)
            except Exception:
                pass
    return ImageFont.load_default()


def main() -> int:
    if not DATA_PATH.is_file():
        print("BLOCKED: 실제 지하철 데이터 파일이 없습니다:", DATA_PATH)
        return 2
    graph = SubwayGraph.from_line_json(str(DATA_PATH))
    times_path = ROOT / "04_데이터셋" / "raw" / "seoul_station_times.csv"
    if times_path.is_file():
        applied = graph.apply_station_times_csv(str(times_path))
        print(f"station_times applied edges={applied}")
    routes = graph.find_routes(START, END, k=1)
    if not routes:
        print("BLOCKED: 경로를 찾지 못했습니다.")
        return 2
    route = routes[0]
    stations = route["stations"]
    coords = [graph.coords[name] for name in stations]

    center = [s for s in graph.coords.items() if 37.42 <= s[1][0] <= 37.68 and 126.8 <= s[1][1] <= 127.3]
    lngs = [c[1] for _, c in center]
    lats = [c[0] for _, c in center]
    min_lng, max_lng = min(lngs), max(lngs)
    min_lat, max_lat = min(lats), max(lats)

    def project(lat, lng):
        x = 70 + (lng - min_lng) / max(max_lng - min_lng, 0.001) * (W - 140)
        y = H - 90 - (lat - min_lat) / max(max_lat - min_lat, 0.001) * (H - 190)
        return x, y

    # 노선 간선 픽셀 좌표 미리 계산
    visible = {name for name, _ in center}
    line_edges = []
    for line_name, color in graph.line_colors.items():
        pass
    seen_edges = set()
    for (line, station), neighbors in graph.edges.items():
        if line not in graph.line_colors:
            continue
        for (nline, nstation) in neighbors:
            if nline != line or station not in visible or nstation not in visible:
                continue
            key = (line, tuple(sorted([station, nstation])))
            if key in seen_edges:
                continue
            seen_edges.add(key)
            line_edges.append((project(*graph.coords[station]), project(*graph.coords[nstation]), graph.line_colors.get(line, "#64748b")))

    route_points = [project(lat, lng) for lat, lng in coords]
    # 누적 거리(진행률 계산용)
    cum = [0.0]
    for (lat1, lng1), (lat2, lng2) in zip(coords, coords[1:]):
        cum.append(cum[-1] + _haversine_km(lat1, lng1, lat2, lng2))
    total_dist = cum[-1] or 1.0

    font_title = load_font(30)
    font_body = load_font(20)
    font_small = load_font(16)

    segments = route.get("segments") or []
    total_time = route.get("total_time_min") or 0

    def current_segment(elapsed_min):
        acc = 0.0
        for seg in segments:
            seg_time = seg.get("time_min") or (total_time / max(len(segments), 1))
            if elapsed_min < acc + seg_time:
                return seg
            acc += seg_time
        return segments[-1] if segments else None

    frames = []
    n_frames = FPS * DURATION_SEC
    for frame_idx in range(n_frames):
        progress = frame_idx / max(n_frames - 1, 1)
        img = Image.new("RGB", (W, H), (5, 9, 20))
        draw = ImageDraw.Draw(img, "RGBA")
        # 배경 그리드
        for gx in range(0, W, 64):
            draw.line([(gx, 0), (gx, H)], fill=(21, 42, 74), width=1)
        for gy in range(0, H, 64):
            draw.line([(0, gy), (W, gy)], fill=(21, 42, 74), width=1)
        # 전체 노선
        for (x1, y1), (x2, y2), color in line_edges:
            draw.line([(x1, y1), (x2, y2)], fill=color, width=2)
        # 지나간 구간
        target = progress * total_dist
        drawn_pts = []
        for i, pt in enumerate(route_points):
            if cum[i] < target:
                drawn_pts.append(pt)
            else:
                prev = route_points[i - 1] if i else pt
                seg_len = cum[i] - cum[i - 1] if i else 0
                frac = ((target - cum[i - 1]) / seg_len) if seg_len else 0
                marker_pt = (prev[0] + (pt[0] - prev[0]) * frac, prev[1] + (pt[1] - prev[1]) * frac)
                drawn_pts.append(marker_pt)
                break
        else:
            marker_pt = route_points[-1]
        if len(drawn_pts) > 1:
            draw.line(drawn_pts, fill=(245, 158, 11), width=7, joint="curve")
        # 역과 라벨
        for name, pt in zip(stations, route_points):
            draw.ellipse([pt[0] - 6, pt[1] - 6, pt[0] + 6, pt[1] + 6], fill=(255, 255, 255), outline=(15, 23, 42), width=2)
            draw.text((pt[0] + 9, pt[1] - 9), name, font=font_small, fill=(226, 232, 240))
        # 차량 마커
        mx, my = marker_pt
        draw.ellipse([mx - 13, my - 13, mx + 13, my + 13], fill=(245, 158, 11), outline=(255, 255, 255), width=3)
        # HUD
        elapsed = round(progress * total_time)
        seg = current_segment(elapsed)
        draw.rounded_rectangle([18, 16, 560, 108], radius=14, fill=(2, 12, 40, 200), outline=(56, 189, 248), width=2)
        draw.text((36, 26), f"{START} → {END} 시뮬레이션", font=font_title, fill=(255, 255, 255))
        seg_text = f"현재 구간: {seg['line'] if seg else ''} {seg['from'] if seg else ''} → {seg['to'] if seg else ''}"
        draw.text((36, 66), seg_text, font=font_body, fill=(125, 211, 252))
        draw.text((36, 92), f"경과 {elapsed}분 · 남은 {max(total_time - elapsed, 0)}분 · 총 {total_time}분", font=font_small, fill=(186, 230, 253))
        # 하단 진행 바
        draw.rounded_rectangle([70, H - 44, W - 70, H - 26], radius=9, fill=(30, 41, 59))
        draw.rounded_rectangle([70, H - 44, 70 + (W - 140) * progress, H - 26], radius=9, fill=(245, 158, 11))
        frames.append(img)

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(OUT_PATH, save_all=True, append_images=frames[1:], duration=int(1000 / FPS), loop=0)
    print(f"saved {OUT_PATH} frames={len(frames)} route_total_min={total_time} stations={len(stations)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
