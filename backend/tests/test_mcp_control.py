"""Human controls of the assistant link: cut switch, jury keys, sealed log, vigilance tool."""

from __future__ import annotations

import secrets
from datetime import timedelta

import pytest

from app.mcp_activity import GENESIS, ActivityLog
from app.mcp_security import MAX_JURY_KEYS, McpSecurity
from tests.mcp_helpers import call, payload, rpc

PIN = "dunes-and-cactus-cockpit-pin"
OPERATOR_KEY = secrets.token_hex(16)
HUMAN = {"X-Cockpit-Pin": PIN}


@pytest.fixture
def secured(app):
    app.state.mcp_security = McpSecurity(operator_token=OPERATOR_KEY)
    app.state.cockpit_pin = PIN
    return app


def feed(client):
    return client.get("/api/mcp/activity").json()


def new_jury_key(client):
    res = client.post("/api/mcp/control/jury-keys", headers=HUMAN)
    assert res.status_code == 201
    return res.json()


# ---------- jury keys ----------


def test_jury_key_reads_but_cannot_propose(secured, client):
    created = new_jury_key(client)
    assert created["key"].startswith("jury_")
    key = created["key"]
    names = {t["name"] for t in rpc(client, "tools/list", key=key)["result"]["tools"]}
    assert "get_cockpit" in names
    assert "raise_alert" not in names
    assert call(client, "get_cockpit", key=key)["structuredContent"]["robots"]
    assert rpc(client, "tools/call", {"name": "raise_alert", "arguments": {"message": "x"}}, key=key)["error"]
    assert feed(client)["events"][0]["caller"] == "jury"
    assert client.get("/api/mcp/info").json()["jury_keys_active"] == 1


def test_jury_key_expires_after_30_minutes(secured, client, clock):
    key = new_jury_key(client)["key"]
    clock.now += timedelta(minutes=31)
    res = client.post(
        "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers={"Authorization": f"Bearer {key}"}
    )
    assert res.status_code == 401
    assert client.get("/api/mcp/info").json()["jury_keys_active"] == 0


def test_jury_keys_can_be_revoked(secured, client):
    key = new_jury_key(client)["key"]
    revoked = client.request("DELETE", "/api/mcp/control/jury-keys", headers=HUMAN)
    assert revoked.json() == {"revoked": 1}
    res = client.post(
        "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers={"Authorization": f"Bearer {key}"}
    )
    assert res.status_code == 401
    assert feed(client)["events"][1]["detail"] == "1 clé(s) jury révoquée(s)"


def test_jury_keys_are_limited(secured, client):
    for _ in range(MAX_JURY_KEYS):
        new_jury_key(client)
    assert client.post("/api/mcp/control/jury-keys", headers=HUMAN).status_code == 409


def test_jury_key_works_in_demo_mode_and_shows_in_the_feed(app, client):
    app.state.cockpit_pin = PIN
    key = new_jury_key(client)["key"]
    rpc(client, "ping", key=key)
    call(client, "get_cockpit", key=key)
    assert feed(client)["events"][0]["caller"] == "jury"


def test_only_the_stored_digest_is_kept(clock):
    security = McpSecurity(operator_token=OPERATOR_KEY)
    key, _ = security.issue_jury_key(clock())
    assert key not in repr(vars(security))
    assert security.authenticate(f"Bearer {key}", clock()).scope == "jury"
    assert security.authenticate(f"Bearer {key}") is None  # no clock, no jury check


@pytest.mark.parametrize(
    ("method", "path"),
    [("POST", "/api/mcp/control/jury-keys"), ("DELETE", "/api/mcp/control/jury-keys")],
)
def test_human_controls_need_the_pin(secured, client, method, path):
    assert client.request(method, path).status_code == 403
    assert client.request(method, path, headers={"X-Cockpit-Pin": OPERATOR_KEY}).status_code == 403
    assert client.request(method, path, headers={**HUMAN, "Origin": "https://evil.example"}).status_code == 403


def test_human_controls_need_a_configured_pin(client):
    assert client.post("/api/mcp/control/link", json={"active": False}, headers=HUMAN).status_code == 503


# ---------- cut switch ----------


def test_cutting_the_link_refuses_every_assistant(secured, client):
    cut = client.post("/api/mcp/control/link", json={"active": False}, headers=HUMAN)
    assert cut.json() == {"link_active": False}
    res = client.post(
        "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers={"Authorization": f"Bearer {OPERATOR_KEY}"}
    )
    assert res.status_code == 503
    assert res.json()["error"]["code"] == -32002
    assert client.get("/api/mcp/info").json()["link_active"] is False
    events = feed(client)["events"]
    assert (events[0]["outcome"], events[0]["caller"]) == ("liaison_coupee", "operateur")
    assert events[1]["detail"] == "liaison IA coupée par l'humain"
    client.post("/api/mcp/control/link", json={"active": True}, headers=HUMAN)
    assert rpc(client, "ping", key=OPERATOR_KEY)["result"] == {}
    assert feed(client)["events"][0]["detail"] == "liaison IA rétablie par l'humain"


def test_cut_link_needs_the_pin(secured, client):
    assert client.post("/api/mcp/control/link", json={"active": False}).status_code == 403
    assert client.get("/api/mcp/info").json()["link_active"] is True


# ---------- sealed log ----------


def test_log_is_sealed_and_intact(client):
    for _ in range(3):
        call(client, "get_cockpit")
    check = client.get("/api/mcp/activity/seal").json()
    assert check == {"intact": True, "checked": 3, "head": feed(client)["seal_head"], "broken_at": None}
    assert "Sceau du journal" in client.get("/api/mcp/activity?format=text").text


def test_a_changed_event_breaks_the_chain(app, client):
    for _ in range(3):
        call(client, "get_cockpit")
    app.state.mcp_activity._events[1].detail = "rien à voir ici"
    check = client.get("/api/mcp/activity/seal").json()
    assert check["intact"] is False
    assert check["broken_at"] == 2


def test_a_removed_event_breaks_the_chain(clock):
    log = ActivityLog()
    for name in ("a", "b", "c"):
        log.add(clock(), name, "lecteur", "ok")
    del log._events[1]
    assert log.verify().broken_at == 3
    tail = ActivityLog()
    tail.add(clock(), "a", "lecteur", "ok")
    tail.add(clock(), "b", "lecteur", "ok")
    tail._events.pop()
    assert tail.verify().broken_at == -1
    assert ActivityLog().verify().intact is True
    assert ActivityLog().snapshot().seal_head == GENESIS[:12]


def test_old_events_dropped_from_memory_keep_the_chain_checkable(clock):
    log = ActivityLog(max_events=2)
    for name in ("a", "b", "c", "d"):
        log.add(clock(), name, "lecteur", "ok")
    assert log.verify().intact is True


# ---------- vigilance tool ----------


def test_vigilance_tool(client):
    empty = payload(call(client, "get_vigilance"))
    assert empty["status"] == "unknown"
    assert empty["test_overdue"] is True
    assert "reaction test" in empty["advice"]
    client.post("/api/vigilance/tests", json={"reaction_ms": [320, 340, 330]})
    done = payload(call(client, "get_vigilance"))
    assert done["status"] in {"ok", "degraded", "critical"}
    assert done["test_overdue"] is False
    assert done["recent_scores"] == [done["score"]]
