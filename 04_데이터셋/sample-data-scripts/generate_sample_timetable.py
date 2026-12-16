"""샘플 시각표 CSV 생성 스크립트 (합성 데이터, 재현 가능).

실제 서울 도시철도 시각표가 아닙니다. 그래프 빌더와 테스트를 검증하기 위한
작은 합성 네트워크(샘플1호선/샘플2호선, 환승역 다온)를 만듭니다.

실행:
  python generate_sample_timetable.py [출력경로]
기본 출력: 04_데이터셋/raw/sample_timetable.csv
"""
from __future__ import annotations

import csv
import sys
from pathlib import Path

SAMPLE_LINES = {
    "샘플1호선": ["가온", "나래", "다온", "라온", "마온", "바온"],
    "샘플2호선": ["사온", "아온", "다온", "자온", "차온", "카온"],
}
DEFAULT_EDGE_MIN = 3


def fmt(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}:00"


def generate(output: Path) -> int:
    rows = []
    next_id = 1
    for line, stations in SAMPLE_LINES.items():
        for direction, ordered in (("UP", stations), ("DOWN", list(reversed(stations)))):
            for train_idx in range(3):
                base = 8 * 60 + train_idx * 20
                code = f"{line}-{direction}-{train_idx + 1}"
                for i, station in enumerate(ordered):
                    t = base + i * DEFAULT_EDGE_MIN
                    rows.append({
                        "고유번호": next_id,
                        "호선": line,
                        "역사코드": f"{line}-{station}",
                        "역사명": station,
                        "주중주말": "DAY",
                        "방향": direction,
                        "급행여부": 0,
                        "열차코드": code,
                        "열차도착시간": fmt(t),
                        "열차출발시간": fmt(t),
                        "출발역": ordered[0],
                        "도착역": ordered[-1],
                    })
                    next_id += 1
    output.parent.mkdir(parents=True, exist_ok=True)
    with open(output, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    return len(rows)


if __name__ == "__main__":
    default = Path(__file__).resolve().parents[1] / "raw" / "sample_timetable.csv"
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else default
    count = generate(target)
    print(f"wrote {count} rows -> {target}")
