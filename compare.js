(() => {
  "use strict";

  const el = {
    wrap: document.querySelector("#compare-table-wrap"),
    empty: document.querySelector("#compare-empty"),
    clear: document.querySelector("#compare-clear"),
    status: document.querySelector("#compare-status"),
  };

  const ROWS = [
    { label: "院校层次", pick: (row) => row.level || "—" },
    { label: "地区", pick: (row) => [row.province, row.city].filter(Boolean).join(" · ") || "—" },
    { label: "院系", pick: (row) => row.college || "—" },
    { label: "专业代码", pick: (row) => row.code || "—" },
    { label: "研究方向", pick: (row) => row.direction || "—" },
    { label: "2026 参考分", pick: (row) => score(row.score26), emphasis: true },
    { label: "2025 参考分", pick: (row) => score(row.score25) },
    { label: "分数变化", pick: (row) => deltaText(row) },
    { label: "2026 计划人数", pick: (row) => row.plan26 || "暂无" },
    { label: "数学科目", pick: (row) => row.math || "暂无" },
    { label: "专业课", pick: (row) => row.exam4 || "未标注" },
    { label: "数据来源", pick: (row) => row.source || "—" },
  ];

  function score(value) {
    return Number.isFinite(value) ? String(value) : "暂无";
  }

  function deltaText(row) {
    if (!Number.isFinite(row.score26) || !Number.isFinite(row.score25)) return "数据不足";
    const diff = row.score26 - row.score25;
    if (diff === 0) return "持平";
    return diff > 0 ? `↑ ${diff}` : `↓ ${Math.abs(diff)}`;
  }

  function bestOf(rows, picker) {
    let best = null;
    rows.forEach((row) => {
      const value = picker(row);
      if (Number.isFinite(value) && (best === null || value < best)) best = value;
    });
    return best;
  }

  function render() {
    const rows = window.KYCompare ? window.KYCompare.list() : [];
    el.clear.disabled = rows.length === 0;

    if (!rows.length) {
      el.empty.hidden = false;
      el.wrap.hidden = true;
      el.wrap.replaceChildren();
      el.status.hidden = true;
      return;
    }

    el.empty.hidden = true;
    el.wrap.hidden = false;
    el.wrap.replaceChildren();

    const table = document.createElement("table");
    table.className = "compare-table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const corner = document.createElement("th");
    corner.className = "compare-corner";
    corner.textContent = "对比项";
    headRow.append(corner);

    rows.forEach((row) => {
      const th = document.createElement("th");
      th.scope = "col";

      const title = document.createElement("div");
      title.className = "compare-school";
      title.textContent = row.school || "未命名院校";
      th.append(title);

      const sub = document.createElement("div");
      sub.className = "compare-school-meta";
      sub.textContent = [row.college, row.code, row.direction].filter(Boolean).join(" · ") || "—";
      th.append(sub);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "compare-remove";
      remove.textContent = "移除";
      remove.addEventListener("click", () => {
        window.KYCompare.remove(window.KYCompare.keyOf(row));
        render();
      });
      th.append(remove);
      headRow.append(th);
    });
    thead.append(headRow);
    table.append(thead);

    const tbody = document.createElement("tbody");
    const lowScore = bestOf(rows, (row) => (Number.isFinite(row.score26) ? row.score26 : null));

    ROWS.forEach((item) => {
      const tr = document.createElement("tr");
      const label = document.createElement("th");
      label.scope = "row";
      label.textContent = item.label;
      tr.append(label);

      rows.forEach((row) => {
        const td = document.createElement("td");
        const text = item.pick(row);
        td.textContent = text;
        if (item.label === "2026 参考分" && Number.isFinite(row.score26) && row.score26 === lowScore) {
          td.classList.add("is-best");
          td.title = "当前对比中参考分最低";
        }
        tr.append(td);
      });
      tbody.append(tr);
    });
    table.append(tbody);
    el.wrap.append(table);

    el.status.hidden = false;
    el.status.textContent = `已选 ${rows.length} / ${window.KYCompare.max} 所。绿色分数为当前对比中最低（相对更易上岸，仅供参考）。`;
  }

  el.clear.addEventListener("click", () => {
    window.KYCompare.clear();
    render();
  });

  document.addEventListener("ky-compare-change", render);
  render();
})();
