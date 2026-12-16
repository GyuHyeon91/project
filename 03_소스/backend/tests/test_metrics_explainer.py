from datetime import datetime, timedelta

from app.explainer import LLMExplainer, build_template_explanation, validate_explanation
from app.metrics import (
    compute_metrics,
    congestion_label_from_rate,
    traffic_coverage,
    traffic_label_from_speed,
)


def _cand(**kw):
    base = {
        "total_time_min": 35, "transfers": 1, "walk_min": 6,
        "stations": ["가온", "나래"], "lines": ["샘플1호선"], "congestion_rate": None,
    }
    base.update(kw)
    return base


def test_compute_metrics_buffer_and_sorting():
    now = datetime(2026, 12, 16, 16, 0)
    deadline = now + timedelta(minutes=50)
    candidates = [
        _cand(total_time_min=60, stations=["가온"]),          # 지각 위험
        _cand(total_time_min=35, stations=["가온", "나래"]),   # 정상
        _cand(total_time_min=20, stations=["가온", "차단역"]), # 차질 포함
    ]
    result = compute_metrics(candidates, now=now, deadline=deadline, disrupted_stations={"차단역"})
    assert result[0]["total_time_min"] == 35
    assert result[0]["deadline_buffer_min"] == 15
    assert result[-1]["late_risk"] is False  # 차질은 정렬 우선순위에서 마지막이되 지각은 아님
    assert result[-1]["includes_disrupted"] is True


def test_labels_and_traffic_coverage():
    assert congestion_label_from_rate(30) == "여유"
    assert congestion_label_from_rate(150) == "매우 혼잡"
    assert congestion_label_from_rate(None) is None
    assert traffic_label_from_speed(55, 60) == "원활"
    assert traffic_label_from_speed(10, 60) == "심한 정체"
    cov = traffic_coverage(["a", "b", "c"], {"a": 40.0, "b": 20.0})
    assert cov["matched"] == 2
    assert cov["avg_speed_kmh"] == 30.0


def test_template_explanation_and_validation():
    now = datetime(2026, 12, 16, 16, 0)
    enriched = compute_metrics([_cand()], now=now, deadline=now + timedelta(minutes=40))
    template = build_template_explanation(enriched)
    ok, reason = validate_explanation(template, enriched)
    assert ok, reason

    fabricated = {
        "recommended_id": enriched[0]["id"],
        "reasons": ["999분이면 가짜역에 도착합니다."],
        "caveats": [],
        "summary": "가짜역 경유",
    }
    ok2, reason2 = validate_explanation(fabricated, enriched)
    assert not ok2
    assert "999" in reason2 or "가짜역" in reason2


def test_explainer_falls_back_without_key():
    now = datetime(2026, 12, 16, 16, 0)
    enriched = compute_metrics([_cand()], now=now, deadline=now + timedelta(minutes=40))
    explainer = LLMExplainer(api_key="", model="")
    result = explainer.explain(enriched)
    assert result["method"] == "template"
    assert result["recommended_id"] == enriched[0]["id"]
