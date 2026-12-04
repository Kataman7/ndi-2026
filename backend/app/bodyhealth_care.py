"""bodyHealth care: incident detection, acknowledge / resolve, auto-escalation and SOS.

Ported from BodyGuard's detection and emergency services, simplified:
- live sensors -> incidents with simple rules (`detect`); a demo scenario
  declares its own incidents instead;
- an incident stays until its cause disappears; « résolu » hides it until
  the cause clears and comes back;
- an unacknowledged critical incident starts a 15 s countdown, then an SOS
  is sent to the HQ automatically (the explorer may be unable to do it).
"""

from __future__ import annotations

import threading
from collections.abc import Mapping
from datetime import datetime, timedelta
from typing import Literal

from pydantic import BaseModel

from app.bodyhealth_data import DISCLAIMER, INCIDENTS, SCENARIOS, IncidentType, Scenario, Severity, Zone

ESCALATION_COUNTDOWN = timedelta(seconds=15)
HEATSTROKE_C = 40.0
Source = Literal["capteurs", "scenario"]


class Advice(BaseModel):
    summary: str
    steps: list[str]
    do_not: list[str]
    escalate_if: str
    disclaimer: str = DISCLAIMER


class Incident(BaseModel):
    id: str
    type: IncidentType
    title: str
    description: str
    severity: Severity
    status: Literal["active", "acknowledged"]
    source: Source
    detected_at: datetime
    zones: list[Zone]
    advice: Advice


class Escalation(BaseModel):
    status: Literal["idle", "awaiting_confirmation", "escalated"]
    incident_id: str | None = None
    remaining_s: int | None = None
    sos_id: str | None = None


class Sos(BaseModel):
    id: str
    at: datetime
    trigger: Literal["manuel", "automatique"]
    incident_id: str | None
    incident_title: str | None
    lat: float
    lon: float
    vitals: dict[str, float | None]
    status: Literal["transmis"] = "transmis"  # simulated relay to the HQ « Star Command »
    acknowledged: bool = False


def detect(
    statuses: Mapping[str, str], body_temp: float | None, scenario: Scenario | None
) -> dict[IncidentType, Severity]:
    """Which incidents the current readings point to, with their severity."""
    found: dict[IncidentType, Severity] = {}
    if "unavailable" in statuses.values():
        found["telemetry_unavailable"] = "warning"
    if scenario is not None:
        found.update(dict(scenario.incidents))
        return found
    if body_temp is not None and body_temp >= HEATSTROKE_C:
        found["heatstroke"] = "critical"
    elif statuses["body_temp"] in ("warning", "critical"):
        found["heat_exhaustion"] = statuses["body_temp"]
    for metric, incident in (("hydration", "dehydration"), ("spo2", "respiratory_distress")):
        if statuses[metric] in ("warning", "critical"):
            found[incident] = statuses[metric]
    if statuses["heart_rate"] == "critical":
        found["cardiovascular_emergency"] = "warning"  # an unusual rhythm alone is not a diagnosis
    return found


def make_incident(incident_id: str, kind: IncidentType, severity: Severity, source: Source, at: datetime) -> Incident:
    d = INCIDENTS[kind]
    return Incident(
        id=incident_id,
        type=kind,
        title=d.title,
        description=d.description,
        severity=severity,
        status="active",
        source=source,
        detected_at=at,
        zones=list(d.zones),
        advice=Advice(summary=d.summary, steps=list(d.steps), do_not=list(d.do_not), escalate_if=d.escalate_if),
    )


class CareStore:
    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.scenario_id: str | None = None
        self.scenario_since: datetime | None = None
        self.active: dict[IncidentType, Incident] = {}
        self.resolved: set[IncidentType] = set()
        self.sos: list[Sos] = []
        self._incident_seq = 0

    # -- scenario ------------------------------------------------------------
    def scenario(self) -> Scenario | None:
        return SCENARIOS[self.scenario_id] if self.scenario_id else None

    def start(self, scenario_id: str | None, at: datetime) -> None:
        with self.lock:
            self.scenario_id = scenario_id
            self.scenario_since = at if scenario_id else None
            self.active.clear()  # the new situation gets fresh incidents
            self.resolved.clear()

    # -- incidents -----------------------------------------------------------
    def sync(self, detected: Mapping[IncidentType, Severity], source: Source, at: datetime) -> list[Incident]:
        """Align incidents with what is detected now; returns the newly opened ones."""
        opened = []
        with self.lock:
            for kind in list(self.active):
                if kind not in detected:
                    del self.active[kind]  # cause gone: closes by itself
            self.resolved &= set(detected)
            for kind, severity in detected.items():
                if kind in self.resolved:
                    continue
                if kind in self.active:
                    self.active[kind].severity = severity
                    continue
                self._incident_seq += 1
                incident = make_incident(f"INC-{self._incident_seq:04d}", kind, severity, source, at)
                self.active[kind] = incident
                opened.append(incident)
        return opened

    def incidents(self) -> list[Incident]:
        with self.lock:
            return sorted(self.active.values(), key=lambda i: (i.severity != "critical", i.id))

    def find(self, incident_id: str) -> Incident | None:
        return next((i for i in self.incidents() if i.id == incident_id), None)

    def acknowledge(self, incident_id: str) -> Incident | None:
        with self.lock:
            incident = self.find(incident_id)
            if incident is not None:
                incident.status = "acknowledged"
            return incident

    def resolve(self, incident_id: str) -> Incident | None:
        with self.lock:
            incident = self.find(incident_id)
            if incident is not None:
                del self.active[incident.type]
                self.resolved.add(incident.type)
            return incident

    # -- escalation & SOS ----------------------------------------------------
    def escalation(self, at: datetime) -> Escalation:
        primary = next((i for i in self.incidents() if i.severity == "critical" and i.status == "active"), None)
        if primary is None:
            return Escalation(status="idle")
        sos = next((s for s in self.sos if s.incident_id == primary.id), None)
        if sos is not None:
            return Escalation(status="escalated", incident_id=primary.id, sos_id=sos.id)
        left = ESCALATION_COUNTDOWN - (at - primary.detected_at)
        remaining = max(0, int(left.total_seconds() + 0.999))  # round up: "1 s" until it is really over
        return Escalation(status="awaiting_confirmation", incident_id=primary.id, remaining_s=remaining)

    def add_sos(self, sos: Sos) -> Sos:
        with self.lock:
            sos.id = f"SOS-{len(self.sos) + 1:04d}"
            self.sos.append(sos)
            return sos

    def history(self) -> list[Sos]:
        with self.lock:
            return list(reversed(self.sos))

    def acknowledge_sos(self, sos_id: str) -> Sos | None:
        with self.lock:
            sos = next((s for s in self.sos if s.id == sos_id), None)
            if sos is not None:
                sos.acknowledged = True
            return sos
