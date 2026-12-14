(() => {
  "use strict";

  const DATA_URL = "./data/all.json";
  const CHAT_ENDPOINT = "./api/chat";
  const HEALTH_ENDPOINT = "./api/health";
  const DIRECT_API_URL = "https://api.deepseek.com/chat/completions";
  const DIRECT_MODEL = "deepseek-chat";
  const KEY_STORAGE = "ky-user-key";
  const MIN_POOL = 3;
  const POOL_LIMIT = 45;
  const CATEGORIES = ["冲", "稳", "保"];

  const LEVEL_ORDER = { 985: 4, 211: 3, 双一流: 2, 双非: 1 };
  const LEVEL_LABEL = { 985: "985", 211: "211", 双一流: "双一流", 双非: "双非" };

  // 自训练参考分模型（score-model.js，训练脚本 train_score_model.py）：
  // 官网未公布 2026 参考分时，用院校属性估计一个参考分，界面上一律标注「模型估计」。
  function modelScore(row) {
    if (!row) return null;
    if (Number.isFinite(row.score26)) return row.score26;
    if (Number.isFinite(row.__scoreEst)) return row.__scoreEst;
    const model = window.KYScoreModel;
    const value = model && typeof model.predict === "function" ? model.predict(row) : null;
    if (Number.isFinite(value)) row.__scoreEst = value;
    return Number.isFinite(value) ? value : null;
  }

  function isEstimated(row) {
    return !Number.isFinite(row?.score26) && Number.isFinite(modelScore(row));
  }

  function scoreLabel(row) {
    const value = modelScore(row);
    return Number.isFinite(value) ? `${formatScore(value)}${isEstimated(row) ? "（模型估计）" : ""}` : "暂无";
  }

  // 上岸概率：把参考分视为「以模型预测为中心、σ = 交叉验证 RMSE 的正态分布」，
  // 概率 = P(真实参考分 ≤ 你的估分)。冲/稳/保因此直接对应概率高低，
  // 不再使用拍脑袋的固定分差（V1 的 8/36 分差与模型误差 28 分并不匹配）。
  function modelRmse() {
    const metrics = window.KYScoreModel && window.KYScoreModel.metrics;
    const value = metrics && Number(metrics.rmse);
    return Number.isFinite(value) && value > 5 ? value : 34;
  }

  function modelMae() {
    const metrics = window.KYScoreModel && window.KYScoreModel.metrics;
    const value = metrics && Number(metrics.mae);
    return Number.isFinite(value) ? value : 30;
  }

  function normalCdf(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const tail =
      0.3989422804 *
      Math.exp((-z * z) / 2) *
      t *
      (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - tail : tail;
  }

  function reachProbability(row, estimate) {
    const score = modelScore(row);
    if (!Number.isFinite(score) || !Number.isFinite(estimate)) return null;
    return clamp(normalCdf((estimate - score) / modelRmse()), 0.02, 0.98);
  }

  function probabilityText(probability) {
    if (!Number.isFinite(probability)) return "";
    const pct = clamp(Math.round((probability * 100) / 5) * 5, 2, 98);
    return `${pct}%`;
  }

  const el = {
    form: document.querySelector("#advisor-form"),
    submit: document.querySelector("#advisor-submit"),
    reset: document.querySelector("#advisor-reset"),
    formError: document.querySelector("#form-error"),
    results: document.querySelector("#advisor-results"),
    loading: document.querySelector("#advisor-loading"),
    output: document.querySelector("#advisor-output"),
    summary: document.querySelector("#advisor-summary"),
    cards: document.querySelector("#advisor-cards"),
    overall: document.querySelector("#advisor-overall"),
    modeChip: document.querySelector("#result-mode"),
    apiMode: document.querySelector("#api-mode"),
    apiKey: document.querySelector("#api-key-input"),
    apiSave: document.querySelector("#api-key-save"),
    apiClear: document.querySelector("#api-key-clear"),
  };

  let records = [];
  let dataReady = false;
  let running = false;
  let backend = { reachable: false, configured: false, checked: false };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function num(value) {
    if (value === null || value === undefined) return null;
    const trimmed = String(value).trim();
    if (trimmed === "") return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }

  function normSchool(name) {
    return String(name || "")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .replace(/[\s\u3000·]/g, "");
  }

  function splitKeywords(value) {
    return String(value || "")
      .split(/[,，、;；/\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function asList(value, limit = 4) {
    let list = [];
    if (Array.isArray(value)) {
      list = value;
    } else if (typeof value === "string" && value.trim()) {
      list = value.split(/\n|；|;/);
    }
    return list
      .map((item) => String(item || "").trim().replace(/^[-•·\d.、\s]+/, ""))
      .filter(Boolean)
      .slice(0, limit)
      .map((item) => (item.length > 160 ? `${item.slice(0, 160)}…` : item));
  }

  function formatScore(value) {
    return Number.isFinite(value) ? String(value) : "暂无";
  }

  async function loadDataset() {
    if (Array.isArray(window.KY_DATA) && window.KY_DATA.length) {
      records = window.KY_DATA;
      dataReady = true;
      return;
    }

    try {
      const response = await fetch(DATA_URL);
      if (!response.ok) throw new Error(`读取数据失败：HTTP ${response.status}`);
      const payload = await response.json();
      if (!Array.isArray(payload)) throw new Error("数据格式不正确：预期 all.json 为数组");
      records = payload;
      dataReady = true;
    } catch (error) {
      dataReady = false;
      showFormError(`${error.message}。请通过本地 HTTP 服务打开页面，并确认 data/all.json 存在。`);
    }
  }

  /* ---------------- AI 后端 / 本地 Key ---------------- */

  function getLocalKey() {
    const typed = el.apiKey ? el.apiKey.value.trim() : "";
    if (typed) return typed;
    try {
      return (localStorage.getItem(KEY_STORAGE) || "").trim();
    } catch (error) {
      return "";
    }
  }

  async function checkBackend() {
    if (window.location.protocol === "file:") {
      backend = { reachable: false, configured: false, checked: true, offline: true };
      updateBackendChip();
      return backend;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(HEALTH_ENDPOINT, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      backend = { reachable: true, configured: Boolean(data.configured), checked: true };
    } catch (error) {
      backend = { reachable: false, configured: false, checked: true };
    } finally {
      clearTimeout(timer);
    }
    updateBackendChip();
    return backend;
  }

  function updateBackendChip() {
    const localKey = getLocalKey();
    el.apiMode.classList.toggle("mode-chip-ai", Boolean(backend.configured || localKey));
    if (backend.configured) {
      el.apiMode.textContent = "服务端 AI（Key 不经过页面）";
    } else if (localKey) {
      el.apiMode.textContent = "本地 Key · 直连 AI";
    } else if (backend.offline) {
      el.apiMode.textContent = "离线 · 本地规则";
    } else if (backend.reachable) {
      el.apiMode.textContent = "后端未配置 Key · 本地规则";
    } else {
      el.apiMode.textContent = "未连接后端 · 本地规则";
    }
  }

  if (el.apiKey && el.apiSave && el.apiClear) {
    el.apiSave.addEventListener("click", () => {
      const key = el.apiKey.value.trim();
      try {
        if (key) localStorage.setItem(KEY_STORAGE, key);
        else localStorage.removeItem(KEY_STORAGE);
        showFormError("");
      } catch (error) {
        showFormError("浏览器不允许保存 Key，请每次使用时重新填写。");
      }
      updateBackendChip();
    });

    el.apiClear.addEventListener("click", () => {
      el.apiKey.value = "";
      try {
        localStorage.removeItem(KEY_STORAGE);
      } catch (error) {
        console.warn("清除失败", error);
      }
      updateBackendChip();
    });

    try {
      el.apiKey.value = localStorage.getItem(KEY_STORAGE) || "";
    } catch (error) {
      el.apiKey.value = "";
    }
    el.apiKey.addEventListener("input", updateBackendChip);
  }

  /* ---------------- 表单 ---------------- */

  const rangeFields = [
    ["progress-math", "progress-math-value"],
    ["progress-english", "progress-english-value"],
    ["progress-politics", "progress-politics-value"],
    ["progress-major", "progress-major-value"],
  ];

  rangeFields.forEach(([inputId, outputId]) => {
    const input = document.querySelector(`#${inputId}`);
    const output = document.querySelector(`#${outputId}`);
    const sync = () => {
      output.textContent = `${input.value}%`;
    };
    input.addEventListener("input", sync);
    sync();
  });

  function readProfile() {
    const levels = [...document.querySelectorAll('input[name="levels"]:checked')].map((item) => item.value);
    const value = (id) => document.querySelector(`#${id}`).value.trim();
    return {
      targetYear: 2028,
      undergrad: {
        school: value("undergrad-school"),
        major: value("undergrad-major"),
        gpa: num(value("gpa")),
        gpaScale: Number(value("gpa-scale")) || 4,
      },
      english: {
        cet4: num(value("cet4")),
        cet6: num(value("cet6")),
      },
      courseScores: {
        advancedMath: num(value("math-score")),
        linearAlgebra: num(value("linear-score")),
        majorCourse: num(value("major-score")),
      },
      progress: {
        math: Number(value("progress-math")),
        english: Number(value("progress-english")),
        politics: Number(value("progress-politics")),
        major: Number(value("progress-major")),
      },
      dailyHours: num(value("daily-hours")),
      predictedScore: num(value("predicted-score")),
      preferences: {
        cities: splitKeywords(value("target-city")),
        codes: value("target-code") ? [value("target-code")] : [],
        levels,
        goal: value("goal"),
        notes: value("notes"),
      },
    };
  }

  function validateProfile(profile) {
    const hasAcademic =
      profile.undergrad.gpa !== null ||
      profile.courseScores.advancedMath !== null ||
      profile.courseScores.linearAlgebra !== null ||
      profile.courseScores.majorCourse !== null;
    const hasProgress = Object.values(profile.progress).some((item) => item > 0);
    if (!hasAcademic && !hasProgress && profile.predictedScore === null) {
      return "请至少填写一项学业成绩、复习进度或自估分数，否则无法判断你的水平。";
    }
    return "";
  }

  /* ---------------- 候选池 ---------------- */

  function estimateScore(profile) {
    const { courseScores, english, undergrad, progress, dailyHours } = profile;
    let score = 286;

    if (english.cet6 !== null && english.cet6 >= 425) score += 18;
    else if (english.cet4 !== null && english.cet4 >= 425) score += 11;
    else if (english.cet4 !== null && english.cet4 > 0) score += 4;

    if (undergrad.gpa !== null && undergrad.gpa > 0) {
      const ratio = clamp(undergrad.gpa / undergrad.gpaScale, 0, 1);
      score += clamp((ratio - 0.55) / 0.45, 0, 1) * 18;
    }

    if (courseScores.advancedMath !== null) score += (courseScores.advancedMath - 70) * 0.3;
    if (courseScores.linearAlgebra !== null) score += (courseScores.linearAlgebra - 70) * 0.12;
    if (courseScores.majorCourse !== null) score += (courseScores.majorCourse - 70) * 0.24;

    const avgProgress =
      (progress.math + progress.english + progress.politics + progress.major) / 4;
    score += avgProgress * 0.3;

    if (dailyHours !== null) score += (dailyHours - 5) * 1.8;

    return Math.round(clamp(score, 250, 430));
  }

  function matchesFilters(row, profile, step) {
    const { cities, codes, levels } = profile.preferences;
    if (step.useCodes && codes.length && !codes.includes(String(row.code || ""))) return false;
    if (step.useLevels && levels.length && !levels.includes(row.level)) return false;
    if (step.useCities && cities.length) {
      const haystack = `${row.province || ""}${row.city || ""}`;
      if (!cities.some((keyword) => haystack.includes(keyword))) return false;
    }
    return true;
  }

  function rankPool(rows, estimate, codes) {
    const preferred = Array.isArray(codes) ? codes : [];
    const scored = rows.map((row) => ({
      row,
      codeHit: preferred.length && preferred.includes(String(row.code || "")) ? 0 : 1,
      gap: Number.isFinite(modelScore(row)) ? Math.abs(modelScore(row) - estimate) : 999,
      level: LEVEL_ORDER[row.level] || 0,
    }));
    scored.sort((a, b) => a.codeHit - b.codeHit || a.gap - b.gap || b.level - a.level);

    const perSchool = new Map();
    const seen = new Set();
    const picked = [];

    const take = (candidate) => {
      if (picked.length >= POOL_LIMIT || seen.has(candidate.row)) return false;
      const key = normSchool(candidate.row.school);
      const used = perSchool.get(key) || 0;
      if (used >= 2) return false;
      perSchool.set(key, used + 1);
      seen.add(candidate.row);
      picked.push(candidate.row);
      return true;
    };

    // 按“与估算分的差距”分档抽取，保证冲、稳、保三个区间都有候选。
    // 边界用模型误差 σ 缩放：模型更准时自动收紧，误差大时自动放宽。
    const sd = modelRmse();
    const buckets = [
      [0.6 * sd, 1.4 * sd],
      [0, 0.6 * sd],
      [-0.6 * sd, 0],
      [-1.4 * sd, -0.6 * sd],
      [-2.5 * sd, -1.4 * sd],
      [1.4 * sd, Infinity],
      [-Infinity, -2.5 * sd],
    ];
    for (const [min, max] of buckets) {
      let taken = 0;
      for (const candidate of scored) {
        if (taken >= 8 || picked.length >= POOL_LIMIT) break;
        const score = modelScore(candidate.row);
        if (!Number.isFinite(score)) continue;
        const gap = score - estimate;
        if (gap < min || gap >= max) continue;
        if (take(candidate)) taken += 1;
      }
    }
    for (const candidate of scored) {
      if (picked.length >= POOL_LIMIT) break;
      take(candidate);
    }
    return picked;
  }

  function buildCandidatePool(profile, estimate) {
    const steps = [
      { useCodes: true, useCities: true, useLevels: true, relax: "" },
      { useCodes: false, useCities: true, useLevels: true, relax: "指定方向候选不足，已允许其他 0854 方向参与推荐（排序优先保留该方向）" },
      { useCodes: false, useCities: true, useLevels: false, relax: "候选不足，已放宽院校层次限制" },
      { useCodes: false, useCities: false, useLevels: false, relax: "候选不足，已放宽城市限制，结果仅供参考" },
    ];

    const base = records.filter((row) => row && row.school);
    const distinctSchools = (rows) => new Set(rows.map((row) => normSchool(row.school))).size;
    let chosen = null;
    let chosenIndex = 0;

    for (let index = 0; index < steps.length; index += 1) {
      const step = steps[index];
      const rows = base.filter((row) => matchesFilters(row, profile, step));
      if (distinctSchools(rows) >= MIN_POOL) {
        chosen = rows;
        chosenIndex = index;
        break;
      }
      if (index === steps.length - 1 && rows.length) {
        chosen = rows;
        chosenIndex = index;
      }
    }

    if (!chosen) {
      chosen = base;
      chosenIndex = steps.length - 1;
    }

    const relaxed = steps
      .slice(1, chosenIndex + 1)
      .map((step) => step.relax)
      .filter(Boolean);

    return { rows: rankPool(chosen, estimate, profile.preferences.codes), relaxed };
  }

  /* ---------------- AI 调用 ---------------- */

  function toCandidatePayload(rows, estimate) {
    return rows.map((row, index) => ({
      id: index,
      school: row.school,
      level: row.level,
      area: [row.province, row.city].filter(Boolean).join("/"),
      college: row.college,
      code: row.code,
      direction: row.direction,
      score2026: row.score26,
      score2026Est: isEstimated(row) ? modelScore(row) : null,
      score2025: row.score25,
      plan2026: row.plan26,
      math: row.math,
      exam4: row.exam4,
      programType: row.programType || "全日制",
      scoreType: row.scoreType || "未标注",
      probability: probabilityText(reachProbability(row, estimate)),
    }));
  }

  const SYSTEM_PROMPT = `你是一名务实的考研择校顾问，服务对象是准备参加 2028 届全国硕士研究生招生考试（2027 年 12 月初试）的学生，考生报考范围是 0854 电子信息专业学位。

判断规则：
1. 只能从用户给出的「候选院校」里选择，不得编造学校、院系、专业代码、分数或招生人数。候选数据没有的字段，直接写「数据未提供」。
2. 必须给出 3 个推荐，category 分别为「冲」「稳」「保」，各 1 个。
3. 必须综合学业基础（英语四六级、高数/线代/专业课成绩、绩点）、复习进度、每日学习时长、城市偏好、院校层次偏好来判断，不能只看参考分数。
4. 参考分数是 2025/2026 届数据，考生考 2028 届，分数和专业目录都可能变化，必须在风险里提示这一点。
   若候选的 score2026Est 不为空，说明该方向官网未公布参考分，这个数字是院校属性模型的估计值，引用时必须写明「估计」。
5. 理由要具体到考生的数据，不要写「该校实力强」这类空话；复习建议要能直接执行。
6. 三条推荐必须来自不同的学校，不要推荐同一所学校的不同方向。
7. 每条推荐必须带候选数据里的 id（整数），不得修改或编造 id；school / college / code / direction 也要原样回填对应候选的值。
8. probability 由前端按模型误差做了概率校准，必须把候选里对应记录的 probability 原样回填，不得自行估算或改写。
9. 候选的 programType 不是「全日制」或 scoreType 是「国家线」时，要在风险里提醒该分数不是全日制常规复试线。
10. 只输出 JSON，不要输出 Markdown 代码块或额外解释。

输出结构：
{
  "profileSummary": "用 2-3 句话总结考生水平与主要短板",
  "estimatedScore": 数字,
  "recommendations": [
    {
      "id": 候选数据里的整数 id,
      "category": "冲",
      "school": "学校名（必须来自候选）",
      "college": "院系（必须来自候选）",
      "code": "专业代码",
      "direction": "方向",
      "probability": "原样回填候选里的 probability，如 55%",
      "reasons": ["3 条具体理由"],
      "risks": ["2 条具体风险"],
      "preparation": ["3 条下一步动作"]
    }
  ],
  "overallAdvice": ["3-4 条整体建议，含时间安排或择校策略"],
  "dataCaveats": ["1-2 条数据使用提醒"]
}`;

  function buildUserPrompt(profile, candidates, estimate) {
    const payload = {
      student: {
        targetYear: 2028,
        undergrad: profile.undergrad,
        english: profile.english,
        courseScores: profile.courseScores,
        progressPercent: profile.progress,
        dailyStudyHours: profile.dailyHours,
        selfEstimatedScore: profile.predictedScore,
        ruleBasedEstimate: estimate,
        preferences: profile.preferences,
      },
      candidates,
    };
    return `以下是考生情况和候选院校数据（JSON）：\n${JSON.stringify(payload)}\n\n请严格按系统要求输出 JSON。`;
  }

  function parseModelJson(content) {
    let text = String(content || "").trim();
    text = text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) text = text.slice(start, end + 1);
    return JSON.parse(text);
  }

  async function callProxy(profile, pool, estimate) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 95000);
    try {
      const response = await fetch(CHAT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: buildUserPrompt(profile, toCandidatePayload(pool, estimate), estimate) },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = "";
        try {
          const body = await response.json();
          detail = body?.error?.message || "";
        } catch (error) {
          detail = "";
        }
        throw new Error(detail || `AI 服务返回错误（HTTP ${response.status}）。`);
      }

      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) throw new Error("AI 返回内容为空，请重试。");
      return parseModelJson(content);
    } catch (error) {
      if (error.name === "AbortError") throw new Error("请求超时，请稍后重试。");
      if (error instanceof TypeError) {
        throw new Error("无法连接后端服务，请确认 server.py 正在运行。");
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async function callDirect(profile, pool, estimate, key) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 95000);
    try {
      const response = await fetch(DIRECT_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: DIRECT_MODEL,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: buildUserPrompt(profile, toCandidatePayload(pool, estimate), estimate) },
          ],
          temperature: 0.4,
          max_tokens: 3000,
          response_format: { type: "json_object" },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = "";
        try {
          const body = await response.json();
          detail = body?.error?.message || "";
        } catch (error) {
          detail = "";
        }
        if (response.status === 401) throw new Error("API Key 无效，请检查后重新保存。");
        if (response.status === 402) throw new Error("DeepSeek 账户余额不足，请充值后重试。");
        if (response.status === 429) throw new Error("请求过于频繁，已被限流，请稍后再试。");
        throw new Error(detail || `AI 服务返回错误（HTTP ${response.status}）。`);
      }

      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) throw new Error("AI 返回内容为空，请重试。");
      return parseModelJson(content);
    } catch (error) {
      if (error.name === "AbortError") throw new Error("请求超时，请稍后重试。");
      if (error instanceof TypeError) {
        throw new Error("网络请求失败：请检查网络，或改用 server.py 代理后重试。");
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------------- 本地规则推荐 ---------------- */

  function pickByGap(pool, used, estimate, band, fallbackBand) {
    const rows = pool.filter((row) => Number.isFinite(modelScore(row)) && !used.has(normSchool(row.school)));
    const within = (band) => rows.filter((row) => {
      const gap = modelScore(row) - estimate;
      return gap >= band[0] && gap < band[1];
    });

    let candidates = within(band);
    if (!candidates.length) candidates = within(fallbackBand);
    if (!candidates.length) return null;

    candidates.sort((a, b) => {
      const gapA = Math.abs(modelScore(a) - estimate);
      const gapB = Math.abs(modelScore(b) - estimate);
      return gapA - gapB || (LEVEL_ORDER[b.level] || 0) - (LEVEL_ORDER[a.level] || 0);
    });
    return candidates[0];
  }

  function pickExtreme(pool, used, category, estimate) {
    const rows = pool.filter(
      (row) => Number.isFinite(modelScore(row)) && !used.has(normSchool(row.school)),
    );
    if (!rows.length) return null;
    if (category === "冲") return rows.reduce((best, row) => (modelScore(row) > modelScore(best) ? row : best));
    if (category === "保") return rows.reduce((best, row) => (modelScore(row) < modelScore(best) ? row : best));
    return rows.reduce((best, row) =>
      Math.abs(modelScore(row) - estimate) < Math.abs(modelScore(best) - estimate) ? row : best,
    );
  }

  function buildLocalItem(row, category, profile, estimate) {
    const gap = Number.isFinite(modelScore(row)) ? modelScore(row) - estimate : null;
    const gapText =
      gap === null
        ? "该校参考分数缺失，需要自行核对"
        : gap === 0
          ? "与你的估算分基本持平"
          : gap > 0
            ? `比你的估算分高约 ${gap} 分`
            : `比你的估算分低约 ${Math.abs(gap)} 分`;

    const cityMatched = profile.preferences.cities.some((keyword) =>
      `${row.province || ""}${row.city || ""}`.includes(keyword),
    );

    const reasons = [
      isEstimated(row)
        ? `官网未公布 2026 参考分，模型按院校层次、地区、招生规模与 2025 年分数估计约 ${modelScore(row)} 分（按院校分组 5 折验证，平均绝对误差约 ${Math.round(modelMae())} 分），${gapText}。`
        : `2026 届参考分数 ${formatScore(row.score26)}，${gapText}。`,
    ];
    if (profile.preferences.cities.length && cityMatched) {
      reasons.push(`位于${row.province || ""}${row.city || ""}，符合你的地域偏好。`);
    } else if (profile.preferences.cities.length) {
      reasons.push("当前候选已放宽地域限制，填报前需确认是否接受该城市。");
    }
    reasons.push(`院校层次为 ${LEVEL_LABEL[row.level] || row.level || "未知"}，考试科目为 ${row.math || "未标注数学"}。`);

    const mathText = String(row.math || "");
    if (mathText.includes("数二")) reasons.push("考数二，数学容错空间比数一大，适合作为稳妥选项。");
    else if (mathText.includes("数一")) reasons.push("考数一，数学要求更高，需要更早完成强化训练。");

    const plan = Number(row.plan26);
    if (Number.isFinite(plan) && plan >= 30) {
      reasons.push(`2026 年计划 ${plan} 人，招生规模相对充足。`);
    }

    const risks = ["参考分数来自 2025/2026 届，2028 届分数与专业目录都可能变化。"];
    if (gap !== null && gap > 25) risks.push("分数差距较大，需要明显提升初试水平才具备竞争力。");
    if (!row.exam4) risks.push("专业课科目未在数据中标注，需到院校官网确认。");
    if (Number.isFinite(plan) && plan > 0 && plan <= 10) {
      risks.push(`2026 年计划仅 ${plan} 人，名额少，实际录取波动可能较大。`);
    }
    if (!Number.isFinite(row.score25)) risks.push("缺少 2025 参考分，难以判断分数变化趋势。");

    const preparation = [];
    if (profile.progress.math < 50) preparation.push("数学当前进度偏低，优先推进高数与线代基础，再做真题分块训练。");
    else preparation.push("数学进度尚可，按套卷节奏做限时训练并整理错题。");
    if (profile.english.cet6 === null || profile.english.cet6 < 425) {
      preparation.push("英语六级未达标，坚持每天背词与阅读，12 月前至少完成两轮真题。");
    } else {
      preparation.push("英语基础较好，保持真题阅读与作文输出频率。");
    }
    preparation.push("核对目标院校当年招生简章、专业目录和复试细则，确认考试科目没有调整。");

    return {
      category,
      school: row.school,
      college: row.college || "",
      code: row.code || "",
      direction: row.direction || "",
      probability: probabilityText(reachProbability(row, estimate)),
      reasons,
      risks,
      preparation,
      row,
    };
  }

  function localRecommend(profile, pool, estimate) {
    const used = new Set();
    const sd = modelRmse();
    const bands = [
      { category: "冲", band: [0.3 * sd, 1.2 * sd], fallback: [0.1 * sd, 2.0 * sd] },
      { category: "稳", band: [-0.7 * sd, 0.3 * sd], fallback: [-1.0 * sd, 0.5 * sd] },
      { category: "保", band: [-2.2 * sd, -0.7 * sd], fallback: [-3.0 * sd, -0.4 * sd] },
    ];

    const recommendations = [];
    for (const item of bands) {
      const row =
        pickByGap(pool, used, estimate, item.band, item.fallback) ||
        pickExtreme(pool, used, item.category, estimate);
      if (!row) continue;
      used.add(normSchool(row.school));
      recommendations.push(buildLocalItem(row, item.category, profile, estimate));
    }

    recommendations.sort((a, b) => {
      const scoreA = Number.isFinite(modelScore(a.row)) ? modelScore(a.row) : -1;
      const scoreB = Number.isFinite(modelScore(b.row)) ? modelScore(b.row) : -1;
      return scoreB - scoreA;
    });
    recommendations.forEach((item, index) => {
      item.category = CATEGORIES[index] || item.category;
    });

    return {
      profileSummary: `按你填写的信息估算参考分约 ${estimate} 分。以下结果由本地规则生成，未调用 AI。`,
      estimatedScore: estimate,
      recommendations,
      overallAdvice: [
        "先按冲、稳、保各锁定 1–2 所，再按专业课科目和城市做二次筛选。",
        "把目标院校近三年的复试线与招生人数整理成表，观察趋势而不是只看单年。",
        "2028 届招生简章通常在 2027 年 9 月前后发布，届时需要重新核对专业目录。",
      ],
      dataCaveats: ["本地规则只依据分数差与基础条件排序，没有 AI 的综合判断，建议配置 Key 后再生成一次。"],
    };
  }

  /* ---------------- 结果整理与渲染 ---------------- */

  function findRow(pool, school, code, college) {
    const target = normSchool(school);
    if (!target) return null;
    const sameSchool = pool.filter((row) => normSchool(row.school) === target);
    if (!sameSchool.length) return null;
    if (code) {
      const byCode = sameSchool.find((row) => String(row.code) === String(code));
      return byCode || null;
    }
    if (college) {
      const byCollege = sameSchool.find((row) => String(row.college || "").includes(String(college).slice(0, 6)));
      if (byCollege) return byCollege;
    }
    return sameSchool[0];
  }

  function normalizeAiResult(raw, pool, estimate) {
    const list = Array.isArray(raw?.recommendations) ? raw.recommendations : [];
    const recommendations = [];
    const seenSchools = new Set();
    const seenCategories = new Set();

    list.slice(0, 3).forEach((item, index) => {
      const category = CATEGORIES.includes(item?.category) ? item.category : CATEGORIES[index] || "参考";
      const byId = Number.isInteger(item?.id) ? pool[item.id] : null;
      const idMatchesSchool =
        byId && (!item?.school || normSchool(byId.school) === normSchool(item.school));
      const row = (idMatchesSchool ? byId : null) || findRow(pool, item?.school, item?.code, item?.college);
      const schoolKey = normSchool(row?.school || item?.school);
      if (!schoolKey || seenSchools.has(schoolKey) || seenCategories.has(category)) return;
      seenSchools.add(schoolKey);
      seenCategories.add(category);

      recommendations.push({
        category,
        school: row?.school || String(item?.school || "未匹配院校"),
        college: row?.college || String(item?.college || ""),
        code: row?.code || String(item?.code || ""),
        direction: row?.direction || String(item?.direction || ""),
        probability:
          probabilityText(reachProbability(row, estimate)) ||
          (typeof item?.probability === "string" ? item.probability : ""),
        reasons: asList(item?.reasons),
        risks: asList(item?.risks),
        preparation: asList(item?.preparation),
        row,
      });
    });

    return {
      profileSummary: String(raw?.profileSummary || "").trim(),
      estimatedScore: num(raw?.estimatedScore) ?? estimate,
      recommendations,
      overallAdvice: asList(raw?.overallAdvice, 5),
      dataCaveats: asList(raw?.dataCaveats, 3),
    };
  }

  function orderRecommendations(result) {
    result.recommendations.sort(
      (a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category),
    );
    return result;
  }

  function padRecommendations(result, profile, pool, estimate) {
    const used = new Set(result.recommendations.map((item) => normSchool(item.school)));
    const taken = new Set(result.recommendations.map((item) => item.category));
    let added = 0;

    for (const category of CATEGORIES) {
      if (result.recommendations.length >= 3) break;
      if (taken.has(category)) continue;
      const row =
        pickExtreme(pool, used, category, estimate) || pickExtreme(pool, used, "稳", estimate);
      if (!row) continue;
      used.add(normSchool(row.school));
      taken.add(category);
      const item = buildLocalItem(row, category, profile, estimate);
      item.padded = true;
      result.recommendations.push(item);
      added += 1;
    }

    if (added) result.paddedCount = added;
    return orderRecommendations(result);
  }

  function addList(container, title, items, className) {
    if (!items || !items.length) return;
    const block = document.createElement("div");
    block.className = `advice-block ${className || ""}`.trim();
    block.append(Object.assign(document.createElement("h4"), { textContent: title }));
    const list = document.createElement("ul");
    items.forEach((item) => {
      const li = document.createElement("li");
      li.textContent = item;
      list.append(li);
    });
    block.append(list);
    container.append(block);
  }

  function createAdviceCard(item, index) {
    const card = document.createElement("article");
    card.className = `advice-card advice-${item.category}`;
    card.style.setProperty("--delay", `${index * 70}ms`);

    const head = document.createElement("div");
    head.className = "advice-card-head";

    const tag = document.createElement("span");
    tag.className = "advice-tag";
    tag.textContent = item.category;

    const headText = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = item.school;
    const meta = document.createElement("p");
    meta.className = "advice-meta";
    meta.textContent = [item.college, item.code, item.direction].filter(Boolean).join(" · ") || "院系信息待补充";
    headText.append(title, meta);

    if (item.padded) {
      const localTag = document.createElement("span");
      localTag.className = "advice-local-tag";
      localTag.textContent = "本地补充";
      headText.append(localTag);
    }

    head.append(tag, headText);

    if (item.probability) {
      const probability = document.createElement("span");
      probability.className = "advice-probability";
      probability.textContent = item.probability;
      head.append(probability);
    }
    card.append(head);

    const facts = document.createElement("div");
    facts.className = "advice-facts";
    const factData = [
      ["2026 参考分", scoreLabel(item.row)],
      ["2025 参考分", formatScore(item.row?.score25)],
      ["2026 计划", item.row?.plan26 || "暂无"],
      ["数学", item.row?.math || "暂无"],
    ];
    factData.forEach(([label, value]) => {
      const fact = document.createElement("div");
      fact.className = "advice-fact";
      const labelNode = document.createElement("span");
      labelNode.textContent = label;
      const valueNode = document.createElement("strong");
      valueNode.textContent = value;
      fact.append(labelNode, valueNode);
      facts.append(fact);
    });
    card.append(facts);

    if (!item.row) {
      const warn = document.createElement("p");
      warn.className = "advice-warning";
      warn.textContent = "该推荐未能在本地数据中匹配到对应记录，请务必自行核实。";
      card.append(warn);
    } else {
      const actions = document.createElement("div");
      actions.className = "school-actions";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-quiet button-small compare-toggle";
      const sync = () => {
        const active = window.KYCompare.has(item.row);
        button.classList.toggle("is-active", active);
        button.textContent = active ? "已加入对比 ✓" : "加入对比";
      };
      button.addEventListener("click", () => {
        const result = window.KYCompare.toggle(item.row);
        if (result.full) {
          button.textContent = "对比已满（4 所）";
          setTimeout(sync, 1500);
        } else {
          sync();
        }
      });
      sync();
      actions.append(button);
      card.append(actions);
    }

    const body = document.createElement("div");
    body.className = "advice-body";
    addList(body, "推荐理由", item.reasons, "advice-reasons");
    addList(body, "需要留意", item.risks, "advice-risks");
    addList(body, "下一步", item.preparation, "advice-next");
    card.append(body);
    return card;
  }

  function renderResult(result, meta, profile, pool) {
    el.results.hidden = false;
    el.output.hidden = false;
    el.loading.hidden = true;

    el.modeChip.textContent = meta.mode === "ai" ? "DeepSeek AI 生成" : "本地规则参考";
    el.modeChip.classList.toggle("mode-chip-ai", meta.mode === "ai");

    el.summary.replaceChildren();

    const summaryLine = document.createElement("p");
    summaryLine.className = "advice-summary-text";
    summaryLine.textContent =
      result.profileSummary ||
      `按你的情况估算参考分约 ${result.estimatedScore} 分，已从 ${pool.length} 个候选中生成建议。`;
    el.summary.append(summaryLine);

    const metaLine = document.createElement("p");
    metaLine.className = "advice-summary-meta";
    const bits = [
      `估算/自估分：${formatScore(result.estimatedScore)}`,
      `候选院校：${pool.length} 条`,
      `方向：${profile.preferences.codes.length ? profile.preferences.codes[0] : "不限"}`,
    ];
    metaLine.textContent = bits.join("　·　");
    el.summary.append(metaLine);

    if (meta.relaxed && meta.relaxed.length) {
      const relaxedLine = document.createElement("p");
      relaxedLine.className = "advice-summary-warn";
      relaxedLine.textContent = `筛选调整：${meta.relaxed.join("；")}。`;
      el.summary.append(relaxedLine);
    }

    if (result.paddedCount) {
      const paddedLine = document.createElement("p");
      paddedLine.className = "advice-summary-warn";
      paddedLine.textContent = `其中 ${result.paddedCount} 条为本地规则补充（AI 未给出完整的三档不同院校）。`;
      el.summary.append(paddedLine);
    }

    if (meta.notice) {
      const noticeLine = document.createElement("p");
      noticeLine.className = "advice-summary-warn";
      noticeLine.textContent = meta.notice;
      el.summary.append(noticeLine);
    }

    if (meta.fallbackReason) {
      const fallbackLine = document.createElement("p");
      fallbackLine.className = "advice-summary-warn";
      fallbackLine.textContent = `AI 调用失败，已改用本地规则：${meta.fallbackReason}`;
      el.summary.append(fallbackLine);
    }

    el.cards.replaceChildren();
    result.recommendations.forEach((item, index) => {
      el.cards.append(createAdviceCard(item, index));
    });

    el.overall.replaceChildren();
    if (result.overallAdvice.length) {
      const overall = document.createElement("div");
      overall.className = "advice-overall-block";
      addList(overall, "整体建议", result.overallAdvice);
      el.overall.append(overall);
    }
    if (result.dataCaveats.length) {
      const caveat = document.createElement("div");
      caveat.className = "advice-overall-block advice-overall-caveat";
      addList(caveat, "数据提醒", result.dataCaveats);
      el.overall.append(caveat);
    }

    el.results.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------------- 提交 ---------------- */

  function showFormError(message) {
    el.formError.textContent = message;
    el.formError.hidden = !message;
  }

  function setRunning(state) {
    running = state;
    el.submit.disabled = state;
    el.submit.textContent = state ? "生成中…" : "生成择校建议";
    el.loading.hidden = !state;
  }

  el.form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (running) return;

    showFormError("");
    if (!dataReady) {
      showFormError("数据尚未加载成功，请先通过本地 HTTP 服务打开页面。");
      return;
    }

    const profile = readProfile();
    const validation = validateProfile(profile);
    if (validation) {
      showFormError(validation);
      return;
    }

    const estimate = profile.predictedScore ?? estimateScore(profile);
    const pool = buildCandidatePool(profile, estimate);
    if (!pool.rows.length) {
      showFormError("没有可用的候选院校，请放宽条件后重试。");
      return;
    }

    setRunning(true);
    el.results.hidden = false;
    el.output.hidden = true;

    let result;
    let meta;
    const localKey = getLocalKey();

    if (backend.configured) {
      try {
        const raw = await callProxy(profile, pool.rows, estimate);
        result = padRecommendations(normalizeAiResult(raw, pool.rows, estimate), profile, pool.rows, estimate);
        meta = { mode: "ai", relaxed: pool.relaxed };
      } catch (error) {
        result = localRecommend(profile, pool.rows, estimate);
        meta = { mode: "local", relaxed: pool.relaxed, fallbackReason: error.message };
      }
    } else if (localKey) {
      try {
        const raw = await callDirect(profile, pool.rows, estimate, localKey);
        result = padRecommendations(normalizeAiResult(raw, pool.rows, estimate), profile, pool.rows, estimate);
        meta = { mode: "ai", relaxed: pool.relaxed };
      } catch (error) {
        result = localRecommend(profile, pool.rows, estimate);
        meta = { mode: "local", relaxed: pool.relaxed, fallbackReason: error.message };
      }
    } else {
      result = localRecommend(profile, pool.rows, estimate);
      meta = {
        mode: "local",
        relaxed: pool.relaxed,
        notice: backend.reachable
          ? "后端已连接，但 server_config.json 里还没有配置 DeepSeek API Key，当前为本地规则结果。"
          : "没有可用的 API Key：可以在右侧「AI 设置」填入自己的 Key（只存本机），或运行 server.py。当前为本地规则结果。",
      };
    }

    setRunning(false);
    renderResult(result, meta, profile, pool.rows);
  });

  el.reset.addEventListener("click", () => {
    el.form.reset();
    showFormError("");
    el.results.hidden = true;
    el.output.hidden = true;
    rangeFields.forEach(([, outputId]) => {
      const input = document.querySelector(`#${outputId.replace("-value", "")}`);
      const output = document.querySelector(`#${outputId}`);
      if (input && output) output.textContent = `${input.value}%`;
    });
  });

  checkBackend();
  loadDataset();
})();
