const $ = (s) => document.querySelector(s);
const KEY_STORE = "kyselector_api_key_v4";
const BASE_STORE = "kyselector_api_base_v4";
const COMPARE_KEY = "kyselector_compare_v4";
const EXAM_KEY = "kyselector_exam_date_v4";
const HOURS_KEY = "kyselector_plan_hours_v4";
const DEFAULT_EXAM = "2027-12-25";
const PAGE_SIZE = 18;

let state = { preferences: {}, interval: null, result: null, catalogPage: 1 };

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function safeUrl(u) {
  const s = String(u || "").trim();
  return (s.startsWith("https://") || s.startsWith("http://")) ? s : "";
}
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2200);
}
function storeGet(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }
function storeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function getKey() { return storeGet(KEY_STORE, ""); }
function getBase() { return storeGet(BASE_STORE, ""); }

/* ---------- 导航 ---------- */
function switchTab(name) {
  document.querySelectorAll("#nav-tabs .tab").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.dataset.panel === name));
  if (name === "plan") renderPlan();
  if (name === "compare") renderCompare();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- API 设置 ---------- */
function setBadge() {
  const b = $("#nl-badge");
  const has = !!getKey();
  b.textContent = has ? "云端 API" : "本地解析";
  b.className = "badge " + (has ? "cloud" : "local");
}
function bindApiDialog() {
  const dlg = $("#api-dialog");
  const close = () => dlg.classList.remove("show");
  $("#api-btn").addEventListener("click", () => {
    $("#api-key-input").value = getKey();
    $("#api-base-input").value = getBase();
    dlg.classList.add("show");
  });
  $("#api-cancel").addEventListener("click", close);
  dlg.addEventListener("click", (e) => { if (e.target.id === "api-dialog") close(); });
  $("#api-save").addEventListener("click", () => {
    const key = $("#api-key-input").value.trim(), base = $("#api-base-input").value.trim();
    if (key) storeSet(KEY_STORE, key); else try { localStorage.removeItem(KEY_STORE); } catch (e) {}
    if (base) storeSet(BASE_STORE, base); else try { localStorage.removeItem(BASE_STORE); } catch (e) {}
    setBadge(); close();
    toast(key ? "已保存密钥（仅本机浏览器）" : "已清除密钥");
  });
  $("#api-clear").addEventListener("click", () => {
    try { localStorage.removeItem(KEY_STORE); localStorage.removeItem(BASE_STORE); } catch (e) {}
    $("#api-key-input").value = ""; $("#api-base-input").value = "";
    setBadge(); toast("已清除密钥");
  });
}

/* ---------- 浏览器本地推理 ---------- */
async function api(path, body) {
  const engine = window.KYEngine;
  if (!engine || !engine.DATA || !engine.DATA.schools) throw new Error("本地数据未加载，请确认 data/bundle.js 完整");
  if (path === "/api/parse") return engine.parse(body.text, body.api_key, body.base_url);
  if (path === "/api/estimate") return engine.predict(body.profile);
  if (path === "/api/decision") return engine.buildDecision(body.preferences || {}, body.score_interval, body.top_n || 12);
  if (path === "/api/ai_suggest") return engine.aiSuggest(body.payload, body.api_key, body.base_url);
  throw new Error("未知操作：" + path);
}

/* ---------- 倒计时 / 学习计划 ---------- */
function getExamDate() {
  const v = $("#exam-date").value || DEFAULT_EXAM;
  const d = new Date(v + "T00:00:00");
  return isNaN(d.getTime()) ? new Date(DEFAULT_EXAM + "T00:00:00") : d;
}
function daysLeftFromExam() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((getExamDate() - today) / 86400000);
}
const STAGES = [
  { key: "base", min: 270, name: "基础夯实期", summary: "过完第一轮教材与知识点，重点补数学与专业课基础。", focus: ["数学逐章过基础例题，整理错题本", "英语每天背单词 + 长难句精读", "专业课通读教材，建立知识框架"], tips: ["先定目标院校区间，别急着刷难题", "每天保持固定学习节奏比冲刺更重要"] },
  { key: "强化", min: 180, name: "强化提升期", summary: "开始专题训练与刷题，把薄弱点集中补上。", focus: ["数学按题型强化，二刷错题", "英语开始精读真题阅读", "专业课按章节做题，整理高频考点", "政治开始第一轮知识点"], tips: ["每周做一次限时小测，检验复习质量"] },
  { key: "sprint", min: 90, name: "真题冲刺期", summary: "以历年真题为核心，建立答题节奏与查漏补缺。", focus: ["数学/专业课成套真题限时训练", "英语真题二刷，整理作文模板", "政治选择题刷题库 + 背诵主观题"], tips: ["对照目标院校参考分，评估是否需要调整志愿"] },
  { key: "mock", min: 30, name: "模拟密训期", summary: "全真模拟 + 高频背诵，稳住得分与心态。", focus: ["每周 1–2 次全科全真模拟", "政治主观题集中背诵", "回看错题本，不再开新难点"], tips: ["按考试时间作息，避免临阵熬夜"] },
  { key: "final", min: -9999, name: "考前调整期", summary: "保持手感、调整作息，稳妥进考场。", focus: ["每天轻量回顾公式与背诵内容", "确认准考证、考场与文具", "规律作息，稳定心态"], tips: ["不再大面积刷新题，重点在稳"] },
];
function currentStage(days) { return STAGES.find(s => days >= s.min) || STAGES[STAGES.length - 1]; }
function fmtDate(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }

