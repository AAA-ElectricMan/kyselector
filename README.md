# 研选 · 0854 电子信息考研择校决策

用自然语言描述你的情况，直接给出**预估初试分**与**冲刺 / 稳妥 / 保底**择校建议。基于 981 条真实 2026 院校专业参考分和公开国家线数据，本地运行。

## 怎么跑

**直接双击 `index.html`**，浏览器打开就是主页面。白底毛玻璃界面，顶部四个标签：
- **择校建议**：填选偏好与画像（全部选填）→ 生成择校建议 → 预估分与冲/稳/保推荐 → **AI 综合建议与复习计划**（基于推荐结果与倒计时，由 DeepSeek 生成，禁止编造分数线/院校/概率）；表单不再要求填「距初试天数」，由学习计划页倒计时自动同步
- **查询院校**：1053 条院校专业数据，支持关键词/地区/层次/科目/分数筛选、排序与分页，可加入对比
- **院校对比**：最多 4 所横向对比参考分、涨跌、招生计划、数学科目与地区
- **学习计划**：距离初试实时倒计时（天/周/小时/分/秒）、当前阶段建议、每日时间分配与关键节点

- 不需要启动服务、不需要 Python、不需要安装任何依赖，离线可用。
- 数据与模型权重已打包进 `data/bundle.js`，推理逻辑在 `assets/engine.js`（与 `core/*.py` 严格一致，124 项一致性断言通过）。
- 若修改或重新训练了 `data/`、`models/` 下的数据，运行 `python tools/build_bundle.py` 重新打包即可。
- 填了 DeepSeek API key 后由浏览器直连云端解析偏好；不填则走本地规则，同样可用。
- 可选：`server.py` 保留为 HTTP 模式（`runtime\python\python.exe -X utf8 server.py --open-browser`），仅用于需要 localhost 服务的场景，日常无需使用。

## 三个模型

| 模型 | 方案 | 作用 |
|---|---|---|
| 自然语言 | DeepSeek 云端 API（可选） | 把口语需求解析成结构化偏好；无 key 时回退本地规则 |
| 估分 | 分位数回归 p10/p50/p90 | 给出初试总分区间，基于公开国家线 + 981 条真实分数分布校准 |
| 择校决策 | 开源小模型微调 + 蒸馏 MLP | 对 981 条候选排序并分冲/稳/保，给出匹配理由 |

### API Key 说明（上传 GitHub 前必读）

点击右上角「API 设置」输入 DeepSeek API Key，**只保存在你浏览器的 localStorage**，不写入项目文件、不上传、服务端仅内存使用、不记录日志。不填也能用（本地规则解析）。请确认 `.gitignore` 已生效，不要把任何 `sk-` 开头的密钥提交到仓库。

## 数据

- `data/schools.json`：1053 条 2026 院校专业参考分（981 条含分数，147 校 / 31 省），由公开的 0854 考研整理数据规整而来。
- `data/public_facts.json`：教育部工学门类近六年国家线（2026=264）与公开院校梯队分数带。
- `data/decision_pairs.json`：由真实参考分派生的 2600 条「考生-院校适配度」弱监督样本（训练/测试划分）。

## 训练（可选，开发机执行）

部署权重 `models/*.json` 已随项目提供，无需重训即可运行。若要复现训练：

```bash
# 隔离环境安装训练依赖（不污染便携 Python）
python -m venv .trainenv
.trainenv\Scripts\pip install torch --index-url https://download.pytorch.org/whl/cpu
.trainenv\Scripts\pip install transformers peft datasets accelerate modelscope

runtime\python\python.exe -X utf8 tools\train_estimate.py      # 估分模型（纯标准库）
runtime\python\python.exe -X utf8 tools\build_decision_data.py # 决策样本（纯标准库）
.trainenv\Scripts\python tools\train_decision.py              # 微调 Qwen2.5-0.5B 教师 + 质量门控 + 蒸馏 MLP
runtime\python\python.exe -X utf8 tools\eval_models.py        # 留出集评估（纯标准库）
```

`tools/train_decision.py --skip-teacher` 跳过 LLM 微调，仅用弱监督标签训练部署 MLP；`--reuse-teacher` 复用已保存的 `models/decision_teacher/` adapter，避免重复几十分钟的 LoRA 训练。训练脚本内置质量门控：教师与弱监督标签的 Spearman 相关低于 0.7 时不融合教师软标签，保证部署排序质量。

## 测试与验收

```bash
runtime\python\python.exe -X utf8 tests/test_v4.py          # 47 项回归断言
runtime\python\python.exe -X utf8 tools\run_acceptance.py   # 30 条端到端验收样例，输出 data/acceptance_30.json
node tests/test_browser.js                                  # 浏览器引擎与后端 124 项一致性断言
```

验收样例覆盖城市/层次/方向/数学科目/风险/分数解析、估分区间、冲稳保三档推荐与「无概率字段」安全检查，逐条记录输入、解析偏好、预估分、Top3 与检查结果。

## 目录

```
index.html           双击即用的主页面（无需服务）
assets/              浏览器推理引擎 engine.js + 前端样式与逻辑
data/bundle.js       浏览器直接加载的数据与模型权重包
core/                服务端与训练共用的纯标准库实现
data/                主数据与训练集
models/              轻量推理权重（可入库）
tools/               数据打包、构建与模型训练脚本
tests/               回归与前后端一致性测试
server.py            可选 HTTP 服务（日常无需使用）
legacy_v3/           旧版归档（本地追溯，不入库）
```

## 说明

院校分数为公开整理参考分，非逐条官方核验，且混合了国家线/复试线/录取分等不同口径（已隔离 308 条明显门槛线，不参与冲稳保分档），对 2028 考研存在年份滞后；估分区间基于公开分布校准与合成画像训练；**估分 MAE 与决策 Spearman 均是合成/弱监督留出集上的拟合指标，不是真实录取结果预测精度**。择校排序与分层仅供备考参考，不构成录取概率预测。模型性能评估与诊断详见 `models/EVALUATION.md`。
