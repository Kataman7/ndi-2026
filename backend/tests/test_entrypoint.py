from __future__ import annotations

import socket
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

from app import __main__ as entry


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_healthcheck_fails_when_nothing_listens():
    assert entry.healthcheck(str(_free_port())) == 1


def test_healthcheck_succeeds_against_a_live_server():
    class Ok(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.end_headers()

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Ok)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        assert entry.healthcheck(str(server.server_port)) == 0
    finally:
        server.shutdown()


def test_main_dispatches_healthcheck(monkeypatch):
    monkeypatch.setattr("sys.argv", ["app", "healthcheck"])
    monkeypatch.setenv("PORT", str(_free_port()))
    assert entry.main() == 1


def test_main_runs_uvicorn(monkeypatch):
    calls = {}
    monkeypatch.setattr("sys.argv", ["app"])
    monkeypatch.setenv("PORT", "9999")
    monkeypatch.setattr("uvicorn.run", lambda app, **kw: calls.update(kw))
    assert entry.main() == 0
    assert calls["port"] == 9999
    assert calls["host"] == "127.0.0.1"  # loopback unless HOST says otherwise


def test_main_honours_host(monkeypatch):
    calls = {}
    monkeypatch.setattr("sys.argv", ["app"])
    monkeypatch.setenv("HOST", "192.0.2.10")
    monkeypatch.setattr("uvicorn.run", lambda app, **kw: calls.update(kw))
    entry.main()
    assert calls["host"] == "192.0.2.10"
