# 넥스트패스(NextPath) — AI Product Builder FINAL PROJECT

새로운 경로를 탐색하여 희망의 길로 안내하다.

자유주제 AI 서비스 개발 프로젝트

## 개요

- 서비스명: **넥스트패스(NextPath)**
- 다양한 변수로 교통 문제를, 여러 우회 대응방안을 자동 구성하여 시간·환승·혼잡 기준으로 비교합니다.
- 학원·학교에 가는 학생이 지하철·버스 차질, 날씨, 혼잡도 등 변수에 따라 다른 경로를 실시간으로 안내받는 서비스입니다.

## 진행 단계 (STEP)

| 단계 | 내용 | 산출물 위치 |
| --- | --- | --- |
| STEP 1. Discovery — 문제 발견 | 문제 3개 이상 발굴, 예상 사용자 정의, 기존 해결 방법 조사, 인터뷰/사례 수집, 최종 주제 선정 | `05_문서/STEP1_Discovery_문제정의서` |
| STEP 2. Define — 서비스 정의 | PRD 작성 (서비스명, 타깃 사용자, Pain Point, 해결 방법, AI의 역할, 핵심 가치, 차별점, 성공 기준) | `05_문서/STEP2_Define_PRD` |
| STEP 3. Design — 설계 | 사용자 시나리오, 화면 구성/와이어프레임, 시스템 아키텍처, 데이터 흐름, 기술 스택 선정 이유 | `05_문서/STEP3_Design_설계서` |
| STEP 4. PoC — 핵심 기술 검증 | 가장 어렵고 불확실한 핵심 AI 기술부터 독립 실험으로 검증 | `05_문서/STEP4_PoC_기술검증` |
| STEP 5. Build — MVP 개발 | Must / Should / Could / Won't Have 범위로 핵심 기능부터 구현 | `03_소스` |
| STEP 6. Evaluate — 검증 및 개선 | AI 테스트 20개 이상, 정상/비정상/예외 입력, 외부 API 오류 테스트, 개선 전후 비교 | `05_문서/STEP6_Evaluate_평가보고서`, `04_데이터셋/evaluation` |
| STEP 7. Deploy — 배포 | 다른 사람이 접근·실행할 수 있는 배포 URL 또는 데모 환경 | `05_문서/STEP7_Deploy_배포`, `06_배포_및_시연영상` |
| STEP 8. Improve — 개선 및 회고 | 사용자 테스트 3명 이상, 피드백 반영, 한계와 향후 방향 정리 | `05_문서/STEP8_Improve_사용자테스트_회고` |

## 폴더 구조

```text
ai-product-builder-final-project/   # PDF 최종 제출 구조
├─ 01_결과보고서_발표자료/        # 제출용 문서 사본 (05_문서 원본을 package_submission.py로 복사)
├─ 02_작업일지_노션/              # AI 활용 기록 (AI Usage Log)
├─ 03_소스/
│  ├─ frontend/                  # React + Vite 프론트엔드
│  ├─ backend/                   # FastAPI 백엔드 (tests/ 포함)
│  ├─ ai-services/               # (예약 공간)
│  └─ mcp-server/                # (예약 공간)
├─ 04_데이터셋/
│  ├─ raw/                       # 실제 원본 데이터 (노선 JSON, 역간 소요시간 CSV)
│  ├─ processed/                 # 전처리 완료 데이터
│  ├─ evaluation/                # 평가 데이터셋
│  ├─ 데이터셋_목록.md            # 데이터 출처·규모 목록
│  ├─ 학습데이터.zip              # 제출용 학습 데이터 압축파일
│  └─ sample-data-scripts/       # 재현 가능한 데이터 수집/생성 스크립트
├─ 05_문서/                       # STEP별 기획 문서 (작업용 원본)
├─ 06_배포_및_시연영상/           # 배포 가이드, 시뮬레이션 영상(GIF)
├─ GitHub 저장소 주소.txt
├─ 시연영상_유튜브 링크.txt
├─ 작업일지_노션 링크.txt
├─ 프로젝트 서비스 URL.txt
├─ AGENTS.md                     # 작업 규칙 (하네스)
├─ PROGRESS.md                   # 진행 상황 · 결정 사항 · 다음 할 일
├─ .env.example                  # 환경변수 예시 (실제 키는 .env에만 보관)
└─ .gitignore
```

## 최종 제출물 체크리스트

- [ ] 서비스 배포 결과물 — `프로젝트 서비스 URL.txt`
- [ ] GitHub Repository — `GitHub 저장소 주소.txt`, 전체 소스코드 및 개발 이력
- [x] README.md (서비스 소개, 설치 및 실행 방법)
- [x] PRD (문제 정의 및 서비스 요구사항)
- [x] 시스템 아키텍처 (시스템 구성 및 데이터 흐름)
- [x] 기술 선정 문서 (선택한 기술과 선정 이유)
- [x] AI 기술 실험 보고서 (모델 및 핵심 기능 검증 결과)
- [x] 테스트 및 평가 보고서 (성능 측정, 실패 사례, 개선 결과)
- [ ] 사용자 테스트 결과 (사용자 피드백과 개선 내역)
- [x] AI 활용 기록 (AI와 빌더의 역할 및 의사결정 기록)
- [ ] 프로젝트 발표 자료 (PPTX/PDF, 기획·개발·기술·성과 중심)
- [ ] 취업용 포트폴리오 (PPTX/PDF, 개인 기여도, 성장 경험 및 향후 계획)
- [ ] 시연 영상 (유튜브 링크 또는 영상 파일, User Journey 시연)
- [x] 학습 데이터 (04_데이터셋/학습데이터.zip)

## 실행 방법

### 사전 준비

1. 프로젝트 루트에서 `.env.example`을 복사해 `.env`를 만들고, 발급받은 키를 넣습니다. (키가 없어도 자체 그래프 데모는 동작합니다)
2. Python 3.10 이상, Node.js 18 이상이 필요합니다.

### 백엔드 + 화면 한 번에 실행 (권장)

```powershell
cd 03_소스/frontend
npm install
npm run build
cd ../backend
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

브라우저에서 http://127.0.0.1:8000/ 을 열면 됩니다.

### 개발 모드 (프론트/백엔드 분리)

```powershell
# 터미널 1
cd 03_소스/backend
python -m uvicorn app.main:app --reload --port 8000

# 터미널 2
cd 03_소스/frontend
npm run dev
```

브라우저에서 http://127.0.0.1:5173/ 을 열면 됩니다.

### 테스트

```powershell
cd 03_소스/backend
python -m pytest tests -q
```

### PoC 실험

```powershell
cd 03_소스/backend
python -m poc.run_experiments exp1b --start 가온 --end 카온
python -m poc.run_experiments exp4
```

실API 실험(EXP-1A/1C/2/3)은 `.env`에 해당 키가 있을 때만 동작합니다. 자세한 내용은 `05_문서/STEP4_PoC_기술검증/PoC_실험결과.md`를 참고하세요.

## 주의 사항

- API Key와 비밀번호는 코드에 직접 쓰지 않고 `.env`로 분리합니다. `.env`는 Git에 올리지 않습니다.
- 실제로 실행·검증하지 않은 결과를 성공했다고 기록하지 않습니다.
- 샘플/더미 데이터는 재현 가능한 스크립트로 생성합니다.
