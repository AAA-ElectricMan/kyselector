# -*- coding: utf-8 -*-
"""离线评估两个模型的留出集指标（纯标准库），把结果写回模型 metrics。

- 决策模型：在 data/decision_pairs.json 的 test 划分上算 MAE / 排序相关
- 估分模型：在合成留出样本上算 p50 MAE 与 p10-p90 覆盖率

运行：python -X utf8 tools/eval_models.py
"""
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from core import decision, estimate  # noqa: E402


def eval_decision():
    payload = json.loads((ROOT / "data" / "decision_pairs.json").read_text(encoding="utf-8"))
    test = payload["test"]
    model = decision.load_model()
    preds = [decision._forward(model, d["x"]) for d in test]
    trues = [d["y"] for d in test]
    mae = sum(abs(a - b) for a, b in zip(preds, trues)) / len(trues)
    # Spearman 近似：用排序位次的 Pearson 相关
    def rank(vals):
        order = sorted(range(len(vals)), key=lambda i: vals[i])
        r = [0.0] * len(vals)
        for pos, idx in enumerate(order):
            r[idx] = pos
        return r
    rp, rt = rank(preds), rank(trues)
    mp, mt = sum(rp) / len(rp), sum(rt) / len(rt)
    cov = sum((a - mp) * (b - mt) for a, b in zip(rp, rt))
    vp = sum((a - mp) ** 2 for a in rp) ** 0.5
    vt = sum((b - mt) ** 2 for b in rt) ** 0.5
    rho = cov / (vp * vt) if vp and vt else 0.0
    return {"test_mae": round(mae, 4), "test_spearman": round(rho, 4), "test_size": len(test)}


def eval_estimate():
    sys.path.insert(0, str(ROOT / "tools"))
    import train_estimate as te
    samples = te._make_samples(n=400, seed=99991)  # 独立留出种子
    errs, cov = [], 0
    for x, y in samples:
        p = estimate.predict({
            "gpa": x["gpa_norm"], "gpa_scale": 4,
            "cet4": x["cet4"] * 710, "cet6": x["cet6"] * 710,
            "math_score": x["math_score"] * 100, "linear_score": x["linear_score"] * 100,
            "major_score": x["major_score"] * 100,
            "daily_hours": x["daily_hours"] * 10, "days_left": x["days_left"] * 365,
            "progress_math": 0, "progress_english": 0, "progress_politics": 0, "progress_major": 0,
            "mock_score": x["mock"] * 500 if x["has_mock"] else 0,
        })
        errs.append(abs(p["p50"] - y))
        if p["p10"] <= y <= p["p90"]:
            cov += 1
    return {
        "holdout_p50_mae": round(sum(errs) / len(errs), 2),
        "holdout_p10_p90_coverage": round(cov / len(samples), 3),
        "holdout_size": len(samples),
    }


def main():
    dec_metrics = eval_decision()
    est_metrics = eval_estimate()
    for path, key, val in (
        (ROOT / "models" / "decision_model.json", "holdout", dec_metrics),
        (ROOT / "models" / "estimate_model.json", "holdout", est_metrics),
    ):
        obj = json.loads(path.read_text(encoding="utf-8"))
        obj.setdefault("metrics", {})[key] = val
        path.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
    print("decision holdout:", dec_metrics)
    print("estimate holdout:", est_metrics)


if __name__ == "__main__":
    main()
