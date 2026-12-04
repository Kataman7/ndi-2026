"""bodyHealth: the explorer's vital signs, incidents, first aid and SOS (ported from BodyGuard).

- vital signs from the shared simulator (or from a demo scenario), each with a
  status, and the rule « missing data is never normal »;
- incidents with first-aid guidance, acknowledge / resolve, a 15 s
  auto-escalation and an SOS log (logic in app/bodyhealth_care.py,
  data in app/bodyhealth_data.py);
- critical incidents and every SOS also go to the shared alert banner;
- a weather card with storm / heat-rise alerts (app/bodyhealth_weather.py).
Heat and dehydration use the thresholds of app.alerts so both pages agree.
Owner: the « télé-assistance vie » workstream (front: frontend/src/bodyhealth/).
"""

from __future__ import annotations

import threading
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from starlette.datastructures import State

from app import alerts, textmode
from app.alerts import (
    DEHYDRATION_CRITICAL_PCT,
    DEHYDRATION_WARNING_PCT,
    HEAT_STROKE_CRITICAL_C,
    HEAT_STROKE_WARNING_C,
)
from app.bodyhealth_care import CareStore, Escalation, Incident, Sos, detect
from app.bodyhealth_data import SCENARIOS, IncidentType, Scenario, Zone
from app.bodyhealth_weather import LOOKAHEAD_HOURS, Weather, advisory
from app.deps import Log, Now
from app.logs import Logger
from app.simulator import Simulator, Vitals

MetricId = Literal["heart_rate", "body_temp", "spo2", "hydration"]
Status = Literal["normal", "warning", "critical", "unavailable"]
Risk = Literal["normal", "warning", "critical"]

HISTORY_STEP = timedelta(minutes=10)
MAX_HISTORY_POINTS = 72  # 12 h
ZONES: tuple[Zone, ...] = ("tete", "coeur", "poumons", "corps", "bras_g", "bras_d", "jambe_g", "jambe_d")
# "unavailable" ranks above "normal": a silent sensor is never an all-clear.
RANK: dict[Status, int] = {"normal": 0, "unavailable": 1, "warning": 2, "critical": 3}
LABELS: dict[Status, str] = {
    "normal": "normal",
    "warning": "attention",
    "critical": "critique",
    "unavailable": "indisponible",
}
# Incident -> kind of the shared alert banner (app.alerts).
ALERT_KIND: dict[IncidentType, str] = {"heatstroke": "heat_stroke", "dehydration": "dehydration", "snakebite": "snake"}


@dataclass(frozen=True)
class MetricSpec:
    label: str
    unit: str
    zone: Zone
    field: str  # attribute of simulator.Vitals
    critical: Callable[[float], bool]
    warning: Callable[[float], bool]

    def classify(self, value: float | None) -> Status:
        if value is None:
            return "unavailable"
        if self.critical(value):
            return "critical"
        if self.warning(value):
            return "warning"
        return "normal"


SPECS: dict[MetricId, MetricSpec] = {
    "heart_rate": MetricSpec(
        "Pouls", "bpm", "coeur", "heart_rate_bpm", lambda v: v >= 135 or v <= 45, lambda v: v >= 105 or v <= 52
    ),
    "body_temp": MetricSpec(
        "Température",
        "°C",
        "corps",
        "body_temp_c",
        lambda v: v >= HEAT_STROKE_CRITICAL_C or v <= 34.5,
        lambda v: v >= HEAT_STROKE_WARNING_C or v <= 35.6,
    ),
    "spo2": MetricSpec("SpO2", "%", "poumons", "spo2_pct", lambda v: v <= 89, lambda v: v <= 94),
    "hydration": MetricSpec(
        "Hydratation",
        "%",
        "corps",
        "hydration_pct",
        lambda v: v < DEHYDRATION_CRITICAL_PCT,
        lambda v: v < DEHYDRATION_WARNING_PCT,
    ),
}


class Metric(BaseModel):
    id: MetricId
    label: str
    value: float | None
    unit: str
    status: Status
    zone: Zone


