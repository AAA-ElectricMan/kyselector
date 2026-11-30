"""Train a small reference-score model on data/all.json and export it for the front end.

Pipeline
  1. 读 data/all.json（1053 条，其中 981 条有 2026 参考分）
  2. 构造 43 维特征（院校层次 / 地区 / 城市等级 / 专业代码 / 学院关键词 / 数学科目 / A-B 区 /
     招生计划 / 学费），标准化后训练岭回归，并与均值基线、单隐层 MLP 做 5 折交叉验证对比
  3. 输出
       score_model.json  权重 + 特征 spec + 指标（供 score-model.js 使用）
       metrics.txt       报告用的数字
       scores_py.json    全部 1053 条的 Python 预测值（用于校验 JS 端复现）

Run:  python train_score_model.py
"""
from __future__ import annotations

import json
import math
import random
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "all.json"
OUT_DIR = ROOT / "data"        # 权重与逐条预测写进 data/
METRICS = ROOT / "metrics.txt"  # 指标报告写在项目根目录

LEVELS = ["985", "211", "双一流", "双非"]
REGIONS = ["华东", "华北", "西南", "西北", "华中", "华南", "东北"]
MATHS = ["数一", "数二", "未知", ""]
CODES = ["085400", "085401", "085402", "085403", "085404", "085405", "085406",
         "085407", "085408", "085409", "085410", "085411"]
TIERS = ["一线", "新一线", "其他"]
CITY_TIER1 = ["北京", "上海", "广州", "深圳"]
CITY_TIER2 = ["成都", "杭州", "重庆", "武汉", "西安", "苏州", "天津", "南京",
              "长沙", "郑州", "东莞", "青岛", "沈阳", "宁波", "昆明", "合肥"]
COLLEGE_KWS = ["人工智能", "集成电路", "软件", "卓越工程师", "网络空间安全", "通信"]

# 特征 spec：{"name","kind","value"}，JS 端按同一份 spec 复算，保证两端一致
SPEC = (
    [{"name": f"level={v}", "kind": "level", "value": v} for v in LEVELS]
    + [{"name": f"region={v}", "kind": "region", "value": v} for v in REGIONS]
    + [{"name": f"math={v or '未标注'}", "kind": "math", "value": v} for v in MATHS]
    + [{"name": "zone=B", "kind": "zone", "value": "B"}]
    + [{"name": f"city={v}", "kind": "cityTier", "value": v} for v in TIERS]
    + [{"name": f"code={v}", "kind": "code", "value": v} for v in CODES]
    + [{"name": "code=其他", "kind": "codeOther", "value": None}]
    + [{"name": f"college含{v}", "kind": "collegeKw", "value": v} for v in COLLEGE_KWS]
    + [{"name": "log1p(plan)", "kind": "planLog", "value": None},
       {"name": "plan缺失", "kind": "planMissing", "value": None},
       {"name": "log(tuition)", "kind": "tuitionLog", "value": None},
       {"name": "tuition缺失", "kind": "tuitionMissing", "value": None},
       {"name": "bias", "kind": "bias", "value": None}]
)
NAMES = [s["name"] for s in SPEC]


def plan_value(row):
    try:
        v = float(str(row.get("plan26")).strip())
    except Exception:
        return None
    return v if v > 0 else None


def tuition_value(row):
    t = row.get("tuition")
    return float(t) if isinstance(t, (int, float)) and t > 0 else None


def city_tier(city):
    if city in CITY_TIER1:
        return "一线"
    if city in CITY_TIER2:
        return "新一线"
    return "其他"


def encode(row):
    plan = plan_value(row)
    tuition = tuition_value(row)
    math_val = row.get("math")
    math_val = math_val if math_val in ("数一", "数二", "未知") else ""
    code = str(row.get("code") or "")
    college = row.get("college") or ""
    ct = city_tier(row.get("city"))
    out = []
    for s in SPEC:
        k = s["kind"]
        v = s["value"]
        if k == "level":
            out.append(1.0 if row.get("level") == v else 0.0)
        elif k == "region":
            out.append(1.0 if row.get("region") == v else 0.0)
        elif k == "math":
            out.append(1.0 if math_val == v else 0.0)
        elif k == "zone":
            out.append(1.0 if row.get("zone") == v else 0.0)
        elif k == "cityTier":
            out.append(1.0 if ct == v else 0.0)
        elif k == "code":
            out.append(1.0 if code == v else 0.0)
        elif k == "codeOther":
            out.append(0.0 if code in CODES else 1.0)
        elif k == "collegeKw":
            out.append(1.0 if v in college else 0.0)
        elif k == "planLog":
            out.append(math.log1p(plan) if plan else 0.0)
        elif k == "planMissing":
            out.append(0.0 if plan else 1.0)
        elif k == "tuitionLog":
            out.append(math.log(tuition / 1000.0) if tuition else 0.0)
        elif k == "tuitionMissing":
            out.append(0.0 if tuition else 1.0)
        elif k == "bias":
            out.append(1.0)
    return out


