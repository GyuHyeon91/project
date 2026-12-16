"""서울 지하철 노선·역 그래프 데이터 다운로드.

원본 참조: 서울 열린데이터광장 서울교통공사 노선별 지하철역 정보(OA-15442).
이 스크립트는 그 데이터를 가공한 공개 미러 JSON을 내려받아
04_데이터셋/raw/seoul_metro_lines.json 에 저장합니다.

사용법:
  python download_seoul_metro_data.py [출력경로]

주의: 미러 데이터의 기준 시점은 파일에 명시되지 않았을 수 있습니다.
실서비스 정확도가 중요하면 공공데이터포털 원본으로 교체하세요.
"""
from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

SOURCE_URL = (
    "https://raw.githubusercontent.com/sudo-happy/data-archive/"
    "main/metro/line/data-metro-line-1.0.0.json"
)
REFERENCE_URL = "https://data.seoul.go.kr/dataList/OA-15442/S/1/datasetView.do"


def main() -> int:
    default = Path(__file__).resolve().parents[1] / "raw" / "seoul_metro_lines.json"
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else default
    target.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(SOURCE_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        raw = resp.read()
    data = json.loads(raw.decode("utf-8"))
    target.write_bytes(raw)

    lines = data.get("DATA") or []
    stations = set()
    edges = 0
    for line in lines:
        for node in line.get("node") or []:
            edges += 1
            for st in node.get("station") or []:
                stations.add(st.get("name"))
    print(f"source={SOURCE_URL}")
    print(f"reference={REFERENCE_URL}")
    print(f"saved={target} bytes={len(raw)}")
    print(f"line_groups={len(lines)} stations={len(stations)} edges={edges}")
    for line in lines:
        print(f"- {line.get('line')} nodes={len(line.get('node') or [])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
