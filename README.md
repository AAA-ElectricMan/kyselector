# 研选 · 2028 考研择校（网页端）

面向 2028 考研（0854 电子信息）的网页版择校工具，无需构建工具，也不包含手机 App。DeepSeek 的调用放在本地服务端完成，API Key 不会出现在网页里。

包含四个页面：

- **择校查询**（`index.html`）：按关键词、省份、院校层次、数学科目、参考分数筛选院校专业，可加入对比。
- **AI 择校助手**（`advisor.html`）：填写英语四六级、高数/线代/专业课成绩、绩点、复习进度、城市与院校层次偏好，由 DeepSeek 综合给出冲 / 稳 / 保三个推荐。
- **院校对比**（`compare.html`）：最多 4 所横向对比参考分数、涨跌、招生计划、数学科目与地区。
- **备考计划**（`plan.html`）：2028 考研倒计时、当前阶段重点、每日时间分配与关键节点。

## 本地打开（最简单，双击即可）

直接双击 `index.html` 就能用，不需要装环境、不需要启动服务、断网也能看数据：

- 择校查询、院校对比、备考计划：全部可用
- AI 择校助手：在右侧「AI 设置」填入自己的 Key 后，浏览器直接调用 DeepSeek（需要联网）；不填则使用「本地规则」给出冲 / 稳 / 保三档

数据已经打包进 `data/all-data.js`，所以没有服务器的跨域限制。改过 `data/all.json` 后，运行一次：

```powershell
py build_data_js.py
```

## AI 的两种用法

**方式一：页面里填自己的 Key（最简单）**

打开 [advisor.html](./advisor.html) → 右侧「AI 设置」粘贴 Key → 保存到本机。Key 只存在浏览器 localStorage，直接请求 DeepSeek，不经过任何服务器。

**方式二：运行 server.py（Key 不进浏览器）**

```powershell
py server.py
```

然后访问 <http://127.0.0.1:8000/>，Key 从 `server_config.json` 或环境变量读取，页面拿不到 Key。适合把网站放到公网时使用。

## 要不要发布到 GitHub？

**不发布也能用**，双击 `index.html` 即可。

发布到 GitHub Pages 只是多一个公网网址（方便老师随时打开），页面部分完全一样；由于 Pages 不能运行 Python，AI 只能走「页面里填 Key」的方式，**不要把 Key 写进仓库**。

## 配置 DeepSeek API Key（唯一需要你填写的地方）

打开 [server_config.json](./server_config.json)，把 Key 填进 `deepseek_api_key`：

```json
{
  "deepseek_api_key": "在这里粘贴你的 Key（sk-...）",
  "model": "deepseek-chat",
  "api_url": "https://api.deepseek.com/chat/completions"
}
```

保存后刷新页面即可，**无需重启服务**。Key 申请地址：<https://platform.deepseek.com/api_keys>

说明：
- 该文件只由 `server.py` 在服务端读取，并对浏览器请求返回 404，页面源码和网络请求里都看不到 Key。
- 也可以用环境变量 `DEEPSEEK_API_KEY`（优先级更高），适合不想把 Key 写进文件的情况。
- `.gitignore` 已忽略 `server_config.json`，避免误提交到公开仓库。
- 换成公网部署时，请把 `server.py` 的代理逻辑迁到正式后端（云函数 / 容器），同样不要把 Key 放进前端。

未配置 Key 时助手仍可用：会退回到**本地规则模式**，按分数差、成绩和复习进度给出三个参考结果，并在结果里说明当前不是 AI 生成。

## 文件结构