def build(rows):
    X = np.asarray([encode(r) for r in rows], dtype=float)
    y = np.asarray([float(r["score26"]) for r in rows
                    if isinstance(r.get("score26"), (int, float))], dtype=float)
    return X, y


def standardize(X, mu=None, sigma=None):
    body = X[:, :-1]
    if mu is None:
        mu = body.mean(axis=0)
        sigma = body.std(axis=0)
        sigma[sigma < 1e-9] = 1.0
    return np.column_stack([(body - mu) / sigma, np.ones(len(X))]), mu, sigma


def fit_ridge(X, y, lam):
    d = X.shape[1]
    A = X.T @ X + lam * np.eye(d)
    A[-1, -1] -= lam  # 偏置不参与惩罚
    return np.linalg.solve(A, X.T @ y)


def fit_mlp(X, y, hidden=16, epochs=1200, lr=0.02, l2=1e-4, seed=7):
    rng = np.random.default_rng(seed)
    n, d = X.shape
    y_mu, y_sd = float(y.mean()), float(y.std()) or 1.0
    t = (y - y_mu) / y_sd
    W1 = rng.normal(0, 1.0 / math.sqrt(d), size=(d, hidden))
    b1 = np.zeros(hidden)
    W2 = rng.normal(0, 1.0 / math.sqrt(hidden), size=(hidden, 1))
    b2 = np.zeros(1)
    params = [W1, b1, W2, b2]
    m = [np.zeros_like(p) for p in params]
    v = [np.zeros_like(p) for p in params]
    for step in range(1, epochs + 1):
        H = np.tanh(X @ W1 + b1)
        err = (H @ W2 + b2).ravel() - t
        gW2 = H.T @ err.reshape(-1, 1) / n + l2 * W2
        gb2 = np.array([err.mean()])
        dH = (err.reshape(-1, 1) @ W2.T) * (1 - H ** 2)
        gW1 = X.T @ dH / n + l2 * W1
        gb1 = dH.mean(axis=0)
        for i, (p, g) in enumerate(zip(params, [gW1, gb1, gW2, gb2])):
            m[i] = 0.9 * m[i] + 0.1 * g
            v[i] = 0.999 * v[i] + 0.001 * g ** 2
            p -= lr * (m[i] / (1 - 0.9 ** step)) / (np.sqrt(v[i] / (1 - 0.999 ** step)) + 1e-8)
    return [W1, b1, W2.ravel(), b2, y_mu, y_sd]


def predict_mlp(p, X):
    W1, b1, W2, b2, y_mu, y_sd = p
    return (np.tanh(X @ W1 + b1) @ W2 + b2) * y_sd + y_mu


def metrics(y, p):
    err = p - y
    return {"mae": round(float(np.mean(np.abs(err))), 2),
            "rmse": round(float(np.sqrt(np.mean(err ** 2))), 2),
            "r2": round(float(1 - np.sum(err ** 2) / np.sum((y - y.mean()) ** 2)), 3),
            "within10": round(float(np.mean(np.abs(err) <= 10)), 3),
            "n": int(len(y))}


