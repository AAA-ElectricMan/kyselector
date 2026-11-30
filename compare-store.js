(() => {
  const KEY = "ky-compare-v1";
  const MAX = 4;
  const FIELDS = [
    "school", "level", "province", "city", "college", "code", "direction",
    "score26", "score25", "plan26", "math", "exam4", "source", "url", "note", "dirName", "tier",
  ];

  // 双击 file:// 打开时部分浏览器禁用 localStorage，退回内存存储
  let fallbackList = [];
  const storageOk = (() => {
    try {
      localStorage.setItem("__ky_probe__", "1");
      localStorage.removeItem("__ky_probe__");
      return true;
    } catch (error) {
      return false;
    }
  })();

  function read() {
    if (!storageOk) return fallbackList.slice();
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (error) {
      console.warn("读取对比列表失败", error);
      return [];
    }
  }

  function notify(list) {
    document.dispatchEvent(new CustomEvent("ky-compare-change", { detail: { count: list.length } }));
  }

  function write(list) {
    if (!storageOk) {
      fallbackList = list.slice();
    } else {
      try {
        localStorage.setItem(KEY, JSON.stringify(list));
      } catch (error) {
        console.warn("保存对比列表失败", error);
        fallbackList = list.slice();
      }
    }
    notify(list);
  }

  function keyOf(row) {
    return [row.school, row.college || "", row.code || "", row.direction || ""].join("|");
  }

  const api = {
    max: MAX,
    list: read,
    keyOf,
    has(row) {
      const key = keyOf(row);
      return read().some((item) => keyOf(item) === key);
    },
    toggle(row) {
      const current = read();
      const key = keyOf(row);
      const index = current.findIndex((item) => keyOf(item) === key);
      if (index >= 0) {
        current.splice(index, 1);
        write(current);
        return { added: false };
      }
      if (current.length >= MAX) return { added: false, full: true };
      const trimmed = {};
      FIELDS.forEach((field) => {
        if (row[field] !== undefined) trimmed[field] = row[field];
      });
      current.push(trimmed);
      write(current);
      return { added: true };
    },
    remove(key) {
      write(read().filter((item) => keyOf(item) !== key));
    },
    clear() {
      write([]);
    },
  };

  window.KYCompare = api;
})();
