# 프론트엔드 (React + Vite)

## 개발 서버

```powershell
cd 03_소스/frontend
npm install
npm run dev
```

- 개발 서버: http://127.0.0.1:5173
- `/api` 요청은 Vite 프록시로 백엔드(8000)로 전달됩니다. 백엔드를 먼저 실행하세요.

## 빌드

```powershell
npm run build
```

빌드 산출물 `dist/`는 백엔드(FastAPI)가 같은 서버에서 서빙할 수 있습니다.
