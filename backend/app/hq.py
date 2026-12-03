"""QG « Star Command »: one summary the HQ polls to know the explorer is fine."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.checklist import is_due
from app.deps import Now
from app.simulator import Position, Vitals

router = APIRouter(prefix="/api/hq", tags=["hq"])


class HQSummary(BaseModel):
    time: datetime
    status: Literal["nominal", "attention", "danger"]
    position: Position
    vitals: Vitals
    vigilance: str  # ok | degraded | critical | unknown
    vigilance_overdue: bool
    active_alerts: int
    critical_alerts: int
    tasks_due: int


@router.get("/summary")
def summary(request: Request, now: Now) -> HQSummary:
    state = request.app.state
    at = now()
    snap = state.sim.snapshot(at)
    active = state.alerts.list(active_only=True)
    critical = sum(a.severity == "critical" for a in active)
    vig = state.vigilance.state(at)
    vig_status = vig.latest.status if vig.latest else "unknown"
    if critical or vig_status == "critical":
        status = "danger"
    elif active or vig_status == "degraded" or vig.overdue:
        status = "attention"
    else:
        status = "nominal"
    return HQSummary(
        time=at,
        status=status,
        position=snap.position,
        vitals=snap.vitals,
        vigilance=vig_status,
        vigilance_overdue=vig.overdue,
        active_alerts=len(active),
        critical_alerts=critical,
        tasks_due=sum(is_due(t, at) for t in state.checklist.tasks.values()),
    )
