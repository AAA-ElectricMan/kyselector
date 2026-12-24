/* 浏览器端引擎一致性测试：用 Node 复算 30 条验收样例，与 Python 后端结果逐条比对 */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
global.window = global;
require(path.join(ROOT, "data/bundle.js"));
const engine = require(path.join(ROOT, "assets/engine.js"));

const acc = JSON.parse(fs.readFileSync(path.join(ROOT, "data/acceptance_30.json"), "utf8"));
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else { failed++; console.log("[FAIL]", name, detail || ""); }
}

check("HTML 无绝对路径资源", !/(src|href)="\/assets\//.test(html));
check("HTML 引入 bundle/engine/app", ["data/bundle.js", "assets/engine.js", "assets/app.js"].every((s) => html.includes(s)));
check("数据与模型已加载", engine.DATA.schools.length === 1053 && !!engine.DATA.estimate && !!engine.DATA.decision);
check("有参考分候选 981 条", engine.buildDecision({}, { p10: 300, p50: 320, p90: 340 }, 12).total_candidates === 981);

function profileFor(text, hint) {
  return { mock_score: hint || 320, gpa: 3.4, daily_hours: 6, gpa_scale: 4 };
}

for (const c of acc.cases) {
  const p = engine.localParse(c.input);
  check(`#${c.id} 偏好一致`, JSON.stringify(p) === JSON.stringify(c.preferences), JSON.stringify(p));
  const est = engine.predict(profileFor(c.input, p.score_hint));
  check(`#${c.id} 估分一致`, est.p10 === c.estimate.p10 && est.p50 === c.estimate.p50 && est.p90 === c.estimate.p90,
    JSON.stringify(est) + " vs " + JSON.stringify(c.estimate));
  const dec = engine.buildDecision(p, est, 12);
  const got = dec.ranked.slice(0, 3).map((r) => [r.card.school, r.card.code, r.card.score26, r.fit]);
  const want = c.top3.map((r) => [r.school, r.code, r.score26, r.fit]);
  check(`#${c.id} Top3 一致`, JSON.stringify(got) === JSON.stringify(want),
    JSON.stringify(got) + " vs " + JSON.stringify(want));
  check(`#${c.id} 无概率字段`, !/概率|录取率|%/.test(JSON.stringify(dec.ranked.slice(0, 3))));
}

console.log(`BROWSER_ENGINE_TEST: ${passed}/${passed + failed} passed`);
process.exit(failed ? 1 : 0);
