# -*- coding: utf-8 -*-
"""生成 30 条端到端验收样例与结果（大作业要求：至少 30 条测试数据 + 检查方式）。

运行：python -X utf8 tools/run_acceptance.py
输出：data/acceptance_30.json（含输入、解析偏好、预估分、Top3 推荐、检查项）
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from core import data as data_mod, decision, estimate, parse  # noqa: E402

CASES = [
    "想去杭州读计算机技术，211，数二，求稳，330分",
    "985冲刺，北京上海，人工智能，数一，370分",
    "求稳上岸，双非也行，软件工程，数二，290分",
    "深圳或广州，通信工程，优先就业，340分",
    "不想考数一，想考数二，杭州330分左右",
    "南京211，085404，全日制专硕，350分",
    "武汉985，电子信息大类，数一，冲刺，380分",
    "成都电子科技大学方向的通信工程，360分",
    "上海交大或浙大，计算机技术，数一，390分",
    "西安电子科技大学，人工智能，求稳，355分",
    "合肥工业大学，控制工程，数二，310分",
    "北京邮电大学，085404，数一，375分",
    "苏州大学，软件工程，专硕，320分",
    "华南理工大学，集成电路，985，360分",
    "杭州电子科技大学，电子信息，就业，315分",
    "B区求稳，宁夏大学或石河子大学，290分",
    "天津大学，计算机技术，数一，进取，370分",
    "东南大学，通信工程，冲刺，385分",
    "湖南大学，085410人工智能，数二，345分",
    "重庆邮电大学，通信工程，双非，305分",
    "哈尔滨工业大学，计算机，数一，375分",
    "中山大学，软件工程，求稳，340分",
    "北京航空航天大学，电子信息，数一，380分",
    "南京航空航天大学，控制工程，211，335分",
    "同济大学，人工智能，冲刺，370分",
    "大连理工大学，085404，数一，350分",
    "厦门大学，电子信息，985，360分",
    "山东大学，计算机技术，数二，330分",
    "深圳大学，软件工程，优先就业，325分",
    "中国海洋大学，085404，求稳，310分",
]


def main():
    results = []
    for i, text in enumerate(CASES, 1):
        p = parse.parse(text)
        prefs = p["preferences"]
        est = estimate.predict({
            "mock_score": prefs.get("score_hint") or 320,
            "gpa": 3.4, "daily_hours": 6, "gpa_scale": 4,
        })
        interval = {"p10": est["p10"], "p50": est["p50"], "p90": est["p90"], "provided": True}
        res = decision.build_decision(prefs, interval, top_n=12)
        top3 = [
            {"school": c["card"]["school"], "code": c["card"]["code"],
             "score26": c["card"]["score26"], "tier": c["tier"], "fit": c["fit"]}
            for c in res["ranked"][:3]
        ]
        strict_rows = decision.filter_candidates(data_mod.candidates_with_score(), prefs)[0]
        strict_keys = {(r.get("school"), r.get("code"), r.get("score26")) for r in strict_rows}
        hard_ok = (res["relaxed"] != "") or all(
            (c["card"]["school"], c["card"]["code"], c["card"]["score26"]) in strict_keys
            for c in res["ranked"][:3]
        )
        checks = {
            "有预估分区间": est["p10"] <= est["p50"] <= est["p90"],
            "有Top3推荐": len(top3) == 3,
            "无概率字段": "probability" not in res and "admit_rate" not in res,
            "有有效分档推荐": any(res["buckets"][t] for t in ("冲刺", "稳妥", "保底")),
            "硬约束命中": hard_ok,
        }
        results.append({
            "id": i, "input": text, "engine": p["engine"],
            "preferences": prefs, "estimate": est,
            "top3": top3, "checks": checks,
            "passed": all(checks.values()),
        })
    passed = sum(1 for r in results if r["passed"])
    out = ROOT / "data" / "acceptance_30.json"
    out.write_text(json.dumps({"total": len(results), "passed": passed, "cases": results},
                              ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"ACCEPTANCE: {passed}/{len(results)} passed -> {out}")
    for r in results:
        if not r["passed"]:
            print("  FAIL case", r["id"], r["input"], r["checks"])


if __name__ == "__main__":
    main()
