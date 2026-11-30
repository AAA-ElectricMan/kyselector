"""Generate score-model.js (browser inference) from score_model.json.

Keeps the feature encoder in sync with train_score_model.py by evaluating the
same declarative spec. Then a separate Node check compares JS output against
the Python predictions in scores_py.json.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT
model = json.loads((OUT / "data" / "score_model.json").read_text(encoding="utf-8"))
cv = model["cv"]

header = f"""/* 自训练参考分模型 —— 由 train_score_model.py 生成，请勿手工修改。
 * 训练数据：data/all.json 中 {model['n']} 条有 2026 参考分的招生方向
 * 模型：{'岭回归' if model['model']['type'] == 'ridge' else '单隐层 MLP'}，{len(model['spec'])} 维标准化特征
 * 5 折交叉验证：MAE {cv['mae']} / RMSE {cv['rmse']} / R² {cv['r2']}（均值基线 MAE 33.01）
 * 用途：官网未公布 2026 参考分时给出估计值，并在界面标注为「模型估计」。
 */
(() => {{
  "use strict";
  const M = {json.dumps(model, ensure_ascii=False, separators=(',', ':'))};
"""

body = """
  function cityTier(city) {
    if (M.cityTier1.indexOf(city) >= 0) return "一线";
    if (M.cityTier2.indexOf(city) >= 0) return "新一线";
    return "其他";
  }

  function encode(row) {
    const plan = (() => {
      const value = Number(String(row && row.plan26 !== undefined && row.plan26 !== null ? row.plan26 : "").trim());
      return Number.isFinite(value) && value > 0 ? value : null;
    })();
    const tuition = Number(row && row.tuition);
    const tuitionOK = Number.isFinite(tuition) && tuition > 0;
    let math = row && row.math;
    if (["数一", "数二", "未知"].indexOf(math) < 0) math = "";
    const code = String((row && row.code) || "");
    const college = (row && row.college) || "";
    const tier = cityTier(row && row.city);
    return M.spec.map((item) => {
      switch (item.kind) {
        case "level": return row && row.level === item.value ? 1 : 0;
        case "region": return row && row.region === item.value ? 1 : 0;
        case "math": return math === item.value ? 1 : 0;
        case "zone": return row && row.zone === item.value ? 1 : 0;
        case "cityTier": return tier === item.value ? 1 : 0;
        case "code": return code === item.value ? 1 : 0;
        case "codeOther": return M.codes.indexOf(code) < 0 ? 1 : 0;
        case "collegeKw": return college.indexOf(item.value) >= 0 ? 1 : 0;
        case "planLog": return plan === null ? 0 : Math.log1p(plan);
        case "planMissing": return plan === null ? 1 : 0;
        case "tuitionLog": return tuitionOK ? Math.log(tuition / 1000) : 0;
        case "tuitionMissing": return tuitionOK ? 0 : 1;
        case "bias": return 1;
        default: return 0;
      }
    });
  }

  function standardize(x) {
    return x.map((value, index) =>
      index === x.length - 1 ? 1 : (value - M.mu[index]) / M.sigma[index]);
  }

  function predictRaw(row) {
    if (!row || typeof row !== "object") return null;
    const x = standardize(encode(row));
    if (M.model.type === "ridge") {
      let sum = 0;
      for (let i = 0; i < x.length; i += 1) sum += x[i] * M.model.weights[i];
      return sum;
    }
    const { W1, W2, b1, b2, yMu, ySd } = M.model;
    const hidden = W1[0].map((_, j) => {
      let sum = b1[j];
      for (let i = 0; i < x.length; i += 1) sum += x[i] * W1[i][j];
      return Math.tanh(sum);
    });
    let out = b2;
    for (let j = 0; j < hidden.length; j += 1) out += hidden[j] * W2[j];
    return out * ySd + yMu;
  }

  window.KYScoreModel = {
    version: M.version,
    trainedAt: M.trainedAt,
    metrics: M.cv,
    perLevel: M.perLevel,
    predict: (row) => {
      const value = predictRaw(row);
      return Number.isFinite(value) ? Math.round(value) : null;
    },
    predictRaw,
  };
})();
"""

(OUT / "score-model.js").write_text(header + body, encoding="utf-8")
print("wrote score-model.js", (OUT / "score-model.js").stat().st_size, "bytes")
