# 넥스트패스 (NextPath) - AI Product Builder FINAL PROJECT

새로운 경로를 탐색하여 희망의 길로 안내하다.

## 프로젝트 개요
- 서비스명: **넥스트패스 (NextPath)**
- 한 줄 소개: 지하철·버스 차질, 날씨, 혼잡도 등 변수를 반영해 대안 경로를 비교/추천하는 AI 기반 경로 안내 서비스
- 핵심 문제: 돌발 상황(사고/고장/통제/운행중단) 발생 시 사용자가 빠르게 우회 경로를 판단하기 어렵다.
- 해결 방식: 실데이터 기반 경로 탐색 + 실시간/준실시간 정보(알림/혼잡도/날씨) + 장애 변수 입력(역/노선/이동수단) 반영 재추천

## 현재 구현된 주요 기능
- 경로 추천/비교 (자체 지하철 그래프 기반)
- 목적지 변경 시 재추천
- 장애 변수 반영 우회 추천
 - `disrupted_stations` (차질 역)
 - `disrupted_lines` (통제/중단 노선)
 - `disrupted_modes` (중단 이동수단, 예: `BUS`)
- 실시간 운행 알림 조회/표시 및 경로 영향 알림 기반 자동 재추천(클라이언트)
- 혼잡도/날씨/지도 레이어 표시(연동 가능한 데이터 기준)
- 추천 경로 안내 팝업(요약/주의사항/출처)
- PWA 기본 구성(manifest, 서비스워커, 아이콘)
- Docker/Render/Railway 배포 설정 파일

## 폴더 구조
```text
ai-product-builder-final-project/
├─ 01_프레젠테이션_발표자료/
├─ 02_작업과정_세션/
├─ 03_소스/
│ ├─ frontend/         # React + Vite
│ ├─ backend/          # FastAPI
│ ├─ ai-services/        # (예비)
│ └─ mcp-server/        # (예비)
├─ 04_데이터셋/
│ ├─ raw/
│ ├─ processed/
│ ├─ evaluation/
│ └─ sample-data-scripts/
├─ 05_문서/
├─ 06_배포_및_시연영상/
├─ Dockerfile
├─ render.yaml
├─ railway.json
├─ Procfile
├─ DEPLOY.md
├─ README.md
└─ .env.example
```

## 실행 방법 (로컬)

### 1) 사전 준비
- Python 3.10+
- Node.js 18+
- 프로젝트 루트에 `.env` 생성 (`.env.example` 참고)

### 2) 권장 실행 (백엔드가 프론트 빌드 서빙)
```powershell
cd 03_소스/frontend
npm install
npm run build

cd ../backend
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
- 접속: `http://127.0.0.1:8000/`

### 3) 개발 모드 (프론트/백엔드 분리)
```powershell
# 터미널 1
cd 03_소스/backend
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# 터미널 2
cd 03_소스/frontend
npm run dev
```
- 접속: `http://127.0.0.1:5173/`

### 4) 모바일/같은 네트워크 테스트
```powershell
# 백엔드 (LAN)
cd 03_소스/backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
# 또는 run_lan.bat

# 프론트 개발 서버 (LAN)
cd 03_소스/frontend
npm run dev:host
```
- 폰 접속: `http://<PC_IP>:8000/` (권장, 같은 오리진) 또는 `http://<PC_IP>:5173/`

## 배포
- 배포 방법은 `DEPLOY.md` 참고
- 포함된 배포 설정: `Dockerfile`, `render.yaml`, `railway.json`, `Procfile`

## API/데이터 주의사항 (실데이터 정책)
- API 키는 `.env`에만 설정하고 Git에 커밋하지 않습니다.
- 실시간 지하철 도착/위치(서울 열린데이터) `ERROR-338`은 **실시간 전용 키 권한/승인 문제**입니다(코드 수정으로 해결 불가).
- 일부 데이터(실내 안내 상세, 행정동 경계, 버스 실시간 중단 자동감지 등)는 원본 데이터/승인된 API 키/엔드포인트가 필요합니다.
- 데이터가 없거나 권한이 없으면 앱에서 오류/상태 메시지로 표시하며, 가상 데이터를 실제 데이터처럼 표시하지 않습니다.

## 테스트
```powershell
cd 03_소스/backend
python -m pytest tests -q
```

## 최근 반영 사항 (요약)
- 추천 경로 안내 팝업 추가
- 장애 변수 입력 확장: 차질 역 + 통제/중단 노선 + 중단 이동수단(BUS 등)
- 그래프 경로 탐색의 장애 우회/필터링 강화
- PWA(모바일 웹 설치형) 기본 구성
- Docker/Render/Railway 배포 파일 추가
