"""환경변수 로더.

프로젝트 루트의 .env를 읽어 os.environ에 이미 없는 키만 채웁니다.
python-dotenv 의존성 없이 동작하며, 키 값은 로그/응답에 절대 포함하지 않습니다.
"""
from __future__ import annotations

import os
from pathlib import Path


def project_root() -> Path:
    # app/config.py -> backend -> 03_소스 -> project root
    return Path(__file__).resolve().parents[3]


def load_env() -> None:
    candidates = []
    override = os.environ.get("PROJECT_ENV_PATH")
    if override:
        candidates.append(Path(override))
    candidates.append(project_root() / ".env")
    candidates.append(Path.cwd() / ".env")
    for path in candidates:
        if not path.is_file():
            continue
        for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            name, value = line.split("=", 1)
            name = name.strip()
            value = value.strip().strip('"').strip("'")
            # 파일에 값이 있으면 우선합니다. 서버를 켜둔 채 .env를 고쳐도
            # 새 키가 바로 반영되게 하기 위한 것입니다 (빈 값은 기존 값을 지우지 않음).
            if name and value:
                os.environ[name] = value
            elif name and name not in os.environ:
                os.environ[name] = value
        return


def get(name: str, default: str = "") -> str:
    load_env()
    return os.environ.get(name, default) or default


def has_key(name: str) -> bool:
    return bool(get(name))


def is_free_only() -> bool:
    return get("FREE_ONLY_MODE", "false").strip().lower() in {"1", "true", "yes", "on"}


def key_status() -> dict[str, bool]:
    """키 존재 여부만 반환합니다. 값 자체는 반환하지 않습니다."""
    names = [
        "ODSAY_API_KEY",
        "SEOUL_SUBWAY_API_KEY",
        "DATA_GO_KR_SERVICE_KEY",
        "KAKAO_REST_API_KEY",
        "TMAP_APP_KEY",
        "LLM_API_KEY",
        "LLM_MODEL",
    ]
    return {name: has_key(name) for name in names}
