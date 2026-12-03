"""Two-step actions: the assistant proposes, a human confirms.

A write tool never acts directly. It returns a summary and a one-time code;
the action happens only when ``confirm_action`` is called with that code,
after the human has read the summary. Codes expire after a few minutes, work
once, and cannot be guessed (``secrets``), so a prompt injection hidden in some
data cannot make the assistant act on its own: it would still need a code the
server issued for that exact action, and the operator key.
"""

from __future__ import annotations

import secrets
import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

TTL = timedelta(minutes=5)
MAX_PENDING = 20


class ActionError(ValueError):
    """Unknown, expired or already used code: reported as a tool error."""


@dataclass
class PendingAction:
    code: str
    tool: str
    summary: str
    expires_at: datetime
    run: Callable[[], Any] = field(repr=False)

    def public(self) -> dict[str, Any]:
        return {
            "status": "confirmation_requise",
            "action": self.tool,
            "summary": self.summary,
            "confirmation_code": self.code,
            "expires_at": self.expires_at.isoformat(),
            "next_step": (
                "Show this summary to the human. Only if they explicitly agree, call confirm_action "
                "with this code and decision='confirm'. Otherwise call it with decision='cancel'."
            ),
        }


class ActionDesk:
    def __init__(self) -> None:
        self._pending: dict[str, PendingAction] = {}
        self._lock = threading.Lock()

    def propose(self, tool: str, summary: str, run: Callable[[], Any], now: datetime) -> PendingAction:
        with self._lock:
            self._drop_expired(now)
            if len(self._pending) >= MAX_PENDING:
                raise ActionError("too many actions waiting for confirmation: confirm or cancel some first")
            code = secrets.token_hex(4).upper()
            action = PendingAction(code=code, tool=tool, summary=summary, expires_at=now + TTL, run=run)
            self._pending[code] = action
            return action

    def take(self, code: str, now: datetime) -> PendingAction:
        """Removes and returns the action: a code works exactly once."""
        with self._lock:
            self._drop_expired(now)
            action = self._pending.pop(code.strip().upper(), None)
        if action is None:
            raise ActionError("unknown or expired confirmation code: propose the action again")
        return action

    def pending_count(self, now: datetime) -> int:
        with self._lock:
            self._drop_expired(now)
            return len(self._pending)

    def _drop_expired(self, now: datetime) -> None:
        for code in [c for c, a in self._pending.items() if a.expires_at <= now]:
            del self._pending[code]
