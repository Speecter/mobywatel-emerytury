# -*- coding: utf-8 -*-
"""Serwer prototypu mEmerytura (mObywatel Challenge).
Uruchomienie: python3 serwer/server.py [port] (domyślnie 8790)."""
import json, os, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import agent
from persony import PERSONY, KATALOG_PRODUKTOW, EMERYTURA_MINIMALNA_2026_BRUTTO, EMERYTURA_MINIMALNA_2026_NETTO

ROOT = os.environ.get("MOCKUP") or os.path.join(os.path.dirname(HERE), "mockup")

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        p = urlparse(self.path).path
        if p == "/api/health":
            return self.send_json({
                "ok": True,
                "provider": agent.PROVIDER,
                "model": agent.MODEL or "demo-bielik-ready"
            })
        if p == "/api/bootstrap":
            return self.send_json({
                "persony": PERSONY,
                "katalog": KATALOG_PRODUKTOW,
                "stala": {
                    "min_brutto": EMERYTURA_MINIMALNA_2026_BRUTTO,
                    "min_netto": EMERYTURA_MINIMALNA_2026_NETTO
                }
            })
        if p in ("/", "/aplikacja", "/aplikacja/"):
            self.path = "/index.html"
        return super().do_GET()

    def do_POST(self):
        p = urlparse(self.path).path
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b"{}"
        try:
            req = json.loads(raw.decode("utf-8"))
        except Exception:
            req = {}

        if p == "/api/agent":
            res = agent.run(
                req.get("messages", []),
                req.get("persona", "marta"),
                req.get("produkty"),
                bool(req.get("alert_aktywny", False))
            )
            return self.send_json(res)

        return self.send_json({"error": "nieznany endpoint"}, 404)

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT") or 8791)
    host = os.environ.get("HOST") or "127.0.0.1"
    srv = ThreadingHTTPServer((host, port), Handler)
    print(f"mEmerytura serwer: http://{'127.0.0.1' if host in ('0.0.0.0', '::') else host}:{port}", flush=True)
    srv.serve_forever()
