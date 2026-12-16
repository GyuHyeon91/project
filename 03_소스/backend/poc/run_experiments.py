"""STEP4 PoC 실험 러너.

사용법 (03_소스/backend 폴더에서 실행):
    python -m poc.run_experiments exp1a --sx 126.9027 --sy 37.5349 --ex 126.9145 --ey 37.5499
    python -m poc.run_experiments exp1b --start 가온 --end 카온
    python -m poc.run_experiments exp1b --csv <시각표CSV> --start 강남 --end 홍대입구
    python -m poc.run_experiments exp1c --sx ... --sy ... --ex ... --ey ...
    python -m poc.run_experiments exp2 --station 강남
    python -m poc.run_experiments exp3 --line 2
    python -m poc.run_experiments exp3b
    python -m poc.run_experiments exp4

키가 없으면 실험을 지어내지 않고 BLOCKED 사유를 출력합니다 (종료 코드 2).
"""
from __future__ import annotations

import argparse
import json
import sys
import time

sys.path.insert(0, ".")
from app import config  # noqa: E402
from app.clients import ClientError, CongestionClient, ODsayClient, SeoulArrivalClient, TMAPClient, TrafficInfoClient  # noqa: E402
from app.explainer import LLMExplainer, validate_explanation  # noqa: E402
from app.graph import SubwayGraph  # noqa: E402
from app.metrics import traffic_coverage, traffic_label_from_speed  # noqa: E402
from app.sample_graph import build_sample_graph  # noqa: E402


def record(exp: str, status: str, detail: dict) -> int:
    print(json.dumps({"exp": exp, "status": status, **detail}, ensure_ascii=False, indent=2))
    return 0 if status == "OK" else 2


def exp1a(args) -> int:
    client = ODsayClient()
    if not client.enabled:
        return record("EXP-1A", "BLOCKED", {"reason": ".env의 ODSAY_API_KEY가 비어 있습니다."})
    started = time.time()
    try:
        routes = client.get_routes(args.sx, args.sy, args.ex, args.ey)
    except ClientError as exc:
        return record("EXP-1A", "FAILED", {"error": str(exc)})
    return record("EXP-1A", "OK", {
        "routes_found": len(routes),
        "elapsed_sec": round(time.time() - started, 3),
        "routes": routes,
    })


def exp1b(args) -> int:
    if args.csv:
        graph = SubwayGraph.from_timetable_csv(args.csv)
        source = "timetable_csv"
    else:
        from pathlib import Path

        json_path = Path(config.project_root()) / "04_데이터셋" / "raw" / "seoul_metro_lines.json"
        if not json_path.is_file():
            return record("EXP-1B", "BLOCKED", {"reason": "실제 지하철 데이터 파일이 없습니다. 샘플 데이터는 출력하지 않습니다."})
        graph = SubwayGraph.from_line_json(str(json_path))
        source = "seoul_metro_json"
    routes = graph.find_routes(args.start, args.end, k=3)
    return record("EXP-1B", "OK" if routes else "FAILED", {
        "graph_source": source,
        "stations_in_graph": len(graph.station_names),
        "routes_found": len(routes),
        "routes": [
            {"total_time_min": r["total_time_min"], "transfers": r["transfers"], "stations": r["stations"]}
            for r in routes
        ],
    })


def exp1c(args) -> int:
    client = TMAPClient()
    if not client.enabled:
        return record("EXP-1C", "BLOCKED", {"reason": ".env의 TMAP_APP_KEY가 비어 있습니다."})
    started = time.time()
    try:
        routes = client.get_routes(args.sx, args.sy, args.ex, args.ey, count=3)
    except ClientError as exc:
        return record("EXP-1C", "FAILED", {"error": str(exc)})
    return record("EXP-1C", "OK", {
        "routes_found": len(routes),
        "elapsed_sec": round(time.time() - started, 3),
        "cost_per_1000_calls_krw": 880,
        "routes": routes,
    })


def exp2(args) -> int:
    client = SeoulArrivalClient()
    if not client.enabled:
        return record("EXP-2", "BLOCKED", {"reason": ".env의 SEOUL_SUBWAY_API_KEY가 비어 있습니다."})
    try:
        arrivals = client.get_arrivals(args.station)
    except ClientError as exc:
        return record("EXP-2", "FAILED", {"error": str(exc)})
    return record("EXP-2", "OK", {"station": args.station, "arrivals": arrivals[:5]})


