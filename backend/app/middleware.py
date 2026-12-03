"""Request id, access log and crash recovery for every HTTP request."""

from __future__ import annotations

import secrets
import time
import traceback

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.logs import request_id_var


def component_for(path: str) -> str:
    if path.startswith("/mcp"):
        return "mcp"
    if path.startswith("/api"):
        return "api"
    return "web"


def install(app: FastAPI) -> None:
    @app.middleware("http")
    async def request_context(request: Request, call_next):
        log = request.app.state.log
        rid = request.headers.get("x-request-id") or secrets.token_hex(6)
        token = request_id_var.set(rid)
        begin = time.perf_counter()
        path = request.url.path
        try:
            try:
                response = await call_next(request)
            except Exception as exc:  # crash in a handler: log it with its stack, answer 500
                log.error(
                    "unhandled exception",
                    component=component_for(path),
                    error=repr(exc),
                    stack=traceback.format_exc(),
                    method=request.method,
                    path=path,
                )
                response = JSONResponse({"error": "internal error", "request_id": rid}, status_code=500)
            response.headers["X-Request-ID"] = rid
            status = response.status_code
            level = "ERROR" if status >= 500 else "WARN" if status >= 400 else "INFO"
            # Don't flood the buffer with the log viewer polling itself.
            if not (path.startswith("/api/admin/logs") and level == "INFO"):
                log.log(
                    level,
                    "request",
                    component="http",
                    method=request.method,
                    path=path,
                    status=status,
                    duration_ms=round((time.perf_counter() - begin) * 1000, 1),
                    ua=request.headers.get("user-agent", ""),
                )
            return response
        finally:
            request_id_var.reset(token)
