"""Actions proposed by an assistant, decided by a human on the cockpit.

A write tool never acts. It files a proposal (summary + what to run) and the
assistant gets back an id. The action runs only when a person clicks
« Valider » on the cockpit (page IA, or the banner on every page). The
assistant can follow the proposal or withdraw it, never approve it: no MCP
key, and no text hidden in the data, can make a write happen on its own.

Proposals expire after a few minutes; decided ones stay visible for a while
so the human and the assistant can see what happened.
"""

from __future__ import annotations

import secrets
import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Literal

from fastapi import Request

TTL = timedelta(minutes=10)
MAX_PENDING = 20
MAX_HISTORY = 20

Status = Literal["en_attente", "validee", "refusee", "retiree", "expiree"]


class ActionError(ValueError):
    """Unknown action: reported to the assistant as a tool error."""


class ActionConflict(ActionError):
    """The action is no longer waiting (already decided, withdrawn or expired)."""


@dataclass
class PendingAction:
    id: str
    tool: str
    summary: str
    created_at: datetime
    expires_at: datetime
    run: Callable[[], Any] = field(repr=False)
    status: Status = "en_attente"
    decided_at: datetime | None = None
    result_ref: str | None = None

    def public(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "tool": self.tool,
            "summary": self.summary,
            "status": self.status,
            "created_at": self.created_at,
            "expires_at": self.expires_at,
            "decided_at": self.decided_at,
            "result_ref": self.result_ref,
        }


class ActionDesk:
    def __init__(self) -> None:
        self._actions: dict[str, PendingAction] = {}
        self._lock = threading.Lock()

    def propose(self, tool: str, summary: str, run: Callable[[], Any], now: datetime) -> PendingAction:
        with self._lock:
            self._expire(now)
            if sum(a.status == "en_attente" for a in self._actions.values()) >= MAX_PENDING:
                raise ActionError("too many proposals waiting for a human: wait for decisions first")
            action = PendingAction(
                id=f"A-{secrets.token_hex(3).upper()}",
                tool=tool,
                summary=summary,
                created_at=now,
                expires_at=now + TTL,
                run=run,
            )
            self._actions[action.id] = action
            self._trim()
            return action

    def get(self, action_id: str, now: datetime) -> PendingAction:
        with self._lock:
            self._expire(now)
            return self._find(action_id)

    def decide(self, action_id: str, approve: bool, now: datetime) -> PendingAction:
        """Human decision. Runs the action when approved; a decision is final."""
        with self._lock:
            self._expire(now)
            action = self._waiting(action_id)
            if approve:
                done = action.run()
                action.result_ref = f"#{done.id}" if hasattr(done, "id") else None
            action.status = "validee" if approve else "refusee"
            action.decided_at = now
            return action

    def withdraw(self, action_id: str, now: datetime) -> PendingAction:
        """The assistant changed its mind: allowed while the proposal is waiting."""
        with self._lock:
            self._expire(now)
            action = self._waiting(action_id)
            action.status = "retiree"
            action.decided_at = now
            return action

    def recent(self, now: datetime) -> list[PendingAction]:
        """Waiting proposals first (oldest first), then the latest decisions."""
        with self._lock:
            self._expire(now)
            waiting = [a for a in self._actions.values() if a.status == "en_attente"]
            done = [a for a in self._actions.values() if a.status != "en_attente"]
        done.sort(key=lambda a: a.decided_at or a.created_at, reverse=True)
        return waiting + done

    def _find(self, action_id: str) -> PendingAction:
        action = self._actions.get(action_id.strip().upper())
        if action is None:
            raise ActionError(f"unknown action: {action_id}")
        return action

    def _waiting(self, action_id: str) -> PendingAction:
        action = self._find(action_id)
        if action.status != "en_attente":
            raise ActionConflict(f"action {action.id} is already {action.status}")
        return action

    def _expire(self, now: datetime) -> None:
        for action in self._actions.values():
            if action.status == "en_attente" and action.expires_at <= now:
                action.status = "expiree"
                action.decided_at = action.expires_at

    def _trim(self) -> None:
        done = sorted(
            (a for a in self._actions.values() if a.status != "en_attente"),
            key=lambda a: a.decided_at or a.created_at,
        )
        for action in done[: max(0, len(done) - MAX_HISTORY)]:
            del self._actions[action.id]


def get_desk(request: Request) -> ActionDesk:
    state = request.app.state
    if not hasattr(state, "mcp_desk"):
        state.mcp_desk = ActionDesk()
    return state.mcp_desk
