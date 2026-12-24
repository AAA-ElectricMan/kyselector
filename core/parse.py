# -*- coding: utf-8 -*-
"""自然语言模型：DeepSeek 云端 API 解析口语需求为结构化偏好。

- API key 由前端从浏览器 localStorage 读取，经请求体传入，服务端仅内存使用，
  不写盘、不写日志、不进仓库。
- 无 key 或调用失败时回退到本地规则解析，保证离线也能演示。
- 只输出偏好槽位，绝不生成院校分数或录取概率。
"""
import json
import re
import urllib.error
import urllib.request

DEFAULT_BASE_URL = "https://api.deepseek.com"
DEFAULT_MODEL = "deepseek-chat"

LEVELS = ("985", "211", "双一流", "双非")
RISK_WORDS = {"保守": "保守", "稳": "保守", "求稳": "保守", "冲刺": "进取", "进取": "进取", "冒险": "进取", "均衡": "均衡"}
GOAL_WORDS = {"就业": "employment", "工作": "employment", "读博": "phd", "博士": "phd", "求稳": "safe", "名校": "brand"}
CITY_HINTS = [
    "北京", "上海", "广州", "深圳", "杭州", "南京", "武汉", "西安", "成都", "重庆", "天津", "苏州",
    "长沙", "合肥", "郑州", "济南", "青岛", "大连", "沈阳", "哈尔滨", "长春", "厦门", "福州", "南昌",
    "昆明", "贵阳", "太原", "石家庄", "兰州", "宁波", "无锡", "常州", "东莞", "佛山", "珠海",
    "江苏", "浙江", "广东", "山东", "湖北", "陕西", "四川", "河南", "湖南", "安徽", "福建", "辽宁",
    "吉林", "黑龙江", "河北", "山西", "江西", "云南", "贵州", "广西", "海南", "甘肃", "新疆", "宁夏",
    "青海", "西藏", "内蒙古", "合肥", "济南", "青岛", "烟台", "温州", "嘉兴", "绍兴", "徐州", "福州",
]
CODES = {
    "085400": ["电子信息", "大类"], "085401": ["新一代电子信息技术"], "085402": ["通信工程", "通信"],
    "085403": ["集成电路"], "085404": ["计算机技术", "计算机"], "085405": ["软件工程", "软件"],
    "085406": ["控制工程", "控制"], "085407": ["仪器仪表"], "085408": ["光电信息"],
    "085409": ["生物医学工程", "生医"], "085410": ["人工智能", "AI"], "085411": ["大数据"],
    "085412": ["网络与信息安全", "网安", "信息安全"],
}
FIELDS = ("cities", "levels", "codes", "keywords", "risk", "goal", "study_mode", "degree_type", "math")


def empty_prefs():
    return {
        "cities": [], "levels": [], "codes": [], "keywords": [],
        "risk": "", "goal": "", "study_mode": "", "degree_type": "", "math": "",
        "score_hint": None,
    }


def _clean_list(values):
    if not isinstance(values, list):
        return []
    seen, out = set(), []
    for v in values:
        s = str(v).strip() if v is not None else ""
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return out


def normalize_prefs(raw):
    """把 LLM 或规则产出的偏好字典规整为固定 schema，剔除任何分数/概率字段。"""
    raw = raw if isinstance(raw, dict) else {}
    out = empty_prefs()
    out["cities"] = _clean_list(raw.get("cities"))
    out["levels"] = [x for x in _clean_list(raw.get("levels")) if x in LEVELS]
    out["codes"] = [x for x in _clean_list(raw.get("codes")) if x in CODES]
    out["keywords"] = _clean_list(raw.get("keywords"))[:6]
    risk = str(raw.get("risk") or "").strip()
    out["risk"] = risk if risk in ("保守", "均衡", "进取") else ""
    goal = str(raw.get("goal") or "").strip()
    out["goal"] = goal if goal in ("employment", "phd", "safe", "brand") else ""
    mode = str(raw.get("study_mode") or "").strip()
    out["study_mode"] = mode if mode in ("全日制", "非全日制") else ""
    degree = str(raw.get("degree_type") or "").strip()
    out["degree_type"] = degree if degree in ("专业学位", "学术学位") else ""
    math = str(raw.get("math") or "").strip()
    out["math"] = math if math in ("数一", "数二", "数三") else ""
    score = raw.get("score_hint")
    try:
        score = int(float(score)) if score not in (None, "") else None
        if score is not None and not (0 <= score <= 500):
            score = None
    except (TypeError, ValueError):
        score = None
    out["score_hint"] = score
    return out