def exp3(args) -> int:
    client = CongestionClient()
    if not client.enabled:
        return record("EXP-3", "BLOCKED", {"reason": ".env의 DATA_GO_KR_SERVICE_KEY가 비어 있습니다."})
    try:
        info = client.get_congestion(str(args.line))
    except ClientError as exc:
        return record("EXP-3", "FAILED", {"error": str(exc)})
    return record("EXP-3", "OK", info)


def exp3b(args) -> int:
    client = TrafficInfoClient()
    if not client.enabled:
        return record("EXP-3B", "BLOCKED", {
            "reason": "TRAFFIC_INFO_BASE_URL이 설정되지 않았습니다. LINK 제공처 엔드포인트를 확인해야 합니다.",
        })
    try:
        speeds = client.get_speeds()
    except ClientError as exc:
        return record("EXP-3B", "FAILED", {"error": str(exc)})
    demo_links = [f"link-{i}" for i in range(1, 6)]
    return record("EXP-3B", "OK", {
        "speed_links_received": len(speeds),
        "sample_coverage": traffic_coverage(demo_links, speeds),
        "sample_label": traffic_label_from_speed(next(iter(speeds.values()), None)),
    })


def exp4(args) -> int:
    candidates = [
        {
            "id": "route-1", "total_time_min": 35, "transfers": 1, "walk_min": 6,
            "expected_arrival": "16:42", "deadline_buffer_min": 18,
            "stations": ["가온", "나래", "다온"], "lines": ["샘플1호선"],
            "congestion_label": None, "includes_disrupted": False,
        },
        {
            "id": "route-2", "total_time_min": 48, "transfers": 2, "walk_min": 10,
            "expected_arrival": "16:55", "deadline_buffer_min": 5,
            "stations": ["가온", "사온", "다온", "카온"], "lines": ["샘플2호선"],
            "congestion_label": "혼잡", "includes_disrupted": False,
        },
    ]
    explainer = LLMExplainer()
    template_ok, template_reason = validate_explanation(
        {**explainer.explain(candidates)}, candidates
    )
    bad_output = {
        "recommended_id": "route-1",
        "reasons": ["999분 안에 가짜역에 도착합니다."],
        "caveats": [],
        "summary": "가짜역 경유",
    }
    bad_ok, bad_reason = validate_explanation(bad_output, candidates)
    result = explainer.explain(candidates)
    return record("EXP-4", "OK" if template_ok and not bad_ok else "FAILED", {
        "llm_enabled": explainer.enabled,
        "template_validation": {"ok": template_ok, "reason": template_reason},
        "fabricated_output_blocked": not bad_ok,
        "fabricated_reason": bad_reason,
        "recommendation_method": result.get("method"),
        "recommendation": result,
    })


def main() -> int:
    parser = argparse.ArgumentParser(description="STEP4 PoC 실험 러너")
    sub = parser.add_subparsers(dest="exp", required=True)

    p = sub.add_parser("exp1a")
    p.add_argument("--sx", type=float, required=True)
    p.add_argument("--sy", type=float, required=True)
    p.add_argument("--ex", type=float, required=True)
    p.add_argument("--ey", type=float, required=True)
    p.set_defaults(fn=exp1a)

    p = sub.add_parser("exp1b")
    p.add_argument("--csv", default="")
    p.add_argument("--start", required=True)
    p.add_argument("--end", required=True)
    p.set_defaults(fn=exp1b)

    p = sub.add_parser("exp1c")
    p.add_argument("--sx", type=float, required=True)
    p.add_argument("--sy", type=float, required=True)
    p.add_argument("--ex", type=float, required=True)
    p.add_argument("--ey", type=float, required=True)
    p.set_defaults(fn=exp1c)

    p = sub.add_parser("exp2")
    p.add_argument("--station", required=True)
    p.set_defaults(fn=exp2)

    p = sub.add_parser("exp3")
    p.add_argument("--line", type=int, default=2)
    p.set_defaults(fn=exp3)

    p = sub.add_parser("exp3b")
    p.set_defaults(fn=exp3b)

    p = sub.add_parser("exp4")
    p.set_defaults(fn=exp4)

    args = parser.parse_args()
    config.load_env()
    return args.fn(args)


if __name__ == "__main__":
    raise SystemExit(main())
