/* 自训练参考分模型 —— 由 train_score_model.py 生成，请勿手工修改。
 * 训练数据：data/all.json 中 981 条有 2026 参考分的招生方向
 * 模型：岭回归，43 维标准化特征
 * 5 折交叉验证：MAE 27.95 / RMSE 33.5 / R² 0.254（均值基线 MAE 33.01）
 * 用途：官网未公布 2026 参考分时给出估计值，并在界面标注为「模型估计」。
 */
(() => {
  "use strict";
  const M = {"version":1,"trainedAt":"2026-11-30","n":981,"spec":[{"name":"level=985","kind":"level","value":"985"},{"name":"level=211","kind":"level","value":"211"},{"name":"level=双一流","kind":"level","value":"双一流"},{"name":"level=双非","kind":"level","value":"双非"},{"name":"region=华东","kind":"region","value":"华东"},{"name":"region=华北","kind":"region","value":"华北"},{"name":"region=西南","kind":"region","value":"西南"},{"name":"region=西北","kind":"region","value":"西北"},{"name":"region=华中","kind":"region","value":"华中"},{"name":"region=华南","kind":"region","value":"华南"},{"name":"region=东北","kind":"region","value":"东北"},{"name":"math=数一","kind":"math","value":"数一"},{"name":"math=数二","kind":"math","value":"数二"},{"name":"math=未知","kind":"math","value":"未知"},{"name":"math=未标注","kind":"math","value":""},{"name":"zone=B","kind":"zone","value":"B"},{"name":"city=一线","kind":"cityTier","value":"一线"},{"name":"city=新一线","kind":"cityTier","value":"新一线"},{"name":"city=其他","kind":"cityTier","value":"其他"},{"name":"code=085400","kind":"code","value":"085400"},{"name":"code=085401","kind":"code","value":"085401"},{"name":"code=085402","kind":"code","value":"085402"},{"name":"code=085403","kind":"code","value":"085403"},{"name":"code=085404","kind":"code","value":"085404"},{"name":"code=085405","kind":"code","value":"085405"},{"name":"code=085406","kind":"code","value":"085406"},{"name":"code=085407","kind":"code","value":"085407"},{"name":"code=085408","kind":"code","value":"085408"},{"name":"code=085409","kind":"code","value":"085409"},{"name":"code=085410","kind":"code","value":"085410"},{"name":"code=085411","kind":"code","value":"085411"},{"name":"code=其他","kind":"codeOther","value":null},{"name":"college含人工智能","kind":"collegeKw","value":"人工智能"},{"name":"college含集成电路","kind":"collegeKw","value":"集成电路"},{"name":"college含软件","kind":"collegeKw","value":"软件"},{"name":"college含卓越工程师","kind":"collegeKw","value":"卓越工程师"},{"name":"college含网络空间安全","kind":"collegeKw","value":"网络空间安全"},{"name":"college含通信","kind":"collegeKw","value":"通信"},{"name":"log1p(plan)","kind":"planLog","value":null},{"name":"plan缺失","kind":"planMissing","value":null},{"name":"log(tuition)","kind":"tuitionLog","value":null},{"name":"tuition缺失","kind":"tuitionMissing","value":null},{"name":"bias","kind":"bias","value":null}],"mu":[0.31906218144750254,0.4016309887869521,0.010193679918450561,0.2691131498470948,0.3394495412844037,0.1580020387359837,0.12945973496432212,0.11009174311926606,0.09480122324159021,0.09378185524974515,0.0744138634046891,0.2161060142711519,0.2252803261977574,0.07237512742099898,0.48623853211009177,0.07543323139653414,0.24668705402650357,0.5178389398572885,0.23547400611620795,0.2762487257900102,0.0764525993883792,0.05504587155963303,0.045871559633027525,0.1488277268093782,0.07951070336391437,0.05504587155963303,0.01834862385321101,0.03363914373088685,0.017329255861365953,0.11518858307849134,0.03160040774719674,0.046890927624872576,0.10499490316004077,0.04281345565749235,0.06422018348623854,0.03567787971457696,0.027522935779816515,0.045871559633027525,1.1522916473692881,0.6472986748216106,2.358293588851171,0.0],"sigma":[0.46611318992007356,0.4902280465589158,0.10044784123200837,0.4434988866124365,0.4735224917638184,0.36474291561490063,0.3357080755467322,0.31300407539875036,0.2929401838490052,0.29152498842408014,0.262443213548908,0.4115874206860444,0.41776680196730254,0.2591080244836003,0.49981058612389556,0.2640891118497889,0.43108299827553886,0.49968167089134985,0.42429470720218937,0.4471413280937118,0.26572090515264163,0.22806977788359903,0.20920650001818944,0.3559185785290399,0.2705341963865021,0.22806977788359972,0.1342086131956677,0.18029850731478556,0.13049502960901424,0.3192493906131375,0.17493376454363438,0.21140522351955265,0.3065468536300019,0.202436320042024,0.24514475625481247,0.18548576391100344,0.16360141743235748,0.20920650001818863,1.6551316101215134,0.477810737003471,0.22885931225106432,1.0],"model":{"type":"ridge","lambda":0.1,"weights":[9.978807355800685,0.888409915677575,-3.0819462823422117,-10.771621935151835,0.8206153825688703,0.8285052692232472,-3.578581798178328,-1.9050295985192434,0.45580467954950304,2.0688724433347883,1.4106596326326257,-3.146460995901717,0.21079629015177556,-1.7707720905985376,3.3328652462469956,-6.3071888360658495,-3.389101863382915,4.58446665814288,-1.9556920062294634,0.27970195315083884,1.1075804496488832,1.4802348893270088,-1.1976015121124481,0.9080475532277739,-1.159721252153764,3.3435671629212456,-1.492309229099528,-2.998567582147086,-0.9884730320720025,-0.7470935785080297,-2.275115813555163,1.078378324082358,1.0144565355726145,1.250908349256437,2.5804943649761474,-1.7842690442478963,-1.153639350479193,2.497404877619522,16.39698989482695,18.376871980649412,4.589460040785261,0.0,311.7115188583082]},"cv":{"mae":27.95,"rmse":33.5,"r2":0.254,"within10":0.197,"n":981},"perLevel":{"985":{"n":313,"mae":25.7},"211":{"n":394,"mae":29.9},"双一流":{"n":10,"mae":14.4},"双非":{"n":264,"mae":24.1}},"cityTier1":["北京","上海","广州","深圳"],"cityTier2":["成都","杭州","重庆","武汉","西安","苏州","天津","南京","长沙","郑州","东莞","青岛","沈阳","宁波","昆明","合肥"],"codes":["085400","085401","085402","085403","085404","085405","085406","085407","085408","085409","085410","085411"],"trainMae":26.85,"trainR2":0.31};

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