class BodyHealth(BaseModel):
    time: datetime
    risk: Risk
    connected: bool
    missing: list[MetricId]
    activity: str
    lat: float
    lon: float
    scenario_id: str | None
    metrics: list[Metric]
    zones: dict[Zone, Status]  # worst status per body zone, for the body map
    incidents: list[Incident]
    escalation: Escalation


class HistoryPoint(BaseModel):
    time: datetime
    values: dict[MetricId, float]
    risk: Risk


class ScenarioOut(BaseModel):
    id: str
    name: str
    description: str
    risk: Risk


class SensorIn(BaseModel):
    """Demo switch: unplug the wearable or drop some of its channels."""

    connected: bool = True
    missing: list[MetricId] = Field(default_factory=list, max_length=len(SPECS))


class ScenarioIn(BaseModel):
    scenario_id: str | None = None  # None stops the scenario


class SosIn(BaseModel):
    incident_id: str | None = Field(default=None, max_length=20)


def assess(vitals: Vitals, connected: bool = True, missing: frozenset[str] = frozenset()) -> list[Metric]:
    metrics = []
    for metric_id, spec in SPECS.items():
        value = getattr(vitals, spec.field) if connected and metric_id not in missing else None
        metrics.append(
            Metric(
                id=metric_id,
                label=spec.label,
                value=value,
                unit=spec.unit,
                status=spec.classify(value),
                zone=spec.zone,
            )
        )
    return metrics


def overall_risk(metrics: list[Metric], incidents: Sequence[Incident] = ()) -> Risk:
    statuses = {m.status for m in metrics} | {i.severity for i in incidents}
    if "critical" in statuses:
        return "critical"
    if statuses & {"warning", "unavailable"}:
        return "warning"
    return "normal"


def zones(metrics: list[Metric], incidents: Sequence[Incident] = ()) -> dict[Zone, Status]:
    out: dict[Zone, Status] = dict.fromkeys(ZONES, "normal")
    marks = [(m.zone, m.status) for m in metrics] + [(z, i.severity) for i in incidents for z in i.zones]
    for zone, status in marks:
        if RANK[status] > RANK[out[zone]]:
            out[zone] = status
    return out


def scenario_vitals(s: Scenario) -> Vitals:
    return Vitals(
        heart_rate_bpm=s.heart_rate_bpm,
        body_temp_c=s.body_temp_c,
        hydration_pct=s.hydration_pct,
        spo2_pct=s.spo2_pct,
        activity=s.activity,
    )


class WearableStore:
    def __init__(self) -> None:
        self.connected = True
        self.missing: frozenset[str] = frozenset()
        self.lock = threading.Lock()

    def set(self, data: SensorIn) -> None:
        with self.lock:
            self.connected = data.connected
            self.missing = frozenset(data.missing)

    def read(self) -> tuple[bool, frozenset[str]]:
        with self.lock:
            return self.connected, self.missing


router = APIRouter(prefix="/api/bodyhealth", tags=["bodyhealth"])


def get_wearable(request: Request) -> WearableStore:
    return request.app.state.wearable


def get_care(request: Request) -> CareStore:
    return request.app.state.care


Wearable = Annotated[WearableStore, Depends(get_wearable)]
Care = Annotated[CareStore, Depends(get_care)]


def send_sos(
    state: State, bh: BodyHealth, trigger: Literal["manuel", "automatique"], incident: Incident | None, log: Logger
) -> Sos:
    """Record an SOS with position and vitals, and push it to the HQ alert banner."""
    care: CareStore = state.care
    sos = care.add_sos(
        Sos(
            id="",
            at=bh.time,
            trigger=trigger,
            incident_id=incident.id if incident else None,
            incident_title=incident.title if incident else None,
            lat=bh.lat,
            lon=bh.lon,
            vitals={m.id: m.value for m in bh.metrics},
        )
    )
    what = incident.title if incident else "SOS manuel de l'explorateur"
    alerts.record(
        state.alerts,
        alerts.AlertIn(
            kind="manual",
            severity="critical",
            source="bodyHealth",
            message=f"SOS {trigger} transmis au QG : {what} ({bh.lat}, {bh.lon}).",
        ),
        bh.time,
        log,
    )
    return sos


