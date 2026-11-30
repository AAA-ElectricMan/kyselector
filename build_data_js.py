# -*- coding: utf-8 -*-
"""把 data/all.json 打包成 data/all-data.js，使页面可以双击离线打开。

浏览器禁止 file:// 页面 fetch 本地 JSON，所以用 <script> 引入数据。
数据更新后重新运行：py build_data_js.py
"""
import json
from pathlib import Path

BASE = Path(__file__).resolve().parent
SOURCE = BASE / "data" / "all.json"
TARGET = BASE / "data" / "all-data.js"


def main():
    rows = json.loads(SOURCE.read_text(encoding="utf-8"))
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
    TARGET.write_text("window.KY_DATA = " + payload + ";\n", encoding="utf-8")
    size = TARGET.stat().st_size
    print(f"已生成 {TARGET.name}：{len(rows)} 条记录，{size / 1024 / 1024:.2f} MB")


if __name__ == "__main__":
    main()
