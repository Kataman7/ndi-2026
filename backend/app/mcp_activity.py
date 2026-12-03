"""Live feed of what assistants do through the MCP server.

Every call (and every refusal) becomes a small event that the « IA » page of
the cockpit polls, so the explorer and the HQ can see what an assistant read
or proposed. Events only hold safe, server-written fields: time, tool, caller
scope, outcome, duration and a short detail. Never tokens, arguments, prompts
or raw results.
"""

from __future__ import annotations

import threading
from collections import Counter, deque
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from app import textmode
from app.simulator import NAMIBIA

Outcome = Literal[
    "ok",
    "connexion",
    "confirmation_requise",
    "confirme",
    "annule",
    "injection_neutralisee",
    "erreur",
    "arguments_invalides",
    "refuse",
    "non_authentifie",
    "origine_bloquee",
    "trop_de_requetes",
]
REFUSALS = {"refuse", "non_authentifie", "origine_bloquee", "trop_de_requetes"}


class McpEvent(BaseModel):
    id: int
    at: datetime
    name: str
    caller: str
    outcome: Outcome
    duration_ms: int = 0
    detail: str | None = None


class McpActivity(BaseModel):
    events: list[McpEvent]
    total_calls: int
    refusals: int
    injections_neutralised: int
    by_tool: dict[str, int]
    by_outcome: dict[str, int]


class ActivityLog:
    def __init__(self, max_events: int = 200) -> None:
        self._events: deque[McpEvent] = deque(maxlen=max_events)
        self._counts: Counter[str] = Counter()
        self._outcomes: Counter[str] = Counter()
        self._next_id = 1
        self._lock = threading.Lock()

    def add(
        self, at: datetime, name: str, caller: str, outcome: Outcome, duration_ms: int = 0, detail: str | None = None
    ) -> McpEvent:
        with self._lock:
            event = McpEvent(
                id=self._next_id,
                at=at,
                name=name,
                caller=caller,
                outcome=outcome,
                duration_ms=duration_ms,
                detail=detail,
            )
            self._next_id += 1
            self._events.append(event)
            self._counts[name] += 1
            self._outcomes[outcome] += 1
            return event

    def snapshot(self, limit: int = 30, after: int = 0) -> McpActivity:
        with self._lock:
            events = [e for e in self._events if e.id > after][-limit:]
            return McpActivity(
                events=list(reversed(events)),
                total_calls=sum(self._counts.values()),
                refusals=sum(self._outcomes[o] for o in REFUSALS),
                injections_neutralised=self._outcomes["injection_neutralisee"],
                by_tool=dict(self._counts.most_common()),
                by_outcome=dict(self._outcomes),
            )


def get_activity(request: Request) -> ActivityLog:
    state = request.app.state
    if not hasattr(state, "mcp_activity"):
        state.mcp_activity = ActivityLog()
    return state.mcp_activity


router = APIRouter(prefix="/api/mcp", tags=["mcp"])


@router.get("/activity")
def activity(
    request: Request,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    after: Annotated[int, Query(ge=0)] = 0,
) -> McpActivity:
    """What assistants did lately (newest first). ``after`` = last event id already seen."""
    feed = get_activity(request).snapshot(limit, after)
    if textmode.is_terminal(request):
        return textmode.text(render(feed))
    return feed


def render(feed: McpActivity) -> str:
    lines = [
        "ACTIVITÉ IA (MCP)",
        textmode.rule("="),
        textmode.row("Appels", f"{feed.total_calls} dont {feed.refusals} refusés"),
        textmode.row("Injections bloquées", str(feed.injections_neutralised)),
        textmode.rule(),
    ]
    for e in feed.events:
        local = e.at.astimezone(NAMIBIA).strftime("%H:%M:%S")
        lines.append(textmode.wrap(f"{local}  {e.name:<20} {e.outcome:<22} {e.caller}"))
        if e.detail:
            lines.append(textmode.wrap(f"          {e.detail}"))
    if not feed.events:
        lines.append("Aucun appel pour le moment.")
    return "\n".join(lines) + "\n"
