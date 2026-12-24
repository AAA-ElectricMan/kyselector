# -*- coding: utf-8 -*-
"""V4 回归测试（纯标准库，覆盖三个模型 + 数据 + 服务 + 安全边界）。

运行：python -X utf8 tests/test_v4.py
"""
import json
import sys
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from core import data as data_mod  # noqa: E402
from core import decision, estimate, parse  # noqa: E402
import server  # noqa: E402

PASS = 0
FAIL = 0


def check(name, cond, detail=""):
    global PASS, FAIL
    if cond:
        PASS += 1
    else:
        FAIL += 1
        print("FAIL:", name, detail)


def test_data():
    rows = data_mod.load_schools()
    scored = data_mod.candidates_with_score()
    check("数据 1053 条", len(rows) == 1053, len(rows))
    check("有参考分 981 条", len(scored) == 981, len(scored))
    check("覆盖学校 >=140", data_mod.summary()["schools"] >= 140)
    facts = data_mod.load_public_facts()
    check("公开国家线 2026=264", facts["national_line_A"]["2026"] == 264)
    check("字段包含 score26", all("score26" in r for r in rows))


def test_parse():
    p = parse.local_parse("想去杭州读085404计算机技术，211，数二，求稳，330分")
    check("规则解析城市", "杭州" in p["cities"], p)
    check("规则解析层次", "211" in p["levels"], p)
    check("规则解析代码", "085404" in p["codes"], p)
    check("规则解析风险", p["risk"] == "保守", p)
    check("规则解析数学", p["math"] == "数二", p)
    check("规则解析分数", p["score_hint"] == 330, p)
    p2 = parse.local_parse("985冲刺北京上海人工智能考数一370分")
    check("多城市解析", "北京" in p2["cities"] and "上海" in p2["cities"])
    check("进取风险", p2["risk"] == "进取", p2)
    norm = parse.normalize_prefs({"cities": ["北京"], "levels": ["985", "非法"],
                                  "codes": ["085404"], "risk": "保守",
                                  "score26": 350, "probability": 0.9})
    check("非法层次被剔除", norm["levels"] == ["985"], norm)
    check("不携带分数/概率字段", "score26" not in norm and "probability" not in norm, norm)
    check("空输入安全", parse.parse("")["engine"] == "local_fallback")
    check("无 key 不调云端", parse.parse("北京", api_key="")["engine"] == "local_fallback")
    check("400+ 分数可读", parse.local_parse("985冲刺数一405分")["score_hint"] == 405)
    check("否定数学不误判", parse.local_parse("不想考数一，想考数二，杭州330分")["math"] == "数二")
    check("专业代码不误读为分数", parse.local_parse("085404计算机技术，211，330分")["score_hint"] == 330)
    check("城市去重", len(parse.local_parse("北京北京上海")["cities"]) == 2)


def test_estimate():
    high = estimate.predict({"gpa": 3.9, "cet4": 620, "cet6": 580, "math_score": 92,
                             "linear_score": 90, "major_score": 90, "daily_hours": 9,
                             "days_left": 60, "progress_math": 90, "progress_english": 85,
                             "progress_politics": 60, "progress_major": 80})
    low = estimate.predict({"gpa": 2.5, "cet4": 0, "cet6": 0, "math_score": 60,
                            "linear_score": 60, "major_score": 62, "daily_hours": 3,
                            "days_left": 300, "progress_math": 20, "progress_english": 20,
                            "progress_politics": 10, "progress_major": 20})
    check("估分 p10<=p50<=p90", high["p10"] <= high["p50"] <= high["p90"], high)
    check("强画像分数高于弱画像", high["p50"] > low["p50"], (high["p50"], low["p50"]))
    check("估分在合理区间", 240 <= high["p50"] <= 460, high)
    check("估分不含概率字段", "probability" not in high and "admit_rate" not in high)
    check("估分模型状态可用", estimate.status()["available"])


def test_decision():
    prefs = parse.local_parse("想去杭州211，085404，数二，求稳，330分")
    interval = {"p10": 305, "p50": 330, "p90": 355, "provided": True}
    res = decision.build_decision(prefs, interval, top_n=12)
    check("候选总数 981", res["total_candidates"] == 981, res["total_candidates"])
    check("返回排序结果", len(res["ranked"]) == 12, len(res["ranked"]))
    check("排序按 fit 降序", all(res["ranked"][i]["fit"] >= res["ranked"][i + 1]["fit"] for i in range(11)))
    check("每条有理由", all(len(c["reasons"]) > 0 for c in res["ranked"]))
    check("每条有卡字段", all("school" in c["card"] and "score26" in c["card"] for c in res["ranked"]))
    check("分层键齐全", set(["冲刺", "稳妥", "保底", "参考"]).issubset(set(res["buckets"].keys())))
    check("引擎标注约束+训练MLP", res["engine"] == "constrained_trained_mlp")
    check("决策不含概率字段", "probability" not in res and "admit_rate" not in res)
    # 城市过滤
    f = decision.build_decision({}, interval, top_n=12, filters={"cities": ["杭州"]})
    check("城市过滤生效", len(f["ranked"]) > 0 and all(("杭州" in (c["card"]["city"] or "") or "浙江" in (c["card"]["province"] or "")) for c in f["ranked"]))
    check("决策模型状态可用", decision.status()["available"])


def test_server():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{port}"
    try:
        def get(p):
            return json.loads(urllib.request.urlopen(base + p, timeout=5).read().decode())
        def post(p, d):
            req = urllib.request.Request(base + p, data=json.dumps(d).encode(),
                                         headers={"Content-Type": "application/json"})
            return json.loads(urllib.request.urlopen(req, timeout=10).read().decode())
        h = get("/api/health")
        check("健康检查 ok", h["ok"] and h["data"]["scored_rows"] == 981)
        st = get("/api/status")
        check("状态含三模型", "estimate" in st and "decision" in st)
        page = urllib.request.urlopen(base + "/", timeout=5).read().decode()
        check("首页包含 API 设置入口", "API 设置" in page)
        check("首页不含满屏免责", "非官方参考" not in page and "官方来源参考" not in page)
        js = urllib.request.urlopen(base + "/assets/app.js", timeout=5).read().decode()
        check("前端 localStorage 存 key", "localStorage" in js and "kyselector_api_key_v4" in js)
        check("前端不硬编码 key", "sk-" not in js.replace('"sk-..."', ""))
        css = urllib.request.urlopen(base + "/assets/styles.css", timeout=5).read().decode()
        check("样式可访问", len(css) > 100)
        pr = post("/api/parse", {"text": "北京985，人工智能，370分"})
        check("API 解析", pr["preferences"]["cities"] == ["北京"] and pr["preferences"]["score_hint"] == 370)
        est = post("/api/estimate", {"profile": {"gpa": 3.6, "mock_score": 340}})
        check("API 估分", est["p10"] <= est["p50"] <= est["p90"])
        dec = post("/api/decision", {"preferences": pr["preferences"], "score_interval": est, "top_n": 8})
        check("API 决策", len(dec["ranked"]) == 8)
        # 路径穿越防护
        try:
            urllib.request.urlopen(base + "/assets/../server.py", timeout=5)
            check("路径穿越防护", False)
        except urllib.error.HTTPError as e:
            check("路径穿越防护", e.code == 404)
    finally:
        srv.shutdown()


def main():
    test_data()
    test_parse()
    test_estimate()
    test_decision()
    test_server()
    print(f"V4_TEST_RESULT: {PASS}/{PASS + FAIL} passed")
    if FAIL:
        sys.exit(1)


if __name__ == "__main__":
    main()