function tickCountdown() {
  const exam = getExamDate();
  const diff = exam.getTime() - Date.now();
  const days = daysLeftFromExam();
  const abs = Math.max(0, diff);
  const hours = Math.floor(abs / 3600000);
  const minutes = Math.floor(abs / 60000) % 60;
  const seconds = Math.floor(abs / 1000) % 60;
  $("#countdown-days").textContent = diff < 0 ? 0 : days;
  $("#countdown-weeks").textContent = Math.floor(Math.max(0, days) / 7);
  $("#countdown-hours").textContent = hours;
  $("#countdown-minutes").textContent = minutes;
  $("#countdown-seconds").textContent = seconds;
  $("#exam-line").textContent = diff < 0
    ? `初试日期 ${fmtDate(exam)} 已过，可在「计划设置」更换新一届日期。`
    : `初试日期：${fmtDate(exam)} · 距初试还有 ${days} 天`;
  const stage = currentStage(days);
  $("#stage-chip").textContent = `${stage.name}${diff < 0 ? "" : ` · 剩余 ${days} 天`}`;
  const d = Number($("#days_left").value);
  if (d !== Math.max(0, Math.min(540, days))) $("#days_left").value = Math.max(0, Math.min(540, days));
}
function renderPlan() {
  const days = daysLeftFromExam();
  const stage = currentStage(days);
  const hours = Number($("#plan-hours").value) || 6;
  const math = $("#plan-math").value;
  $("#stage-title").textContent = stage.name;
  $("#stage-body").innerHTML = `<h3>${esc(stage.name)}</h3><p>${esc(stage.summary)}</p>
    <p><b>这一阶段做什么</b></p><ul>${stage.focus.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
    <p style="color:var(--muted);font-size:13px">建议：${stage.tips.map(esc).join("；")}</p>`;

  const weights = stage.key === "base" ? { 数学: 35, 英语: 25, 政治: 10, 专业课: 30 }
    : stage.key === "强化" ? { 数学: 32, 英语: 22, 政治: 16, 专业课: 30 }
    : stage.key === "sprint" ? { 数学: 30, 英语: 20, 政治: 22, 专业课: 28 }
    : stage.key === "mock" ? { 数学: 28, 英语: 20, 政治: 25, 专业课: 27 }
    : { 数学: 25, 英语: 20, 政治: 30, 专业课: 25 };
  $("#alloc-body").innerHTML = `<p style="color:var(--muted);font-size:13px;margin-top:0">按每天 ${hours} 小时、${esc(math)} 估算：</p>` +
    Object.entries(weights).map(([k, w]) => {
      const h = (hours * w / 100).toFixed(1);
      return `<div class="alloc-row"><span class="label">${k}</span><span class="bar"><i style="width:${w}%"></i></span><span class="val">${h} 小时 · ${w}%</span></div>`;
    }).join("");

  const exam = getExamDate();
  const milestones = [
    { off: 270, title: "一轮基础收尾", desc: "完成数学与专业课第一轮" },
    { off: 180, title: "强化阶段启动", desc: "进入专题刷题与真题入门" },
    { off: 90, title: "真题冲刺", desc: "成套真题限时训练、确定志愿" },
    { off: 30, title: "考前模拟", desc: "全真模拟与主观题背诵" },
    { off: 0, title: "初试当天", desc: "带好准考证与文具，稳住心态" },
  ];
  $("#milestone-body").innerHTML = milestones.map(m => {
    const d = new Date(exam.getFullYear(), exam.getMonth(), exam.getDate() - m.off);
    return `<div class="milestone"><b>${esc(m.title)}</b><span class="m-date">${fmtDate(d)}</span><br><span>${esc(m.desc)}</span></div>`;
  }).join("");
}