def build(state: State, at: datetime, log: Logger) -> BodyHealth:
    # Keep the deadline check and its SOS publication atomic with scenario
    # changes, acknowledgement and other evaluations of the same incident.
    with state.care.lock:
        return _build(state, at, log)


def _build(state: State, at: datetime, log: Logger) -> BodyHealth:
    care: CareStore = state.care
    connected, missing = state.wearable.read()
    snap = state.sim.snapshot(at)
    scenario = care.scenario()
    vitals = scenario_vitals(scenario) if scenario else snap.vitals
    metrics = assess(vitals, connected, missing)
    statuses = {m.id: m.status for m in metrics}
    body_temp = next(m.value for m in metrics if m.id == "body_temp")
    detected = detect(statuses, body_temp, scenario)
    for incident in care.sync(detected, "scenario" if scenario else "capteurs", at):
        log.log(
            "ERROR" if incident.severity == "critical" else "WARN",
            incident.title,
            component="bodyhealth",
            incident_id=incident.id,
            hint=incident.advice.summary,
        )
        if incident.severity == "critical" and incident.type != "telemetry_unavailable":
            alerts.record(
                state.alerts,
                alerts.AlertIn(
                    kind=ALERT_KIND.get(incident.type, "manual"),
                    severity="critical",
                    source="bodyHealth",
                    message=f"{incident.title} : {incident.advice.summary}",
                ),
                at,
                log,
            )
    incidents = care.incidents()
    result = BodyHealth(
        time=at,
        risk=overall_risk(metrics, incidents),
        connected=connected,
        missing=sorted(missing) if connected else list(SPECS),
        activity=vitals.activity,
        lat=snap.position.lat,
        lon=snap.position.lon,
        scenario_id=care.scenario_id,
        metrics=metrics,
        zones=zones(metrics, incidents),
        incidents=incidents,
        escalation=care.escalation(at),
    )
    esc = result.escalation
    if esc.status == "awaiting_confirmation" and esc.remaining_s == 0:
        send_sos(state, result, "automatique", care.find(esc.incident_id), log)
        result.escalation = care.escalation(at)
    return result


@router.get("")
def body_health(request: Request, now: Now, log: Log) -> BodyHealth:
    """Vital signs, overall risk, affected body zones, incidents with first aid, escalation."""
    result = build(request.app.state, now(), log)
    if textmode.is_terminal(request):
        return textmode.text(render(result))
    return result


@router.get("/history")
def history(
    request: Request, care: Care, now: Now, points: Annotated[int, Query(ge=1, le=MAX_HISTORY_POINTS)] = 24
) -> list[HistoryPoint]:
    """Readings every 10 minutes, oldest first, for the trend chart (scenario readings once it started)."""
    sim: Simulator = request.app.state.sim
    scenario, since = care.scenario(), care.scenario_since
    at = now()
    out = []
    for k in range(points - 1, -1, -1):
        when = at - k * HISTORY_STEP
        in_scenario = scenario is not None and since is not None and when >= since
        metrics = assess(scenario_vitals(scenario) if in_scenario else sim.snapshot(when).vitals)
        values = {m.id: m.value for m in metrics if m.value is not None}
        out.append(HistoryPoint(time=when, values=values, risk=overall_risk(metrics)))
    return out


@router.post("/sensor")
def set_sensor(data: SensorIn, request: Request, wearable: Wearable, now: Now, log: Log) -> BodyHealth:
    """Connect / disconnect the wearable, or simulate missing channels."""
    wearable.set(data)
    if not data.connected:
        log.warn("capteur santé déconnecté", component="bodyhealth", hint="vérifier le bracelet et sa batterie")
    elif data.missing:
        log.warn(
            "canaux santé manquants",
            component="bodyhealth",
            channels=",".join(data.missing),
            hint="repositionner le bracelet sur le poignet",
        )
    else:
        log.info("capteur santé connecté", component="bodyhealth")
    return build(request.app.state, now(), log)


