# -*- coding: utf-8 -*-
"""择校决策模型：轻量神经网络打分 + 冲/稳/保分层 + 理由。

- 权重 models/decision_model.json 由 tools/train_decision.py 生成：
  先用开源小模型（Qwen2.5-0.5B-Instruct）LoRA 微调做「考生-院校适配度」教师，
  再把教师打分蒸馏到本模块可纯标准库推理的紧凑 MLP。
- 输入候选来自 data/schools.json（981 条有真实参考分的院校专业）。
- 只输出排序、分层与匹配理由，不编造院校分数线或录取概率。
"""
import json
import math
from pathlib import Path

from . import data as data_mod

ROOT = Path(__file__).resolve().parent.parent
MODEL_FILE = ROOT / "models" / "decision_model.json"
_MODEL_CACHE = None

LEVEL_RANK = {"985": 4, "211": 3, "双一流": 2, "双非": 1}
CODE_NAMES = {
    "085400": "电子信息", "085401": "新一代电子信息技术", "085402": "通信工程",
    "085403": "集成电路工程", "085404": "计算机技术", "085405": "软件工程",
    "085406": "控制工程", "085407": "仪器仪表工程", "085408": "光电信息工程",
    "085409": "生物医学工程", "085410": "人工智能", "085411": "大数据技术与工程",
    "085412": "网络与信息安全",
}


def _num(value, default=None):
    if isinstance(value, bool) or value is None:
        return default
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def load_model():
    global _MODEL_CACHE
    if _MODEL_CACHE is None:
        _MODEL_CACHE = json.loads(MODEL_FILE.read_text(encoding="utf-8"))
    return _MODEL_CACHE


def _city_match(row, cities):
    if not cities:
        return 0.0
    place = f"{row.get('province') or ''}{row.get('city') or ''}"
    return 1.0 if any(c in place for c in cities) else 0.0


def _level_match(row, levels):
    if not levels:
        return 0.0
    lv = str(row.get("level") or "")
    return 1.0 if lv in levels else 0.0


def _code_match(row, codes):
    if not codes:
        return 0.0
    return 1.0 if str(row.get("code") or "") in codes else 0.0


def _keyword_match(row, keywords):
    if not keywords:
        return 0.0
    blob = " ".join(str(row.get(k) or "") for k in ("school", "college", "direction", "dirName", "code"))
    return 1.0 if any(k in blob for k in keywords) else 0.0


def _math_match(row, math_pref):
    if not math_pref:
        return 0.0
    m = str(row.get("math") or "")
    if not m or m == "未知":
        return 0.0
    return 1.0 if m == math_pref else -1.0


def features(row, prefs, interval):
    """候选特征向量（与训练脚本严格一致），有序列表。"""
    p = prefs or {}
    cities = p.get("cities") or []
    levels = p.get("levels") or []
    codes = p.get("codes") or []
    keywords = p.get("keywords") or []
    risk = p.get("risk") or "均衡"
    goal = p.get("goal") or ""
    mode = p.get("study_mode") or ""
    degree = p.get("degree_type") or ""
    math_pref = p.get("math") or ""
    score26 = _num(row.get("score26"), 0.0)
    p50 = _num((interval or {}).get("p50"), 0.0)
    p10 = _num((interval or {}).get("p10"), 0.0)
    p90 = _num((interval or {}).get("p90"), 0.0)
    has_interval = 1.0 if p50 > 0 else 0.0
    margin = (p50 - score26) / 100.0 if has_interval else 0.0
    margin_p10 = (p10 - score26) / 100.0 if has_interval else 0.0
    margin_p90 = (p90 - score26) / 100.0 if has_interval else 0.0
    risk_sign = {"保守": 1.0, "均衡": 0.0, "进取": -1.0}.get(risk, 0.0)
    level_rank = LEVEL_RANK.get(str(row.get("level") or ""), 0.0) / 4.0
    plan = _num(row.get("plan26"), 0.0) / 100.0
    source = str(row.get("source") or "")
    source_ok = 1.0 if source in ("官网", "院系官网", "官网复试方案") else 0.0
    return [
        _city_match(row, cities),
        _level_match(row, levels),
        _code_match(row, codes),
        _keyword_match(row, keywords),
        _math_match(row, math_pref),
        1.0 if mode and mode in str(row.get("note") or "") else 0.0,
        1.0 if degree and degree in str(row.get("note") or "") else 0.0,
        1.0 if goal == "brand" else 0.0,
        1.0 if goal == "safe" else 0.0,
        has_interval,
        margin,
        margin_p10,
        margin_p90,
        risk_sign * margin if has_interval else 0.0,
        score26 / 500.0,
        level_rank,
        min(plan, 2.0) / 2.0,
        source_ok,
    ]


