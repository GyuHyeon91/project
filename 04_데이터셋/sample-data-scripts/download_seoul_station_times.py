"""서울교통공사 역간거리 및 소요시간 CSV 다운로드.

원본: 서울 열린데이터광장 OA-12034 (서울교통공사 역간거리)
파일 다운로드 엔드포인트에 seq=9(최신 파일)로 POST합니다.

사용법:
  python download_seoul_station_times.py [출력경로]
기본 출력: 04_데이터셋/raw/seoul_station_times.csv
"""
from __future__ import annotations

import sys
import urllib.parse
import urllib.request
from pathlib import Path

DOWNLOAD_URL = "https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false"
PAGE_URL = "https://data.seoul.go.kr/dataList/OA-12034/S/1/datasetView.do"


def main() -> int:
    default = Path(__file__).resolve().parents[1] / "raw" / "seoul_station_times.csv"
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else default
    target.parent.mkdir(parents=True, exist_ok=True)
    session = urllib.request.build_opener()
    # 페이지 먼저 열어 세션 쿠키를 확보합니다.
    req = urllib.request.Request(PAGE_URL, headers={"User-Agent": "Mozilla/5.0"})
    session.open(req, timeout=20).read()
    form = urllib.parse.urlencode({
        "infId": "OA-12034",
        "infSeq": "1",
        "seqNo": "9",
        "seq": "9",
    }).encode("utf-8")
    req2 = urllib.request.Request(
        DOWNLOAD_URL,
        data=form,
        headers={
            "User-Agent": "Mozilla/5.0",
            "Content-Type": "application/x-www-form-urlencoded",
            "Referer": PAGE_URL,
        },
        method="POST",
    )
    with session.open(req2, timeout=60) as resp:
        raw = resp.read()
        ctype = resp.headers.get_content_type()
    target.write_bytes(raw)
    print(f"saved={target} bytes={len(raw)} content_type={ctype}")
    print(raw[:80])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
