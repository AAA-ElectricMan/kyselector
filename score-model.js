/* 自动生成：py gen_score_model_js.py —— 数据版本 grouped-by-school（2026-12-13），样本 981 条，
   交叉验证：按院校分组 5 折，MAE 26.46 分，RMSE 32.39 分。请勿手工修改。 */

(function () {
    "use strict";
    var M = {"version":2,"trainedAt":"2026-12-13","n":981,"spec":[{"name":"层次=985","kind":"level","value":"985"},{"name":"层次=211","kind":"level","value":"211"},{"name":"层次=双一流","kind":"level","value":"双一流"},{"name":"层次=双非","kind":"level","value":"双非"},{"name":"地区=华东","kind":"region","value":"华东"},{"name":"地区=华北","kind":"region","value":"华北"},{"name":"地区=华中","kind":"region","value":"华中"},{"name":"地区=华南","kind":"region","value":"华南"},{"name":"地区=西南","kind":"region","value":"西南"},{"name":"地区=西北","kind":"region","value":"西北"},{"name":"地区=东北","kind":"region","value":"东北"},{"name":"数学=数一","kind":"math","value":"数一"},{"name":"数学=数二","kind":"math","value":"数二"},{"name":"数学=数三","kind":"math","value":"数三"},{"name":"数学=未知","kind":"math","value":"未知"},{"name":"B区","kind":"zone","value":"B"},{"name":"城市=一线","kind":"cityTier","value":"一线"},{"name":"城市=新一线","kind":"cityTier","value":"新一线"},{"name":"城市=其他","kind":"cityTier","value":"其他"},{"name":"代码=085400","kind":"code","value":"085400"},{"name":"代码=085401","kind":"code","value":"085401"},{"name":"代码=085402","kind":"code","value":"085402"},{"name":"代码=085403","kind":"code","value":"085403"},{"name":"代码=085404","kind":"code","value":"085404"},{"name":"代码=085405","kind":"code","value":"085405"},{"name":"代码=085406","kind":"code","value":"085406"},{"name":"代码=085407","kind":"code","value":"085407"},{"name":"代码=085408","kind":"code","value":"085408"},{"name":"代码=085409","kind":"code","value":"085409"},{"name":"代码=085410","kind":"code","value":"085410"},{"name":"代码=085411","kind":"code","value":"085411"},{"name":"其他代码","kind":"codeOther"},{"name":"学院含人工智能","kind":"collegeKw","value":"人工智能"},{"name":"学院含集成电路","kind":"collegeKw","value":"集成电路"},{"name":"学院含软件","kind":"collegeKw","value":"软件"},{"name":"学院含卓越工程师","kind":"collegeKw","value":"卓越工程师"},{"name":"学院含网络空间安全","kind":"collegeKw","value":"网络空间安全"},{"name":"学院含通信","kind":"collegeKw","value":"通信"},{"name":"log招生计划","kind":"planLog"},{"name":"招生计划缺失","kind":"planMissing"},{"name":"log学费","kind":"tuitionLog"},{"name":"学费缺失","kind":"tuitionMissing"},{"name":"2025参考分","kind":"score25"},{"name":"2025参考分缺失","kind":"score25Missing"},{"name":"考试含408","kind":"exam408"},{"name":"考试科目缺失","kind":"exam4Missing"},{"name":"方向含人工智能","kind":"dirKw","value":"人工智能"},{"name":"方向含计算机","kind":"dirKw","value":"计算机"},{"name":"方向含集成电路","kind":"dirKw","value":"集成电路"},{"name":"方向含通信","kind":"dirKw","value":"通信"},{"name":"方向含控制","kind":"dirKw","value":"控制"},{"name":"方向含网络","kind":"dirKw","value":"网络"},{"name":"方向含软件","kind":"dirKw","value":"软件"},{"name":"方向含电子","kind":"dirKw","value":"电子"},{"name":"非全日制","kind":"nonFull"},{"name":"bias","kind":"bias"}],"mu":[0.319062,0.401631,0.010194,0.269113,0.33945,0.158002,0.094801,0.093782,0.12946,0.110092,0.074414,0.216106,0.22528,0.0,0.558614,0.075433,0.246687,0.508665,0.0,0.276249,0.076453,0.055046,0.045872,0.148828,0.079511,0.055046,0.018349,0.033639,0.017329,0.115189,0.0316,0.046891,0.104995,0.042813,0.06422,0.035678,0.027523,0.045872,1.152292,0.647299,2.358294,0.0,128.617737,0.575943,0.156983,0.748216,0.195719,0.298675,0.076453,0.109072,0.085627,0.115189,0.116208,0.320082,0.078491,1.0],"sigma":[0.466113,0.490228,0.100448,0.443499,0.473522,0.364743,0.29294,0.291525,0.335708,0.313004,0.262443,0.411587,0.417767,1.0,0.496553,0.264089,0.431083,0.499925,1.0,0.447141,0.265721,0.22807,0.209207,0.355919,0.270534,0.22807,0.134209,0.180299,0.130495,0.319249,0.174934,0.211405,0.306547,0.202436,0.245145,0.185486,0.163601,0.209207,1.655132,0.477811,0.228859,1.0,151.298079,0.494199,0.363784,0.434038,0.396753,0.457677,0.265721,0.31173,0.279812,0.319249,0.320474,0.466508,0.268943,1.0],"model":{"type":"ridge","lambda":0.1,"weights":[8.383443,0.180308,-1.585445,-8.65114,0.433942,1.553475,-0.991194,2.777868,-2.730643,-2.501229,1.55476,-2.679318,-0.521998,0.0,2.660035,-4.976278,-1.974702,6.108383,0.0,0.559658,0.86951,-2.313854,0.338792,2.884219,-1.331571,1.951754,-1.51629,-2.562791,-0.92062,-0.362463,-1.254248,-0.071281,0.752513,1.812222,0.661528,-1.719186,-1.88793,1.430315,13.241723,15.360189,3.764686,0.0,79.595943,72.620314,0.525244,-1.772757,0.637624,-3.545452,-1.522423,2.965167,0.876754,3.227647,1.941841,0.846398,-6.711081,311.711519]},"cv":{"mae":26.46,"rmse":32.39,"r2":0.303,"within10":0.21,"n":981},"cvMode":"grouped-by-school","perLevel":{"985":25.0,"211":28.4,"双一流":24.1,"双非":25.4},"cityTier1":["北京","上海","广州","深圳"],"cityTier2":["成都","杭州","重庆","西安","苏州","武汉","南京","天津","郑州","长沙","东莞","青岛","合肥","佛山","宁波","昆明"],"codes":["085400","085401","085402","085403","085404","085405","085406","085407","085408","085409","085410","085411"],"trainMae":23.62,"trainR2":0.441,"twoStage":{"label":"两阶段（判国家线→期望分）","mae":31.72,"rmse":39.75,"auc":0.719,"shareNational":0.219},"zoneB":["内蒙古","广西","海南","贵州","云南","西藏","甘肃","青海","宁夏","新疆"]};

    function encode(row) {
        return M.spec.map(function (item) {
            var v = item.value;
            switch (item.kind) {
        case "level":
            return String(row.level || "") === v ? 1 : 0;
        case "region":
            return (row.region || "未知") === v ? 1 : 0;
        case "math":
            return (row.math || "未知") === v ? 1 : 0;
        case "zone":
            return M.zoneB.indexOf(row.province || "") >= 0 ? 1 : 0;
        case "cityTier":
            var city = row.city || "";var tier = M.cityTier1.indexOf(city) >= 0 ? "一线": (M.cityTier2.indexOf(city) >= 0 ? "新一线" : "其他");return tier === v ? 1 : 0;
        case "code":
            return String(row.code || "") === v ? 1 : 0;
        case "codeOther":
            return M.codes.indexOf(String(row.code || "")) >= 0 ? 0 : 1;
        case "collegeKw":
            return String(row.college || "").indexOf(v) >= 0 ? 1 : 0;
        case "planLog":
            var raw = row.plan26;var plan = raw === null || raw === undefined || String(raw).trim() === "" ? null : Number(raw);if (!Number.isFinite(plan)) plan = null;return plan === null ? 0 : Math.log1p(plan);
        case "planMissing":
            var raw = row.plan26;var plan = raw === null || raw === undefined || String(raw).trim() === "" ? null : Number(raw);if (!Number.isFinite(plan)) plan = null;return plan === null ? 1 : 0;
        case "tuitionLog":
            var t = Number(row.tuition);var tuition = row.tuition === null || row.tuition === undefined || !Number.isFinite(t) ? null : t;return tuition === null ? 0 : Math.log(tuition / 1000);
        case "tuitionMissing":
            var t = Number(row.tuition);var tuition = row.tuition === null || row.tuition === undefined || !Number.isFinite(t) ? null : t;return tuition === null ? 1 : 0;
        case "score25":
            var s = Number(row.score25);var s25 = row.score25 === null || row.score25 === undefined || !Number.isFinite(s) ? null : s;return s25 === null ? 0 : s25;
        case "score25Missing":
            var s = Number(row.score25);var s25 = row.score25 === null || row.score25 === undefined || !Number.isFinite(s) ? null : s;return s25 === null ? 1 : 0;
        case "exam408":
            return String(row.exam4 || "").indexOf("408") >= 0 ? 1 : 0;
        case "exam4Missing":
            return row.exam4 ? 0 : 1;
        case "dirKw":
            return (String(row.college || "") + " " + String(row.direction || "")).indexOf(v) >= 0 ? 1 : 0;
        case "nonFull":
            return row.programType === "非全日制" ? 1 : 0;
        case "bias":
            return 1;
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
        metrics: {"mae":26.46,"rmse":32.39,"r2":0.303,"within10":0.21,"n":981},
        perLevel: {"985":25.0,"211":28.4,"双一流":24.1,"双非":25.4},
        predict: function (row) { return Math.round(predictRaw(row)); },
        predictRaw: predictRaw,
        encode: encode
    };
})();