def main():
    rows = json.loads(DATA.read_text(encoding="utf-8"))
    labeled = [r for r in rows if isinstance(r.get("score26"), (int, float))]
    X, y = build(labeled)
    Xs, mu, sigma = standardize(X)
    print(f"样本 {len(y)} 条，特征 {X.shape[1]} 维（含偏置）")

    idx = list(range(len(y)))
    random.Random(20261130).shuffle(idx)
    folds = [idx[i::5] for i in range(5)]
    order = sorted(idx)
    rank = {v: i for i, v in enumerate(order)}

    def cv_predict(fit, predict):
        pred = np.zeros_like(y)
        for k in range(5):
            test = folds[k]
            train = [i for i in idx if i not in set(test)]
            pred[test] = predict(fit(Xs[train], y[train]), Xs[test])
        return pred

    base_pred = np.zeros_like(y)
    for k in range(5):
        test = folds[k]
        train = [i for i in idx if i not in set(test)]
        base_pred[test] = y[train].mean()

    report = [("均值基线", metrics(y, base_pred))]
    best = None
    for lam in (0.1, 1, 3, 10, 30, 100):
        m = metrics(y, cv_predict(lambda Xa, ya: fit_ridge(Xa, ya, lam),
                                  lambda w, Xb: Xb @ w))
        report.append((f"岭回归 λ={lam}", m))
        if best is None or m["mae"] < best[1]["mae"]:
            best = (lam, m)
    lam = best[0]
    mlp_cv = metrics(y, cv_predict(fit_mlp, predict_mlp))
    report.append(("单隐层 MLP(16, tanh)", mlp_cv))

    use_mlp = mlp_cv["mae"] < best[1]["mae"]
    if use_mlp:
        params = fit_mlp(Xs, y)
        all_pred = predict_mlp(params, Xs)
        model = {"type": "mlp", "hidden": 16, "activation": "tanh",
                 "W1": params[0].tolist(), "b1": params[1].tolist(),
                 "W2": params[2].tolist(), "b2": float(params[3][0]),
                 "yMu": params[4], "ySd": params[5]}
        cv = mlp_cv
        coef = []
    else:
        w = fit_ridge(Xs, y, lam)
        all_pred = Xs @ w
        model = {"type": "ridge", "lambda": lam, "weights": w.tolist()}
        cv = best[1]
        coef = sorted(zip(NAMES[:-1], w.tolist()[:-1]), key=lambda t: -abs(t[1]))

    per_level = {}
    for lv in LEVELS:
        mask = np.array([r.get("level") == lv for r in labeled])
        if mask.sum():
            per_level[lv] = {"n": int(mask.sum()),
                             "mae": round(float(np.mean(np.abs(all_pred[mask] - y[mask]))), 1)}

    resid = np.abs(all_pred - y)
    worst_idx = np.argsort(-resid)[:6]
    worst = [{"school": labeled[i]["school"], "college": labeled[i]["college"],
              "code": labeled[i]["code"], "actual": int(y[i]),
              "pred": round(float(all_pred[i]), 1), "note": labeled[i].get("note") or ""}
             for i in worst_idx]

    # 全部记录（含缺失分）的预测，用于 JS 端一致性校验
    Xall, _ = build(rows)
    Xall_s, _, _ = standardize(Xall, mu, sigma)
    all_pred_all = predict_mlp(fit_mlp(Xs, y), Xall_s) if use_mlp else Xall_s @ fit_ridge(Xs, y, lam)
    preds = [{"school": r["school"], "college": r["college"], "code": r["code"],
              "score26": r.get("score26"), "pred": round(float(v), 2)}
             for r, v in zip(rows, all_pred_all)]
    (OUT_DIR / "scores_py.json").write_text(json.dumps(preds, ensure_ascii=False),
                                            encoding="utf-8")

    unlabeled = [r for r in rows if not isinstance(r.get("score26"), (int, float))]
    uest = [float(p["pred"]) for p in preds if p["score26"] is None]

    payload = {
        "version": 1,
        "trainedAt": "2026-11-30",
        "n": int(len(y)),
        "spec": SPEC,
        "mu": mu.tolist(),
        "sigma": sigma.tolist(),
        "model": model,
        "cv": cv,
        "perLevel": per_level,
        "cityTier1": CITY_TIER1,
        "cityTier2": CITY_TIER2,
        "codes": CODES,
        "trainMae": metrics(y, all_pred)["mae"],
        "trainR2": metrics(y, all_pred)["r2"],
    }
    (OUT_DIR / "score_model.json").write_text(json.dumps(payload, ensure_ascii=False),
                                              encoding="utf-8")

    lines = [f"标注样本 {len(y)} 条，特征 {X.shape[1]} 维（含偏置 1 维），5 折交叉验证"]
    for name, m in report:
        lines.append(f"{name}: MAE={m['mae']} RMSE={m['rmse']} R2={m['r2']} "
                     f"|误差|≤10 占比={m['within10']}")
    lines.append(f"选用 {'MLP' if use_mlp else '岭回归'}；全量重训训练集 MAE={payload['trainMae']} "
                 f"R2={payload['trainR2']}")
    lines.append("分层 MAE: " + json.dumps(per_level, ensure_ascii=False))
    lines.append("系数绝对值前 8: " + json.dumps([[n, round(c, 2)] for n, c in coef[:8]],
                                             ensure_ascii=False))
    lines.append("残差最大 6 条: " + json.dumps(worst, ensure_ascii=False))
    lines.append(f"缺参考分 {len(unlabeled)} 条，估计区间 {min(uest):.1f}—{max(uest):.1f}，"
                 f"中位 {float(np.median(uest)):.1f}")
    text = "\n".join(lines)
    METRICS.write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
