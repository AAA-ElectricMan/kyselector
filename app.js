const PAGE_SIZE = 24;
const DATA_URL = "./data/all.json";

const elements = {
  search: document.querySelector("#search-input"),
  province: document.querySelector("#province-filter"),
  level: document.querySelector("#level-filter"),
  math: document.querySelector("#math-filter"),
  minScore: document.querySelector("#min-score-filter"),
  sort: document.querySelector("#sort-filter"),
  reset: document.querySelector("#reset-filters"),
  status: document.querySelector("#load-status"),
  list: document.querySelector("#results-list"),
  summary: document.querySelector("#results-summary"),
  pagination: document.querySelector("#pagination"),
  rowsMetric: document.querySelector("#metric-rows"),
  schoolsMetric: document.querySelector("#metric-schools"),
  provincesMetric: document.querySelector("#metric-provinces"),
  matchesMetric: document.querySelector("#metric-matches"),
};

let records = [];
let currentPage = 1;

function text(value, fallback = "暂无数据") {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  return String(value);
}

function makeElement(tag, className, content) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (content !== undefined) {
    node.textContent = content;
  }
  return node;
}

function setOptions(select, values, placeholder) {
  select.replaceChildren(new Option(placeholder, ""));
  values.forEach((value) => {
    select.add(new Option(value, value));
  });
}

function initializeFilters() {
  const provinces = [...new Set(records.map((row) => row.province).filter(Boolean))].sort();
  const mathSubjects = [...new Set(records.map((row) => row.math).filter(Boolean))].sort();
  setOptions(elements.province, provinces, "全部省份");
  setOptions(elements.math, mathSubjects, "全部科目");

  elements.rowsMetric.textContent = records.length.toLocaleString("zh-CN");
  elements.schoolsMetric.textContent = new Set(records.map((row) => row.school).filter(Boolean)).size.toLocaleString("zh-CN");
  elements.provincesMetric.textContent = provinces.length.toLocaleString("zh-CN");
}

