# -*- coding: utf-8 -*-
"""统一数据读取：以 1053 条真实 2026 参考分为唯一主数据。"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SCHOOLS_FILE = DATA_DIR / "schools.json"
FACTS_FILE = DATA_DIR / "public_facts.json"

_SCHOOLS_CACHE = None
_FACTS_CACHE = None


def _num(value):
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return value
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


def load_schools():
    global _SCHOOLS_CACHE
    if _SCHOOLS_CACHE is None:
        rows = json.loads(SCHOOLS_FILE.read_text(encoding="utf-8"))
        clean = []
        for r in rows:
            if not isinstance(r, dict):
                continue
            r = dict(r)
            r["score26"] = _num(r.get("score26"))
            r["score25"] = _num(r.get("score25"))
            r["plan26"] = _num(r.get("plan26"))
            r["tuition"] = _num(r.get("tuition"))
            clean.append(r)
        _SCHOOLS_CACHE = clean
    return _SCHOOLS_CACHE


def load_public_facts():
    """公开统计事实（国家线、院校梯队等），用于估分模型校准与说明。"""
    global _FACTS_CACHE
    if _FACTS_CACHE is None:
        if FACTS_FILE.is_file():
            _FACTS_CACHE = json.loads(FACTS_FILE.read_text(encoding="utf-8"))
        else:
            _FACTS_CACHE = {}
    return _FACTS_CACHE


def candidates_with_score():
    return [r for r in load_schools() if r.get("score26") is not None]


def summary():
    schools = load_schools()
    scored = candidates_with_score()
    scores = [r["score26"] for r in scored]
    return {
        "total_rows": len(schools),
        "scored_rows": len(scored),
        "schools": len({r.get("school") for r in schools}),
        "provinces": len({r.get("province") for r in schools if r.get("province")}),
        "score_min": min(scores) if scores else None,
        "score_max": max(scores) if scores else None,
        "score_avg": round(sum(scores) / len(scores), 1) if scores else None,
    }
