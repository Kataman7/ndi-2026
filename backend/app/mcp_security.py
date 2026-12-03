"""Who may talk to the MCP server, and how much.

Two bearer keys, read from the environment (never from the repo):

- ``NAMIB_MCP_READER_TOKEN``: read-only key (cockpit, alerts, forecast...);
- ``NAMIB_MCP_OPERATOR_TOKEN``: operator key, also allowed to *propose* actions
  (raise an alert) and to read the logs. Even then, an action only happens
  after an explicit confirmation step (see ``mcp_actions``).

With no key configured (local development, MCP Inspector on a laptop) the
server stays usable but read-only: nobody can write without the operator key.
As soon as one key is set, every request must carry a valid key.

Also here: Origin allow-list (protection against DNS rebinding from a web
page) and a small per-caller rate limit.
"""

from __future__ import annotations

import hmac
import os
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urlsplit

from fastapi import Request

READER = "lecteur"
OPERATOR = "operateur"
ANONYMOUS = "anonyme"

READER_ENV = "NAMIB_MCP_READER_TOKEN"
OPERATOR_ENV = "NAMIB_MCP_OPERATOR_TOKEN"
ORIGINS_ENV = "NAMIB_MCP_ALLOWED_ORIGINS"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


@dataclass(frozen=True)
class Caller:
    """The authenticated side of a request. ``scope`` is what the activity feed shows."""

    scope: str

    @property
    def can_write(self) -> bool:
        return self.scope == OPERATOR


class RateLimiter:
    """Sliding window: at most ``limit`` requests per ``window_s`` seconds and per key."""

    def __init__(self, limit: int = 120, window_s: float = 60.0, clock: Callable[[], float] = time.monotonic) -> None:
        self.limit = limit
        self.window_s = window_s
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = self._clock()
        with self._lock:
            hits = self._hits.setdefault(key, deque())
            while hits and now - hits[0] >= self.window_s:
                hits.popleft()
            if len(hits) >= self.limit:
                return False
            hits.append(now)
            return True


class McpSecurity:
    def __init__(
        self,
        reader_token: str | None = None,
        operator_token: str | None = None,
        allowed_origins: tuple[str, ...] = (),
        limiter: RateLimiter | None = None,
    ) -> None:
        self._reader = reader_token or None
        self._operator = operator_token or None
        self.allowed_origins = tuple(o.rstrip("/").lower() for o in allowed_origins if o.strip())
        self.limiter = limiter or RateLimiter()

    @classmethod
    def from_env(cls) -> McpSecurity:
        origins = tuple(o.strip() for o in os.environ.get(ORIGINS_ENV, "").split(","))
        return cls(os.environ.get(READER_ENV), os.environ.get(OPERATOR_ENV), origins)

    @property
    def mode(self) -> str:
        """``securise`` once a key is configured, ``dev`` (read-only, no key) otherwise."""
        return "securise" if (self._reader or self._operator) else "dev"

    def authenticate(self, authorization: str | None) -> Caller | None:
        """Returns the caller, or ``None`` when the request must be rejected (HTTP 401)."""
        if self.mode == "dev":
            return Caller(ANONYMOUS)
        scheme, _, token = (authorization or "").partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            return None
        token = token.strip()
        # compare_digest: same time whether the first or the last character differs.
        if self._operator and hmac.compare_digest(token.encode(), self._operator.encode()):
            return Caller(OPERATOR)
        if self._reader and hmac.compare_digest(token.encode(), self._reader.encode()):
            return Caller(READER)
        return None

    def origin_allowed(self, origin: str | None, host: str | None) -> bool:
        """Browsers send ``Origin``; other MCP clients usually don't (allowed)."""
        if not origin:
            return True
        origin = origin.rstrip("/").lower()
        parts = urlsplit(origin)
        if parts.hostname in LOCAL_HOSTS:
            return True
        if host and parts.netloc == host.lower():
            return True
        return origin in self.allowed_origins


def get_security(request: Request) -> McpSecurity:
    state = request.app.state
    if not hasattr(state, "mcp_security"):
        state.mcp_security = McpSecurity.from_env()
    return state.mcp_security
