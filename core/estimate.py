# -*- coding: utf-8 -*-
"""估分模型：分位数回归 p10/p50/p90，纯标准库推理。

训练权重由 tools/train_estimate.py 用「公开国家线 + 981 条真实院校参考分分布
+ 院校梯队」校准生成，导出为 models/estimate_model.json。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL_FILE = ROOT / "models" / "estimate_model.json"
_MODEL_CACHE = None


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


def features(profile):
    """从画像提取数值特征，与训练脚本严格一致。"""
    p = profile if isinstance(profile, dict) else {}
    gpa = _num(p.get("gpa"), 0.0)
    gpa_scale = _num(p.get("gpa_scale"), 4.0) or 4.0
    gpa_norm = (gpa / gpa_scale * 4.0) if gpa > 0 else 3.0
    cet4 = _num(p.get("cet4"), 0.0)
    cet6 = _num(p.get("cet6"), 0.0)
    math_score = _num(p.get("math_score"), 0.0)
    linear_score = _num(p.get("linear_score"), 0.0)
    major_score = _num(p.get("major_score"), 0.0)
    daily_hours = _num(p.get("daily_hours"), 0.0)
    days_left = _num(p.get("days_left"), 180.0)
    mock = _num(p.get("mock_score"), 0.0)
    progress = sum(_num(p.get(k), 0.0) for k in ("progress_math", "progress_english", "progress_politics", "progress_major")) / 400.0
    return {
        "gpa_norm": gpa_norm,
        "cet4": cet4 / 710.0 if cet4 > 0 else 0.0,
        "cet6": cet6 / 710.0 if cet6 > 0 else 0.0,
        "math_score": math_score / 100.0 if math_score > 0 else 0.0,
        "linear_score": linear_score / 100.0 if linear_score > 0 else 0.0,
        "major_score": major_score / 100.0 if major_score > 0 else 0.0,
        "daily_hours": daily_hours / 10.0,
        "days_left": days_left / 365.0,
        "progress": progress,
        "mock": mock / 500.0 if mock > 0 else 0.0,
        "has_mock": 1.0 if mock > 0 else 0.0,
    }


def _dot(weights, x):
    return sum(weights.get(k, 0.0) * v for k, v in x.items()) + weights.get("__bias__", 0.0)


def predict(profile):
    model = load_model()
    x = features(profile)
    center = _dot(model["p50"], x)
    p10 = _dot(model["p10"], x)
    p90 = _dot(model["p90"], x)
    if p10 > center:
        p10 = center
    if p90 < center:
        p90 = center
    # 用户明确填写自估/模考分时，以其为主锚点（模型仅做小幅校准），
    # 避免把「370 分」的明确输入硬拉回均值导致冲稳保分层失真。
    mock = _num((profile if isinstance(profile, dict) else {}).get("mock_score"), 0.0)
    anchored = False
    if mock and 180 <= mock <= 500:
        center = 0.85 * mock + 0.15 * center
        half = max(14.0, (p90 - p10) / 2.0)
        p10 = center - half
        p90 = center + half
        anchored = True
    lo = model.get("bounds", [240, 460])[0]
    hi = model.get("bounds", [240, 460])[1]
    clamp = lambda v: round(max(lo, min(hi, v)))
    return {
        "p10": clamp(p10),
        "p50": clamp(center),
        "p90": clamp(p90),
        "anchored_on_mock": anchored,
        "model": model.get("name", "quantile-linear-v1"),
        "note": model.get("note", ""),
    }


def status():
    model = load_model()
    return {"available": True, "name": model.get("name"), "metrics": model.get("metrics", {}), "note": model.get("note", "")}