def _forward(weights, x):
    """两层 tanh MLP：x -> h1 -> h2 -> score。"""
    def layer(inp, w, b, act):
        out = []
        for j, row_w in enumerate(w):
            s = b[j] + sum(a * b_ for a, b_ in zip(inp, row_w))
            out.append(act(s))
        return out

    h1 = layer(x, weights["w1"], weights["b1"], math.tanh)
    h2 = layer(h1, weights["w2"], weights["b2"], math.tanh)
    out = sum(a * b_ for a, b_ in zip(h2, weights["w3"])) + weights["b3"]
    return out


def is_threshold_line(row):
    """判断 2026 参考分是否为「复试基本要求 / 国家线」口径（非实际录取分）。"""
    s = _num(row.get("score26"))
    note = str(row.get("note") or "")
    return (s is not None and int(s) == 264) or any(
        k in note for k in ("国家线", "校线", "复试基本要求", "复试考核基本要求")
    )


def filter_candidates(rows, prefs, min_keep=6):
    """硬约束过滤 + 逐级放宽：用户明确填的城市/层次/方向/数学优先严格执行。

    返回 (候选列表, 放宽说明, 严格匹配条数)。
    """
    p = prefs or {}
    levels = list(p.get("levels") or [])
    codes = list(p.get("codes") or [])
    keywords = list(p.get("keywords") or [])
    cities = list(p.get("cities") or [])
    math_pref = p.get("math") or ""

    def match(row, use_cities, use_levels, use_codes, use_math, use_kw):
        if use_cities and cities and not _city_match(row, cities):
            return False
        if use_levels and levels and not _level_match(row, levels):
            return False
        if use_codes and codes and not _code_match(row, codes):
            return False
        if use_kw and keywords and not _keyword_match(row, keywords):
            return False
        if use_math and math_pref:
            m = str(row.get("math") or "")
            if m and m != "未知" and m != math_pref:
                return False
        return True

    stages = [
        (True, True, True, True, True, ""),
        (False, True, True, True, True, "城市"),
        (False, False, True, True, True, "城市、层次"),
        (False, False, True, False, False, "城市、层次、数学科目"),
        (False, False, False, False, False, "城市、层次、方向、数学科目"),
    ]
    strict = [r for r in rows if match(r, True, True, True, True, True)]
    for idx, (use_cities, use_levels, use_codes, use_math, use_kw, relaxed) in enumerate(stages):
        subset = [r for r in rows if match(r, use_cities, use_levels, use_codes, use_math, use_kw)]
        if len(subset) >= min_keep or idx == len(stages) - 1:
            return subset, relaxed, len(strict)
    return rows, stages[-1][5], len(strict)


def _tier(row, interval):
    score26 = _num(row.get("score26"))
    p50 = _num((interval or {}).get("p50"))
    if score26 is None or not p50:
        return "参考", "缺少个人预估分，仅按偏好匹配排序"
    if is_threshold_line(row):
        return "参考", f"{int(score26)} 分为复试基本要求/国家线口径，不用于冲稳保分档"
    margin = p50 - score26
    if margin < -3:
        return "冲刺", f"预估分 {int(p50)} 低于该校参考分 {int(score26)} 约 {int(score26 - p50)} 分"
    if margin <= 15:
        return "稳妥", f"预估分 {int(p50)} 与该校参考分 {int(score26)} 接近（差 {margin:+.0f} 分）"
    return "保底", f"预估分 {int(p50)} 高于该校参考分 {int(score26)} 约 {int(margin)} 分"


