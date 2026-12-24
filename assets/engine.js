/* KYselector V4 纯浏览器推理引擎（与 core/*.py 严格对齐，双击 index.html 即可运行） */
(function (root) {
  "use strict";

  const DATA = root.KYDATA || {};
  const LEVELS = ["985", "211", "双一流", "双非"];
  const RISK_WORDS = { "保守": "保守", "稳": "保守", "求稳": "保守", "冲刺": "进取", "进取": "进取", "冒险": "进取", "均衡": "均衡" };
  const GOAL_WORDS = { "就业": "employment", "工作": "employment", "读博": "phd", "博士": "phd", "求稳": "safe", "名校": "brand" };
  const CITY_HINTS = [
    "北京", "上海", "广州", "深圳", "杭州", "南京", "武汉", "西安", "成都", "重庆", "天津", "苏州",
    "长沙", "合肥", "郑州", "济南", "青岛", "大连", "沈阳", "哈尔滨", "长春", "厦门", "福州", "南昌",
    "昆明", "贵阳", "太原", "石家庄", "兰州", "宁波", "无锡", "常州", "东莞", "佛山", "珠海",
    "江苏", "浙江", "广东", "山东", "湖北", "陕西", "四川", "河南", "湖南", "安徽", "福建", "辽宁",
    "吉林", "黑龙江", "河北", "山西", "江西", "云南", "贵州", "广西", "海南", "甘肃", "新疆", "宁夏",
    "青海", "西藏", "内蒙古", "烟台", "温州", "嘉兴", "绍兴", "徐州",
  ];
  const CODES = {
    "085400": ["电子信息", "大类"], "085401": ["新一代电子信息技术"], "085402": ["通信工程", "通信"],
    "085403": ["集成电路"], "085404": ["计算机技术", "计算机"], "085405": ["软件工程", "软件"],
    "085406": ["控制工程", "控制"], "085407": ["仪器仪表"], "085408": ["光电信息"],
    "085409": ["生物医学工程", "生医"], "085410": ["人工智能", "AI"], "085411": ["大数据"],
    "085412": ["网络与信息安全", "网安", "信息安全"],
  };
  const LEVEL_RANK = { "985": 4, "211": 3, "双一流": 2, "双非": 1 };
  const CODE_NAMES = {};
  Object.keys(CODES).forEach((c) => { CODE_NAMES[c] = CODES[c][0]; });

  // Python round() 采用四舍六入五成双，与 JS Math.round 不同；对齐以保证前后端完全一致
  function pyRound(v) {
    const f = Math.floor(v), d = v - f;
    if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1;
    return Math.round(v);
  }

  function num(v, d) {
    const fallback = d === undefined ? null : d;
    if (v === null || v === undefined || typeof v === "boolean" || String(v).trim() === "") return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function cleanList(values) {
    if (!Array.isArray(values)) return [];
    const seen = new Set(), out = [];
    for (const v of values) {
      const s = v === null || v === undefined ? "" : String(v).trim();
      if (s && !seen.has(s)) { seen.add(s); out.push(s); }
    }
    return out;
  }
  function emptyPrefs() {
    return { cities: [], levels: [], codes: [], keywords: [], risk: "", goal: "", study_mode: "", degree_type: "", math: "", score_hint: null };
  }
  function normalizePrefs(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const out = emptyPrefs();
    out.cities = cleanList(r.cities);
    out.levels = cleanList(r.levels).filter((x) => LEVELS.includes(x));
    out.codes = cleanList(r.codes).filter((x) => Object.prototype.hasOwnProperty.call(CODES, x));
    out.keywords = cleanList(r.keywords).slice(0, 6);
    const risk = String(r.risk || "").trim();
    out.risk = ["保守", "均衡", "进取"].includes(risk) ? risk : "";
    const goal = String(r.goal || "").trim();
    out.goal = ["employment", "phd", "safe", "brand"].includes(goal) ? goal : "";
    const mode = String(r.study_mode || "").trim();
    out.study_mode = ["全日制", "非全日制"].includes(mode) ? mode : "";
    const degree = String(r.degree_type || "").trim();
    out.degree_type = ["专业学位", "学术学位"].includes(degree) ? degree : "";
    const math = String(r.math || "").trim();
    out.math = ["数一", "数二", "数三"].includes(math) ? math : "";
    const score = num(r.score_hint, null);
    out.score_hint = score !== null && score >= 0 && score <= 500 ? pyRound(score) : null;
    return out;
  }

  function localParse(text) {
    const t = String(text || "");
    const p = emptyPrefs();
    p.cities = Array.from(new Set(CITY_HINTS.filter((c) => t.includes(c)))).slice(0, 6);
    p.levels = LEVELS.filter((lv) => t.includes(lv));
    const found = [];
    for (const [code, words] of Object.entries(CODES)) {
      if (t.includes(code) || words.some((w) => t.includes(w))) found.push(code);
    }
    p.codes = found.slice(0, 4);
    for (const [word, risk] of Object.entries(RISK_WORDS)) {
      if (t.includes(word)) { p.risk = risk; break; }
    }
    for (const [word, goal] of Object.entries(GOAL_WORDS)) {
      if (t.includes(word)) { p.goal = goal; break; }
    }
    if (t.includes("非全日制")) p.study_mode = "非全日制";
    else if (t.includes("全日制")) p.study_mode = "全日制";
    if (t.includes("学硕") || t.includes("学术学位")) p.degree_type = "学术学位";
    else if (t.includes("专硕") || t.includes("专业学位")) p.degree_type = "专业学位";
    const negMath = t.replace(/(?:不想考|不考|别考|避开考|不想要|不要|避开|不)\s*数[一二三]/g, "");
    for (const m of ["数一", "数二", "数三"]) {
      if (negMath.includes(m)) { p.math = m; break; }
    }
    const scoreText = t.replace(/08\d{4}|[0-9]{6}/g, " ");
    const candidates = [];
    const re = /(?<!\d)([2-4]\d{2})(?!\d)/g;
    let m;
    while ((m = re.exec(scoreText)) !== null) candidates.push(parseInt(m[1], 10));
    const valid = candidates.filter((v) => v >= 250 && v <= 460);
    if (valid.length) p.score_hint = valid[valid.length - 1];
    return p;
  }

  function buildPrompt(text) {
    return (
      "你是考研择校助手。请把考生的自然语言需求解析成结构化偏好 JSON，只输出一个 JSON 对象，" +
      "不要解释、不要 markdown。字段与取值约束如下（不确定就留空字符串或空数组）：\n" +
      "{\n" +
      '  "cities": ["城市或省份"],\n' +
      '  "levels": ["985"|"211"|"双一流"|"双非"],\n' +
      '  "codes": ["085400".."085412"],\n' +
      '  "keywords": ["专业方向关键词"],\n' +
      '  "risk": ""|"保守"|"均衡"|"进取",\n' +
      '  "goal": ""|"employment"|"phd"|"safe"|"brand",\n' +
      '  "study_mode": ""|"全日制"|"非全日制",\n' +
      '  "degree_type": ""|"专业学位"|"学术学位",\n' +
      '  "math": ""|"数一"|"数二"|"数三",\n' +
      '  "score_hint": null 或 预估初试总分整数\n' +
      "}\n" +
      "禁止输出任何院校分数线、录取概率或建议结论。需求原文：\n" + String(text)
    );
  }

  async function cloudParse(text, apiKey, baseUrl) {
    const key = String(apiKey || "").trim();
    if (!key) throw new Error("缺少 API key");
    const base = String(baseUrl || "https://api.deepseek.com").replace(/\/+$/, "");
    if (!/^https?:\/\//.test(base)) throw new Error("API 地址非法");
    const endpoint = base.endsWith("/chat/completions") ? base : base + "/chat/completions";
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    let resp;
    try {
      resp = await fetch(endpoint, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
        body: JSON.stringify({
          model: "deepseek-chat",
          messages: [
            { role: "system", content: "只输出符合要求的单个 JSON 对象，不要额外文字。" },
            { role: "user", content: buildPrompt(text) },
          ],
          temperature: 0,
          stream: false,
          response_format: { type: "json_object" },
        }),
      });
    } catch (e) {
      throw new Error("API 调用超时或网络不可达");
    } finally {
      clearTimeout(timer);
    }
    if (!resp.ok) throw new Error("API 返回 HTTP " + resp.status);
    let body;
    try { body = await resp.json(); } catch (e) { throw new Error("API 返回内容不是合法 JSON"); }
    try {
      const content = body.choices[0].message.content;
      const parsed = JSON.parse(content);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad");
      return normalizePrefs(parsed);
    } catch (e) {
      throw new Error("API 返回内容不是 JSON 对象");
    }
  }

  async function aiSuggest(payload, apiKey, baseUrl) {
    const key = String(apiKey || "").trim();
    if (!key) return { engine: "no_key", error: "未配置 API Key" };
    const p = payload || {};
    const prefs = p.prefs || {};
    const est = p.interval || {};
    const lines = (p.ranked || []).slice(0, 8).map((r, i) => {
      const c = r.card || r;
      return `${i + 1}. ${c.school}（${c.level || ""} · ${c.city || c.province || ""} · ${c.code || ""} ${c.code_name || c.direction || ""} · 2026参考分 ${c.score26 != null ? c.score26 : "—"} · ${r.tier || ""}）`;
    }).join("\n");
    const prompt = (
      "你是考研择校顾问。根据下面已由本地模型算出的结构化结果，给考生写一份简洁、可执行的「综合建议 + 复习计划」。\n" +
      "严格要求：\n" +
      "1. 只能提及下面给出的院校与分数，禁止新增院校、禁止编造或改动任何分数线、禁止给出录取概率或百分比。\n" +
      "2. 不要堆免责声明、不要写「非官方」「仅供参考」这类套话，直接给有用判断。\n" +
      "3. 复习计划要结合距初试天数与每天有效学习时长，按数学/英语/政治/专业课四科给具体动作。\n" +
      "4. 语言紧凑：每条择校建议不超过 60 字，每科 action 不超过 90 字、focus 不超过 40 字。\n" +
      "5. 只输出一个 JSON 对象，不要 markdown，字段如下：\n" +
      '{"summary":"两三句总体判断","school_advice":["建议1","建议2","建议3"],' +
      '"study_plan":[{"subject":"数学","action":"这一阶段具体做什么","focus":"最该补的薄弱点"}],' +
      '"risk_notes":["一句关键提醒"]}\n\n' +
      `偏好：${JSON.stringify(prefs)}\n` +
      `预估初试总分：p10 ${est.p10 || "—"} / p50 ${est.p50 || "—"} / p90 ${est.p90 || "—"}\n` +
      `距初试天数：${p.daysLeft != null ? p.daysLeft : "未知"} 天；每天有效学习时长：${p.dailyHours != null ? p.dailyHours : 6} 小时\n` +
      `硬约束匹配情况：完全匹配 ${p.strictCount != null ? p.strictCount : "—"} 条${p.relaxed ? "，已放宽「" + p.relaxed + "」" : ""}\n` +
      "本地模型推荐清单（按适配度排序）：\n" + (lines || "（无）")
    );
    const base = String(baseUrl || "https://api.deepseek.com").replace(/\/+$/, "");
    if (!/^https?:\/\//.test(base)) return { engine: "error", error: "API 地址非法" };
    const endpoint = base.endsWith("/chat/completions") ? base : base + "/chat/completions";
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 35000);
    let resp;
    try {
      resp = await fetch(endpoint, {
        method: "POST", signal: ctrl.signal,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
        body: JSON.stringify({
          model: "deepseek-chat",
          messages: [
            { role: "system", content: "只输出符合要求的单个 JSON 对象，不要额外文字。" },
            { role: "user", content: prompt },
          ],
          temperature: 0.3, max_tokens: 1200, stream: false,
          response_format: { type: "json_object" },
        }),
      });
    } catch (e) {
      return { engine: "error", error: "API 调用超时或网络不可达" };
    } finally {
      clearTimeout(timer);
    }
    if (!resp.ok) return { engine: "error", error: "API 返回 HTTP " + resp.status };
    let body;
    try { body = await resp.json(); } catch (e) { return { engine: "error", error: "API 返回内容不是合法 JSON" }; }
    try {
      const data = JSON.parse(body.choices[0].message.content);
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("bad");
      return { engine: "cloud_api", data, usage: body.usage || null };
    } catch (e) {
      return { engine: "error", error: "API 返回内容不是 JSON 对象" };
    }
  }

  async function parse(text, apiKey, baseUrl) {
    const t = String(text || "").trim();
    if (apiKey) {
      try {
        const prefs = await cloudParse(t, apiKey, baseUrl);
        return { engine: "cloud_api", preferences: prefs, error: null };
      } catch (e) {
        return { engine: "local_fallback", preferences: localParse(t), error: e.message || String(e) };
      }
    }
    return { engine: "local_fallback", preferences: localParse(t), error: null };
  }

  function estimateFeatures(profile) {
    const p = profile && typeof profile === "object" ? profile : {};
    const gpa = num(p.gpa, 0), scale = num(p.gpa_scale, 4) || 4;
    const gpaNorm = gpa > 0 ? (gpa / scale) * 4 : 3;
    const cet4 = num(p.cet4, 0), cet6 = num(p.cet6, 0);
    const math = num(p.math_score, 0), linear = num(p.linear_score, 0), major = num(p.major_score, 0);
    const hours = num(p.daily_hours, 0), days = num(p.days_left, 180), mock = num(p.mock_score, 0);
    const progress = ["progress_math", "progress_english", "progress_politics", "progress_major"]
      .reduce((s, k) => s + num(p[k], 0), 0) / 400;
    return {
      gpa_norm: gpaNorm,
      cet4: cet4 > 0 ? cet4 / 710 : 0,
      cet6: cet6 > 0 ? cet6 / 710 : 0,
      math_score: math > 0 ? math / 100 : 0,
      linear_score: linear > 0 ? linear / 100 : 0,
      major_score: major > 0 ? major / 100 : 0,
      daily_hours: hours / 10,
      days_left: days / 365,
      progress: progress,
      mock: mock > 0 ? mock / 500 : 0,
      has_mock: mock > 0 ? 1 : 0,
    };
  }

  function dot(w, x) {
    let s = 0;
    for (const k of Object.keys(x)) s += (w[k] || 0) * x[k];
    return s + (w["__bias__"] || 0);
  }

  function predict(profile) {
    const model = DATA.estimate;
    const x = estimateFeatures(profile);
    let center = dot(model.p50, x);
    let p10 = dot(model.p10, x);
    let p90 = dot(model.p90, x);
    if (p10 > center) p10 = center;
    if (p90 < center) p90 = center;
    const mock = num((profile && typeof profile === "object" ? profile : {}).mock_score, 0);
    let anchored = false;
    if (mock && mock >= 180 && mock <= 500) {
      center = 0.85 * mock + 0.15 * center;
      const half = Math.max(14, (p90 - p10) / 2);
      p10 = center - half;
      p90 = center + half;
      anchored = true;
    }
    const lo = (model.bounds || [240, 460])[0], hi = (model.bounds || [240, 460])[1];
    const clamp = (v) => pyRound(Math.max(lo, Math.min(hi, v)));
    return {
      p10: clamp(p10), p50: clamp(center), p90: clamp(p90),
      anchored_on_mock: anchored,
      model: model.name || "quantile-linear-v1",
      note: model.note || "",
    };
  }

  function candidates() {
    return (DATA.schools || []).filter((r) => r && num(r.score26, null) !== null);
  }

  function cityMatch(row, cities) {
    if (!cities || !cities.length) return 0;
    const place = String(row.province || "") + String(row.city || "");
    return cities.some((c) => place.includes(c)) ? 1 : 0;
  }
  function levelMatch(row, levels) {
    if (!levels || !levels.length) return 0;
    return levels.includes(String(row.level || "")) ? 1 : 0;
  }
  function codeMatch(row, codes) {
    if (!codes || !codes.length) return 0;
    return codes.includes(String(row.code || "")) ? 1 : 0;
  }
  function keywordMatch(row, keywords) {
    if (!keywords || !keywords.length) return 0;
    const blob = ["school", "college", "direction", "dirName", "code"].map((k) => String(row[k] || "")).join(" ");
    return keywords.some((k) => blob.includes(k)) ? 1 : 0;
  }
  function mathMatch(row, pref) {
    if (!pref) return 0;
    const m = String(row.math || "");
    if (!m || m === "未知") return 0;
    return m === pref ? 1 : -1;
  }

  function decisionFeatures(row, prefs, interval) {
    const p = prefs || {};
    const cities = p.cities || [], levels = p.levels || [], codes = p.codes || [], keywords = p.keywords || [];
    const risk = p.risk || "均衡", goal = p.goal || "", mode = p.study_mode || "", degree = p.degree_type || "";
    const mathPref = p.math || "";
    const score26 = num(row.score26, 0);
    const p50 = num((interval || {}).p50, 0), p10 = num((interval || {}).p10, 0), p90 = num((interval || {}).p90, 0);
    const hasInterval = p50 > 0 ? 1 : 0;
    const margin = hasInterval ? (p50 - score26) / 100 : 0;
    const marginP10 = hasInterval ? (p10 - score26) / 100 : 0;
    const marginP90 = hasInterval ? (p90 - score26) / 100 : 0;
    const riskSign = { "保守": 1, "均衡": 0, "进取": -1 }[risk] || 0;
    const levelRank = (LEVEL_RANK[String(row.level || "")] || 0) / 4;
    const plan = num(row.plan26, 0) / 100;
    const source = String(row.source || "");
    const sourceOk = ["官网", "院系官网", "官网复试方案"].includes(source) ? 1 : 0;
    return [
      cityMatch(row, cities), levelMatch(row, levels), codeMatch(row, codes), keywordMatch(row, keywords),
      mathMatch(row, mathPref),
      mode && String(row.note || "").includes(mode) ? 1 : 0,
      degree && String(row.note || "").includes(degree) ? 1 : 0,
      goal === "brand" ? 1 : 0,
      goal === "safe" ? 1 : 0,
      hasInterval, margin, marginP10, marginP90,
      hasInterval ? riskSign * margin : 0,
      score26 / 500, levelRank, Math.min(plan, 2) / 2, sourceOk,
    ];
  }

  function layer(inp, w, b, act) {
    return w.map((rowW, j) => act(b[j] + rowW.reduce((s, v, i) => s + inp[i] * v, 0)));
  }
  function forward(model, x) {
    const h1 = layer(x, model.w1, model.b1, Math.tanh);
    const h2 = layer(h1, model.w2, model.b2, Math.tanh);
    return h2.reduce((s, v, i) => s + v * model.w3[i], model.b3);
  }
  function isThresholdLine(row) {
    const s = num(row.score26, null);
    const note = String(row.note || "");
    return (s !== null && Math.round(s) === 264) ||
      ["国家线", "校线", "复试基本要求", "复试考核基本要求"].some((k) => note.includes(k));
  }

  function filterCandidates(rows, prefs, minKeep) {
    const p = prefs || {};
    const cities = p.cities || [], levels = p.levels || [], codes = p.codes || [];
    const keywords = p.keywords || [], mathPref = p.math || "";
    const keep = minKeep === undefined ? 6 : minKeep;
    const match = (row, uC, uL, uCode, uM, uKw) => {
      if (uC && cities.length && !cityMatch(row, cities)) return false;
      if (uL && levels.length && !levelMatch(row, levels)) return false;
      if (uCode && codes.length && !codeMatch(row, codes)) return false;
      if (uKw && keywords.length && !keywordMatch(row, keywords)) return false;
      if (uM && mathPref) {
        const m = String(row.math || "");
        if (m && m !== "未知" && m !== mathPref) return false;
      }
      return true;
    };
    const stages = [
      [true, true, true, true, true, ""],
      [false, true, true, true, true, "城市"],
      [false, false, true, true, true, "城市、层次"],
      [false, false, true, false, false, "城市、层次、数学科目"],
      [false, false, false, false, false, "城市、层次、方向、数学科目"],
    ];
    const strict = rows.filter((r) => match(r, true, true, true, true, true)).length;
    for (let i = 0; i < stages.length; i++) {
      const [uC, uL, uCode, uM, uKw, relaxed] = stages[i];
      const sub = rows.filter((r) => match(r, uC, uL, uCode, uM, uKw));
      if (sub.length >= keep || i === stages.length - 1) return [sub, relaxed, strict];
    }
    return [rows, stages[stages.length - 1][5], strict];
  }

  function tier(row, interval) {
    const s = num(row.score26, null), p50 = num((interval || {}).p50, null);
    if (s === null || !p50) return ["参考", "缺少个人预估分，仅按偏好匹配排序"];
    if (isThresholdLine(row)) return ["参考", `${pyRound(s)} 分为复试基本要求/国家线口径，不用于冲稳保分档`];
    const margin = p50 - s;
    if (margin < -3) return ["冲刺", `预估分 ${pyRound(p50)} 低于该校参考分 ${pyRound(s)} 约 ${pyRound(s - p50)} 分`];
    if (margin <= 15) return ["稳妥", `预估分 ${pyRound(p50)} 与该校参考分 ${pyRound(s)} 接近（差 ${margin >= 0 ? "+" : ""}${pyRound(margin)} 分）`];
    return ["保底", `预估分 ${pyRound(p50)} 高于该校参考分 ${pyRound(s)} 约 ${pyRound(margin)} 分`];
  }
  function reasons(row, prefs, interval) {
    const p = prefs || {}, out = [];
    if (p.cities && p.cities.length && cityMatch(row, p.cities)) out.push("地区匹配（" + (row.city || row.province) + "）");
    if (p.levels && p.levels.length && levelMatch(row, p.levels)) out.push("层次匹配（" + row.level + "）");
    if (p.codes && p.codes.length && codeMatch(row, p.codes)) out.push("方向匹配（" + (CODE_NAMES[String(row.code)] || row.code) + "）");
    if (p.keywords && p.keywords.length && keywordMatch(row, p.keywords)) out.push("专业关键词匹配");
    if (p.math && mathMatch(row, p.math) > 0) out.push("数学科目匹配（" + row.math + "）");
    const t = tier(row, interval);
    out.push(t[1]);
    if (!out.length) out.push("2026 参考分 " + pyRound(row.score26) + "，" + (row.level || "") + " · " + (row.province || ""));
    return out;
  }
  function publicCard(row) {
    return {
      school: row.school, college: row.college, code: row.code,
      code_name: CODE_NAMES[String(row.code)] || "",
      direction: row.direction || row.dirName,
      level: row.level, province: row.province, city: row.city,
      score26: row.score26, score25: row.score25, plan26: row.plan26,
      math: row.math, exams: row.exams, major_exam: row.major_exam, mathNote: row.mathNote,
      tier: row.tier, source: row.source, url: row.url,
    };
  }

  function buildDecision(prefs, interval, topN) {
    const model = DATA.decision;
    const p = prefs || {};
    const top_n = topN || 12;
    const allRows = candidates();
    const [rows, relaxed, strictCount] = filterCandidates(allRows, p);
    const scored = rows.map((row) => {
      const x = decisionFeatures(row, p, interval);
      let fit = forward(model, x);
      if (isThresholdLine(row)) fit -= 0.15;
      const t = tier(row, interval);
      return {
        fit: pyRound(fit * 100) / 100,
        tier: t[0],
        card: publicCard(row),
        reasons: reasons(row, p, interval),
      };
    });
    scored.sort((a, b) => (b.fit - a.fit) || ((b.card.score26 || 0) - (a.card.score26 || 0)));
    const perTier = Math.max(3, Math.floor(top_n / 3));
    const buckets = { "冲刺": [], "稳妥": [], "保底": [], "参考": [] };
    const used = new Set();
    for (const name of ["冲刺", "稳妥", "保底", "参考"]) {
      let picked = 0;
      for (const item of scored) {
        if (item.tier !== name) continue;
        const key = [item.card.school, item.card.code, item.card.score26].join("|");
        if (used.has(key)) continue;
        buckets[name].push(item.card);
        used.add(key);
        if (++picked >= perTier) break;
      }
    }
    return {
      model: model.name || "decision-mlp-v1",
      engine: "constrained_trained_mlp",
      total_candidates: allRows.length,
      strict_count: strictCount,
      relaxed: relaxed,
      ranked: scored.slice(0, top_n),
      buckets: buckets,
      preferences: p,
      score_interval: interval,
      note: model.note || "",
    };
  }

  const api = { DATA, localParse, normalizePrefs, parse, aiSuggest, predict, estimateFeatures, buildDecision, decisionFeatures, forward, tier, reasons, isThresholdLine, filterCandidates };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.KYEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
