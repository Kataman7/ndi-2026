from __future__ import annotations

import json

import pytest


def rpc(client, method, params=None, id_=1):
    body = {"jsonrpc": "2.0", "id": id_, "method": method}
    if params is not None:
        body["params"] = params
    return client.post("/mcp", json=body).json()


def call(client, name, arguments=None):
    res = rpc(client, "tools/call", {"name": name, "arguments": arguments or {}})
    return res["result"]


def payload(result):
    return json.loads(result["content"][0]["text"])


def test_initialize_and_ping(client):
    init = rpc(client, "initialize", {"protocolVersion": "2025-06-18"})["result"]
    assert init["serverInfo"]["name"] == "ndi-2026-namib"
    assert "tools" in init["capabilities"]
    assert rpc(client, "ping")["result"] == {}


def test_notifications_get_202(client):
    res = client.post("/mcp", json={"jsonrpc": "2.0", "method": "notifications/initialized"})
    assert res.status_code == 202


def test_tools_are_listed_with_schemas(client):
    tools = rpc(client, "tools/list")["result"]["tools"]
    names = {t["name"] for t in tools}
    assert {"get_cockpit", "raise_alert", "check_sortie", "hq_summary", "search_logs"} <= names
    assert all(t["inputSchema"]["type"] == "object" for t in tools)


def test_read_tools(client):
    assert payload(call(client, "get_cockpit"))["robots"][0]["id"] == "QrX16"
    assert len(payload(call(client, "get_forecast", {"hours": 500}))) == 72
    assert len(payload(call(client, "list_tasks"))) == 6
    assert payload(call(client, "hq_summary"))["status"] in {"nominal", "attention", "danger"}


def test_raise_alert_then_list_and_find_it_in_logs(client, logger):
    created = payload(call(client, "raise_alert", {"message": "Orage en approche", "severity": "critical"}))
    assert created["source"] == "assistant IA"
    assert [a["message"] for a in payload(call(client, "list_alerts"))] == ["Orage en approche"]
    found = payload(call(client, "search_logs", {"component": "alerts", "query": "orage"}))
    assert found[0]["level"] == "ERROR"
    assert logger.store.search(component="mcp")[0].attrs["tool"] == "search_logs"


def test_check_sortie_tool(client):
    result = payload(call(client, "check_sortie", {"duration_h": 2, "packed": ["radio"], "water_l": 2}))
    assert result["ready"] is False
    assert "Balise de détresse" in result["missing"]


def test_invalid_arguments_are_tool_errors(client):
    result = call(client, "check_sortie", {"duration_h": -1})
    assert result["isError"] is True
    assert call(client, "raise_alert", {"message": "x", "severity": "apocalypse"})["isError"] is True


@pytest.mark.parametrize(
    ("method", "params", "code"),
    [("tools/call", {"name": "nope"}, -32602), ("does/not/exist", None, -32601)],
)
def test_rpc_errors(client, method, params, code):
    assert rpc(client, method, params)["error"]["code"] == code


def test_malformed_requests(client):
    assert client.post("/mcp", content="{not json").json()["error"]["code"] == -32700
    assert client.post("/mcp", json=[1, 2]).json()["error"]["code"] == -32600


def test_transport_methods(client):
    assert client.get("/mcp").status_code == 405
    assert client.delete("/mcp").status_code == 204