@router.get("/weather")
def weather(request: Request, now: Now) -> Weather:
    """Conditions where the explorer is, with storm and heat-rise alerts for the next 12 h."""
    sim: Simulator = request.app.state.sim
    at = now()
    ahead = [sim.environment(at + timedelta(hours=h)) for h in range(1, LOOKAHEAD_HOURS + 1)]
    result = advisory(sim.environment(at), ahead)
    if textmode.is_terminal(request):
        return textmode.text(render_weather(result))
    return result


@router.get("/scenarios")
def scenarios() -> list[ScenarioOut]:
    """Demo situations for the jury."""
    return [ScenarioOut(id=k, name=s.name, description=s.description, risk=s.risk) for k, s in SCENARIOS.items()]


@router.post("/scenario")
def start_scenario(data: ScenarioIn, request: Request, care: Care, now: Now, log: Log) -> BodyHealth:
    """Start a demo scenario, or stop it with `{"scenario_id": null}`."""
    if data.scenario_id is not None and data.scenario_id not in SCENARIOS:
        raise HTTPException(404, "scenario not found")
    care.start(data.scenario_id, now())
    log.info("scénario santé", component="bodyhealth", scenario=data.scenario_id or "arrêt")
    return build(request.app.state, now(), log)


@router.post("/reset")
def reset(request: Request, care: Care, wearable: Wearable, now: Now, log: Log) -> BodyHealth:
    """Back to live sensors: no scenario, wearable connected. The SOS log is kept."""
    care.start(None, now())
    wearable.set(SensorIn())
    return build(request.app.state, now(), log)


def found(item, what: str):
    if item is None:
        raise HTTPException(404, f"{what} not found")
    return item


@router.post("/incidents/{incident_id}/ack")
def acknowledge_incident(incident_id: str, care: Care, log: Log) -> Incident:
    """« Je vais bien » : the explorer answers, which stops the auto-escalation."""
    incident = found(care.acknowledge(incident_id), "incident")
    log.info("incident acquitté", component="bodyhealth", incident_id=incident_id)
    return incident


@router.post("/incidents/{incident_id}/resolve")
def resolve_incident(incident_id: str, care: Care, log: Log) -> Incident:
    incident = found(care.resolve(incident_id), "incident")
    log.info("incident résolu", component="bodyhealth", incident_id=incident_id)
    return incident


@router.get("/sos")
def sos_history(care: Care) -> list[Sos]:
    return care.history()


@router.post("/sos", status_code=201)
def trigger_sos(data: SosIn, request: Request, care: Care, now: Now, log: Log) -> Sos:
    """Manual SOS: position, vitals and the incident (if any) sent to the HQ."""
    bh = build(request.app.state, now(), log)
    incident = found(care.find(data.incident_id), "incident") if data.incident_id else None
    return send_sos(request.app.state, bh, "manuel", incident, log)


@router.post("/sos/{sos_id}/ack")
def acknowledge_sos(sos_id: str, care: Care) -> Sos:
    return found(care.acknowledge_sos(sos_id), "sos")


def render(bh: BodyHealth) -> str:
    rows = [
        textmode.row("Risque", LABELS[bh.risk].upper()),
        textmode.row("Capteur", "connecté" if bh.connected else "DÉCONNECTÉ"),
    ]
    for m in bh.metrics:
        value = "indisponible" if m.value is None else f"{m.value:g} {m.unit} ({LABELS[m.status]})"
        rows.append(textmode.row(m.label, value))
    for i in bh.incidents:
        rows.append(textmode.row("Incident", f"{i.title} ({LABELS[i.severity]}) : {i.advice.summary}"))
    return "\n".join(["BODYHEALTH", textmode.rule("="), *rows]) + "\n"


def render_weather(w: Weather) -> str:
    rows = [
        textmode.row("Lieu", w.location),
        textmode.row("Ciel", w.description),
        textmode.row("Air", f"{w.temp_c:g} °C (ressenti {w.feels_like_c:g} °C)"),
        textmode.row("Vent", f"{w.wind_kmh:g} km/h · humidité {w.humidity_pct:g} %"),
    ]
    rows += [textmode.row(LABELS[a.severity].capitalize(), f"{a.title} : {a.detail}") for a in w.alerts]
    return "\n".join(["MÉTÉO", textmode.rule("="), *rows]) + "\n"
