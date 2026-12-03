"""Défi « IA qu'à demander »: MCP server (JSON-RPC 2.0 over Streamable HTTP, POST /mcp).

An AI assistant (Claude, MCP Inspector...) can read the explorer's cockpit,
alerts and checklist, raise an alert, check a departure, ask the HQ summary
and search the logs. Try: npx @modelcontextprotocol/inspector -> http://localhost:8080/mcp

Add a tool: write a function `(state, args) -> object` and register it in TOOLS.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from fastapi import APIRouter, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app import alerts, checklist
from app.hq import summary as hq_summary

PROTOCOL_VERSION = "2025-06-18"


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    input_schema: dict[str, Any]
    run: Callable[[Request, dict[str, Any]], Any]

    def describe(self) -> dict[str, Any]:
        return {"name": self.name, "description": self.description, "inputSchema": self.input_schema}


def _obj(properties: dict[str, Any] | None = None, required: list[str] | None = None) -> dict[str, Any]:
    schema: dict[str, Any] = {"type": "object", "properties": properties or {}}
    if required:
        schema["required"] = required
    return schema


def _str(description: str, enum: list[str] | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {"type": "string", "description": description}
    if enum:
        out["enum"] = enum
    return out


def _cockpit(request: Request, _args: dict) -> Any:
    state = request.app.state
    return state.sim.snapshot(state.clock())


def _forecast(request: Request, args: dict) -> Any:
    state = request.app.state
    hours = max(1, min(72, int(args.get("hours", 12))))
    return state.sim.forecast(state.clock(), hours)


def _list_alerts(request: Request, _args: dict) -> Any:
    return request.app.state.alerts.list(active_only=True)


def _raise_alert(request: Request, args: dict) -> Any:
    state = request.app.state
    data = alerts.AlertIn(source="assistant IA", **args)
    return alerts.record(state.alerts, data, state.clock(), state.log)


def _sortie(request: Request, args: dict) -> Any:
    return checklist.check_sortie(checklist.SortieIn(**args), request.app.state.checklist.equipment)


def _tasks(request: Request, _args: dict) -> Any:
    state = request.app.state
    now = state.clock()
    return [{"id": t.id, "title": t.title, "due": checklist.is_due(t, now)} for t in state.checklist.tasks.values()]


def _hq(request: Request, _args: dict) -> Any:
    return hq_summary(request, request.app.state.clock)


def _search_logs(request: Request, args: dict) -> Any:
    return request.app.state.log.store.search(
        level=str(args.get("level", "")),
        component=str(args.get("component", "")),
        query=str(args.get("query", "")),
        limit=50,
    )


TOOLS = [
    Tool("get_cockpit", "Current environment, position, vitals and robots status of the explorer.", _obj(), _cockpit),
    Tool(
        "get_forecast",
        "Hourly weather forecast (air temperature, wind, sandstorm risk).",
        _obj({"hours": {"type": "integer", "minimum": 1, "maximum": 72}}),
        _forecast,
    ),
    Tool("list_alerts", "Active (unacknowledged) alerts.", _obj(), _list_alerts),
    Tool(
        "raise_alert",
        "Raise an alert for the explorer and the HQ.",
        _obj(
            {
                "message": _str("What is happening"),
                "severity": _str("Severity", ["info", "warning", "critical"]),
                "kind": _str("Category", ["heat_stroke", "dehydration", "sandstorm", "snake", "manual"]),
            },
            ["message"],
        ),
        _raise_alert,
    ),
    Tool(
        "check_sortie",
        "Check whether the explorer can leave camp: missing items, flat batteries, water, weight.",
        _obj(
            {
                "duration_h": {"type": "number", "description": "Planned duration in hours"},
                "mode": _str("On foot or with the QrX16 robot", ["pied", "robot"]),
                "packed": {"type": "array", "items": {"type": "string"}, "description": "Equipment ids"},
                "water_l": {"type": "number"},
            },
            ["duration_h"],
        ),
        _sortie,
    ),
    Tool("list_tasks", "Mission protocols and whether they are due today.", _obj(), _tasks),
    Tool("hq_summary", "HQ « Star Command » summary: nominal, attention or danger.", _obj(), _hq),
    Tool(
        "search_logs",
        "Search application logs to diagnose problems.",
        _obj(
            {
                "level": _str("Minimum level", ["DEBUG", "INFO", "WARN", "ERROR"]),
                "component": _str("e.g. http, api, alerts, checklist, vigilance, mcp"),
                "query": _str("Free text"),
            }
        ),
        _search_logs,
    ),
]
TOOLS_BY_NAME = {t.name: t for t in TOOLS}


class RPCError(Exception):
    def __init__(self, code: int, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def dispatch(request: Request, method: str, params: dict[str, Any]) -> Any:
    if method == "initialize":
        return {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "ndi-2026-namib", "version": "0.1.0"},
            "instructions": "Assistant of an explorer alone in the Namib desert: cockpit, alerts, checklist, HQ.",
        }
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [t.describe() for t in TOOLS]}
    if method == "tools/call":
        tool = TOOLS_BY_NAME.get(str(params.get("name")))
        if tool is None:
            raise RPCError(-32602, f"unknown tool: {params.get('name')}")
        try:
            result = tool.run(request, params.get("arguments") or {})
        except (ValidationError, TypeError, ValueError) as exc:
            return {"content": [{"type": "text", "text": f"invalid arguments: {exc}"}], "isError": True}
        text = json.dumps(jsonable_encoder(result), ensure_ascii=False, indent=2)
        return {"content": [{"type": "text", "text": text}]}
    raise RPCError(-32601, f"method not found: {method}")


router = APIRouter(tags=["mcp"])


@router.post("/mcp")
async def mcp(request: Request) -> Response:
    log = request.app.state.log
    try:
        req = await request.json()
    except ValueError:
        return JSONResponse({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}, 400)
    if not isinstance(req, dict) or "method" not in req:
        return JSONResponse(
            {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "invalid request"}}, 400
        )
    if "id" not in req:  # notification (e.g. notifications/initialized): no response body
        return Response(status_code=202)
    params = req.get("params") if isinstance(req.get("params"), dict) else {}
    try:
        result = dispatch(request, str(req["method"]), params)
    except RPCError as err:
        log.warn("mcp error", component="mcp", method=req["method"], error=err.message)
        return JSONResponse({"jsonrpc": "2.0", "id": req["id"], "error": {"code": err.code, "message": err.message}})
    if req["method"] == "tools/call":
        log.info("mcp tool call", component="mcp", tool=params.get("name"))
    return JSONResponse({"jsonrpc": "2.0", "id": req["id"], "result": result})


@router.get("/mcp")
def mcp_stream() -> Response:
    return Response("SSE stream not supported", status_code=405)


@router.delete("/mcp")
def mcp_close() -> Response:
    return Response(status_code=204)
