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
    if sys.argv[1:] == ["healthcheck"]:
        return healthcheck(port)

    import uvicorn

    from app.main import create_app

    uvicorn.run(create_app(), host="0.0.0.0", port=int(port), access_log=False)  # noqa: S104
    return 0


if __name__ == "__main__":
    sys.exit(main())
