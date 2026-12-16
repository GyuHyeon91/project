# 백엔드 (FastAPI)

## 실행

```powershell
cd 03_소스/backend
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

- API 문서: http://127.0.0.1:8000/docs
- 프론트엔드를 빌드해 두면(`../frontend/dist`) 같은 서버가 화면도 서빙합니다: http://127.0.0.1:8000/

## 테스트

```powershell
cd 03_소스/backend
python -m pytest tests -q
```

## PoC 실험 러너

```powershell
cd 03_소스/backend
python -m poc.run_experiments exp1b --start 가온 --end 카온
python -m poc.run_experiments exp4
python -m poc.run_experiments exp1a --sx 126.9027 --sy 37.5349 --ex 126.9145 --ey 37.5499
```

실API 실험은 프로젝트 루트 `.env`에 키가 들어 있을 때만 동작합니다. 키가 없으면 BLOCKED 사유를 출력합니다.

## 주요 엔드포인트

- `GET /api/health` — 상태와 키 설정 여부(값 아님), 그래프 정보
- `GET /api/stations` — 그래프 역 목록과 샘플 여부
- `POST /api/routes/recommend` — 대안 경로 비교와 추천 설명
- `GET/POST/DELETE /api/favorites` — 즐겨찾기 목적지 (SQLite)

## 자체 지하철 그래프에 실제 데이터 넣기

서버는 다음 순서로 그래프 데이터를 선택합니다.

1. `TIMETABLE_CSV_PATH`에 지정한 실제 시각표 CSV (공공데이터포털 15098251, 로그인 후 다운로드)
2. `04_데이터셋/raw/seoul_metro_lines.json` (기본값, `04_데이터셋/sample-data-scripts/download_seoul_metro_data.py`로 내려받음. 원본 참조: 서울 열린데이터 OA-15442)
3. 샘플 네트워크 (합성 데이터, 위 두 파일이 없을 때만)

실제 시각표 CSV를 쓰려면 `.env`에 `TIMETABLE_CSV_PATH`를 설정하고 서버를 재시작하세요. JSON 그래프의 간선 시간은 좌표 거리 기반 추정값입니다.
