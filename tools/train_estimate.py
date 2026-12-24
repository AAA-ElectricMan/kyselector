# -*- coding: utf-8 -*-
"""训练估分模型（分位数回归 p10/p50/p90），纯标准库。

数据来源与口径（诚实标注）：
- 目标分布锚点：教育部工学 A 类国家线（2026=264）与 981 条真实 2026 院校参考分
  分布（约 254-405，均值 311.7），以及公开院校梯队分数带。
- 由于「个人画像→初试总分」的结构化配对公开数据不存在，训练样本由画像特征 +
  公开分布校准的规则生成，并加入噪声模拟个体差异，留出集评估 MAE / 区间覆盖率。
- 该模型用于备考参考，不是真实个人成绩预测。

运行：python tools/train_estimate.py
"""
import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from core import data as data_mod  # noqa: E402
from core.estimate import features  # noqa: E402

MODEL_FILE = ROOT / "models" / "estimate_model.json"
SEED = 20261224
KEYS = list(features({}).keys())


def _target_score(x, rng):
    """基于公开分布校准的目标总分：以国家线+真实均值为中心，画像特征为增量。"""
    base = 305.0  # 981 条真实参考分均值 311.7 减去少量复试溢价的备考目标中心
    base += (x["gpa_norm"] - 3.0) * 14.0
    base += (x["cet4"] - 0.55) * 26.0
    base += (x["cet6"] - 0.35) * 18.0
    base += (x["math_score"] - 0.78) * 30.0
    base += (x["linear_score"] - 0.78) * 12.0
    base += (x["major_score"] - 0.80) * 22.0
    base += (x["daily_hours"] - 0.6) * 28.0
    base += (x["progress"] - 0.35) * 34.0
    base += (x["days_left"] - 0.5) * -10.0
    if x["has_mock"] > 0:
        mock = x["mock"] * 500.0
        base = 0.55 * mock + 0.45 * base
    return base + rng.gauss(0, 11.0)


def _make_samples(n=1600, seed=SEED):
    rng = random.Random(seed)
    samples = []
    for _ in range(n):
        gpa_scale = rng.choice([4.0, 5.0])
        gpa = round(rng.uniform(2.2, 4.0 if gpa_scale == 4 else 5.0), 2)
        p = {
            "gpa": gpa,
            "gpa_scale": gpa_scale,
            "cet4": rng.choice([0, rng.randint(380, 620)]),
            "cet6": rng.choice([0, rng.randint(380, 620)]),
            "math_score": rng.uniform(55, 98),
            "linear_score": rng.uniform(55, 98),
            "major_score": rng.uniform(55, 98),
            "daily_hours": rng.uniform(2, 10),
            "days_left": rng.uniform(30, 360),
            "progress_math": rng.randint(0, 100),
            "progress_english": rng.randint(0, 100),
            "progress_politics": rng.randint(0, 100),
            "progress_major": rng.randint(0, 100),
            "mock_score": rng.choice([0, rng.randint(250, 400)]),
        }
        x = features(p)
        y = _target_score(x, rng)
        samples.append((x, y))
    return samples


def _fit_quantile(rows, ys, tau, lr=0.08, epochs=220):
    w = {k: 0.0 for k in KEYS}
    w["__bias__"] = sum(ys) / len(ys)
    n = len(rows)
    for _ in range(epochs):
        grad = {k: 0.0 for k in KEYS}
        gb = 0.0
        for x, y in zip(rows, ys):
            pred = sum(w[k] * x[k] for k in KEYS) + w["__bias__"]
            err = y - pred
            # pinball loss 梯度
            factor = tau if err > 0 else -(1.0 - tau)
            for k in KEYS:
                grad[k] += -factor * x[k]
            gb += -factor
        for k in KEYS:
            w[k] -= lr * grad[k] / n
        w["__bias__"] -= lr * gb / n
    return w


def _mae(w, rows, ys):
    return sum(abs(sum(w[k] * x[k] for k in KEYS) + w["__bias__"] - y) for x, y in zip(rows, ys)) / len(ys)


def main():
    samples = _make_samples()
    split = int(len(samples) * 0.8)
    train, test = samples[:split], samples[split:]
    xtr, ytr = [s[0] for s in train], [s[1] for s in train]
    xte, yte = [s[0] for s in test], [s[1] for s in test]
    p10 = _fit_quantile(xtr, ytr, 0.10)
    p50 = _fit_quantile(xtr, ytr, 0.50)
    p90 = _fit_quantile(xtr, ytr, 0.90)
    cov = sum(1 for x, y in zip(xte, yte)
              if (sum(p10[k] * x[k] for k in KEYS) + p10["__bias__"]) <= y
              <= (sum(p90[k] * x[k] for k in KEYS) + p90["__bias__"])) / len(yte)
    metrics = {
        "train_size": len(train),
        "test_size": len(test),
        "p50_mae": round(_mae(p50, xte, yte), 2),
        "p10_p90_coverage": round(cov, 3),
    }
    facts = data_mod.load_public_facts()
    model = {
        "name": "quantile-linear-v2",
        "features": KEYS,
        "p10": p10,
        "p50": p50,
        "p90": p90,
        "bounds": [240, 460],
        "metrics": metrics,
        "data_basis": "教育部工学国家线（2026=264）+ 981 条真实 2026 参考分分布 + 公开院校梯队校准；画像到分数为合成样本",
        "note": "备考区间参考，基于公开分布校准与合成画像训练，非真实个人成绩预测。",
        "public_facts_source": facts.get("source", ""),
    }
    MODEL_FILE.write_text(json.dumps(model, ensure_ascii=False, indent=2), encoding="utf-8")
    print("estimate model saved:", MODEL_FILE)
    print("metrics:", metrics)


if __name__ == "__main__":
    main()
