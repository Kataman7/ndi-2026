"""QG « Star Command »: one summary the HQ polls to know the explorer is fine."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app import textmode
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
    result = HQSummary(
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
    if textmode.is_terminal(request):
        return textmode.text(render(result))
    return result


def render(s: HQSummary) -> str:
    rows = [
        textmode.row("Statut", s.status.upper()),
        textmode.row("Position", f"{s.position.lat}, {s.position.lon} ({s.position.distance_to_camp_km} km du camp)"),
        textmode.row("Pouls / température", f"{s.vitals.heart_rate_bpm} bpm / {s.vitals.body_temp_c} °C"),
        textmode.row("Vigilance", s.vigilance + (" (test en retard)" if s.vigilance_overdue else "")),
        textmode.row("Alertes", f"{s.active_alerts} actives dont {s.critical_alerts} critiques"),
        textmode.row("Tâches à faire", str(s.tasks_due)),
    ]
    return "\n".join(["QG STAR COMMAND", textmode.rule("="), *rows]) + "\n"
