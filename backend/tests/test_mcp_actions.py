"""Write tools only propose: nothing happens until a human confirms with the one-time code."""

from __future__ import annotations

import secrets
from datetime import timedelta

import pytest

from app.mcp_actions import MAX_PENDING, ActionDesk, ActionError
from app.mcp_security import McpSecurity
from tests.mcp_helpers import call, payload

OPERATOR_KEY = secrets.token_hex(16)
STORM = {"message": "Tempête de sable dans 2 h", "severity": "critical", "kind": "sandstorm"}


@pytest.fixture
def operator(app):
    app.state.mcp_security = McpSecurity(operator_token=OPERATOR_KEY)
    return OPERATOR_KEY


def propose(client, key, args=STORM):
    return payload(call(client, "raise_alert", args, key=key))


def test_raise_alert_only_proposes(client, app, operator):
    proposal = propose(client, operator)
    assert proposal["status"] == "confirmation_requise"
    assert "alerte critique « tempête de sable »" in proposal["summary"]
    assert len(proposal["confirmation_code"]) == 8
    assert app.state.alerts.list() == []
    events = client.get("/api/mcp/activity").json()["events"]
    assert events[0]["outcome"] == "confirmation_requise"
    assert proposal["confirmation_code"] not in str(events)


def test_confirm_raises_the_alert_once(client, app, operator, logger):
    code = propose(client, operator)["confirmation_code"]
    done = payload(call(client, "confirm_action", {"code": code.lower(), "decision": "confirm"}, key=operator))
    assert done["status"] == "execute"
    [alert] = app.state.alerts.list()
    assert alert.source == "assistant IA"
    assert alert.message == STORM["message"]
    assert client.get("/api/mcp/activity").json()["events"][0]["detail"] == f"raise_alert confirmé #{alert.id}"
    again = call(client, "confirm_action", {"code": code, "decision": "confirm"}, key=operator)
    assert again["isError"] is True
    assert len(app.state.alerts.list()) == 1
    assert logger.store.search(component="mcp")[0].attrs["tool"] == "confirm_action"


def test_cancel_drops_the_action(client, app, operator):
    code = propose(client, operator)["confirmation_code"]
    cancelled = payload(call(client, "confirm_action", {"code": code, "decision": "cancel"}, key=operator))
    assert cancelled["status"] == "annule"
    assert app.state.alerts.list() == []
    assert call(client, "confirm_action", {"code": code, "decision": "confirm"}, key=operator)["isError"] is True


def test_codes_expire(client, app, clock, operator):
    code = propose(client, operator)["confirmation_code"]
    clock.now += timedelta(minutes=6)
    expired = call(client, "confirm_action", {"code": code, "decision": "confirm"}, key=operator)
    assert expired["isError"] is True
    assert "expired" in expired["content"][0]["text"]
    assert app.state.alerts.list() == []


def test_invalid_alert_is_refused_before_any_proposal(client, operator):
    bad = call(client, "raise_alert", {"message": "x", "severity": "apocalypse"}, key=operator)
    assert bad["isError"] is True
    assert call(client, "raise_alert", {"message": "x" * 281}, key=operator)["isError"] is True


def test_desk_limits_pending_actions(clock):
    desk = ActionDesk()
    for _ in range(MAX_PENDING):
        desk.propose("raise_alert", "s", lambda: None, clock())
    assert desk.pending_count(clock()) == MAX_PENDING
    with pytest.raises(ActionError):
        desk.propose("raise_alert", "s", lambda: None, clock())
    clock.now += timedelta(minutes=6)
    assert desk.pending_count(clock()) == 0
