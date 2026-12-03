"""Télé-assistance vie: is the explorer still alert and in full possession of his means?

The phone runs a short reaction test (tap when the screen flashes) and can add
an activity score from its accelerometer. Results are compared with the
explorer's own baseline (his first tests), and a strong slowdown raises a
critical alert for the HQ.
Owner: the « vigilance » workstream (front: frontend/src/pages/Vigilance.tsx).
"""

from __future__ import annotations

import statistics
import threading
from datetime import datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator

from app import alerts
from app.deps import Log, Now

Status = Literal["ok", "degraded", "critical"]

DEFAULT_BASELINE_MS = 350.0
BASELINE_TESTS = 3
DEGRADED_RATIO = 1.25
CRITICAL_RATIO = 1.6
OVERDUE_AFTER = timedelta(hours=4)


class VigilanceTestIn(BaseModel):
    reaction_ms: list[int] = Field(min_length=1, max_length=20)
    activity: float | None = Field(default=None, ge=0, le=1)  # accelerometer, 0 = motionless

    @field_validator("reaction_ms")
    @classmethod
    def plausible(cls, values: list[int]) -> list[int]:
        if any(not 80 <= ms <= 5000 for ms in values):
            raise ValueError("reaction times must be between 80 and 5000 ms")
        return values


class VigilanceResult(BaseModel):
    id: int
    at: datetime
    median_ms: float
    baseline_ms: float
    score: int  # 100 = as sharp as at the start of the mission
    status: Status
    activity: float | None = None


class VigilanceState(BaseModel):
    latest: VigilanceResult | None
    baseline_ms: float
    overdue: bool
    history: list[VigilanceResult]


def classify(median_ms: float, baseline_ms: float, activity: float | None = None) -> tuple[int, Status]:
    ratio = median_ms / baseline_ms
    score = max(0, min(100, round(100 - (ratio - 1) * 120)))
    if ratio > CRITICAL_RATIO or activity == 0:
        return score, "critical"
    if ratio > DEGRADED_RATIO:
        return score, "degraded"
    return score, "ok"


class VigilanceStore:
    def __init__(self) -> None:
        self.results: list[VigilanceResult] = []
        self.lock = threading.Lock()

    def baseline(self) -> float:
        first = [r.median_ms for r in self.results[:BASELINE_TESTS]]
        return statistics.median(first) if len(first) == BASELINE_TESTS else DEFAULT_BASELINE_MS

    def state(self, now: datetime) -> VigilanceState:
        latest = self.results[-1] if self.results else None
        return VigilanceState(
            latest=latest,
            baseline_ms=self.baseline(),
            overdue=latest is None or now - latest.at > OVERDUE_AFTER,
            history=list(reversed(self.results[-20:])),
        )


router = APIRouter(prefix="/api/vigilance", tags=["vigilance"])


def get_store(request: Request) -> VigilanceStore:
    return request.app.state.vigilance


Store = Annotated[VigilanceStore, Depends(get_store)]


@router.get("")
def vigilance_state(store: Store, now: Now) -> VigilanceState:
    return store.state(now())


@router.post("/tests", status_code=201)
def submit_test(data: VigilanceTestIn, request: Request, store: Store, now: Now, log: Log) -> VigilanceResult:
    at = now()
    median = float(statistics.median(data.reaction_ms))
    with store.lock:
        baseline = store.baseline()
        score, status = classify(median, baseline, data.activity)
        result = VigilanceResult(
            id=len(store.results) + 1,
            at=at,
            median_ms=median,
            baseline_ms=baseline,
            score=score,
            status=status,
            activity=data.activity,
        )
        store.results.append(result)
    log.info("vigilance test", component="vigilance", median_ms=median, score=score, status=status)
    if status == "critical":
        alerts.record(
            request.app.state.alerts,
            alerts.AlertIn(
                kind="vigilance",
                severity="critical",
                source="téléphone",
                message=f"Vigilance très dégradée (réaction {median:.0f} ms, référence {baseline:.0f} ms).",
            ),
            at,
            log,
        )
    return result
