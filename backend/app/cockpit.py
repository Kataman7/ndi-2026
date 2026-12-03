"""Cockpit numérique portable: everything the explorer needs at a glance.

Environment, position/route, vitals, robots and the weather forecast.
Owner: the « cockpit » workstream (front: frontend/src/pages/Cockpit.tsx).
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app import textmode
from app.deps import Now
from app.simulator import ForecastHour, Simulator, Snapshot

router = APIRouter(prefix="/api/cockpit", tags=["cockpit"])


def get_sim(request: Request) -> Simulator:
    return request.app.state.sim


Sim = Annotated[Simulator, Depends(get_sim)]


@router.get("")
def cockpit(request: Request, sim: Sim, now: Now) -> Snapshot:
    """Live snapshot: environment, position, vitals, robots."""
    snap = sim.snapshot(now())
    if textmode.is_terminal(request):
        return textmode.text(textmode.render_cockpit(snap))
    return snap


@router.get("/forecast")
def forecast(
    request: Request, sim: Sim, now: Now, hours: Annotated[int, Query(ge=1, le=72)] = 24
) -> list[ForecastHour]:
    """Hourly forecast with the storm risk, to decide whether to leave camp."""
    result = sim.forecast(now(), hours)
    if textmode.is_terminal(request):
        return textmode.text(textmode.render_forecast(result))
    return result
