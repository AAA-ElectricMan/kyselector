# -*- coding: utf-8 -*-
"""KYselector V4 统一服务（纯标准库，免安装）。

三个模型：
- 自然语言：DeepSeek 云端 API（key 由前端传入，仅内存使用，不落盘）
- 估分：公开数据校准的分位数回归
- 择校决策：微调开源小模型蒸馏出的轻量 MLP
"""
import argparse
import json
import mimetypes
import os
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from core import data as data_mod  # noqa: E402
from core import decision, estimate, parse  # noqa: E402

INDEX_FILE = ROOT / "index.html"
ASSETS_DIR = ROOT / "assets"


class Handler(BaseHTTPRequestHandler):
    server_version = "KYSelectorV4/1.0"

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send(self, status, body, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status, payload):
        self._send(status, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > 2 * 1024 * 1024:
            raise ValueError("请求体过大")
        raw = self.rfile.read(length).decode("utf-8", errors="replace") if length else "{}"
        obj = json.loads(raw)
        if not isinstance(obj, dict):
            raise ValueError("请求体必须是 JSON 对象")
        return obj

    def _not_found(self):
        self._json(404, {"error": {"code": "not_found", "message": "路径不存在"}})

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            if path in ("/", "/index.html"):
                self._send(200, INDEX_FILE.read_bytes(), "text/html; charset=utf-8")
            elif path.startswith("/assets/"):
                self._asset(path)
            elif path == "/api/health":
                self._json(200, {"ok": True, "service": "kyselector-v4", "data": data_mod.summary()})
            elif path == "/api/schools":
                q = parse_qs(parsed.query)
                self._json(200, {"rows": data_mod.load_schools(), "summary": data_mod.summary(), "filters": q})
            elif path == "/api/status":
                self._json(200, {
                    "estimate": estimate.status(),
                    "decision": decision.status(),
                    "data": data_mod.summary(),
                    "public_facts": data_mod.load_public_facts(),
                })
            else:
                self._not_found()
        except Exception as exc:  # noqa: BLE001
            self._json(500, {"error": {"code": "server_error", "message": str(exc)}})

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            body = self._read_json()
            if path == "/api/parse":
                result = parse.parse(
                    body.get("text", ""),
                    api_key=body.get("api_key"),
                    base_url=body.get("base_url"),
                    model=body.get("model"),
                )
                self._json(200, result)
            elif path == "/api/estimate":
                self._json(200, estimate.predict(body.get("profile", body)))
            elif path == "/api/decision":
                interval = body.get("score_interval")
                if not interval and body.get("profile"):
                    interval = estimate.predict(body.get("profile"))
                result = decision.build_decision(
                    body.get("preferences") or {},
                    interval,
                    top_n=int(body.get("top_n") or 12),
                    filters=body.get("filters"),
                )
                self._json(200, result)
            else:
                self._not_found()
        except (ValueError, json.JSONDecodeError) as exc:
            self._json(400, {"error": {"code": "bad_request", "message": str(exc)}})
        except Exception as exc:  # noqa: BLE001
            self._json(500, {"error": {"code": "server_error", "message": str(exc)}})

    def _asset(self, path):
        relative = path[len("/assets/"):]
        if not relative or ".." in Path(relative).parts:
            self._not_found()
            return
        root = ASSETS_DIR.resolve()
        target = (ASSETS_DIR / relative).resolve()
        try:
            target.relative_to(root)
        except ValueError:
            self._not_found()
            return
        if not target.is_file():
            self._not_found()
            return
        ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript",):
            ctype += "; charset=utf-8"
        self._send(200, target.read_bytes(), ctype)

    def log_message(self, fmt, *args):
        # 不记录请求体，避免 API key 出现在日志中
        sys.stderr.write("[v4] %s - %s\n" % (self.address_string(), fmt % args))


class SingleBindServer(ThreadingHTTPServer):
    """Windows 上默认 SO_REUSEADDR 会允许多个进程静默抢同一端口，导致请求被分流。"""

    allow_reuse_address = False


def _existing_app(host, port):
    """若端口已有本应用在跑，返回 True；被其他程序占用返回 None；空闲返回 False。"""
    import socket
    with socket.socket() as s:
        s.settimeout(0.4)
        if s.connect_ex((host, port)) != 0:
            return False
    try:
        import urllib.request
        with urllib.request.urlopen(f"http://{host}:{port}/api/health", timeout=1.5) as r:
            return "kyselector-v4" in r.read().decode("utf-8", "ignore")
    except Exception:
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--open-browser", action="store_true")
    args = ap.parse_args()
    url = f"http://{args.host}:{args.port}/"
    state = _existing_app(args.host, args.port)
    if state is True:
        print(f"[KYselector V4] already running at {url}")
        if args.open_browser:
            webbrowser.open(url)
        return
    if state is None:
        print(f"[KYselector V4] port {args.port} is occupied by another program.")
        return
    try:
        server = SingleBindServer((args.host, args.port), Handler)
    except OSError as exc:
        print(f"[KYselector V4] cannot bind {args.host}:{args.port}: {exc}")
        return
    print(f"[KYselector V4] {url}")
    if args.open_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