function searchableText(row) {
  return [
    row.school,
    row.college,
    row.code,
    row.direction,
    row.province,
    row.city,
    row.math,
    row.exam4,
    row.note,
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("zh-CN");
}

function compareRows(a, b, mode) {
  if (mode === "school-asc") {
    return text(a.school, "").localeCompare(text(b.school, ""), "zh-CN");
  }

  const scoreA = Number.isFinite(a.score26) ? a.score26 : null;
  const scoreB = Number.isFinite(b.score26) ? b.score26 : null;
  if (scoreA === null && scoreB !== null) return 1;
  if (scoreB === null && scoreA !== null) return -1;
  if (scoreA === null && scoreB === null) return text(a.school, "").localeCompare(text(b.school, ""), "zh-CN");
  return mode === "score-asc" ? scoreA - scoreB : scoreB - scoreA;
}

function getFilteredRecords() {
  const query = elements.search.value.trim().toLocaleLowerCase("zh-CN");
  const minimumScore = elements.minScore.value === "" ? null : Number(elements.minScore.value);

  return records
    .filter((row) => {
      if (query && !searchableText(row).includes(query)) return false;
      if (elements.province.value && row.province !== elements.province.value) return false;
      if (elements.level.value && row.level !== elements.level.value) return false;
      if (elements.math.value && row.math !== elements.math.value) return false;
      if (minimumScore !== null && (!Number.isFinite(row.score26) || row.score26 < minimumScore)) return false;
      return true;
    })
    .sort((a, b) => compareRows(a, b, elements.sort.value));
}

function appendFact(container, label, value, className = "") {
  const item = makeElement("div", `fact${className ? ` ${className}` : ""}`);
  item.append(makeElement("span", "fact-label", label));
  item.append(makeElement("span", "fact-value", text(value)));
  container.append(item);
}

function appendDetailLine(container, label, value) {
  const line = makeElement("p");
  const labelNode = makeElement("strong", "", `${label}：`);
  line.append(labelNode, document.createTextNode(text(value)));
  container.append(line);
}

function appendSource(container, url) {
  if (typeof url !== "string" || !url.trim()) return;

  let parsed;
  try {
    parsed = new URL(url, window.location.href);
  } catch (error) {
    console.warn("Skipping invalid source URL:", url, error);
    return;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return;
  const line = makeElement("p");
  line.append(makeElement("strong", "", "来源链接："));
  const link = makeElement("a", "", "查看原始来源");
  link.href = parsed.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  line.append(link);
  container.append(line);
}

function createSchoolCard(row) {
  const card = makeElement("article", "school-card");
  const heading = makeElement("div", "school-card-heading");
  const identity = makeElement("div");
  identity.append(makeElement("h3", "", text(row.school)));
  const subtitle = [row.college, row.code, row.direction].filter(Boolean).join(" · ");
  identity.append(makeElement("p", "school-meta", subtitle || "院系与方向信息待补充"));
  heading.append(identity);

  const badges = makeElement("div", "school-badges");
  badges.append(makeElement("span", `badge badge-level-${text(row.level, "未知")}`, text(row.level, "层次未知")));
  // 招生口径与分数口径必须露在卡片上：非全/专项/异地校区的分数不能当全日制复试线用
  if (row.programType && row.programType !== "全日制") {
    badges.append(makeElement("span", "badge badge-program", row.programType));
  }
  if (row.scoreType === "国家线") {
    badges.append(makeElement("span", "badge badge-national", "国家线"));
  }
  heading.append(badges);
  card.append(heading);

  const facts = makeElement("div", "school-facts");
  const scoreEst = !Number.isFinite(row.score26) && window.KYScoreModel
    ? window.KYScoreModel.predict(row)
    : null;
  appendFact(facts, "2026参考分数", Number.isFinite(row.score26)
    ? row.score26
    : (Number.isFinite(scoreEst) ? `≈${scoreEst}（模型估计）` : null), "fact-score");
  appendFact(facts, "2025参考分数", row.score25);
  appendFact(facts, "2026计划人数", row.plan26);
  appendFact(facts, "数学科目", row.math);
  card.append(facts);

  const disclosure = document.createElement("details");
  disclosure.className = "detail-panel";
  disclosure.append(makeElement("summary", "", "查看详细信息与数据来源"));
  const details = makeElement("div", "detail-content");
  appendDetailLine(details, "地区", [row.province, row.city].filter(Boolean).join(" · "));
  appendDetailLine(details, "招生口径", row.programType);
  appendDetailLine(details, "分数口径", row.scoreType);
  appendDetailLine(details, "专业课", row.exam4);
  appendDetailLine(details, "考试科目", row.exams ? Object.entries(row.exams).map(([name, value]) => `${name} ${value}`).filter((item) => item.trim()).join("；") : "");
  appendDetailLine(details, "数据来源类型", row.source);
  appendDetailLine(details, "备注", row.note);
  if (row.subjEst) {
    appendDetailLine(details, "单科分数说明", "数据为估算参考值");
  }
  appendSource(details, row.url);
  disclosure.append(details);
  card.append(disclosure);

  const actions = document.createElement("div");
  actions.className = "school-actions";
  const compareButton = document.createElement("button");
  compareButton.type = "button";
  compareButton.className = "button button-quiet button-small compare-toggle";
  compareButton.kyRow = row;
  compareButton.textContent = "加入对比";
  compareButton.addEventListener("click", () => {
    const result = window.KYCompare.toggle(row);
    if (result.full) showToast("最多同时对比 4 所，请先在对比页移除一所。");
    else showToast(result.added ? `已加入对比：${row.school}` : `已移出对比：${row.school}`);
    syncCompareUi();
  });
  actions.append(compareButton);
  card.append(actions);

  return card;
}

function showToast(message) {
  let toast = document.querySelector(".toast");
  if (!toast) {
    toast = makeElement("div", "toast");
    document.body.append(toast);
  }
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.remove("is-visible"), 2200);
}

function syncCompareUi() {
  const count = window.KYCompare ? window.KYCompare.list().length : 0;
  const bar = document.querySelector("#compare-bar");
  const barText = document.querySelector("#compare-bar-text");
  if (bar) bar.hidden = count === 0;
  if (barText) barText.textContent = `已选 ${count} / 4 所`;

  document.querySelectorAll(".compare-toggle").forEach((button) => {
    const row = button.kyRow;
    if (!row) return;
    const active = window.KYCompare.has(row);
    button.classList.toggle("is-active", active);
    button.textContent = active ? "已加入对比 ✓" : "加入对比";
  });
}

function renderPagination(pageCount) {
  elements.pagination.replaceChildren();
  elements.pagination.hidden = pageCount <= 1;
  if (pageCount <= 1) return;

  const previous = makeElement("button", "page-button", "上一页");
  previous.type = "button";
  previous.disabled = currentPage <= 1;
  previous.addEventListener("click", () => {
    currentPage -= 1;
    render();
  });

  const next = makeElement("button", "page-button", "下一页");
  next.type = "button";
  next.disabled = currentPage >= pageCount;
  next.addEventListener("click", () => {
    currentPage += 1;
    render();
  });

  elements.pagination.append(
    previous,
    makeElement("span", "page-number", `第 ${currentPage} / ${pageCount} 页`),
    next,
  );
}

function render() {
  const filtered = getFilteredRecords();
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, pageCount);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  elements.matchesMetric.textContent = filtered.length.toLocaleString("zh-CN");
  elements.summary.textContent = filtered.length
    ? `共 ${filtered.length.toLocaleString("zh-CN")} 条结果 · 第 ${currentPage} / ${pageCount} 页`
    : "没有符合条件的院校专业";
  elements.list.replaceChildren();

  if (pageRows.length) {
    pageRows.forEach((row) => elements.list.append(createSchoolCard(row)));
  } else {
    elements.list.append(makeElement("div", "empty-state", "没有找到匹配结果。试试减少筛选条件，或清空条件重新查找。"));
  }
  renderPagination(pageCount);
  syncCompareUi();
}