```text
KYselector/
├── index.html          择校查询页
├── advisor.html        AI 择校助手页
├── styles.css          两个页面共用的样式
├── app.js              查询页：搜索、筛选、排序、分页
├── advisor.js          AI 助手：表单、候选筛选、调用后端、结果渲染
├── compare.html        院校对比页
├── compare.js          对比表格渲染
├── compare-store.js    对比清单（localStorage，多页面共享）
├── plan.html           备考计划页
├── plan.js             倒计时、阶段建议、时间分配与节点
├── site-nav.js         导航栏对比数量角标
├── build_data_js.py    把 data/all.json 打包成 data/all-data.js（离线双击用）
├── score-model.js      自训练参考分模型的前端推理（由脚本生成，勿手改）
├── train_score_model.py  训练参考分模型（numpy 手写岭回归与 MLP）
├── gen_score_model_js.py 把 data/score_model.json 写成 score-model.js
├── server.py           本地服务：托管页面 + 代理 DeepSeek（Key 只在服务端）
├── render.yaml         云平台部署配置（可选）
├── requirements.txt    Python 依赖说明（本项目无第三方依赖）
├── server_config.json  DeepSeek Key / 模型配置（已 gitignore）
├── .gitignore
├── README.md
└── data/               数据集（40 个文件）
    ├── all.json        0854 院校专业主数据（查询页与 AI 助手使用）
    ├── all-data.js     由 all.json 生成的离线数据包（页面直接加载）
    ├── all.csv         同一份数据的表格版
    ├── catalog.json    研招网全国专业目录
    ├── catalog_merged.json  研招网 ∪ 掌上考研
    ├── kao.json        院校专业详情（复试线/招生/科目/参考书）
    ├── majors.json     部分院校报录数据
    ├── data/ data2/ data3/   分组采集的原始 JSON
    └── majors_raw/     报录比原始文本
```

## AI 助手的工作方式

1. 按「城市 / 省份」「院校层次」「专业代码」从 `data/all.json` 筛出候选院校；候选不足时依次放宽专业代码、院校层次、城市，并在结果中提示放宽了哪一项。
2. 按你的成绩、四六级、复习进度和每日学习时长估算参考分（也可以直接填自估总分）。
3. 从候选池按“与估分的差距”分档抽取（冲/稳/保三个区间都保留候选，每校最多 2 条、总量 45 条），把考生信息和候选列表发给本地 `server.py`，由服务端带上 Key 调用 DeepSeek；模型只在这批候选中选冲 / 稳 / 保各一个，并输出推荐理由、风险与下一步动作。
4. 浏览器端校验返回结果，按「学校 + 专业代码」把推荐对回本地数据；匹配不到的推荐不套用其他专业的数据，并明确标注「未匹配」。
5. 后端未配置 Key、Key 无效、余额不足、限流或超时，都会自动切换到本地规则，并在结果里说明原因。

## 自己训练的参考分模型（score-model.js）

`train_score_model.py` 用 `data/all.json` 里 981 条有 2026 参考分的记录训练一个岭回归：43 维特征（院校层次、地区、
城市等级、专业代码、学院关键词、数学科目、A/B 区、招生计划、学费），Z-score 标准化后闭式求解，正则系数 λ=0.1。
5 折交叉验证 MAE 27.95、R² 0.254，比均值基线（MAE 33.01）低约 5 分；同样训练的 16 单元 MLP 验证误差反而更大
（MAE 43.36），因此最终选岭回归。分层 MAE：985 25.7、211 29.9、双非 24.1（双一流只有 10 条样本，不作结论）。

```powershell
py train_score_model.py     # 重新训练，写出 data/score_model.json 与 metrics.txt
py gen_score_model_js.py     # 把权重写成 score-model.js（前端直接加载）
```

- 用途一：官网未公布 2026 参考分的 72 条记录由模型给出估计值（279—355，中位 325），进入候选池参与分档，
  界面对这些数字统一标注「模型估计」，不会与官网分数混在一起。
- 用途二：残差体检。残差最大的记录多为「执行国家线 / 非全日制」，与数据里 178 条 264 分的口径问题一致，
  已列入人工复核清单。
- 一致性：`score-model.js` 按同一份特征 spec 在前端复算，1053 条记录 Python 与浏览器两端最大差异 0.005 分。

## 数据说明

- `all.json` 为 2025 / 2026 届参考数据，你参加的是 2028 届考试，分数线、招生计划、专业目录都可能变化。
- 页面展示的分数仅用于横向比较，不代表录取线，也不构成报考承诺。
- 报考前请以目标院校当年招生简章、专业目录和复试细则为准。

## 后续可以继续做

- 院校专业详情页与多校对比
- 收藏 / 备选清单（浏览器本地存储）
- 接入 `kao.json`，补充复试线、参考书和逐年招生
- 部署到公网时，把 `server.py` 的代理逻辑迁移到云函数或容器
