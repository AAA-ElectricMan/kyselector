# -*- coding: utf-8 -*-
"""
把 data/score_model.json 生成为前端可直接 <script> 引入的 score-model.js。

V2 起 encode 的 switch 分支由 spec 里的 kind 自动生成，新增特征只需改
train_score_model.py 的 SPEC，不会再出现「Python 加了特征、JS 忘了同步」。

Run:  py gen_score_model_js.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODEL = ROOT / "data" / "score_model.json"
TARGET = ROOT / "score-model.js"

# 每个特征在浏览器里的取值方式，与 train_score_model.py 的 encode 一一对应
CASE = {
    "level": 'return String(row.level || "") === v ? 1 : 0;',
    "region": 'return (row.region || "未知") === v ? 1 : 0;',
    "math": 'return (row.math || "未知") === v ? 1 : 0;',
    "zone": 'return M.zoneB.indexOf(row.province || "") >= 0 ? 1 : 0;',
    "cityTier": (
        'var city = row.city || "";'
        'var tier = M.cityTier1.indexOf(city) >= 0 ? "一线"'
        ': (M.cityTier2.indexOf(city) >= 0 ? "新一线" : "其他");'
        "return tier === v ? 1 : 0;"
    ),
    "code": 'return String(row.code || "") === v ? 1 : 0;',
    "codeOther": "return M.codes.indexOf(String(row.code || \"\")) >= 0 ? 0 : 1;",
    "collegeKw": 'return String(row.college || "").indexOf(v) >= 0 ? 1 : 0;',
    "planLog": (
        'var raw = row.plan26;'
        'var plan = raw === null || raw === undefined || String(raw).trim() === "" ? null : Number(raw);'
        "if (!Number.isFinite(plan)) plan = null;"
        "return plan === null ? 0 : Math.log1p(plan);"
    ),
    "planMissing": (
        'var raw = row.plan26;'
        'var plan = raw === null || raw === undefined || String(raw).trim() === "" ? null : Number(raw);'
        "if (!Number.isFinite(plan)) plan = null;"
        "return plan === null ? 1 : 0;"
    ),
    "tuitionLog": (
        "var t = Number(row.tuition);"
        "var tuition = row.tuition === null || row.tuition === undefined || !Number.isFinite(t) ? null : t;"
        "return tuition === null ? 0 : Math.log(tuition / 1000);"
    ),
    "tuitionMissing": (
        "var t = Number(row.tuition);"
        "var tuition = row.tuition === null || row.tuition === undefined || !Number.isFinite(t) ? null : t;"
        "return tuition === null ? 1 : 0;"
    ),
    "score25": (
        "var s = Number(row.score25);"
        "var s25 = row.score25 === null || row.score25 === undefined || !Number.isFinite(s) ? null : s;"
        "return s25 === null ? 0 : s25;"
    ),
    "score25Missing": (
        "var s = Number(row.score25);"
        "var s25 = row.score25 === null || row.score25 === undefined || !Number.isFinite(s) ? null : s;"
        "return s25 === null ? 1 : 0;"
    ),
    "exam408": 'return String(row.exam4 || "").indexOf("408") >= 0 ? 1 : 0;',
    "exam4Missing": "return row.exam4 ? 0 : 1;",
    "dirKw": 'return (String(row.college || "") + " " + String(row.direction || "")).indexOf(v) >= 0 ? 1 : 0;',
    "nonFull": 'return row.programType === "非全日制" ? 1 : 0;',
    "bias": "return 1;",
}


def main():
    model = json.loads(MODEL.read_text(encoding="utf-8"))

    zone_b = ["内蒙古", "广西", "海南", "贵州", "云南", "西藏", "甘肃", "青海", "宁夏", "新疆"]
    model = dict(model, zoneB=zone_b)

    kinds = []
    for item in model["spec"]:
        if item["kind"] not in kinds:
            kinds.append(item["kind"])
    missing = [k for k in kinds if k not in CASE]
    if missing:
        raise SystemExit("gen_score_model_js.py 缺少这些 kind 的 JS 实现: %s" % ", ".join(missing))

    cases = "\n".join(
        '        case "%s":\n            %s' % (kind, CASE[kind]) for kind in kinds
    )

    cv = model["cv"]
    body = """
(function () {
    "use strict";
    var M = __MODEL__;

    function encode(row) {
        return M.spec.map(function (item) {
            var v = item.value;
            switch (item.kind) {
__CASES__
                default: return 0;
            }
        });
    }

    var standardize = function (raw) {
        return raw.map(function (v, i) {
            if (i === raw.length - 1) return 1;
            return (v - M.mu[i]) / M.sigma[i];
        });
    };

    var predictRaw = function (row) {
        var x = standardize(encode(row));
        if (M.model.type === "mlp") {
            var hidden = new Array(M.model.hidden).fill(0);
            M.model.W1.forEach(function (weights, j) {
                var sum = M.model.b1[j];
                weights.forEach(function (w, i) { sum += w * x[i]; });
                hidden[j] = Math.tanh(sum);
            });
            var out = M.model.b2;
            hidden.forEach(function (h, j) { out += h * M.model.W2[j]; });
            return out * M.model.ySd + M.model.yMu;
        }
        var total = 0;
        x.forEach(function (v, i) { total += v * M.model.weights[i]; });
        return total;
    };

    window.KYScoreModel = {
        version: M.version,
        trainedAt: M.trainedAt,
        metrics: __METRICS__,
        perLevel: __PERLEVEL__,
        predict: function (row) { return Math.round(predictRaw(row)); },
        predictRaw: predictRaw,
        encode: encode
    };
})();
"""

    body = (
        body.replace("__MODEL__", json.dumps(model, ensure_ascii=False, separators=(",", ":")))
        .replace("__CASES__", cases)
        .replace("__METRICS__", json.dumps(cv, ensure_ascii=False, separators=(",", ":")))
        .replace("__PERLEVEL__", json.dumps(model.get("perLevel") or {}, ensure_ascii=False, separators=(",", ":")))
    )

    header = (
        "/* 自动生成：py gen_score_model_js.py —— 数据版本 %s（%s），样本 %d 条，\n"
        "   交叉验证：%s，MAE %.2f 分，RMSE %.2f 分。请勿手工修改。 */\n"
        % (cv.get("mode", "grouped-by-school"), model["trainedAt"], model["n"],
           "按院校分组 5 折" if model.get("cvMode") == "grouped-by-school" else "按行 5 折",
           cv["mae"], cv["rmse"])
    )

    TARGET.write_text(header + body, encoding="utf-8")
    print("已生成 %s（%d 字节，%d 维特征）" % (TARGET.name, len(TARGET.read_text(encoding='utf-8')), len(model["spec"])))


if __name__ == "__main__":
    main()
