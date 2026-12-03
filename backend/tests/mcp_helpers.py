"""Helpers shared by the MCP tests: JSON-RPC calls with an optional bearer key."""

from __future__ import annotations

import json


def rpc(client, method, params=None, key=None, id_=1, headers=None):
    body = {"jsonrpc": "2.0", "id": id_, "method": method}
    if params is not None:
        body["params"] = params
    sent = dict(headers or {})
    if key:
        sent["Authorization"] = f"Bearer {key}"
    return client.post("/mcp", json=body, headers=sent).json()


def call(client, name, arguments=None, key=None):
    return rpc(client, "tools/call", {"name": name, "arguments": arguments or {}}, key=key)["result"]


def payload(result):
    """The JSON block of a tool result (always the last content block)."""
    return json.loads(result["content"][-1]["text"])
