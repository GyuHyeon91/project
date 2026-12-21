# 배포 가이드 (NextPath)

## 현재 배포 정보
- 서비스 URL: `http://34.198.57.109:8000/`
- 서버: AWS EC2 (Ubuntu, Docker)
- 컨테이너 이름: `nextpath`
- 포트: `8000`

> 참고: EC2 퍼블릭 IP가 변경되면 URL도 함께 변경됩니다. (Elastic IP 사용 권장)

## 1) 수동 배포 (EC2 Ubuntu 터미널)
EC2에 SSH 또는 EC2 Instance Connect로 접속한 뒤 실행합니다.

```bash
cd ~/project
git pull origin main
docker build -t nextpath .
docker stop nextpath || true
docker rm nextpath || true
docker run -d --name nextpath -p 8000:8000 --env-file .env --restart unless-stopped nextpath
docker logs nextpath --tail 50
```

확인:
```bash
docker ps
curl http://127.0.0.1:8000/api/health
```

## 2) GitHub Actions 자동 배포
워크플로: `.github/workflows/deploy-ec2.yml`

`main` 브랜치 push 시 EC2에 SSH 접속해 자동 배포합니다.

필요한 GitHub Secrets:
- `EC2_HOST` : EC2 퍼블릭 IP 또는 도메인 (예: `34.198.57.109`)
- `EC2_USER` : 보통 `ubuntu`
- `EC2_SSH_KEY` : PEM 개인키 내용
- `EC2_PORT` : 보통 `22` (선택)

## 3) 무료 HTTPS 배포 (선택)
DuckDNS(무료 도메인) + Caddy(무료 HTTPS) 구성 파일:
- `Caddyfile`
- `docker-compose.https.yml`

실행 예시(EC2):
```bash
cd ~/project
git pull origin main
docker compose -f docker-compose.https.yml up -d --build
docker compose -f docker-compose.https.yml ps
```

사전 조건:
- DuckDNS 도메인 발급 및 EC2 IP 연결
- 보안 그룹 인바운드 `80`, `443` 허용
- `Caddyfile`의 도메인을 실제 DuckDNS 도메인으로 변경

## 4) 점검 체크리스트
- [ ] `http://<서버IP>:8000/` 접속 확인
- [ ] `/api/health` 응답 확인
- [ ] 경로 추천/실시간 조회/안전안내문자/노선도 화면 확인
- [ ] `FREE_ONLY_MODE` 및 API 키 상태 확인
- [ ] IP 변경 시 `프로젝트 서비스 URL.txt`, GitHub Secrets(`EC2_HOST`) 갱신
