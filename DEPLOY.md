# 배포 가이드 (NextPath)

## 1) Docker (권장)
이 저장소는 `Dockerfile`에서 프론트 빌드(`03_소스/frontend`) + 백엔드(FastAPI) + 데이터셋(`04_데이터셋`)을 함께 묶습니다.

### 로컬/서버 Docker 실행
```bash
docker build -t nextpath .
docker run --rm -p 8000:8000 --env-file .env nextpath
```
- 접속: `http://localhost:8000`
- 헬스체크: `http://localhost:8000/api/health`

## 2) Render
- `render.yaml` 포함 (Blueprint)
- Render에서 저장소 연결 후 Blueprint 배포
- 환경변수(대시보드에서 입력): `ODSAY_API_KEY`, `SEOUL_SUBWAY_API_KEY`, `DATA_GO_KR_SERVICE_KEY`, `KAKAO_REST_API_KEY`, `TMAP_APP_KEY`, `LLM_API_KEY`, `LLM_MODEL`

## 3) Railway
- `railway.json` + `Dockerfile` 포함 (Dockerfile 빌더 사용)
- Railway에서 저장소 연결 후 배포
- 환경변수에 `.env` 값 설정
- `PORT`는 플랫폼이 주입하는 값을 사용

## 4) 수동 배포(단일 서버)
```bash
cd 03_소스/frontend
npm ci
npm run build

cd ../backend
pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## 주의사항
- `.env`(API 키)는 커밋하지 않습니다.
- PWA/모바일 위치(GPS)는 HTTPS 환경에서 정상 동작합니다.
- 실시간 지하철 도착/위치 기능은 서울 실시간 전용 키 권한이 필요합니다(ERROR-338 발생 시 키 권한 확인).