function handleFilterChange() {
  currentPage = 1;
  render();
}

[
  elements.search,
  elements.province,
  elements.level,
  elements.math,
  elements.minScore,
  elements.sort,
].forEach((control) => {
  control.addEventListener(control === elements.search || control === elements.minScore ? "input" : "change", handleFilterChange);
});

elements.reset.addEventListener("click", () => {
  elements.search.value = "";
  elements.province.value = "";
  elements.level.value = "";
  elements.math.value = "";
  elements.minScore.value = "";
  elements.sort.value = "score-desc";
  currentPage = 1;
  render();
  elements.search.focus();
});

async function loadDataset() {
  if (Array.isArray(window.KY_DATA) && window.KY_DATA.length) {
    records = window.KY_DATA;
    initializeFilters();
    elements.status.hidden = true;
    render();
    return;
  }

  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) {
      throw new Error(`读取数据失败：HTTP ${response.status}`);
    }

    const payload = await response.json();
    if (!Array.isArray(payload)) {
      throw new Error("数据格式不正确：预期 all.json 是数组。");
    }

    records = payload;
    initializeFilters();
    elements.status.hidden = true;
    render();
  } catch (error) {
    console.error("Dataset loading failed:", error);
    elements.status.textContent = `${error.message}。请通过本地 HTTP 服务打开网站，并确认 data/all.json 存在。`;
    elements.status.classList.add("is-error");
    elements.matchesMetric.textContent = "—";
    elements.summary.textContent = "数据未能加载";
  }
}

loadDataset();
document.addEventListener("ky-compare-change", syncCompareUi);
syncCompareUi();
