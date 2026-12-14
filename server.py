# -*- coding: utf-8 -*-
"""KYselector 本地服务：托管网页 + 代理 DeepSeek 请求。

API Key 只保存在同目录的 server_config.json（或环境变量 DEEPSEEK_API_KEY），
浏览器请求 /api/chat 时由服务端转发。Key 不会出现在网页、前端代码或浏览器网络面板里。

用法：
    py server.py               # http://127.0.0.1:8000
    py server.py --port 8080   # 换端口
"""
import argparse
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
from collections import defaultdict, deque
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = Path(__file__).resolve().parent
CONFIG_FILE = BASE / "server_config.json"
DEFAULT_ENDPOINT = "https://api.deepseek.com/chat/completions"
DEFAULT_MODEL = "deepseek-chat"
MAX_BODY = 256 * 1024
BLOCKED_FILES = {"server_config.json", "server.py", ".env"}
# 只有显式设置 TRUST_PROXY=1（部署在反向代理后面）时才信任 X-Forwarded-For，
# 否则任何人都能通过伪造该请求头绕过限流。
TRUST_PROXY = os.environ.get("TRUST_PROXY", "").strip().lower() in {"1", "true", "yes"}

RATE_WINDOW_SECONDS = 3600
try:
    RATE_LIMIT = int(os.environ.get("AI_HOURLY_LIMIT", "30"))
except ValueError:
    RATE_LIMIT = 30
_rate_hits = defaultdict(deque)
_rate_lock = threading.Lock()


def allow_ai_request(ip):
    if RATE_LIMIT <= 0:
        return True
    now = time.time()
    with _rate_lock:
        hits = _rate_hits[ip]
        while hits and now - hits[0] > RATE_WINDOW_SECONDS:
            hits.popleft()
        if len(hits) >= RATE_LIMIT:
            return False
        hits.append(now)
        return True


def read_settings():
    settings = {"api_key": "", "model": DEFAULT_MODEL, "endpoint": DEFAULT_ENDPOINT}
    if CONFIG_FILE.exists():
        try:
            data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            settings["api_key"] = str(data.get("deepseek_api_key") or "").strip()
            settings["model"] = str(data.get("model") or DEFAULT_MODEL).strip()
            settings["endpoint"] = str(data.get("api_url") or DEFAULT_ENDPOINT).strip()
        except (OSError, ValueError) as exc:
            print(f"[config] 读取 server_config.json 失败：{exc}", file=sys.stderr)

    env_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if env_key:
        settings["api_key"] = env_key
    return settings


class AppHandler(SimpleHTTPRequestHandler):
    server_version = "KYSelector/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE), **kwargs)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _client_ip(self):
        forwarded = self.headers.get("X-Forwarded-For", "") if TRUST_PROXY else ""
        if forwarded:
            return forwarded.split(",")[0].strip() or self.client_address[0]
        return self.client_address[0]

    def _blocked(self):
        path = self.path.split("?", 1)[0]
        # 逐段检查：/server.py 与 /.git/config 都要拦住，不能只看最后一段
        for part in path.split("/"):
            if not part or part == ".":
                continue
            if part in BLOCKED_FILES or part.startswith("."):
                return True
        return False

    def do_GET(self):
        if self.path.split("?", 1)[0] == "/api/health":
            settings = read_settings()
            self._send_json(
                200,
                {"ok": True, "configured": bool(settings["api_key"]), "model": settings["model"]},
            )
            return
        if self._blocked():
            self.send_error(404)
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/api/chat":
            self._send_json(404, {"error": {"message": "接口不存在"}})
            return

        settings = read_settings()
        if not settings["api_key"]:
            self._send_json(
                503,
                {"error": {"message": "服务端未配置 DeepSeek API Key，请填写 server_config.json 的 deepseek_api_key 后重试。"}},
            )
            return

        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self._send_json(400, {"error": {"message": "请求体为空或过大"}})
            return

        if not allow_ai_request(self._client_ip()):
            self._send_json(429, {"error": {"message": "AI 调用次数已达上限（默认每小时 30 次），请稍后再试，或先看本地规则结果。"}})
            return

        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            self._send_json(400, {"error": {"message": "请求体不是合法 JSON"}})
            return

        messages = payload.get("messages")
        if not isinstance(messages, list) or not messages:
            self._send_json(400, {"error": {"message": "缺少 messages"}})
            return

        upstream_body = {
            "model": settings["model"],
            "messages": messages[-4:],
            "temperature": 0.4,
            "max_tokens": 3000,
            "response_format": {"type": "json_object"},
            "stream": False,
        }
        request = urllib.request.Request(
            settings["endpoint"],
            data=json.dumps(upstream_body, ensure_ascii=False).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "Authorization": "Bearer " + settings["api_key"],
            },
            method="POST",
        )

        result = self._forward(request)
        if result is None:
            return
        status, body = result

        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _forward(self, request, attempts=2):
        """转发到 DeepSeek；网络类错误自动重试一次（HTTP 错误不重试，避免重复计费/无效请求）。"""
        last_error = None
        for index in range(attempts):
            try:
                with urllib.request.urlopen(request, timeout=95) as response:
                    return response.status, response.read()
            except urllib.error.HTTPError as exc:
                return exc.code, exc.read()
            except (urllib.error.URLError, TimeoutError) as exc:
                last_error = exc
                if index + 1 < attempts:
                    time.sleep(0.4)
        if isinstance(last_error, TimeoutError):
            self._send_json(504, {"error": {"message": "DeepSeek 响应超时，已自动重试一次，仍失败，请稍后再试。"}})
        else:
            reason = getattr(last_error, "reason", None) or "网络异常"
            self._send_json(502, {"error": {"message": f"无法连接 DeepSeek：{reason}（已自动重试一次）"}})
        return None


def main():
    parser = argparse.ArgumentParser(description="KYselector 本地服务（网页 + DeepSeek 代理）")
    default_host = os.environ.get("HOST") or ("0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
    parser.add_argument("--host", default=default_host, help="监听地址，默认仅本机")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8000")), help="端口，默认 8000")
    args = parser.parse_args()

    settings = read_settings()
    try:
        server = ThreadingHTTPServer((args.host, args.port), AppHandler)
    except OSError as exc:
        print(f"启动失败：端口 {args.port} 不可用（{exc}）。可用 --port 换一个端口。", file=sys.stderr)
        raise SystemExit(1)

    print(f"服务已启动：http://{args.host}:{args.port}")
    print("AI 状态：" + ("已配置 Key，走服务端代理" if settings["api_key"] else "未配置 Key，网页将使用本地规则"))
    print("按 Ctrl+C 停止")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
