(() => {
  "use strict";

  const DEFAULT_EXAM = "2027-12-25";
  const DATE_KEY = "ky-exam-date";
  const HOURS_KEY = "ky-daily-hours";
  const MATH_KEY = "ky-math-subject";

  const el = {
    days: document.querySelector("#countdown-days"),
    weeks: document.querySelector("#countdown-weeks"),
    hours: document.querySelector("#countdown-hours"),
    minutes: document.querySelector("#countdown-minutes"),
    examLine: document.querySelector("#exam-line"),
    stageChip: document.querySelector("#stage-chip"),
    examDate: document.querySelector("#exam-date"),
    dailyHours: document.querySelector("#daily-hours"),
    mathSubject: document.querySelector("#math-subject"),
    stageCard: document.querySelector("#stage-card"),
    allocCard: document.querySelector("#alloc-card"),
    milestoneCard: document.querySelector("#milestone-card"),
    tipCard: document.querySelector("#tip-card"),
  };

  const STAGES = [
    {
      min: 300,
      key: "foundation",
      name: "基础阶段",
      summary: "时间最充裕，重点是打牢数学与专业课底子，别急着刷套卷。",
      focus: [
        "数学：过完高数、线代基础，配套基础题，整理错题本。",
        "英语：单词滚动背诵，长难句与阅读精读并行。",
        "专业课：确定目标院校考试科目，教材过第一轮。",
        "政治：暂不投入大块时间，最多跟课了解框架。",
      ],
      avoid: "过早做整套真题、频繁换目标院校、只看视频不动手。",
      weights: { 数学: 40, 英语: 25, 专业课: 20, 政治: 5, 复盘: 10 },
      tips: [
        "今天先给数学安排一段完整时间，别被零碎任务切碎。",
        "把昨天没弄懂的一道基础题彻底搞懂，比刷新题更有用。",
        "给专业课列一份章节清单，标出已经过完的部分。",
      ],
    },
    {
      min: 150,
      key: "strengthen",
      name: "强化阶段",
      summary: "进入提分期，数学与专业课要开始上强度，英语转向真题。",
      focus: [
        "数学：强化课 + 分块训练，重点题型反复练。",
        "专业课：第二轮，开始整理框架与真题题型。",
        "英语：阅读真题逐篇精做，积累高频词。",
        "政治：开始跟课，配合选择题练习。",
      ],
      avoid: "只听课不做题、错题只抄不改、专业课等到最后才启动。",
      weights: { 数学: 35, 英语: 20, 专业课: 25, 政治: 10, 复盘: 10 },
      tips: [
        "今天挑一个薄弱题型，限时做完再逐题复盘。",
        "给专业课整理一页思维导图，用自己的话复述一遍。",
        "把英语真题里反复出现的词单独记一页。",
      ],
    },
    {
      min: 75,
      key: "real",
      name: "真题提高",
      summary: "以真题为主线，开始按考试节奏训练，暴露问题比追求分数重要。",
      focus: [
        "数学：真题按年份或题型成套训练，严格限时。",
        "专业课：真题 + 参考书交叉复习，补齐冷门章节。",
        "英语：整套真题限时，作文开始动笔。",
        "政治：选择题刷题 + 错题回看。",
      ],
      avoid: "真题做完不复盘、只看答案不看过程、作息混乱。",
      weights: { 数学: 30, 英语: 15, 专业课: 30, 政治: 15, 复盘: 10 },
      tips: [
        "今天按考试时间做一套题，训练专注度比多做题更重要。",
        "把最近三次错题按知识点归类，找出重复出错的那一类。",
        "复盘时写下失分原因，不要只标对错。",
      ],
    },
    {
      min: 30,
      key: "sprint",
      name: "冲刺阶段",
      summary: "查漏补缺 + 背诵，稳住手感，别在最后阶段开新坑。",
      focus: [
        "数学：错题与高频题型回顾，隔天保持计算手感。",
        "专业课：背诵框架与常考大题，模拟答题。",
        "英语：作文模板内化，阅读保持频率。",
        "政治：大题背诵 + 选择题限时。",
      ],
      avoid: "突然换资料、熬夜刷题、纠结偏题怪题。",
      weights: { 数学: 25, 英语: 15, 专业课: 25, 政治: 20, 复盘: 15 },
      tips: [
        "今天优先复习错题本，不要开新的难题。",
        "按考试时间起床，把生物钟调到初试节奏。",
        "政治背诵安排在记忆最好的时段，别硬撑。",
      ],
    },
    {
      min: 0,
      key: "final",
      name: "考前收尾",
      summary: "只剩最后几天，目标是稳定状态、减少失误。",
      focus: [
        "只做轻量复习：错题、公式、作文模板、政治大题。",
        "确认准考证、身份证、文具与考场路线。",
        "按考试时间作息，保证睡眠。",
      ],
      avoid: "通宵突击、对答案、临时改答题策略。",
      weights: { 数学: 20, 英语: 15, 专业课: 20, 政治: 30, 复盘: 15 },
      tips: [
        "今天把证件和文具装进包里，别留到最后一晚。",
        "只看错题和公式，不再挑战新题。",
        "提前踩点考场，算好路上时间。",
      ],
    },
  ];

  const MILESTONES = [
    { offset: 360, title: "确定目标范围", desc: "筛出 6-8 所院校，核对考试科目与参考书。" },
    { offset: 300, title: "数学基础一轮", desc: "高数、线代基础过完，英语单词至少一轮。" },
    { offset: 240, title: "强化启动", desc: "数学进强化，专业课教材第一轮收尾。" },
    { offset: 180, title: "专业课二轮", desc: "专业课框架成型，开始接触真题。" },
    { offset: 120, title: "真题阶段", desc: "数学、专业课成套真题，政治正式启动。" },
    { offset: 60, title: "全真模考", desc: "按考试时间模考，固定答题节奏。" },
    { offset: 30, title: "冲刺背诵", desc: "政治大题、专业课背诵，错题回看。" },
    { offset: 7, title: "考前准备", desc: "证件文具、考场路线、作息调整。" },
  ];

  function readStore(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.warn("保存失败", error);
    }
  }

  function parseDate(value) {
    const parts = String(value || "").split("-").map(Number);
    if (parts.length !== 3 || parts.some((item) => !Number.isFinite(item))) return null;
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatDate(date) {
    const week = ["日", "一", "二", "三", "四", "五", "六"][date.getDay()];
    return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日（周${week}）`;
  }

  function dayDiff(from, to) {
    const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
    return Math.round((b - a) / 86400000);
  }

  function currentStage(daysLeft) {
    if (daysLeft < 0) return { key: "done", name: "初试已结束", summary: "如果还在准备复试或二战，可以重新设置日期。", focus: [], avoid: "", weights: null, tips: [] };
    return STAGES.find((stage) => daysLeft >= stage.min) || STAGES[STAGES.length - 1];
  }

  function renderCountdown(examDate) {
    const now = new Date();
    const diffMs = examDate - now;
    const daysLeft = Math.max(0, Math.ceil(diffMs / 86400000));
    const stage = currentStage(daysLeft);

    el.days.textContent = String(daysLeft);
    el.weeks.textContent = String(Math.floor(daysLeft / 7));
    el.hours.textContent = String(Math.max(0, Math.floor((diffMs % 86400000) / 3600000)));
    el.minutes.textContent = String(Math.max(0, Math.floor((diffMs % 3600000) / 60000)));

    const over = examDate < new Date(now.getFullYear(), now.getMonth(), now.getDate());
    el.examLine.textContent = over
      ? `初试日期 ${formatDate(examDate)} 已过，可在上方修改为新一届日期。`
      : `初试日期：${formatDate(examDate)}`;

    el.stageChip.textContent = `${stage.name}${over ? "" : ` · 剩余 ${daysLeft} 天`}`;
    el.stageChip.className = `stage-chip stage-${stage.key}`;
    return { stage, daysLeft };
  }

  function listBlock(title, items, className) {
    const block = document.createElement("div");
    block.className = `plan-block ${className || ""}`.trim();
    const heading = document.createElement("h3");
    heading.textContent = title;
    block.append(heading);
    const list = document.createElement("ul");
    items.forEach((item) => {
      const li = document.createElement("li");
      li.textContent = item;
      list.append(li);
    });
    block.append(list);
    return block;
  }

  function renderStage(stage) {
    el.stageCard.replaceChildren();
    const head = document.createElement("div");
    head.className = "plan-card-head";
    const eyebrow = document.createElement("p");
    eyebrow.className = "eyebrow";
    eyebrow.textContent = "CURRENT STAGE";
    const title = document.createElement("h2");
    title.textContent = stage.name;
    const summary = document.createElement("p");
    summary.className = "plan-summary";
    summary.textContent = stage.summary;
    head.append(eyebrow, title, summary);
    el.stageCard.append(head);

    if (stage.focus.length) el.stageCard.append(listBlock("这一阶段做什么", stage.focus));
    if (stage.avoid) {
      const avoid = document.createElement("p");
      avoid.className = "plan-avoid";
      avoid.textContent = `尽量避免：${stage.avoid}`;
      el.stageCard.append(avoid);
    }
  }

  function renderAllocation(stage, hours, mathSubject) {
    el.allocCard.replaceChildren();
    const head = document.createElement("div");
    head.className = "plan-card-head";
    const eyebrow = document.createElement("p");
    eyebrow.className = "eyebrow";
    eyebrow.textContent = "DAILY SPLIT";
    const title = document.createElement("h2");
    title.textContent = "每日时间分配";
    const summary = document.createElement("p");
    summary.className = "plan-summary";
    summary.textContent = `按每天 ${hours} 小时、${mathSubject} 估算，只作参考，可按薄弱科目调整。`;
    head.append(eyebrow, title, summary);
    el.allocCard.append(head);

    if (!stage.weights) {
      el.allocCard.append(listBlock("提示", ["设置一个未来的初试日期即可生成时间分配。"]));
      return;
    }

    const weights = { ...stage.weights };
    if (mathSubject === "数一") {
      weights.数学 += 5;
      weights.专业课 = Math.max(10, weights.专业课 - 5);
    }

    const wrap = document.createElement("div");
    wrap.className = "alloc-list";
    Object.entries(weights).forEach(([name, percent]) => {
      const item = document.createElement("div");
      item.className = "alloc-item";
      const top = document.createElement("div");
      top.className = "alloc-top";
      const label = document.createElement("span");
      label.textContent = name;
      const time = document.createElement("strong");
      const minutes = Math.round((hours * 60 * percent) / 100);
      time.textContent = `${((hours * percent) / 100).toFixed(1)} 小时（约 ${minutes} 分钟）`;
      top.append(label, time);
      const bar = document.createElement("div");
      bar.className = "alloc-bar";
      const fill = document.createElement("span");
      fill.style.width = `${percent}%`;
      bar.append(fill);
      item.append(top, bar);
      wrap.append(item);
    });
    el.allocCard.append(wrap);
  }

  function renderMilestones(examDate) {
    el.milestoneCard.replaceChildren();
    const head = document.createElement("div");
    head.className = "plan-card-head";
    const eyebrow = document.createElement("p");
    eyebrow.className = "eyebrow";
    eyebrow.textContent = "MILESTONES";
    const title = document.createElement("h2");
    title.textContent = "关键节点";
    const summary = document.createElement("p");
    summary.className = "plan-summary";
    summary.textContent = "按初试日期倒推，完成一项就划掉一项。";
    head.append(eyebrow, title, summary);
    el.milestoneCard.append(head);

    const today = new Date();
    const list = document.createElement("ol");
    list.className = "milestone-list";

    MILESTONES.forEach((item) => {
      const date = new Date(examDate.getFullYear(), examDate.getMonth(), examDate.getDate() - item.offset);
      const li = document.createElement("li");
      const days = dayDiff(today, date);
      li.className = days < 0 ? "is-past" : days <= 30 ? "is-current" : "";

      const dateNode = document.createElement("span");
      dateNode.className = "milestone-date";
      dateNode.textContent = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

      const body = document.createElement("div");
      const nameNode = document.createElement("strong");
      nameNode.textContent = item.title;
      const descNode = document.createElement("p");
      descNode.textContent = item.desc;
      body.append(nameNode, descNode);

      const state = document.createElement("span");
      state.className = "milestone-state";
      state.textContent = days < 0 ? "已过" : days <= 30 ? "进行中" : `还剩 ${days} 天`;

      li.append(dateNode, body, state);
      list.append(li);
    });

    el.milestoneCard.append(list);
  }

  function renderTips(stage) {
    el.tipCard.replaceChildren();
    const head = document.createElement("div");
    head.className = "plan-card-head";
    const eyebrow = document.createElement("p");
    eyebrow.className = "eyebrow";
    eyebrow.textContent = "TODAY";
    const title = document.createElement("h2");
    title.textContent = "今天可以做什么";
    const summary = document.createElement("p");
    summary.className = "plan-summary";
    summary.textContent = new Date().toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "long" });
    head.append(eyebrow, title, summary);
    el.tipCard.append(head);

    const tips = stage.tips.length ? stage.tips : ["先设定一个初试日期，再来查看每日建议。"];
    const start = Math.floor(Date.now() / 86400000) % tips.length;
    const picked = [];
    for (let i = 0; i < Math.min(3, tips.length); i += 1) {
      picked.push(tips[(start + i) % tips.length]);
    }
    el.tipCard.append(listBlock("优先做这几件事", picked, "plan-tips"));
  }

  function update() {
    const examDate = parseDate(el.examDate.value) || parseDate(DEFAULT_EXAM);
    const hours = Math.min(16, Math.max(1, Number(el.dailyHours.value) || 6));
    const mathSubject = el.mathSubject.value;

    writeStore(DATE_KEY, el.examDate.value);
    writeStore(HOURS_KEY, String(hours));
    writeStore(MATH_KEY, mathSubject);

    const { stage } = renderCountdown(examDate);
    renderStage(stage);
    renderAllocation(stage, hours, mathSubject);
    renderMilestones(examDate);
    renderTips(stage);
  }

  const savedDate = readStore(DATE_KEY, DEFAULT_EXAM);
  el.examDate.value = /^\d{4}-\d{2}-\d{2}$/.test(savedDate) ? savedDate : DEFAULT_EXAM;
  el.dailyHours.value = readStore(HOURS_KEY, "6");
  const savedMath = readStore(MATH_KEY, "数二");
  if (["数一", "数二"].includes(savedMath)) el.mathSubject.value = savedMath;

  [el.examDate, el.dailyHours, el.mathSubject].forEach((control) => {
    control.addEventListener("change", update);
  });
  el.dailyHours.addEventListener("input", update);

  update();
  setInterval(update, 60000);
})();
