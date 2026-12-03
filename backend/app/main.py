"""Application factory. `create_app()` wires routers, middleware and state."""

from __future__ import annotations

import time
from datetime import UTC, datetime
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, Response

from app import admin, alerts, checklist, cockpit, hq, mcp, middleware, textmode, vigilance
from app.deps import Clock
from app.logs import Logger, LogStore
from app.simulator import Simulator

WEB_DIR = Path(__file__).resolve().parent.parent / "web" / "dist"

NOT_BUILT = (
    "<!doctype html><meta charset=utf-8><title>NDI</title>"
    "<p>API up. Frontend not built yet: <code>make build</code>.</p>"
)


def utc_now() -> datetime:
    return datetime.now(UTC)


def create_app(
    *,
    logger: Logger | None = None,
    clock: Clock = utc_now,
    sim: Simulator | None = None,
    web_dir: Path = WEB_DIR,
) -> FastAPI:
    app = FastAPI(title="NDI 2026 — assistant de l'explorateur", version="0.1.0")
    app.state.log = logger or Logger(LogStore())
    app.state.clock = clock
    app.state.sim = sim or Simulator()
    app.state.alerts = alerts.AlertStore()
    app.state.checklist = checklist.ChecklistStore()
    app.state.vigilance = vigilance.VigilanceStore()
    app.state.started = time.monotonic()

    middleware.install(app)
    # One router per workstream. Keep the SPA catch-all route below last.
    for module in (admin, cockpit, alerts, checklist, vigilance, hq, mcp):
        app.include_router(module.router)

    @app.get("/api/health", tags=["meta"])
    def health(request: Request):
        uptime = int(time.monotonic() - request.app.state.started)
        if textmode.is_terminal(request):
            return textmode.text(f"status: ok\nuptime: {uptime}s\n")
        return {"status": "ok", "uptime_s": uptime}

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(request: Request, path: str) -> Response:
        """Serve the built SPA; unknown paths fall back to index.html (hash router)."""
        if textmode.is_terminal(request):
            return terminal_page(request, path)
        if path.startswith("api/"):
            return Response('{"error":"not found"}', status_code=404, media_type="application/json")
        root = web_dir.resolve()
        candidate = (root / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(root):
            immutable = path.startswith("assets/")  # Vite hashes asset names
            headers = {"Cache-Control": "public, max-age=31536000, immutable"} if immutable else {}
            return FileResponse(candidate, headers=headers)
        index = root / "index.html"
        if not index.is_file():
            return HTMLResponse(NOT_BUILT)
        return FileResponse(index)

    return app


def terminal_page(request: Request, path: str) -> Response:
    if path:
        return textmode.text("404 - introuvable\n", status_code=404)
    state = request.app.state
    at = state.clock()
    return textmode.text(
        textmode.render_home(state.sim.snapshot(at), state.alerts.list(active_only=True), state.sim.forecast(at, 6))
    )
