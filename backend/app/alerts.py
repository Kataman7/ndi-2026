"""Alerts: storm, snake, heat stroke, dehydration, robot battery...

`evaluate()` turns a sensor snapshot into alerts (pure function, easy to test
and extend); the store keeps them until the explorer acknowledges them.
Robots or the HQ can also push an alert directly (POST /api/alerts).
Owner: the « alertes » workstream (front: the alert banner).
"""

from __future__ import annotations

import threading
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from app import textmode
from app.deps import Log, Now
from app.simulator import Simulator, Snapshot

Kind = Literal["heat_stroke", "dehydration", "sandstorm", "snake", "robot_battery", "vigilance", "cyber", "manual"]
Severity = Literal["info", "warning", "critical"]

HEAT_STROKE_CRITICAL_C = 38.5
HEAT_STROKE_WARNING_C = 38.0
DEHYDRATION_WARNING_PCT = 60
DEHYDRATION_CRITICAL_PCT = 45
STORM_WIND_KMH = 60
ROBOT_BATTERY_LOW_PCT = 25


class AlertIn(BaseModel):
    kind: Kind = "manual"
    severity: Severity = "warning"
    message: str = Field(min_length=1, max_length=280)
    source: str = Field(default="manuel", max_length=40)


class Alert(AlertIn):
    id: int
    created_at: datetime
    acknowledged: bool = False


def evaluate(snap: Snapshot) -> list[AlertIn]:
    """Rules that turn sensor readings into alerts. Add yours here."""
    found: list[AlertIn] = []
    v, env = snap.vitals, snap.environment
    if v.body_temp_c >= HEAT_STROKE_CRITICAL_C:
        found.append(
            AlertIn(
                kind="heat_stroke",
                severity="critical",
                source="capteurs",
                message=f"Risque de coup de chaleur ({v.body_temp_c} °C) : à l'ombre, buvez, reportez la sortie.",
            )
        )
    elif v.body_temp_c >= HEAT_STROKE_WARNING_C and env.air_temp_c >= 40:
        found.append(
            AlertIn(
                kind="heat_stroke",
                severity="warning",
                source="capteurs",
                message=f"Température corporelle élevée ({v.body_temp_c} °C) sous {env.air_temp_c} °C : pause.",
            )
        )
    if v.hydration_pct < DEHYDRATION_WARNING_PCT:
        critical = v.hydration_pct < DEHYDRATION_CRITICAL_PCT
        found.append(
            AlertIn(
                kind="dehydration",
                severity="critical" if critical else "warning",
                source="capteurs",
                message=f"Hydratation à {v.hydration_pct} % : buvez maintenant.",
            )
        )
    if env.sandstorm or env.wind_kmh >= STORM_WIND_KMH:
        found.append(
            AlertIn(
                kind="sandstorm",
                severity="critical",
                source="météo",
                message=f"Tempête de sable (vent {env.wind_kmh} km/h) : rejoignez le camp ou montez dans QrX16.",
            )
        )
    for robot in snap.robots:
        if robot.status == "alerte":
            found.append(AlertIn(kind="snake", severity="critical", source=robot.id, message=robot.detail))
        if robot.battery_pct < ROBOT_BATTERY_LOW_PCT:
            found.append(
                AlertIn(
                    kind="robot_battery",
                    severity="warning",
                    source=robot.id,
                    message=f"Batterie de {robot.id} à {robot.battery_pct} %.",
                )
            )
    return found


class AlertStore:
    def __init__(self) -> None:
        self._alerts: list[Alert] = []
        self._lock = threading.Lock()

    def add(self, data: AlertIn, at: datetime) -> Alert:
        with self._lock:
            alert = Alert(id=len(self._alerts) + 1, created_at=at, **data.model_dump())
            self._alerts.append(alert)
            return alert

    def list(self, active_only: bool = False) -> list[Alert]:
        with self._lock:
            alerts = [a for a in self._alerts if not (active_only and a.acknowledged)]
        return sorted(alerts, key=lambda a: a.id, reverse=True)

    def acknowledge(self, alert_id: int) -> Alert | None:
        with self._lock:
            for alert in self._alerts:
                if alert.id == alert_id:
                    alert.acknowledged = True
                    return alert
        return None

    def is_active(self, kind: str, source: str) -> bool:
        return any(a.kind == kind and a.source == source for a in self.list(active_only=True))


router = APIRouter(prefix="/api/alerts", tags=["alerts"])


def get_store(request: Request) -> AlertStore:
    return request.app.state.alerts


Store = Annotated[AlertStore, Depends(get_store)]


def record(store: AlertStore, data: AlertIn, at: datetime, log) -> Alert:
    """Store an alert and log it (critical = ERROR). Use this from other modules too."""
    alert = store.add(data, at)
    level = "ERROR" if data.severity == "critical" else "WARN"
    log.log(level, data.message, component="alerts", kind=data.kind, source=data.source, alert_id=alert.id)
    return alert


@router.get("")
def list_alerts(request: Request, store: Store, active_only: bool = False) -> list[Alert]:
    if textmode.is_terminal(request):
        return textmode.text(textmode.render_alerts(store.list(active_only=True)))
    return store.list(active_only)


@router.post("", status_code=201)
def create_alert(data: AlertIn, store: Store, now: Now, log: Log) -> Alert:
    """Push an alert (robot, HQ, or the explorer himself)."""
    return record(store, data, now(), log)


@router.post("/evaluate")
def evaluate_now(request: Request, store: Store, now: Now, log: Log) -> list[Alert]:
    """Run the rules on the current sensors; returns only the new alerts (no duplicates)."""
    sim: Simulator = request.app.state.sim
    at = now()
    return [
        record(store, data, at, log)
        for data in evaluate(sim.snapshot(at))
        if not store.is_active(data.kind, data.source)
    ]


@router.post("/{alert_id}/ack")
def acknowledge(alert_id: int, store: Store) -> Alert:
    alert = store.acknowledge(alert_id)
    if alert is None:
        raise HTTPException(404, "alert not found")
    return alert
