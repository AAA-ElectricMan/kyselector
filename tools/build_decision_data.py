# -*- coding: utf-8 -*-
"""构造决策模型训练/验证数据（从 981 条真实参考分派生）。

每个样本 = (考生画像偏好, 院校专业, 适配度标签 0-1)。
标签基于真实分数差 + 城市/层次/方向/数学科目匹配 + 风险偏好，
是「基于真实数据的弱监督」，用来微调开源小模型并蒸馏出轻量决策模型。

运行：python tools/build_decision_data.py
"""
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from core import data as data_mod  # noqa: E402
from core.decision import features, CODE_NAMES, LEVEL_RANK, is_threshold_line  # noqa: E402

OUT = ROOT / "data" / "decision_pairs.json"
SEED = 20261224
CITIES = ["北京", "上海", "杭州", "南京", "武汉", "西安", "成都", "广州", "深圳", "天津", "苏州", "长沙", "合肥", "重庆", "济南", "青岛"]
LEVELS = ["985", "211", "双一流", "双非"]
CODES = list(CODE_NAMES.keys())
MATHS = ["数一", "数二"]


def _num(v, d=0.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return d


def _make_profile(rng):
    return {
        "cities": rng.sample(CITIES, rng.randint(0, 3)),
        "levels": rng.sample(LEVELS, rng.randint(0, 2)),
        "codes": rng.sample(CODES, rng.randint(0, 2)),
        "keywords": [],
        "risk": rng.choice(["保守", "均衡", "进取"]),
        "goal": rng.choice(["", "employment", "phd", "safe", "brand"]),
        "study_mode": rng.choice(["", "全日制"]),
        "degree_type": rng.choice(["", "专业学位"]),
        "math": rng.choice(["", "数一", "数二"]),
    }


def _make_interval(rng):
    p50 = rng.randint(265, 395)
    spread = rng.randint(12, 28)
    return {"p10": p50 - spread, "p50": p50, "p90": p50 + spread, "provided": True}


def _label(row, prefs, interval):
    """弱监督标签：偏好匹配 + 分数安全边际，归一化到 0-1。"""
    s = 0.0
    f = features(row, prefs, interval)
    s += f[0] * 1.6   # city：用户明确填了城市，权重更高
    s += f[1] * 1.4   # level
    s += f[2] * 1.8   # code
    s += f[3] * 1.0   # keyword
    s += 0.7 if f[4] > 0 else (f[4] * 0.5)  # math
    s += f[5] * 0.4 + f[6] * 0.4
    s += f[7] * LEVEL_RANK.get(str(row.get("level") or ""), 0) / 4.0 * 0.5  # brand goal
    # 分数安全边际：p50 相对 score26 的差（分），保守偏好加分高的
    margin = interval["p50"] - _num(row.get("score26"))
    risk = prefs.get("risk") or "均衡"
    if risk == "保守":
        target = 22.0
    elif risk == "进取":
        target = -8.0
    else:
        target = 8.0
    diff = abs(margin - target)
    s += max(0.0, 1.6 - diff / 28.0)
    if prefs.get("goal") == "safe" and margin < 5:
        s -= 0.8
    # 复试基本要求/国家线口径不等于录取线，降权；官方来源略加权
    if is_threshold_line(row):
        s -= 1.2
    if str(row.get("source") or "") in ("官网", "院系官网", "官网复试方案"):
        s += 0.25
    # 归一化到 0-1
    return round(max(0.0, min(1.0, (s + 1.2) / 8.0)), 4)


def main():
    rng = random.Random(SEED)
    rows = data_mod.candidates_with_score()
    pairs = []
    for _ in range(2600):
        row = rng.choice(rows)
        prefs = _make_profile(rng)
        interval = _make_interval(rng)
        x = features(row, prefs, interval)
        y = _label(row, prefs, interval)
        pairs.append({"x": x, "y": y})
    rng.shuffle(pairs)
    split = int(len(pairs) * 0.85)
    payload = {
        "name": "decision_pairs_v1",
        "seed": SEED,
        "feature_dim": len(pairs[0]["x"]),
        "label_basis": "981 条真实 2026 参考分 + 城市/层次/方向/数学科目偏好 + 分数安全边际弱监督",
        "train": pairs[:split],
        "test": pairs[split:],
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    print("wrote", OUT, "train", split, "test", len(pairs) - split, "dim", payload["feature_dim"])


if __name__ == "__main__":
    main()