def local_parse(text):
    """本地规则解析：覆盖常见口语表达，离线可用。"""
    text = str(text or "")
    p = empty_prefs()
    p["cities"] = list(dict.fromkeys(c for c in CITY_HINTS if c in text))[:6]
    p["levels"] = [lv for lv in LEVELS if lv in text]
    found_codes = []
    for code, words in CODES.items():
        if code in text or any(w in text for w in words):
            found_codes.append(code)
    p["codes"] = found_codes[:4]
    for word, risk in RISK_WORDS.items():
        if word in text:
            p["risk"] = risk
            break
    for word, goal in GOAL_WORDS.items():
        if word in text:
            p["goal"] = goal
            break
    if "非全日制" in text:
        p["study_mode"] = "非全日制"
    elif "全日制" in text:
        p["study_mode"] = "全日制"
    if "学硕" in text or "学术学位" in text:
        p["degree_type"] = "学术学位"
    elif "专硕" in text or "专业学位" in text:
        p["degree_type"] = "专业学位"
    # 处理「不想考数一」这类否定：先剔除否定片段，再匹配数学科目
    neg_math = re.sub(r"(?:不想考|不考|别考|避开考|不想要|不要|避开|不)\s*数[一二三]", "", text)
    for m in ("数一", "数二", "数三"):
        if m in neg_math:
            p["math"] = m
            break
    # 支持 250-460 分（工学真实区间，天然避开 211/985 层次数字）；
    # 先剔除 6 位专业代码，避免 085404 中的 404 被当成估分
    score_text = re.sub(r"08\d{4}|[0-9]{6}", " ", text)
    candidates = [int(m.group(1)) for m in re.finditer(r"(?<!\d)([2-4]\d{2})(?!\d)", score_text)]
    valid = [v for v in candidates if 250 <= v <= 460]
    if valid:
        p["score_hint"] = valid[-1]
    return p


def _build_prompt(text):
    return (
        "你是考研择校助手。请把考生的自然语言需求解析成结构化偏好 JSON，只输出一个 JSON 对象，"
        "不要解释、不要 markdown。字段与取值约束如下（不确定就留空字符串或空数组）：\n"
        "{\n"
        '  "cities": ["城市或省份"],\n'
        '  "levels": ["985"|"211"|"双一流"|"双非"],\n'
        '  "codes": ["085400".."085412"],\n'
        '  "keywords": ["专业方向关键词"],\n'
        '  "risk": ""|"保守"|"均衡"|"进取",\n'
        '  "goal": ""|"employment"|"phd"|"safe"|"brand",\n'
        '  "study_mode": ""|"全日制"|"非全日制",\n'
        '  "degree_type": ""|"专业学位"|"学术学位",\n'
        '  "math": ""|"数一"|"数二"|"数三",\n'
        '  "score_hint": null 或 预估初试总分整数\n'
        "}\n"
        "禁止输出任何院校分数线、录取概率或建议结论。需求原文：\n" + str(text)
    )


def cloud_parse(text, api_key, base_url=None, model=None, timeout=30):
    """调用 DeepSeek / OpenAI 兼容接口，返回 (prefs, meta)。key 不落盘。"""
    api_key = str(api_key or "").strip()
    if not api_key:
        raise ValueError("缺少 API key")
    base = str(base_url or DEFAULT_BASE_URL).rstrip("/")
    if not base.startswith(("https://", "http://")):
        raise ValueError("API 地址非法")
    payload = {
        "model": str(model or DEFAULT_MODEL),
        "messages": [
            {"role": "system", "content": "只输出符合要求的单个 JSON 对象，不要额外文字。"},
            {"role": "user", "content": _build_prompt(text)},
        ],
        "temperature": 0,
        "stream": False,
        "response_format": {"type": "json_object"},
    }
    endpoint = base if base.endswith("/chat/completions") else base + "/chat/completions"
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + api_key,
        },
        method="POST",
    )
    try:
        with urllib.request.build_opener().open(req, timeout=timeout) as resp:
            body = json.loads(resp.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as exc:
        code = exc.code
        try:
            exc.read()
        except Exception:
            pass
        raise RuntimeError(f"API 返回 HTTP {code}") from None
    except (TimeoutError, OSError) as exc:
        raise RuntimeError("API 调用超时或网络不可达") from None

    try:
        content = body["choices"][0]["message"]["content"]
        parsed = json.loads(content)
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise RuntimeError("API 返回内容不是合法 JSON") from exc
    if not isinstance(parsed, dict):
        raise RuntimeError("API 返回内容不是 JSON 对象")
    return normalize_prefs(parsed), {"model": payload["model"], "provider": "deepseek"}


def parse(text, api_key=None, base_url=None, model=None):
    """统一入口：有 key 走云端，否则回退本地规则。"""
    text = str(text or "").strip()
    if api_key:
        try:
            prefs, meta = cloud_parse(text, api_key, base_url, model)
            return {"engine": "cloud_api", "preferences": prefs, "meta": meta, "error": None}
        except Exception as exc:  # noqa: BLE001
            return {
                "engine": "local_fallback",
                "preferences": local_parse(text),
                "meta": {},
                "error": str(exc),
            }
    return {"engine": "local_fallback", "preferences": local_parse(text), "meta": {}, "error": None}
