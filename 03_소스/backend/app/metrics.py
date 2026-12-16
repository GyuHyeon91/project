"""대안 경로 비교 지표 계산.

모든 지표는 외부 API 결과(코드 that 계산)로만 만들고,
정보가 없으면 추정하지 않고 None으로 둡니다.
"""
from __future__ import annotations

from datetime import datetime, timedelta


def congestion_label_from_rate(rate: float | None) -> str | None:
    """혼잡률(평균 혼잡도) -> 표시 등급.

    기준값은 STPE6 평가로 조정하는 PoC 기준의 임시안입니다.
    """
    if rate is None:
        return None
    if rate < 50:
        return "여유"
    if rate < 80:
        return "보통"
    if rate < 110:
        return "혼잡"
    return "매우 혼잡"


def traffic_label_from_speed(current_kmh: float | None, free_flow_kmh: float | None = 60.0) -> str | None:
    """도로 평균 속도로 교통체증 등급 추정.

    국토교통부 교통소통정보처럼 구간 평균속도가 있을 때만 사용합니다.
    속도가 없으면 추정하지 않고 None을 반환합니다.
    """
    if current_kmh is None or not free_flow_kmh:
        return None
    ratio = current_kmh / free_flow_kmh
    if ratio >= 0.8:
        return "원활"
    if ratio >= 0.5:
        return "정체"
    return "심한 정체"


def traffic_coverage(link_ids: list[str], speed_by_link: dict[str, float]) -> dict:
    """경로 구간 링크 중 속도 정보로 매칭되는 비율을 계산합니다."""
    if not link_ids:
        return {"coverage": 0.0, "matched": 0, "total": 0, "avg_speed_kmh": None}
    speeds = [speed_by_link[x] for x in link_ids if x in speed_by_link]
    return {
        "coverage": round(len(speeds) / len(link_ids), 3) if link_ids else 0.0,
        "matched": len(speeds),
        "total": len(link_ids),
        "avg_speed_kmh": round(sum(speeds) / len(speeds), 1) if speeds else None,
    }


def compute_metrics(
    candidates: list[dict],
    now: datetime,
    deadline: datetime | None,
    disrupted_stations: set[str] | None = None,
) -> list[dict]:
    """후보에 도착 여유·지각 위험을 붙이고 정렬합니다.

    정렬 기준: 차질 구간 포함 여부 -> 지각 여부 -> 총 소요 시간.
    """
    disrupted = disrupted_stations or set()
    enriched: list[dict] = []
    for cand in candidates:
        item = dict(cand)
        total = item.get("total_time_min") or 0
        expected = item.get("expected_arrival_dt")
        if expected is None:
            expected = now + timedelta(minutes=float(total))
        item["expected_arrival_dt"] = expected
        item["expected_arrival"] = expected.strftime("%H:%M")
        if deadline is not None:
            buffer_min = int((deadline - expected).total_seconds() // 60)
        else:
            buffer_min = None
        item["deadline_buffer_min"] = buffer_min
        item["late_risk"] = bool(buffer_min is not None and buffer_min < 0)
        stations = item.get("stations") or []
        item["includes_disrupted"] = any(s in disrupted for s in stations)
        if "congestion_label" not in item:
            item["congestion_label"] = congestion_label_from_rate(item.get("congestion_rate"))
        enriched.append(item)

    def sort_key(item: dict):
        return (
            1 if item["includes_disrupted"] else 0,
            1 if item["late_risk"] else 0,
            item.get("score_min") or item.get("total_time_min") or 0,
            -(item["deadline_buffer_min"] or 0),
        )

    enriched.sort(key=sort_key)
    for i, item in enumerate(enriched, start=1):
        item["id"] = item.get("id") or f"route-{i}"
    return enriched


def public_candidate(item: dict) -> dict:
    """내부 datetime 객체를 제거한 API 응답용 후보 dict."""
    out = {k: v for k, v in item.items() if not k.endswith("_dt")}
    return out
