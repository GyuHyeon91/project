"""PDF 최종 제출 구조에 맞춰 제출본 패키지를 만듭니다.

실행: python -m poc.package_submission (03_소스/backend 폴더에서)
- 05_문서/의 STEP별 원본 문서 -> 01_결과보고서_발표자료/ 제출본 복사
- 실제 데이터(raw의 실데이터 파일) -> 04_데이터셋/데이터셋_목록.md + 학습데이터.zip
- 합성 샘플 파일(sample_timetable.csv)은 raw에서 제외하고 테스트 픽스처로 이동합니다.
"""
from __future__ import annotations

import csv
import json
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
REPORT_DIR = ROOT / "01_결과보고서_발표자료"
DATA_DIR = ROOT / "04_데이터셋"
RAW_DIR = DATA_DIR / "raw"

DOC_MAP = [
    ("05_문서/STEP1_Discovery_문제정의서/문제정의서_초안.md", "01_문제정의서.md"),
    ("05_문서/STEP1_Discovery_문제정의서/최종주제선정_및_STEP1보완기록.md", "02_최종주제선정_및_보완기록.md"),
    ("05_문서/STEP1_Discovery_문제정의서/기존서비스_조사.md", "03_기존서비스_조사.md"),
    ("05_문서/STEP1_Discovery_문제정의서/데이터확보가능성_조사.md", "04_데이터확보가능성_조사.md"),
    ("05_문서/STEP2_Define_PRD/PRD_확정.md", "05_PRD.md"),
    ("05_문서/STEP3_Design_설계서/기술선정_문서.md", "06_기술선정문서.md"),
    ("05_문서/STEP3_Design_설계서/시스템아키텍처_및_데이터흐름.md", "07_시스템아키텍처.md"),
    ("05_문서/STEP3_Design_설계서/화면구성안.md", "08_화면구성안.md"),
    ("05_문서/STEP4_PoC_기술검증/PoC_실험설계.md", "09_PoC실험설계.md"),
    ("05_문서/STEP4_PoC_기술검증/PoC_실험결과.md", "10_AI기술실험보고서.md"),
    ("05_문서/STEP6_Evaluate_평가보고서/기능점검보고서.md", "11_테스트및평가보고서.md"),
    ("README.md", "00_README_서비스소개_실행방법.md"),
]


def copy_docs() -> list[str]:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    copied = []
    for src_rel, dst_name in DOC_MAP:
        src = ROOT / src_rel
        if src.is_file():
            shutil.copy2(src, REPORT_DIR / dst_name)
            copied.append(dst_name)
    return copied


def dataset_inventory() -> str:
    lines = ["# 데이터셋 목록", "", "실제 서비스에 사용하는 데이터만 포함합니다. 합성 샘플은 포함하지 않습니다.", ""]
    metro_path = RAW_DIR / "seoul_metro_lines.json"
    if metro_path.is_file():
        data = json.loads(metro_path.read_text(encoding="utf-8"))
        groups = data.get("DATA") or []
        stations = set()
        edges = 0
        for group in groups:
            for node in group.get("node") or []:
                edges += 1
                for st in node.get("station") or []:
                    if st.get("name"):
                        stations.add(st["name"])
        lines += [
            "## seoul_metro_lines.json",
            "- 출처: 공개 미러(원본 참조 서울 열린데이터 OA-15442 서울교통공사 노선별 지하철역 정보)",
            f"- 규모: 노선군 {len(groups)}개, 역 {len(stations)}개, 구간 {edges}개",
            "- 용도: 자체 지하철 그래프 탐색, 지도 표시",
            "",
        ]
    times_path = RAW_DIR / "seoul_station_times.csv"
    if times_path.is_file():
        with open(times_path, newline="", encoding="cp949") as f:
            rows = sum(1 for _ in csv.reader(f)) - 1
        lines += [
            "## seoul_station_times.csv",
            "- 출처: 서울 열린데이터 OA-12034 서울교통공사 역간거리 및 소요시간 (이용허락범위 제한 없음)",
            f"- 규모: {rows}행 (1~8호선 역 구간 거리·평균 소요시간)",
            "- 용도: 구간 이동시간 실측 보정",
            "",
        ]
    lines += [
        "## 아직 적용되지 않은 실데이터 (파일을 넣으면 활성화됩니다)",
        "- seoul_timetable.csv: 공공데이터포털 15098251 열차운행시각표 (평일/토요일/일요일·공휴일)",
        "- seoul_congestion.csv: 공공데이터포털 15071311 지하철혼잡도정보 (요일·30분 단위 평균 혼잡도)",
        "",
        "합성 샘플 파일(sample_timetable.csv)은 제출 데이터가 아니므로 raw에서 제외하고 테스트 픽스처로 이동했습니다.",
    ]
    return "\n".join(lines) + "\n"


def main() -> int:
    copied = copy_docs()

    # 합성 샘플은 테스트 픽스처로 이동합니다.
    sample = RAW_DIR / "sample_timetable.csv"
    fixture_dir = ROOT / "03_소스" / "backend" / "tests" / "fixtures"
    if sample.is_file():
        fixture_dir.mkdir(parents=True, exist_ok=True)
        shutil.move(str(sample), str(fixture_dir / "sample_timetable.csv"))
        print(f"moved synthetic sample -> {fixture_dir / 'sample_timetable.csv'}")

    inventory = dataset_inventory()
    (DATA_DIR / "데이터셋_목록.md").write_text(inventory, encoding="utf-8")

    zip_path = DATA_DIR / "학습데이터.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for name in ["seoul_metro_lines.json", "seoul_station_times.csv"]:
            src = RAW_DIR / name
            if src.is_file():
                zf.write(src, arcname=name)
        zf.write(DATA_DIR / "데이터셋_목록.md", arcname="데이터셋_목록.md")

    root_tests = ROOT / "tests"
    if root_tests.is_dir() and not any(root_tests.iterdir()):
        root_tests.rmdir()
        print("removed empty root tests dir")

    print(f"copied docs: {len(copied)}")
    for name in copied:
        print(" -", name)
    print(f"zip: {zip_path} ({zip_path.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