def _reasons(row, prefs, interval):
    p = prefs or {}
    out = []
    cities = p.get("cities") or []
    if cities and _city_match(row, cities):
        out.append(f"地区匹配（{row.get('city') or row.get('province')}）")
    levels = p.get("levels") or []
    if levels and _level_match(row, levels):
        out.append(f"层次匹配（{row.get('level')}）")
    codes = p.get("codes") or []
    if codes and _code_match(row, codes):
        out.append(f"方向匹配（{CODE_NAMES.get(str(row.get('code')), row.get('code'))}）")
    if p.get("keywords") and _keyword_match(row, p.get("keywords")):
        out.append("专业关键词匹配")
    if p.get("math") and _math_match(row, p.get("math")) > 0:
        out.append(f"数学科目匹配（{row.get('math')}）")
    tier, tier_reason = _tier(row, interval)
    out.append(tier_reason)
    if not out:
        out.append(f"2026 参考分 {int(row['score26'])}，{row.get('level') or ''} · {row.get('province') or ''}")
    return out


def _public_card(row):
    return {
        "school": row.get("school"),
        "college": row.get("college"),
        "code": row.get("code"),
        "code_name": CODE_NAMES.get(str(row.get("code")), ""),
        "direction": row.get("direction") or row.get("dirName"),
        "level": row.get("level"),
        "province": row.get("province"),
        "city": row.get("city"),
        "score26": row.get("score26"),
        "score25": row.get("score25"),
        "plan26": row.get("plan26"),
        "math": row.get("math"),
        "exams": row.get("exams"),
        "major_exam": row.get("major_exam"),
        "mathNote": row.get("mathNote"),
        "tier": row.get("tier"),
        "source": row.get("source"),
        "url": row.get("url"),
    }


def build_decision(prefs, interval, top_n=12, filters=None):
    """对全部有参考分的候选打分、排序，返回冲/稳/保分层与推荐理由。"""
    model = load_model()
    prefs = prefs or {}
    filters = filters or {}
    all_rows = data_mod.candidates_with_score()
    rows = all_rows
    if filters.get("cities"):
        rows = [r for r in rows if _city_match(r, filters["cities"])]
    if filters.get("levels"):
        rows = [r for r in rows if _level_match(r, filters["levels"])]
    if filters.get("codes"):
        rows = [r for r in rows if _code_match(r, filters["codes"])]
    rows, relaxed, strict_count = filter_candidates(rows, prefs)
    scored = []
    for row in rows:
        x = features(row, prefs, interval)
        fit = _forward(model, x)
        if is_threshold_line(row):
            fit -= 0.15  # 复试基本要求口径降权，避免把「国家线」当录取参考分推到前面
        tier, tier_reason = _tier(row, interval)
        scored.append({
            "fit": round(fit, 2),
            "tier": tier,
            "card": _public_card(row),
            "reasons": _reasons(row, prefs, interval),
        })
    scored.sort(key=lambda d: (-d["fit"], -(d["card"]["score26"] or 0)))
    # 每个分层各取前若干，保证冲/稳/保三档都有推荐，而不是被单一档占满
    per_tier = max(3, top_n // 3)
    buckets = {"冲刺": [], "稳妥": [], "保底": [], "参考": []}
    used = set()
    for tier in ("冲刺", "稳妥", "保底", "参考"):
        picked = 0
        for item in scored:
            if item["tier"] == tier:
                key = (item["card"]["school"], item["card"]["code"], item["card"]["score26"])
                if key in used:
                    continue
                buckets[tier].append(item["card"])
                used.add(key)
                picked += 1
                if picked >= per_tier:
                    break
    top = scored[:top_n]
    return {
        "model": model.get("name", "decision-mlp-v1"),
        "engine": "constrained_trained_mlp",
        "total_candidates": len(all_rows),
        "strict_count": strict_count,
        "relaxed": relaxed,
        "ranked": top,
        "buckets": buckets,
        "preferences": prefs,
        "score_interval": interval,
        "note": model.get("note", ""),
    }


def status():
    model = load_model()
    return {"available": True, "name": model.get("name"), "metrics": model.get("metrics", {}), "note": model.get("note", "")}
