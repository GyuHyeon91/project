"""LLM 설명 생성과 출력 검사 (EXP-4).

경로·시간 수치는 API/그래프 결과가 정하고, LLM은 비교 설명만 담당합니다.
LLM 출력은 자동 검사를 통과해야만 쓰이고, 실패하면 템플릿 문장으로 대체합니다.
"""
from __future__ import annotations

import json
import re
import urllib.request

from . import config

_GENERIC_STATION_WORDS = {"환승역", "목적지역", "출발역", "도착역", "이동역"}


def build_template_explanation(candidates: list[dict]) -> dict:
    """LLM 없이 만드는 결정적 설명. 항상 근거 데이터만 사용합니다."""
    if not candidates:
        return {
            "recommended_id": None,
            "reasons": ["비교할 대안 경로가 없습니다."],
            "caveats": ["출발지와 목적지를 확인해 다시 시도해 주세요."],
            "summary": "대안 경로를 찾지 못했습니다.",
        }
    best = candidates[0]
    reasons: list[str] = []
    if best.get("deadline_buffer_min") is not None:
        reasons.append(
            f"추천 경로는 예상 도착 {best.get('expected_arrival')}로 마감까지 "
            f"{best.get('deadline_buffer_min')}분 여유가 있습니다."
        )
    else:
        reasons.append(f"추천 경로는 총 {best.get('total_time_min')}분이 걸립니다.")
    if best.get("transfers"):
        reasons.append(f"환승은 {best.get('transfers')}회입니다.")
    else:
        reasons.append("환승이 없습니다.")
    caveats: list[str] = []
    for cand in candidates:
        if cand.get("congestion_label") is None and cand.get("lines"):
            caveats.append("일부 노선은 혼잡도 정보가 없습니다.")
            break
    if any(c.get("includes_disrupted") for c in candidates):
        caveats.append("차질이 발생한 역이 포함된 대안이 있어 후순위로 정렬했습니다.")
    summary = "추천 경로: " + ", ".join(best.get("lines") or ["경로"])
    return {
        "recommended_id": best.get("id"),
        "reasons": reasons,
        "caveats": sorted(set(caveats)),
        "summary": summary,
    }


def _allowed_numbers(candidates: list[dict]) -> set[float]:
    allowed: set[float] = set()

    def collect(value):
        if isinstance(value, bool):
            return
        if isinstance(value, (int, float)):
            allowed.add(float(value))
            # 분 단위 숫자는 시:분 표기의 시/분으로도 등장할 수 있습니다.
            allowed.add(float(int(value) % 60))
            allowed.add(float(int(value) // 60))
        elif isinstance(value, dict):
            for v in value.values():
                collect(v)
        elif isinstance(value, list):
            for v in value:
                collect(v)
        elif isinstance(value, str):
            for token in re.findall(r"\d+(?:\.\d+)?", value):
                try:
                    allowed.add(float(token))
                except ValueError:
                    pass

    for cand in candidates:
        collect(cand)
    allowed.add(float(len(candidates)))
    return allowed


def _allowed_station_bases(candidates: list[dict]) -> set[str]:
    bases: set[str] = set()
    for cand in candidates:
        for station in cand.get("stations") or []:
            bases.add(station)
            bases.add(station[:-1] if station.endswith("역") else station)
    return bases


def validate_explanation(output: dict, candidates: list[dict]) -> tuple[bool, str]:
    """LLM 출력을 입력 데이터와 대조합니다.

    - 추천 ID가 실제 후보 중 하나여야 하고
    - 문장 속 모든 숫자가 후보 데이터에 실제로 존재해야 하며
    - '○○역' 형태의 언급은 후보 역 목록 안에 있어야 합니다.
    """
    if not isinstance(output, dict):
        return False, "출력 형식이 dict가 아닙니다."
    ids = {c.get("id") for c in candidates}
    rec = output.get("recommended_id")
    if candidates and rec not in ids:
        return False, f"추천 ID가 후보에 없습니다: {rec!r}"

    texts: list[str] = []
    for key in ("summary",):
        if isinstance(output.get(key), str):
            texts.append(output[key])
    for key in ("reasons", "caveats"):
        values = output.get(key) or []
        if not isinstance(values, list) or not all(isinstance(v, str) for v in values):
            return False, f"{key}는 문자열 리스트여야 합니다."
        texts.extend(values)

    allowed_numbers = _allowed_numbers(candidates)
    for text in texts:
        for token in re.findall(r"\d+(?:\.\d+)?", text):
            if float(token) not in allowed_numbers:
                return False, f"입력에 없는 수치 '{token}'이 설명에 있습니다."

    allowed_stations = _allowed_station_bases(candidates)
    for text in texts:
        for token in re.findall(r"[가-힣A-Za-z0-9]+역", text):
            base = token[:-1]
            if token in _GENERIC_STATION_WORDS or base in _GENERIC_STATION_WORDS:
                continue
            if token not in allowed_stations and base not in allowed_stations:
                return False, f"입력에 없는 역 '{token}'이 설명에 있습니다."
    return True, "ok"


class LLMExplainer:
    """OpenAI 호환 채팅 API 클라이언트. 키가 없으면 호출하지 않습니다."""

    def __init__(self, api_key: str = "", model: str = "", base_url: str = ""):
        self.api_key = api_key or config.get("LLM_API_KEY")
        self.model = model or config.get("LLM_MODEL")
        self.base_url = (base_url or config.get("LLM_BASE_URL", "https://api.openai.com/v1")).rstrip("/")

    @property
    def enabled(self) -> bool:
        return bool(self.api_key and self.model)

    def explain(self, candidates: list[dict]) -> dict:
        """설명 생성 -> 검사 -> 실패 시 템플릿 대체를 한 번에 처리합니다."""
        template = build_template_explanation(candidates)
        if not self.enabled or not candidates:
            return {**template, "method": "template"}
        try:
            output = self._call_llm(candidates)
        except Exception:
            return {**template, "method": "template_fallback_llm_error"}
        ok, _reason = validate_explanation(output, candidates)
        if not ok:
            return {**template, "method": "template_fallback_invalid_output"}
        return {**output, "method": "llm"}

    def _call_llm(self, candidates: list[dict]) -> dict:
        payload = {
            "model": self.model,
            "temperature": 0,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "너는 대중교통 대안 경로를 비교해 설명하는 도우미다. "
                        "제공된 JSON 후보 데이터에 있는 수치와 역 이름만 사용한다. "
                        "데이터에 없는 시간, 역, 혼잡도를 지어내지 않는다. "
                        "반드시 JSON 객체 하나만 출력한다. 형식: "
                        '{"recommended_id": "...", "reasons": ["..."], "caveats": ["..."], "summary": "..."}'
                    ),
                },
                {
                    "role": "user",
                    "content": json.dumps(
                        {
                            "candidates": [
                                {
                                    k: v
                                    for k, v in c.items()
                                    if not k.endswith("_dt") and k not in ("segments",)
                                }
                                for c in candidates
                            ]
                        },
                        ensure_ascii=False,
                    ),
                },
            ],
        }
        req = urllib.request.Request(
            f"{self.base_url}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        content = data["choices"][0]["message"]["content"].strip()
        content = re.sub(r"^```(?:json)?|```$", "", content, flags=re.MULTILINE).strip()
        return json.loads(content)
