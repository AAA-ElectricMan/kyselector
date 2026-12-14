# -*- coding: utf-8 -*-
"""
参考分模型训练脚本 —— V2

与 V1 的差异（对应 docs/迭代记录/01-V1-基线.md 的 D2 / D3 / D6 / D7）：

1. 新增特征：2025 年参考分 + 缺失标记、408 统考 + 考试科目缺失、研究方向关键词、
   非全日制标记。让模型不再主要靠「招生计划是否缺失」这种采集缺陷做判断。
2. 交叉验证改为「按院校分组」的 GroupKFold：同一所学校的多个方向只会落在同一折，
   报告的是「面对没见过的学校」的误差，而不是被同校样本泄漏后的乐观值。
   V1 的按行随机 CV 作为对照组一并保留，方便前后对比。
3. 分层误差、残差最大样本改用折外预测（out-of-fold），不再用训练集预测。
4. 消融实验 F0-F3 + 两阶段（先判断是否国家线）对照，结果写入 metrics.txt 供报告引用。
5. 导出数据版本 version=2，JS 端的 encode 分支由 gen_score_model_js.py 按 spec 自动生成，
   保证 Python / JS 特征完全一致。

Run:  py tools\retag_data.py && py train_score_model.py && py gen_score_model_js.py && py build_data_js.py
"""
import json
import math
import random
import sys
from pathlib import Path

import numpy as np

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "all.json"
OUT_DIR = ROOT / "data"
METRICS = ROOT / "metrics.txt"

LEVELS = ["985", "211", "双一流", "双非"]
REGIONS = ["华东", "华北", "华中", "华南", "西南", "西北", "东北"]
MATHS = ["数一", "数二", "数三", "未知"]
CODES = ["0854%02d" % i for i in range(12)]
TIERS = ["一线", "新一线", "其他"]
CITY = {
    "北京": "一线", "上海": "一线", "广州": "一线", "深圳": "一线",
    "成都": "新一线", "杭州": "新一线", "重庆": "新一线", "西安": "新一线",
    "苏州": "新一线", "武汉": "新一线", "南京": "新一线", "天津": "新一线",
    "郑州": "新一线", "长沙": "新一线", "东莞": "新一线", "青岛": "新一线",
    "合肥": "新一线", "佛山": "新一线", "宁波": "新一线", "昆明": "新一线",
}
COLLEGE_KWS = ["人工智能", "集成电路", "软件", "卓越工程师", "网络空间安全", "通信"]
# V2 新增：研究方向 / 学院名称里的关键词
DIR_KWS = ["人工智能", "计算机", "集成电路", "通信", "控制", "网络", "软件", "电子"]

# 特征清单：name 直接写进 metrics 与 JSON，kind 决定 JS 端 encode 分支
SPEC = (
    [{"name": "层次=" + v, "kind": "level", "value": v} for v in LEVELS]
    + [{"name": "地区=" + v, "kind": "region", "value": v} for v in REGIONS]
    + [{"name": "数学=" + v, "kind": "math", "value": v} for v in MATHS]
    + [{"name": "B区", "kind": "zone", "value": "B"}]
    + [{"name": "城市=" + v, "kind": "cityTier", "value": v} for v in TIERS]
    + [{"name": "代码=" + v, "kind": "code", "value": v} for v in CODES]
    + [{"name": "其他代码", "kind": "codeOther"}]
    + [{"name": "学院含" + v, "kind": "collegeKw", "value": v} for v in COLLEGE_KWS]
    + [
        {"name": "log招生计划", "kind": "planLog"},
        {"name": "招生计划缺失", "kind": "planMissing"},
        {"name": "log学费", "kind": "tuitionLog"},
        {"name": "学费缺失", "kind": "tuitionMissing"},
        # ---- V2 新增 ----
        {"name": "2025参考分", "kind": "score25"},
        {"name": "2025参考分缺失", "kind": "score25Missing"},
        {"name": "考试含408", "kind": "exam408"},
        {"name": "考试科目缺失", "kind": "exam4Missing"},
        *[{"name": "方向含" + v, "kind": "dirKw", "value": v} for v in DIR_KWS],
        {"name": "非全日制", "kind": "nonFull"},
        # ----
        {"name": "bias", "kind": "bias"},
    ]
)
BASE_NAMES = set(s["name"] for s in SPEC[:43])  # V1 的 43 维
NEW_V2 = set(s["name"] for s in SPEC) - BASE_NAMES


