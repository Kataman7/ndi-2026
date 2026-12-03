"""Admin endpoints: log explorer + on-purpose failures for the logs défi demo."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.deps import Log

router = APIRouter(prefix="/api", tags=["admin"])


@router.get("/admin/logs")
def search_logs(
    request: Request,
    level: str = "",
    component: str = "",
    q: str = "",
    request_id: str = "",
    limit: int = 100,
):
    store = request.app.state.log.store
    return store.search(level=level, component=component, request_id=request_id, query=q, limit=limit)


@router.get("/admin/logs/stats")
def log_stats(request: Request):
    return request.app.state.log.store.stats()


@router.post("/debug/fail")
def fail(log: Log, kind: Literal["error", "db", "panic"] = "error"):
    if kind == "panic":
        raise RuntimeError("simulated crash in demo handler")
    if kind == "db":
        log.error(
            "database unreachable",
            component="db",
            error="connection refused: db:5432",
            hint="check DB container / DATABASE_URL",
        )
        return JSONResponse({"error": "database unavailable"}, status_code=503)
    log.error("simulated failure", component="api", error="demo error", hint="triggered from /api/debug/fail")
    return JSONResponse({"error": "simulated failure"}, status_code=500)
