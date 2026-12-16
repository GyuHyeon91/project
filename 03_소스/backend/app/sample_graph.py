"""샘플 지하철 네트워크.

실제 시각표 CSV가 아직 없을 때 데모와 테스트에 쓰는 합성 네트워크입니다.
역 이름은 실제 존재하는 역이 아니므로, 실제 서비스에서는 사용하지 않습니다.
실제 데이터는 build_from_timetable_csv에 공공데이터 CSV를 넣어 만듭니다.
"""
from __future__ import annotations

from .graph import SubwayGraph

SAMPLE_SEQUENCES: dict[str, list[str]] = {
    "샘플1호선": ["가온", "나래", "다온", "라온", "마온", "바온"],
    "샘플2호선": ["사온", "아온", "다온", "자온", "차온", "카온"],
}


def build_sample_graph() -> SubwayGraph:
    return SubwayGraph.from_sequences(
        SAMPLE_SEQUENCES,
        edge_minutes=3.0,
        transfer_walk_min=4.0,
        is_sample=True,
    )