def num(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return value if math.isfinite(value) else None
    if isinstance(value, str):
        try:
            parsed = float(value.strip())
        except ValueError:
            return None
        return parsed if math.isfinite(parsed) else None
    return None


def compute_zone(row):
    province = row.get("province") or ""
    if province in {"内蒙古", "广西", "海南", "贵州", "云南", "西藏", "甘肃", "青海", "宁夏", "新疆"}:
        return "B"
    return "A"


def encode(row):
    level = row.get("level") or ""
    region = row.get("region") or "未知"
    math_type = row.get("math") or "未知"
    zone = compute_zone(row)
    code = row.get("code") or ""
    college = row.get("college") or ""
    direction = row.get("direction") or ""
    plan = num(row.get("plan26"))
    tuition = num(row.get("tuition"))
    score25 = num(row.get("score25"))
    exam4 = row.get("exam4") or ""
    text = college + " " + direction
    vec = []
    for item in SPEC:
        kind = item["kind"]
        value = item.get("value")
        if kind == "level":
            vec.append(1 if level == value else 0)
        elif kind == "region":
            vec.append(1 if region == value else 0)
        elif kind == "math":
            vec.append(1 if math_type == value else 0)
        elif kind == "zone":
            vec.append(1 if zone == value else 0)
        elif kind == "cityTier":
            vec.append(1 if CITY.get(row.get("city") or "") == value else 0)
        elif kind == "code":
            vec.append(1 if code == value else 0)
        elif kind == "codeOther":
            vec.append(1 if code not in CODES else 0)
        elif kind == "collegeKw":
            vec.append(1 if value in college else 0)
        elif kind == "planLog":
            vec.append(0.0 if plan is None else math.log1p(plan))
        elif kind == "planMissing":
            vec.append(1 if plan is None else 0)
        elif kind == "tuitionLog":
            vec.append(0.0 if tuition is None else math.log(tuition / 1000))
        elif kind == "tuitionMissing":
            vec.append(1 if tuition is None else 0)
        elif kind == "score25":
            vec.append(0.0 if score25 is None else score25)
        elif kind == "score25Missing":
            vec.append(1 if score25 is None else 0)
        elif kind == "exam408":
            vec.append(1 if "408" in exam4 else 0)
        elif kind == "exam4Missing":
            vec.append(0 if exam4 else 1)
        elif kind == "dirKw":
            vec.append(1 if value in text else 0)
        elif kind == "nonFull":
            vec.append(1 if row.get("programType") == "非全日制" else 0)
        elif kind == "bias":
            vec.append(1)
        else:
            raise ValueError("unknown kind: %s" % kind)
    return vec


def build(rows):
    X, y, groups, meta = [], [], [], []
    for row in rows:
        score = num(row.get("score26"))
        if score is None:
            continue
        X.append(encode(row))
        y.append(score)
        groups.append(row.get("school") or "?")
        meta.append(row)
    return np.array(X, dtype=float), np.array(y, dtype=float), groups, meta


def standardize(X, mu, sigma):
    out = (X - mu) / sigma
    out[:, -1] = 1.0
    return out


def fit_ridge(X, y, lam):
    n = X.shape[1]
    A = X.T @ X + lam * np.eye(n)
    A[-1, -1] -= lam
    return np.linalg.solve(A, X.T @ y)


def fit_mlp(X, y, hidden=16, epochs=1200, lr=0.02, l2=1e-4, seed=7):
    rng = np.random.default_rng(seed)
    n, d = X.shape
    W1 = rng.normal(0, 1.0 / math.sqrt(d), (d, hidden))
    b1 = np.zeros(hidden)
    W2 = rng.normal(0, 0.1, hidden) if False else rng.normal(0, 1.0 / math.sqrt(hidden), hidden)
    b2 = 0.0
    for _ in range(epochs):
        H = np.tanh(X @ W1 + b1)
        pred = H @ W2 + b2
        err = pred - y
        gW2 = H.T @ err / n + l2 * W2
        gb2 = err.mean()
        gH = np.outer(err / n, W2) * (1 - H ** 2)
        gW1 = X.T @ gH + l2 * W1
        gb1 = gH.sum(axis=0)
        W2 -= lr * gW2
        b2 -= lr * gb2
        W1 -= lr * gW1
        b1 -= lr * gb1
    return {"type": "mlp", "hidden": hidden, "W1": W1, "b1": b1, "W2": W2, "b2": b2}


def predict(model, X):
    if model["type"] == "ridge":
        return X @ model["weights"]
    if model["type"] == "mlp":
        H = np.tanh(X @ model["W1"] + model["b1"])
        return H @ model["W2"] + model["b2"]
    raise ValueError(model["type"])


def metrics(y, p):
    err = p - y
    return {
        "mae": round(float(np.abs(err).mean()), 2),
        "rmse": round(float(math.sqrt(float((err ** 2).mean()))), 2),
        "r2": round(float(1 - float((err ** 2).sum()) / float(((y - y.mean()) ** 2).sum())), 3),
        "within10": round(float((np.abs(err) <= 10).mean()), 2),
        "n": int(len(y)),
    }


def group_folds(groups, k=5):
    """按院校分组切 5 折：同校样本永不跨折。"""
    schools = sorted(set(groups))
    assign = {school: i % k for i, school in enumerate(schools)}
    folds = [[] for _ in range(k)]
    for i, group in enumerate(groups):
        folds[assign[group]].append(i)
    return folds


def row_folds(n, k=5, seed=20261130):
    """V1 的按行随机切分，作为泄漏对照。"""
    idx = list(range(n))
    random.Random(seed).shuffle(idx)
    return [idx[i::k] for i in range(k)]


def cv_predict(X, y, folds, lam):
    pred = np.zeros_like(y)
    for test in folds:
        train = np.array([i for i in range(len(y)) if i not in set(test)])
        mu = X[train].mean(axis=0)
        sigma = X[train].std(axis=0)
        sigma[sigma == 0] = 1
        model = {"type": "ridge", "weights": fit_ridge(standardize(X[train], mu, sigma), y[train], lam)}
        pred[test] = predict(model, standardize(X[test], mu, sigma))
    return pred


def select_lam(X, y, folds, grid):
    best = None
    for lam in grid:
        score = metrics(y, cv_predict(X, y, folds, lam))["mae"]
        if best is None or score < best[1]:
            best = (lam, score)
    return best[0]


def columns(keep):
    return [i for i, item in enumerate(SPEC) if keep(item["name"])]


def fit_logistic(X, y, iters=800, lr=0.5, l2=1e-3):
    rng = np.random.default_rng(3)
    w = rng.normal(0, 0.01, X.shape[1])
    w[-1] = 0.0
    for _ in range(iters):
        z = np.clip(X @ w, -30, 30)
        p = 1 / (1 + np.exp(-z))
        grad = X.T @ (p - y) / len(y) + l2 * w
        grad[-1] = 0.0
        w -= lr * grad
    return w


def auc_score(y, score):
    order = np.argsort(score)
    rank = np.empty(len(score))
    rank[order] = np.arange(1, len(score) + 1)
    pos = y == 1
    n_pos = int(pos.sum())
    n_neg = len(y) - n_pos
    return float((rank[pos].sum() - n_pos * (n_pos + 1) / 2) / (n_pos * n_neg))


def two_stage_eval(X, y, folds):
    """
    两阶段对照：先判断「是否就是国家线（264/254）」，再按类别均值求期望分。
    只作为实验报告，不参与线上部署（部署仍是单阶段回归）。
    """
    label = (y <= 264.0).astype(float)
    oof = np.zeros(len(y))
    prob = np.zeros(len(y))
    for test in folds:
        train = np.array([i for i in range(len(y)) if i not in set(test)])
        mu = X[train].mean(axis=0)
        sigma = X[train].std(axis=0)
        sigma[sigma == 0] = 1
        Xt = standardize(X[train], mu, sigma)
        w = fit_logistic(Xt, label[train])
        p = 1 / (1 + np.exp(-np.clip(standardize(X[test], mu, sigma) @ w, -30, 30)))
        prob[test] = p
        low = y[train][label[train] == 1].mean()
        high = y[train][label[train] == 0].mean()
        oof[test] = p * low + (1 - p) * high
    return {
        "label": "两阶段（判国家线→期望分）",
        "mae": round(float(np.abs(oof - y).mean()), 2),
        "rmse": round(float(math.sqrt(float(((oof - y) ** 2).mean()))), 2),
        "auc": round(auc_score(label, prob), 3),
        "shareNational": round(float(label.mean()), 3),
    }


def main():
    rows = json.loads(DATA.read_text(encoding="utf-8"))
    X, y, groups, meta = build(rows)
    n = len(y)
    folds_group = group_folds(groups, 5)
    folds_row = row_folds(n, 5)

    report = []
    add = report.append
    add("V2 参考分模型 —— 2028 届 0854 电子信息")
    add("=" * 60)
    add("数据版本: data/all.json（%d 条，参与训练 %d 条，院校 %d 所）" % (len(rows), n, len(set(groups))))
    add("样本年份: 2026 届参考分（含复试线/录取最低分/录取均分/非全与专项线混合口径）")
    add("")

    # ---------- 口径画像 ----------
    by_type, by_score_type = {}, {}
    for row in meta:
        if num(row.get("score26")) is None:
            continue
        by_type.setdefault(row.get("programType") or "未标注", []).append(row["score26"])
        by_score_type.setdefault(row.get("scoreType") or "未标注", []).append(row["score26"])
    add("一、口径分布（说明 D1）")
    for key, label in (("programType", by_type), ("scoreType", by_score_type)):
        add("  按 %s:" % key)
        for name, values in sorted(label.items(), key=lambda kv: -len(kv[1])):
            arr = np.array(values)
            add("    %-8s n=%4d  均值%6.1f  中位%6.1f" % (name, len(arr), arr.mean(), np.median(arr)))
    add("")

    grid = (0.1, 1, 3, 10, 30, 100)

    # ---------- 对照：V1 按行 CV vs 分组 CV ----------
    add("二、交叉验证口径对照（F0 = V1 的 43 维特征）")
    X0 = X[:, columns(lambda name: name in BASE_NAMES)]
    lam_row = select_lam(X0, y, folds_row, grid)
    lam_grp = select_lam(X0, y, folds_group, grid)
    m_row = metrics(y, cv_predict(X0, y, folds_row, lam_row))
    m_grp = metrics(y, cv_predict(X0, y, folds_group, lam_grp))
    add("  V1 按行随机 CV（同校跨折，泄漏）: λ=%s  MAE=%.2f  RMSE=%.2f  R²=%.3f" % (lam_row, m_row["mae"], m_row["rmse"], m_row["r2"]))
    add("  V2 按院校分组 CV（真实泛化）    : λ=%s  MAE=%.2f  RMSE=%.2f  R²=%.3f" % (lam_grp, m_grp["mae"], m_grp["rmse"], m_grp["r2"]))
    add("  均值基线: MAE=%.2f" % float(np.abs(y - y.mean()).mean()))
    add("")

    # ---------- 消融 ----------
    ablations = {
        "F0 V1 特征": lambda name: name in BASE_NAMES,
        "F1 +2025参考分": lambda name: name in BASE_NAMES or name in {"2025参考分", "2025参考分缺失"},
        "F2 全部新特征": lambda name: True,
        "F3 去掉计划特征": lambda name: name not in {"log招生计划", "招生计划缺失"},
    }

    add("三、消融实验（全部按院校分组 CV，λ 在该折上选优）")
    best = None
    results = {}
    for name, keep in ablations.items():
        cols = columns(keep)
        Xa = X[:, cols]
        lam = select_lam(Xa, y, folds_group, grid)
        pred = cv_predict(Xa, y, folds_group, lam)
        m = metrics(y, pred)
        results[name] = {"cols": cols, "lam": lam, "pred": pred, "metrics": m}
        add("  %-22s 维度%3d  λ=%-5s  MAE=%6.2f  RMSE=%6.2f  R²=%6.3f  |误差|≤10 %.2f"
            % (name, len(cols), lam, m["mae"], m["rmse"], m["r2"], m["within10"]))
        if best is None or m["mae"] < best[1]:
            best = (name, m["mae"])
    add("")

    # 两阶段对照
    stage = two_stage_eval(X[:, columns(ablations["F2 全部新特征"])], y, folds_group)
    add("四、两阶段对照（仅实验，不部署）")
    add("  %s: MAE=%.2f  RMSE=%.2f  AUC=%.3f  国家线样本占比=%.1f%%"
        % (stage["label"], stage["mae"], stage["rmse"], stage["auc"], stage["shareNational"] * 100))
    add("")

    chosen = best[0]
    cols = results[chosen]["cols"]
    lam = results[chosen]["lam"]
    oof = results[chosen]["pred"]
    add("五、最终模型：%s，λ=%s，维度 %d" % (chosen, lam, len(cols)))
    add("  分组 CV: MAE=%.2f  RMSE=%.2f  R²=%.3f" % (results[chosen]["metrics"]["mae"], results[chosen]["metrics"]["rmse"], results[chosen]["metrics"]["r2"]))

    # 全量重训（部署用）
    mu = X[:, cols].mean(axis=0)
    sigma = X[:, cols].std(axis=0)
    sigma[sigma == 0] = 1
    weights = fit_ridge(standardize(X[:, cols], mu, sigma), y, lam)
    train_pred = standardize(X[:, cols], mu, sigma) @ weights
    train_m = metrics(y, train_pred)
    add("  全量训练集: MAE=%.2f  R²=%.3f（仅参考，不代表泛化）" % (train_m["mae"], train_m["r2"]))
    add("")

    # 分层误差（折外）
    per_level = {}
    add("六、分层折外误差")
    for level in LEVELS:
        idx = [i for i, row in enumerate(meta) if row.get("level") == level]
        if not idx:
            continue
        mae = float(np.abs(oof[idx] - y[idx]).mean())
        per_level[level] = round(mae, 1)
        add("  %-4s n=%4d  MAE=%5.1f" % (level, len(idx), mae))
    add("")

    # 按口径分组的误差（说明混口径的危害）
    add("七、按口径分组的折外误差")
    for name in ("国家线", "复试线", "录取分", "未标注"):
        idx = [i for i, row in enumerate(meta) if (row.get("scoreType") or "未标注") == name]
        if len(idx) < 5:
            continue
        add("  %-4s n=%4d  实际均值%6.1f  预测均值%6.1f  MAE=%5.1f  |误差|≤10 %.2f"
            % (name, len(idx), y[idx].mean(), oof[idx].mean(),
               float(np.abs(oof[idx] - y[idx]).mean()),
               float((np.abs(oof[idx] - y[idx]) <= 10).mean())))
    add("")

    # 残差最大 6 条（折外）
    add("八、折外残差最大的样本")
    order = np.argsort(-np.abs(oof - y))[:6]
    for i in order:
        row = meta[i]
        add("  %-14s %-4s %-7s 实际%3.0f  预测%5.1f  偏差%+6.1f"
            % (row.get("school"), row.get("code"), row.get("scoreType") or "-", y[i], oof[i], oof[i] - y[i]))
    add("")

    # 系数（全量模型）
    add("九、最终模型系数（标准化后，绝对值前 10）")
    names = [SPEC[i]["name"] for i in cols]
    for j in np.argsort(-np.abs(weights))[:10]:
        add("  %-14s %+7.2f" % (names[j], weights[j]))
    add("")

    # 数据覆盖（给报告用）
    add("十、数据覆盖")
    cover = {
        "score26": sum(1 for r in meta if num(r.get("score26")) is not None),
        "score25": sum(1 for r in meta if num(r.get("score25")) is not None),
        "plan26": sum(1 for r in meta if num(r.get("plan26")) is not None),
        "exam4(408)": sum(1 for r in meta if "408" in (r.get("exam4") or "")),
    }
    add("  %s" % cover)
    add("  缺 score26 的记录（需要模型估计）: %d 条" % (len(rows) - n))

    METRICS.write_text("\n".join(report) + "\n", encoding="utf-8")
    print("\n".join(report))

    # JSON 导出（部署用）
    payload = {
        "version": 2,
        "trainedAt": "2026-12-13",
        "n": n,
        "spec": [SPEC[i] for i in cols],
        "mu": [round(float(v), 6) for v in mu],
        "sigma": [round(float(v), 6) for v in sigma],
        "model": {"type": "ridge", "lambda": lam, "weights": [round(float(v), 6) for v in weights]},
        "cv": results[chosen]["metrics"],
        "cvMode": "grouped-by-school",
        "perLevel": per_level,
        "cityTier1": [c for c, t in CITY.items() if t == "一线"],
        "cityTier2": [c for c, t in CITY.items() if t == "新一线"],
        "codes": CODES,
        "trainMae": train_m["mae"],
        "trainR2": train_m["r2"],
        "twoStage": stage,
    }
    (OUT_DIR / "score_model.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # 前端一致性对照数据：全部记录都给出 Python 端预测值（含缺失分数的记录）
    all_X = np.array([encode(row) for row in rows], dtype=float)[:, cols]
    all_pred = standardize(all_X, mu, sigma) @ weights
    scores = [
        {
            "school": row.get("school"),
            "college": row.get("college"),
            "code": row.get("code"),
            "score26": num(row.get("score26")),
            "pred": round(float(pred), 3),
        }
        for row, pred in zip(rows, all_pred)
    ]
    (OUT_DIR / "scores_py.json").write_text(json.dumps(scores, ensure_ascii=False) + "\n", encoding="utf-8")
    print("\n已写入 data/score_model.json（version 2）与 data/scores_py.json")


if __name__ == "__main__":
    main()
