"""MCP security: bearer keys, write tools hidden and refused, Origin, size and rate limits."""

from __future__ import annotations

import secrets

import pytest

from app.mcp_security import ANONYMOUS, OPERATOR, READER, McpSecurity, RateLimiter
from tests.mcp_helpers import call, rpc

READER_KEY = secrets.token_hex(16)
OPERATOR_KEY = secrets.token_hex(16)


@pytest.fixture
def secured(app):
    app.state.mcp_security = McpSecurity(READER_KEY, OPERATOR_KEY, ("https://jury.example",))
    return app


def feed(client):
    return client.get("/api/mcp/activity").json()


# ---------- unit ----------


def test_dev_mode_is_read_only_whatever_the_header():
    security = McpSecurity()
    assert security.mode == "dev"
    caller = security.authenticate(f"Bearer {OPERATOR_KEY}")
    assert caller is not None
    assert caller.scope == ANONYMOUS
    assert caller.can_write is False


@pytest.mark.parametrize(
    ("header", "scope"),
    [
        (f"Bearer {OPERATOR_KEY}", OPERATOR),
        (f"bearer   {READER_KEY}  ", READER),
        (f"Bearer {READER_KEY}x", None),
        (f"Basic {READER_KEY}", None),
        ("Bearer ", None),
        (None, None),
    ],
)
def test_bearer_keys(header, scope):
    caller = McpSecurity(READER_KEY, OPERATOR_KEY).authenticate(header)
    assert (caller.scope if caller else None) == scope


def test_operator_key_alone_secures_the_server():
    security = McpSecurity(operator_token=OPERATOR_KEY)
    assert security.mode == "securise"
    assert security.authenticate(None) is None
    assert security.authenticate(f"Bearer {OPERATOR_KEY}").can_write is True


def test_keys_and_origins_come_from_the_environment(monkeypatch):
    monkeypatch.setenv("NAMIB_MCP_READER_TOKEN", READER_KEY)
    monkeypatch.delenv("NAMIB_MCP_OPERATOR_TOKEN", raising=False)
    monkeypatch.setenv("NAMIB_MCP_ALLOWED_ORIGINS", "https://a.example/, https://b.example")
    security = McpSecurity.from_env()
    assert security.mode == "securise"
    assert security.allowed_origins == ("https://a.example", "https://b.example")
    assert security.authenticate(f"Bearer {READER_KEY}").scope == READER


@pytest.mark.parametrize(
    ("origin", "host", "allowed"),
    [
        (None, "namib.example", True),
        ("http://localhost:6274", "namib.example", True),
        ("http://127.0.0.1:5173", "namib.example", True),
        ("https://namib.example", "namib.example", True),
        ("https://jury.example/", "namib.example", True),
        ("https://evil.example", "namib.example", False),
        ("https://namib.example.evil.example", "namib.example", False),
    ],
)
def test_origin_allow_list(origin, host, allowed):
    assert McpSecurity(allowed_origins=("https://jury.example",)).origin_allowed(origin, host) is allowed


def test_rate_limiter_uses_a_sliding_window():
    now = [0.0]
    limiter = RateLimiter(limit=2, window_s=10, clock=lambda: now[0])
    assert limiter.allow("a") and limiter.allow("a")
    assert limiter.allow("a") is False
    assert limiter.allow("b") is True
    now[0] = 10.0
    assert limiter.allow("a") is True


# ---------- over HTTP ----------


def test_secured_server_rejects_missing_or_wrong_keys(secured, client):
    res = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"})
    assert res.status_code == 401
    assert res.headers["www-authenticate"].startswith("Bearer")
    assert res.json()["error"]["code"] == -32001
    wrong = client.post(
        "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers={"Authorization": "Bearer x"}
    )
    assert wrong.status_code == 401
    assert feed(client)["refusals"] == 2
    assert feed(client)["events"][0]["outcome"] == "non_authentifie"


def test_reader_key_sees_and_uses_read_tools_only(secured, client):
    names = {t["name"] for t in rpc(client, "tools/list", key=READER_KEY)["result"]["tools"]}
    assert "get_cockpit" in names
    assert "raise_alert" not in names
    assert call(client, "get_cockpit", key=READER_KEY)["structuredContent"]["robots"]


def test_reader_key_cannot_call_a_hidden_write_tool(secured, client, app):
    res = rpc(client, "tools/call", {"name": "raise_alert", "arguments": {"message": "x"}}, key=READER_KEY)
    assert res["error"]["code"] == -32003
    assert "operator key" in res["error"]["message"]
    assert app.state.alerts.list() == []
    event = feed(client)["events"][0]
    assert (event["name"], event["outcome"], event["caller"]) == ("raise_alert", "refuse", "lecteur")


def test_operator_key_sees_every_tool(secured, client):
    tools = rpc(client, "tools/list", key=OPERATOR_KEY)["result"]["tools"]
    assert {"raise_alert", "action_status", "cancel_action", "search_logs"} <= {t["name"] for t in tools}
    write = next(t for t in tools if t["name"] == "raise_alert")
    assert write["annotations"]["readOnlyHint"] is False


def test_foreign_origin_is_blocked(secured, client):
    headers = {"Authorization": f"Bearer {OPERATOR_KEY}", "Origin": "https://evil.example"}
    res = client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers=headers)
    assert res.status_code == 403
    assert feed(client)["events"][0]["outcome"] == "origine_bloquee"
    headers["Origin"] = "https://jury.example"
    assert client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers=headers).status_code == 200


def test_oversized_body_is_refused(client):
    big = '{"jsonrpc":"2.0","id":1,"method":"ping","params":{"pad":"' + "x" * 70_000 + '"}}'
    res = client.post("/mcp", content=big, headers={"Content-Type": "application/json"})
    assert res.status_code == 413


def test_rate_limit(app, client):
    app.state.mcp_security = McpSecurity(limiter=RateLimiter(limit=3))
    codes = [client.post("/mcp", json={"jsonrpc": "2.0", "id": i, "method": "ping"}).status_code for i in range(4)]
    assert codes == [200, 200, 200, 429]
    assert feed(client)["events"][0]["outcome"] == "trop_de_requetes"


def test_unsupported_protocol_header(client):
    headers = {"MCP-Protocol-Version": "1999-01-01"}
    assert client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers=headers).status_code == 400
    headers = {"MCP-Protocol-Version": "2025-06-18"}
    assert client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers=headers).status_code == 200


def test_info_reports_secured_mode(secured, client):
    assert client.get("/api/mcp/info").json()["mode"] == "securise"
