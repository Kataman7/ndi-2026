"""`python -m app` runs the server; `python -m app healthcheck` probes it (Docker HEALTHCHECK)."""

from __future__ import annotations

import os
import sys
import urllib.request


def healthcheck(port: str) -> int:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=2) as res:
            return 0 if res.status == 200 else 1
    except OSError:
        return 1


def main() -> int:
    port = os.environ.get("PORT", "8080")
    # Loopback by default; the Docker image sets HOST=0.0.0.0 so the port can be published.
    host = os.environ.get("HOST", "127.0.0.1")
    if sys.argv[1:] == ["healthcheck"]:
        return healthcheck(port)

    import uvicorn

    from app.main import create_app

    # Data Detective decisions: set DETECTIVE_DB to a SQLite file on a persistent volume to keep
    # them across restarts. Unset, they stay in memory (never in a shared, world-writable folder).
    db = os.environ.get("DETECTIVE_DB") or ":memory:"
    uvicorn.run(create_app(detective_db=db), host=host, port=int(port), access_log=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
