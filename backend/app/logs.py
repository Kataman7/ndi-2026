"""Structured logs (défi « Un café, deux sucres, trois erreurs dans les logs »).

Every event is written as one JSON line on stdout *and* kept in a bounded
in-memory buffer that the admin page (/api/admin/logs) can search.
The current request id is carried by a context variable, so any log emitted
while handling a request is automatically correlated with it.

Usage in a route (the logger is injected, see app/deps.py):
    def handler(log: Log):
        log.error("capteur muet", component="sensors", sensor="CH2019", hint="vérifier la batterie")
"""

from __future__ import annotations

import json
import sys
import threading
from collections import Counter, deque
from contextvars import ContextVar
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any, TextIO

LEVELS = ("DEBUG", "INFO", "WARN", "ERROR")
_RANK = {name: i for i, name in enumerate(LEVELS)}

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)


@dataclass
class LogEntry:
    id: int
    time: str
    level: str
    component: str
    message: str
    request_id: str | None = None
    attrs: dict[str, Any] = field(default_factory=dict)


class LogStore:
    """Thread-safe ring buffer of the most recent log entries."""

    def __init__(self, max_entries: int = 2000) -> None:
        self._entries: deque[LogEntry] = deque(maxlen=max_entries)
        self._lock = threading.Lock()
        self._next_id = 0

    def add(self, level: str, component: str, message: str, request_id: str | None, attrs: dict) -> LogEntry:
        with self._lock:
            self._next_id += 1
            entry = LogEntry(
                id=self._next_id,
                time=datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                level=level,
                component=component,
                message=message,
                request_id=request_id,
                attrs=attrs,
            )
            self._entries.append(entry)
            return entry

    def search(
        self,
        level: str = "",
        component: str = "",
        request_id: str = "",
        query: str = "",
        limit: int = 100,
    ) -> list[LogEntry]:
        """Newest first. `level` is a minimum level; `query` matches message and attributes."""
        if limit <= 0 or limit > 500:
            limit = 100
        min_rank = _RANK.get(level.upper(), 0)
        needle = query.lower()
        with self._lock:
            snapshot = list(self._entries)
        out: list[LogEntry] = []
        for entry in reversed(snapshot):
            if len(out) >= limit:
                break
            if _RANK[entry.level] < min_rank:
                continue
            if component and entry.component.lower() != component.lower():
                continue
            if request_id and entry.request_id != request_id:
                continue
            if needle and needle not in _haystack(entry):
                continue
            out.append(entry)
        return out

    def stats(self) -> dict[str, Any]:
        with self._lock:
            snapshot = list(self._entries)
        levels = Counter(e.level for e in snapshot)
        errors = Counter(e.component for e in snapshot if e.level == "ERROR")
        return {"total": len(snapshot), "levels": dict(levels), "error_components": dict(errors)}


def _haystack(entry: LogEntry) -> str:
    attrs = " ".join(f"{k}={v}" for k, v in entry.attrs.items())
    return f"{entry.message} {attrs}".lower()


class Logger:
    """Tiny structured logger: JSON on a stream + a searchable LogStore."""

    def __init__(self, store: LogStore, stream: TextIO | None = None) -> None:
        self.store = store
        self.stream = stream

    def log(self, level: str, message: str, component: str = "app", **attrs: Any) -> LogEntry:
        rid = attrs.pop("request_id", None) or request_id_var.get()
        entry = self.store.add(level, component, message, rid, attrs)
        stream = self.stream or sys.stdout
        stream.write(json.dumps(asdict(entry), ensure_ascii=False, default=str) + "\n")
        stream.flush()
        return entry

    def debug(self, message: str, component: str = "app", **attrs: Any) -> LogEntry:
        return self.log("DEBUG", message, component, **attrs)

    def info(self, message: str, component: str = "app", **attrs: Any) -> LogEntry:
        return self.log("INFO", message, component, **attrs)

    def warn(self, message: str, component: str = "app", **attrs: Any) -> LogEntry:
        return self.log("WARN", message, component, **attrs)

    def error(self, message: str, component: str = "app", **attrs: Any) -> LogEntry:
        return self.log("ERROR", message, component, **attrs)
