"""FastAPI dependencies shared by every router.

Each app instance owns its state (logger, clock, stores) on `app.state`, so
tests get a fresh, isolated app from `create_app()`.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime
from typing import Annotated

from fastapi import Depends, Request

from app.logs import Logger

Clock = Callable[[], datetime]


def get_log(request: Request) -> Logger:
    return request.app.state.log


def get_clock(request: Request) -> Clock:
    return request.app.state.clock


Log = Annotated[Logger, Depends(get_log)]
Now = Annotated[Clock, Depends(get_clock)]
