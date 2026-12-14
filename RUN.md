# 运行说明（怎么装、怎么跑）

> 作品：0854 考研择校助手（KeySelector）
> 形态：纯静态前端 + 一个可选的 Python 代理；无需数据库、无需构建工具。

## 1. 最快路径：不装任何东西

直接用浏览器（Chrome / Edge）打开项目根目录的 `index.html`。

- 此时处于**本地规则模式**：估分、候选池、冲/稳/保推荐全部在浏览器里算，不联网、不需要 Key。
- 参考分模型（`score-model.js`，56 维岭回归）随页面加载，缺 2026 分数的院校会显示“模型估计”。
- 缺点：没有 AI 生成的个性化理由与风险提示（页面会提示“没有可用的 API Key”）。

适合：现场演示断网、或老师只想快速看界面。

## 2. 完整模式（带 AI 解读）

需要 Python 3.8+（Windows 自带或从 python.org 安装，安装时勾选 Add to PATH）。

```powershell
cd KYselector
python server.py            # 默认 http://127.0.0.1:8000
# 或指定端口：python server.py --port 8001
```

然后浏览器打开 `http://127.0.0.1:8000`。

AI 解读需要一个 DeepSeek API Key，三种给法（任选其一）：

| 方式 | 做法 | 说明 |
|---|---|---|
| 服务端配置（推荐演示用） | 在项目根目录新建 `server_config.json`，内容 `{"deepseek_api_key": "sk-..."}` | 该文件已被服务端屏蔽，浏览器无法访问；不要提交到仓库 |
| 环境变量 | `$env:DEEPSEEK_API_KEY="sk-..."` 后再启动 | 优先级高于配置文件 |
| 页面内填写 | 页面右侧「AI 设置」填 Key | 只存在浏览器 localStorage，适合个人本机 |

页面顶部会显示后端状态：`已连接模型服务` → 走代理；`离线/本地规则` → 纯前端；`本机直连` → 页面内 Key 直连 DeepSeek。

## 3. 目录结构

```
KYselector/
├─ index.html              页面结构
├─ app.js                  表格、详情、对比、筛选
├─ advisor.js              画像读取、估分、候选池、冲稳保、AI 调用与降级
├─ score-model.js          参考分模型（V2，56 维，由训练脚本生成，勿手改）
├─ styles.css
├─ data/
│  ├─ all.json             1053 条院校专业记录（唯一数据源）
│  ├─ all-data.js          上面文件的 JS 版本（供 file:// 直开）
│  ├─ score_model.json     模型参数（56 维）
│  └─ scores_py.json       Python 端预测值，供一致性测试比对
├─ server.py               静态服务 + /api/chat 代理（隐藏 Key、限流、拦截敏感文件）
├─ train_score_model.py    训练脚本（分组 5 折 + 消融 + 两阶段实验）
├─ gen_score_model_js.py   把 score_model.json 生成 score-model.js
├─ build_data_js.py        把 all.json 生成 all-data.js
├─ tools/retag_data.py     给数据补 programType / scoreType 字段
├─ tests/                  46 条用例 + 31 条画像 + 一致性测试
└─ docs/迭代记录/           V1 基线、V2 微调过程、V1 代码快照
```

## 4. 跑测试（验收时可现场演示）

```powershell
# 需要 Node 18+ 与 Python 3.8+
node tests/qa_advisor_test.js     # 19 条：估分/候选池/三档/降级/缺分标签
node tests/qa_profiles30.js       # 31 条画像端到端
node tests/qa_parity_test.js      # JS 与 Python 模型一致性
python tests/qa_data_test.py      # 8 条：数据完整性
python tests/qa_server_test.py    # 13 条：health/404/限流/请求体上限（用假 Key + 死端口，不花钱）
```

期望结果：19/19、31/31、6/6、8/8、13/13。脚本只读项目文件，不改业务代码。

## 5. 重新训练模型（改了数据才需要）

```powershell
python tools/retag_data.py          # 1) 补口径字段
python train_score_model.py         # 2) 训练，输出 data/score_model.json + scores_py.json
python gen_score_model_js.py        # 3) 生成 score-model.js
python build_data_js.py             # 4) 生成 data/all-data.js
node tests/qa_parity_test.js        # 5) 确认 JS 与 Python 预测一致
```

注意：`score-model.js` 是生成物，不要手改；只改 Python 不改 JS 会被一致性测试拦下。

## 6. 常见问题

| 现象 | 原因 / 处理 |
|---|---|
| 直接双击 index.html 后表格为空 | 检查 `data/all-data.js` 是否存在；缺失时页面会尝试 fetch `all.json`，file:// 下浏览器会拦截 |
| 启动 server.py 报端口占用 | `python server.py --port 8001` 换端口 |
| 打印中文/`R²` 报 UnicodeEncodeError | 控制台是 GBK；脚本已加 `sys.stdout.reconfigure(encoding="utf-8")`，若仍报错执行 `chcp 65001` |
| 页面显示“离线”但 server 已启动 | 用 `http://127.0.0.1:8000` 打开，而不是 `file://`；检查 `/api/health` 是否返回 `{"ok": true}` |
| 想限制只让本机访问 | `python server.py` 默认只监听 127.0.0.1；设置 `PORT` 环境变量时才会监听 0.0.0.0 |
| 部署在 nginx 后面，限流把所有人当同一个 IP | 启动时设 `TRUST_PROXY=1`，服务端才采信 `X-Forwarded-For` |

## 7. 数据与隐私说明

- 数据：1053 条 0854 招生记录，来自院校官网、院系官网与公开复试方案（来源字段逐条记录），仅用于课程作业。
- 测试画像：31 条中仅第 1 条来自本人，其余为构造样本；不含任何他人隐私信息。
- API Key：仅保存在本机（`server_config.json` 或浏览器 localStorage），服务端不会回传、不写入日志。