/* ---------- 院校对比存储 ---------- */
const COMPARE_FIELDS = ["school", "level", "province", "city", "college", "code", "direction", "dirName", "score26", "score25", "plan26", "math", "source", "url", "note", "tier"];
const compareStore = {
  read() { try { const v = JSON.parse(localStorage.getItem(COMPARE_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
  write(list) { try { localStorage.setItem(COMPARE_KEY, JSON.stringify(list)); } catch (e) {} syncCompareUi(); },
  keyOf(r) { return [r.school, r.college || "", r.code || "", r.direction || ""].join("|"); },
  has(r) { const k = this.keyOf(r); return this.read().some(x => this.keyOf(x) === k); },
  toggle(r) {
    const list = this.read(), k = this.keyOf(r), idx = list.findIndex(x => this.keyOf(x) === k);
    if (idx >= 0) { list.splice(idx, 1); this.write(list); return { added: false }; }
    if (list.length >= 4) return { added: false, full: true };
    const trimmed = {}; COMPARE_FIELDS.forEach(f => { if (r[f] !== undefined) trimmed[f] = r[f]; });
    list.push(trimmed); this.write(list); return { added: true };
  },
  remove(k) { this.write(this.read().filter(x => this.keyOf(x) !== k)); },
  clear() { this.write([]); },
};
function syncCompareUi() {
  const n = compareStore.read().length;
  const badge = $("#compare-count");
  badge.textContent = n;
  badge.hidden = n === 0;
  $("#compare-bar").hidden = n === 0;
  $("#compare-bar-text").textContent = `已选 ${n} / 4 所院校`;
  $("#compare-count-text").textContent = n ? `（${n} / 4）` : "";
  document.querySelectorAll(".cmp-btn").forEach(b => {
    const on = compareStore.has(b._row || {});
    b.classList.toggle("on", on);
    b.textContent = on ? "已加入对比 ✓" : "+ 加入对比";
  });
}
function toggleCompare(row) {
  const res = compareStore.toggle(row);
  if (res.full) toast("最多同时对比 4 所院校");
  else toast(res.added ? "已加入对比" : "已移出对比");
  syncCompareUi();
  if ($(".tab-panel.active").dataset.panel === "compare") renderCompare();
}
function compareButton(row) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn mini cmp-btn";
  b._row = row;
  b.textContent = compareStore.has(row) ? "已加入对比 ✓" : "+ 加入对比";
  b.addEventListener("click", () => toggleCompare(row));
  return b;
}
function renderCompare() {
  const list = compareStore.read();
  $("#compare-empty").style.display = list.length ? "none" : "block";
  $("#compare-table-wrap").style.display = list.length ? "block" : "none";
  if (!list.length) return;
  const delta = (r) => {
    if (r.score26 == null || r.score25 == null) return "—";
    const d = Number(r.score26) - Number(r.score25);
    return `<span class="${d > 0 ? "up" : d < 0 ? "down" : ""}">${d > 0 ? "+" : ""}${d}</span>`;
  };
  const rows = [
    ["院校层次", r => esc(r.level || "—")],
    ["地区", r => esc([r.province, r.city].filter(Boolean).join(" · ") || "—")],
    ["2026 参考分", r => r.score26 != null ? esc(r.score26) + " 分" : "—"],
    ["2025 参考分", r => r.score25 != null ? esc(r.score25) + " 分" : "—"],
    ["分数变化", delta],
    ["招生计划", r => (r.plan26 != null && r.plan26 !== "") ? esc(r.plan26) + " 人" : "—"],
    ["数学科目", r => { const m = (r.exams && r.exams["数学"]) || r.math || ""; return esc(m && m !== "未知" ? m : "—"); }],
    ["考试科目", r => {
      const e = r.exams || {};
      return esc([e["政治"], e["英语"], e["数学"], r.major_exam || e["专业课"]].filter(Boolean).join(" / ") || "—");
    }],
    ["学院", r => esc(r.college || "—")],
    ["专业代码 / 方向", r => esc([r.code, r.direction || r.dirName].filter(Boolean).join(" ") || "—")],
    ["官网", r => safeUrl(r.url) ? `<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">查看 ↗</a>` : "—"],
    ["操作", r => `<button class="btn mini" data-remove="${esc(compareStore.keyOf(r))}">移除</button>`],
  ];
  $("#compare-table-wrap").innerHTML = `<table class="compare-table"><thead><tr><th>对比项</th>${list.map(r => `<th class="school-cell">${esc(r.school || "")}<div style="font-weight:400;font-size:11px;color:var(--muted);margin-top:2px">${esc([r.college, r.code, r.direction || r.dirName].filter(Boolean).join(" · ") || "—")}</div></th>`).join("")}</tr></thead><tbody>` +
    rows.map(([label, fn]) => `<tr><th>${label}</th>${list.map(r => `<td>${fn(r)}</td>`).join("")}</tr>`).join("") + "</tbody></table>";
  $("#compare-table-wrap").querySelectorAll("[data-remove]").forEach(b => {
    b.addEventListener("click", () => { compareStore.remove(b.dataset.remove); renderCompare(); });
  });
}

/* ---------- 查询院校 ---------- */
function allSchools() { return (window.KYEngine.DATA.schools || []).filter(r => r && r.school); }
function initCatalogFilters() {
  const rows = allSchools();
  const uniq = (k) => Array.from(new Set(rows.map(r => r[k]).filter(Boolean))).sort();
  const addOpts = (sel, list, ph) => {
    list.forEach(v => { const o = document.createElement("option"); o.value = v; o.textContent = v; sel.appendChild(o); });
  };
  addOpts($("#province-filter"), uniq("province"), "全部地区");
  addOpts($("#math-filter"), uniq("math"), "全部科目");
}
function filteredCatalog() {
  const q = $("#search-input").value.trim().toLowerCase();
  const province = $("#province-filter").value, level = $("#level-filter").value;
  const math = $("#math-filter").value, min = Number($("#min-score-filter").value || 0);
  const sort = $("#sort-filter").value;
  return allSchools().filter(r => {
    if (q) {
      const blob = [r.school, r.college, r.code, r.direction, r.dirName, r.note, r.major_exam, r.exams && Object.values(r.exams).join(" ")].filter(Boolean).join(" ").toLowerCase();
      if (!blob.includes(q)) return false;
    }
    if (province && r.province !== province && r.city !== province) return false;
    if (level && r.level !== level) return false;
    if (math && r.math !== math) return false;
    if (min && !(Number(r.score26) >= min)) return false;
    return true;
  }).sort((a, b) => {
    if (sort === "score-asc") return (Number(a.score26) || 9999) - (Number(b.score26) || 9999);
    if (sort === "plan-desc") return (Number(b.plan26) || 0) - (Number(a.plan26) || 0);
    if (sort === "school-asc") return String(a.school).localeCompare(String(b.school), "zh-CN");
    return (Number(b.score26) || 0) - (Number(a.score26) || 0);
  });
}
function renderCatalog() {
  const rows = filteredCatalog();
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  if (state.catalogPage > pages) state.catalogPage = pages;
  const start = (state.catalogPage - 1) * PAGE_SIZE;
  const slice = rows.slice(start, start + PAGE_SIZE);
  $("#results-summary").textContent = `共 ${rows.length} 条 · 第 ${state.catalogPage} / ${pages} 页`;
  $("#results-list").innerHTML = slice.map(r => {
    const url = safeUrl(r.url);
    const name = url ? `<a class="school" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(r.school)}</a>` : esc(r.school);
    const delta = (r.score26 != null && r.score25 != null) ? Number(r.score26) - Number(r.score25) : null;
    const deltaHtml = delta == null ? "" : `<span class="${delta > 0 ? "up" : delta < 0 ? "down" : ""}">较上年 ${delta > 0 ? "+" : ""}${delta}</span>`;
    return `<div class="catalog-card" data-key="${esc(compareStore.keyOf(r))}">
      <div class="top"><div><div class="name">${name}</div><div class="meta">${esc([r.level, r.province, r.city, r.college].filter(Boolean).join(" · "))}</div></div>
        <div class="score">${r.score26 != null ? esc(r.score26) + " 分" : "—"}</div></div>
      <div class="facts"><span>${esc([r.code, r.direction || r.dirName].filter(Boolean).join(" ") || "专业方向未标注")}</span>
        ${(() => { const m = (r.exams && r.exams["数学"]) || r.math || ""; return m && m !== "未知" ? `<span>数学 ${esc(m)}</span>` : ""; })()}
        ${r.major_exam ? `<span>专业课 ${esc(r.major_exam)}</span>` : ""}
        ${r.plan26 != null && r.plan26 !== "" ? `<span>计划 ${esc(r.plan26)} 人</span>` : ""}
        ${deltaHtml}</div>
      <div class="foot"><span class="sub" style="margin:0;font-size:11px">${esc(r.source || "公开整理参考分")}</span><span class="cmp-slot"></span></div>
    </div>`;
  }).join("") || '<div class="empty-state">没有符合条件的院校，试着放宽筛选条件。</div>';
  slice.forEach((r, i) => {
    const card = $("#results-list").children[i];
    if (!card || !card.classList.contains("catalog-card")) return;
    card.querySelector(".cmp-slot").appendChild(compareButton(r));
  });
  const pag = $("#pagination");
  pag.innerHTML = "";
  if (pages > 1) {
    const mk = (label, p, disabled) => {
      const b = document.createElement("button"); b.textContent = label; b.disabled = disabled;
      if (p === state.catalogPage) b.className = "active";
      if (!disabled) b.addEventListener("click", () => { state.catalogPage = p; renderCatalog(); window.scrollTo({ top: 260, behavior: "smooth" }); });
      pag.appendChild(b);
    };
    mk("‹", state.catalogPage - 1, state.catalogPage === 1);
    for (let p = 1; p <= pages; p++) if (p === 1 || p === pages || Math.abs(p - state.catalogPage) <= 2) mk(String(p), p, false);
    mk("›", state.catalogPage + 1, state.catalogPage === pages);
  }
}

/* ---------- 择校建议 ---------- */
const CODE_NAMES = {
  "085400": "电子信息", "085401": "新一代电子信息技术", "085402": "通信工程",
  "085403": "集成电路工程", "085404": "计算机技术", "085405": "软件工程",
  "085406": "控制工程", "085407": "仪器仪表工程", "085408": "光电信息工程",
  "085409": "生物医学工程", "085410": "人工智能", "085411": "大数据技术与工程",
  "085412": "网络与信息安全",
};
function splitText(s) { return String(s || "").split(/[,，、;；/|]+/).map(x => x.trim()).filter(Boolean); }
function readFormPrefs() {
  const val = (s) => ($(s).value || "").trim();
  const levels = Array.from(document.querySelectorAll('input[name="levels"]:checked')).map(el => el.value);
  const code = val("#target-code");
  return {
    cities: splitText(val("#target-city")), keywords: [], levels: levels,
    codes: code ? [code] : [], study_mode: val("#study-mode"), degree_type: val("#degree-type"),
    math: val("#math-subject"), goal: val("#goal"), risk: val("#risk"), score_hint: null,
  };
}
function mergePrefs(formPrefs, notePrefs) {
  const out = Object.assign({}, notePrefs || {});
  for (const k of ["cities", "levels", "codes", "keywords"]) {
    if (formPrefs[k] && formPrefs[k].length) out[k] = formPrefs[k];
    else if (!Array.isArray(out[k])) out[k] = [];
  }
  for (const k of ["study_mode", "degree_type", "math", "goal", "risk"]) if (formPrefs[k]) out[k] = formPrefs[k];
  return window.KYEngine.normalizePrefs(out);
}
function readProfile() {
  const num = (id) => { const v = $(id).value; return v === "" ? null : Number(v); };
  return {
    gpa: num("#gpa"), gpa_scale: num("#gpa_scale") || 4,
    cet4: num("#cet4"), cet6: num("#cet6"),
    math_score: num("#math_score"), linear_score: num("#linear_score"), major_score: num("#major_score"),
    daily_hours: num("#daily_hours"), days_left: Math.max(0, Math.min(540, daysLeftFromExam())),
    mock_score: num("#mock_score"),
    progress_math: num("#progress_math"), progress_english: num("#progress_english"),
    progress_politics: num("#progress_politics"), progress_major: num("#progress_major"),
  };
}
function renderParsed(result) {
  const p = result.preferences || {}, tags = [];
  if (p.cities && p.cities.length) tags.push("城市：" + p.cities.join("、"));
  if (p.levels && p.levels.length) tags.push("层次：" + p.levels.join("、"));
  if (p.codes && p.codes.length) tags.push("方向：" + p.codes.map(c => CODE_NAMES[c] || c).join("、"));
  if (p.keywords && p.keywords.length) tags.push("关键词：" + p.keywords.join("、"));
  if (p.risk) tags.push("风险：" + p.risk);
  if (p.goal) tags.push("目标：" + ({ employment: "就业", phd: "读博", safe: "求稳", brand: "名校" }[p.goal] || p.goal));
  if (p.math) tags.push("数学：" + p.math);
  if (p.study_mode) tags.push(p.study_mode);
  if (p.degree_type) tags.push(p.degree_type);
  if (p.score_hint) tags.push("自估：" + p.score_hint + " 分");
  $("#parsed").innerHTML = `<div style="font-size:12px;color:var(--muted);margin-bottom:4px">${esc(result.note || "")}</div>` +
    (tags.length ? tags.map(t => `<span class="tag">${esc(t)}</span>`).join("") : "<span style='color:var(--muted);font-size:12px'>当前未设置具体偏好，将按分数区间给出通用推荐</span>");
  $("#parsed").classList.add("show");
}
function renderEstimate(interval) {
  $("#estimate-panel").style.display = "block";
  let band = "";
  if (interval && interval.p50) {
    const risk = (state.preferences || {}).risk || "均衡";
    band = `按「${risk}」偏好给出 ${interval.p10}–${interval.p90} 分区间`;
    if (interval.anchored_on_mock) band += " · 已锚定自估分";
  }
  $("#est-box").innerHTML = `
    <div><div class="lbl">预估初试总分（p50）</div><div class="big">${interval && interval.p50 ? interval.p50 : "—"}</div></div>
    <div class="band">${band || "补充画像后生成区间"}</div>
    <div class="lbl" style="margin-left:auto">p10 ${interval && interval.p10 ? interval.p10 : "—"} · p90 ${interval && interval.p90 ? interval.p90 : "—"}</div>`;
}
const TIER_META = { "冲刺": { cls: "reach", desc: "需再提分" }, "稳妥": { cls: "match", desc: "分数接近" }, "保底": { cls: "safe", desc: "相对有余" }, "参考": { cls: "match", desc: "按偏好匹配" } };
function collegeSpread(school, code) {
  if (!school || !code) return null;
  const rows = allSchools().filter(r => r.school === school && String(r.code) === String(code) && r.score26 != null);
  const colleges = new Set(rows.map(r => r.college).filter(Boolean));
  if (colleges.size < 2) return null;
  const scores = rows.map(r => r.score26);
  const min = Math.min(...scores), max = Math.max(...scores);
  if (max - min < 15) return null;
  return { rows: rows.slice().sort((a, b) => b.score26 - a.score26), min, max, count: colleges.size };
}
function examLine(c) {
  const e = c.exams || {};
  const rawMath = e["数学"] || c.math || "";
  const math = rawMath === "未知" ? "" : rawMath;
  const major = c.major_exam || e["专业课"] || "";
  if (math && major) return `数学 ${math} · 专业课 ${major}`;
  if (math) return `数学 ${math} · 专业课未收录`;
  if (major) return `专业课 ${major}`;
  return "考试科目未收录";
}
function renderResult(data) {
  $("#result-panel").style.display = "block";
  const note = [];
  if (data.strict_count != null) note.push(`完全匹配 ${data.strict_count} 条`);
  if (data.relaxed) note.push(`严格条件候选不足，已放宽「${data.relaxed}」补充相近院校`);
  $("#match-note").textContent = note.join(" · ");
  const show = ["冲刺", "稳妥", "保底", "参考"].filter(name => ((data.buckets && data.buckets[name]) || []).length > 0);
  const order = show.length ? show : ["冲刺"];
  $("#tiers").innerHTML = order.map(name => {
    const list = (data.buckets && data.buckets[name]) || [], meta = TIER_META[name];
    const cards = list.map((c, i) => {
      const url = safeUrl(c.url);
      const school = url ? `<a class="school" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(c.school || "")}</a>` : `<div class="school">${esc(c.school || "")}</div>`;
      const spread = collegeSpread(c.school, c.code);
      const spreadHtml = spread ? `<div class="spread-wrap"><button class="spread-toggle" type="button" data-school="${esc(c.school)}" data-code="${esc(c.code)}">同校 ${spread.count} 个学院 · 分数 ${spread.min}–${spread.max}</button><div class="spread-list" hidden>${spread.rows.map(r => `<div><span>${esc(r.college || "—")}${r.direction ? " · " + esc(r.direction) : ""}</span><b>${esc(r.score26)}</b></div>`).join("")}</div></div>` : "";
      return `<div class="card" style="animation-delay:${i * 0.04}s">
        <div class="top"><div>${school}<div class="meta">${esc([c.level, c.province, c.city, c.code, c.code_name].filter(Boolean).join(" · "))}</div></div>
          <div class="score">${c.score26 != null ? c.score26 + " 分" : "—"}</div></div>
        <div class="college-line">${esc([c.college, c.direction].filter(Boolean).join(" · ") || "—")}</div>
        <div class="exam-line">${esc(examLine(c))}</div>
        ${spreadHtml}
        <div class="why">${(c.why || []).map(w => `<span>${esc(w)}</span>`).join("")}</div>
        <div class="card-foot" data-cmp="${i}"></div>
      </div>`;
    }).join("");
    return `<div class="tier-col"><h3><span class="dot ${meta.cls}"></span>${name} <span style="font-weight:400;color:var(--muted);font-size:12px">${meta.desc} · ${list.length}</span></h3>${cards}</div>`;
  }).join("");
  // 给推荐卡片挂上「加入对比」按钮
  document.querySelectorAll("#tiers .tier-col").forEach(col => {
    const name = col.querySelector("h3").textContent.trim().split(/\s+/)[0];
    const list = (data.buckets && data.buckets[name]) || [];
    const slots = col.querySelectorAll("[data-cmp]");
    slots.forEach((slot, i) => { if (list[i]) slot.appendChild(compareButton(list[i])); });
  });
  document.querySelectorAll("#tiers .spread-toggle").forEach(btn => {
    btn.addEventListener("click", () => {
      const box = btn.nextElementSibling;
      if (!box) return;
      const open = box.hidden;
      if (!btn.dataset.label) btn.dataset.label = btn.textContent;
      box.hidden = !open;
      btn.textContent = open ? "收起各学院分数" : btn.dataset.label;
    });
  });
}
function renderAiAdvice(data) {
  const panel = $("#ai-panel"), box = $("#ai-body");
  panel.style.display = "block";
  const d = data || {};
  const summary = String(d.summary || "");
  const advice = Array.isArray(d.school_advice) ? d.school_advice.filter(Boolean) : [];
  const plan = Array.isArray(d.study_plan) ? d.study_plan.filter(x => x && (x.subject || x.action)) : [];
  const notes = Array.isArray(d.risk_notes) ? d.risk_notes.filter(Boolean) : (d.risk_notes ? [String(d.risk_notes)] : []);
  box.innerHTML = `
    ${summary ? `<div class="ai-summary">${esc(summary)}</div>` : ""}
    ${advice.length ? `<div class="ai-section"><h3>择校建议</h3><ul>${advice.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
    ${plan.length ? `<div class="ai-section"><h3>复习计划</h3><div class="ai-plan">${plan.map(x => `
      <div class="ai-plan-card"><div class="subj">${esc(x.subject || "科目")}</div>
        <div class="act">${esc(x.action || "")}</div>
        ${x.focus ? `<div class="focus">重点：${esc(x.focus)}</div>` : ""}</div>`).join("")}</div></div>` : ""}
    ${notes.length ? `<div class="ai-notes">${notes.map(esc).join(" · ")}</div>` : ""}
  `;
}

async function generateAiAdvice() {
  const panel = $("#ai-panel");
  panel.style.display = "block";
  if (!state.result) return;
  if (!getKey()) {
    $("#ai-meta").textContent = "";
    $("#ai-body").innerHTML = `<div class="ai-empty">填入 API Key 后，可基于上面的推荐结果生成综合择校建议与分科复习计划。<button id="ai-open-settings" class="btn sm" type="button" style="margin-left:10px">API 设置</button></div>`;
    $("#ai-open-settings").addEventListener("click", () => $("#api-btn").click());
    return;
  }
  $("#ai-meta").textContent = "正在生成…";
  $("#ai-body").innerHTML = '<div class="ai-empty">正在结合推荐结果、预估分与倒计时生成建议…</div>';
  try {
    const profile = readProfile();
    const payload = {
      prefs: state.preferences,
      interval: state.interval,
      ranked: state.result.ranked || [],
      strictCount: state.result.strict_count,
      relaxed: state.result.relaxed,
      daysLeft: daysLeftFromExam(),
      dailyHours: profile.daily_hours || 6,
    };
    const res = await api("/api/ai_suggest", { payload, api_key: getKey(), base_url: getBase() || undefined });
    if (res.engine !== "cloud_api") throw new Error(res.error || "云端不可用");
    renderAiAdvice(res.data);
    const u = res.usage;
    $("#ai-meta").textContent = u ? `DeepSeek · ${u.total_tokens} tokens` : "DeepSeek 生成";
  } catch (e) {
    $("#ai-meta").textContent = "";
    $("#ai-body").innerHTML = `<div class="ai-empty">AI 建议生成失败（${esc(e.message)}），可点右上角「重新生成」重试；上面的推荐结果不受影响。</div>`;
  }
}

function syncRangeOutputs() {
  const map = { "#progress_math": "#out-math", "#progress_english": "#out-english", "#progress_politics": "#out-politics", "#progress_major": "#out-major" };
  Object.keys(map).forEach(k => { $(map[k]).textContent = $(k).value + "%"; });
}
async function runDecision(e) {
  if (e) e.preventDefault();
  $("#status").textContent = "正在生成建议…";
  try {
    const formPrefs = readFormPrefs(), profile = readProfile(), text = $("#nl-text").value.trim();
    let notePrefs = {}, note = "按表单条件生成";
    if (text) {
      const parsed = await api("/api/parse", { text, api_key: getKey(), base_url: getBase() || undefined });
      notePrefs = parsed.preferences || {};
      note = parsed.engine === "cloud_api" ? "补充说明已由云端 API 解析" : "补充说明已由本地规则解析";
      if (parsed.error) note += "（云端不可用，已回退本地）";
    }
    const prefs = mergePrefs(formPrefs, notePrefs);
    const mock = profile.mock_score;
    if (mock == null && notePrefs.score_hint != null) {
      prefs.score_hint = notePrefs.score_hint; profile.mock_score = notePrefs.score_hint;
      $("#mock_score").value = notePrefs.score_hint;
    } else if (mock != null) prefs.score_hint = mock;
    state.preferences = prefs;
    renderParsed({ preferences: prefs, note });
    const est = await api("/api/estimate", { profile });
    state.interval = est; renderEstimate(est);
    const data = await api("/api/decision", { preferences: prefs, score_interval: est, profile, top_n: 12 });
    const reasonMap = {};
    (data.ranked || []).forEach(r => { reasonMap[r.card.school + "|" + r.card.code + "|" + (r.card.college || "") + "|" + r.card.score26] = r.reasons; });
    Object.keys(data.buckets || {}).forEach(tier => {
      data.buckets[tier].forEach(card => {
        card.why = reasonMap[card.school + "|" + card.code + "|" + (card.college || "") + "|" + card.score26] ||
          (card.score26 != null ? ["2026 参考分 " + card.score26 + " 分"] : ["按偏好匹配"]);
      });
    });
    state.result = data; renderResult(data);
    $("#status").textContent = `已从 ${data.total_candidates} 条真实院校参考分中排序`;
    generateAiAdvice();
  } catch (err) {
    $("#status").textContent = "";
    toast("生成失败：" + err.message);
  }
}
function clearForm() {
  $("#profile-form").reset();
  syncRangeOutputs(); tickCountdown();
  $("#parsed").classList.remove("show");
  $("#estimate-panel").style.display = "none";
  $("#result-panel").style.display = "none";
  $("#ai-panel").style.display = "none";
  $("#status").textContent = "";
  state = { preferences: {}, interval: null, result: null, catalogPage: 1 };
}

/* ---------- 初始化 ---------- */
function init() {
  setBadge(); bindApiDialog(); syncRangeOutputs(); initCatalogFilters();

  $("#exam-date").value = /^\d{4}-\d{2}-\d{2}$/.test(storeGet(EXAM_KEY, DEFAULT_EXAM)) ? storeGet(EXAM_KEY, DEFAULT_EXAM) : DEFAULT_EXAM;
  const savedHours = Number(storeGet(HOURS_KEY, "6"));
  $("#plan-hours").value = savedHours > 0 && savedHours <= 16 ? savedHours : 6;
  tickCountdown(); renderPlan(); setInterval(tickCountdown, 1000);
  $("#exam-date").addEventListener("change", () => { storeSet(EXAM_KEY, $("#exam-date").value); tickCountdown(); renderPlan(); });
  $("#plan-hours").addEventListener("change", () => { storeSet(HOURS_KEY, $("#plan-hours").value); renderPlan(); });
  $("#plan-math").addEventListener("change", renderPlan);

  document.querySelectorAll("#nav-tabs .tab").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));
  $("#compare-bar-go").addEventListener("click", () => switchTab("compare"));
  $("#compare-clear").addEventListener("click", () => { compareStore.clear(); renderCompare(); toast("已清空对比清单"); });
  syncCompareUi(); renderCompare();

  $("#profile-form").addEventListener("submit", runDecision);
  $("#ai-regen").addEventListener("click", generateAiAdvice);
  $("#nl-clear").addEventListener("click", clearForm);
  ["#progress_math", "#progress_english", "#progress_politics", "#progress_major"].forEach(id => $(id).addEventListener("input", syncRangeOutputs));
  document.querySelectorAll("#examples .pill").forEach(el => el.addEventListener("click", () => {
    $("#nl-text").value = el.dataset.q;
    toast("已填入补充说明，点「生成择校建议」即可");
  }));

  ["#search-input", "#province-filter", "#level-filter", "#math-filter", "#min-score-filter", "#sort-filter"].forEach(id => {
    $(id).addEventListener("input", () => { state.catalogPage = 1; renderCatalog(); });
    $(id).addEventListener("change", () => { state.catalogPage = 1; renderCatalog(); });
  });
  $("#reset-filters").addEventListener("click", () => {
    ["#search-input", "#min-score-filter"].forEach(s => $(s).value = "");
    ["#province-filter", "#level-filter", "#math-filter"].forEach((s, i) => $(s).selectedIndex = 0);
    $("#sort-filter").value = "score-desc";
    state.catalogPage = 1; renderCatalog();
  });
  renderCatalog();
}
init();
