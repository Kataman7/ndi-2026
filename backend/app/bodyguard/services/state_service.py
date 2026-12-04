"""State orchestration service driving summaries, trend history, auto-escalation, and SOS."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import datetime
from typing import Literal

from fastapi import HTTPException, Request

from app import alerts
from app.bodyguard.core.config import EXPLORER_ID, EXPLORER_SECTOR, HISTORY_STEP, MAX_HISTORY_POINTS
from app.bodyguard.core.repository import InMemoryStateRepository
from app.bodyguard.data.incidents import IncidentType
from app.bodyguard.data.scenarios import SCENARIOS, Scenario
from app.bodyguard.schemas.health import (
    BodyHealth,
    HistoryPoint,
    Incident,
    ManualReportIn,
    ScenarioIn,
    ScenarioOut,
    SensorIn,
    Sos,
    SosIn,
    TelemetryIn,
)
from app.bodyguard.services.detection_service import (
    SPECS,
    assess_resp_rate,
    assess_vitals,
    derive_activity_score,
    derive_resp_rate,
    detect_hybrid,
)
from app.bodyguard.services.risk_service import (
    compute_structures,
    compute_systemic,
    compute_zones,
    overall_risk,
)
from app.deps import Clock
from app.logs import Logger
from app.simulator import Simulator, Vitals

ALERT_KIND: dict[IncidentType, str] = {"heatstroke": "heat_stroke", "dehydration": "dehydration", "snakebite": "snake"}


def scenario_vitals(s: Scenario) -> Vitals:
    return Vitals(
        heart_rate_bpm=s.heart_rate_bpm,
        body_temp_c=s.body_temp_c,
        hydration_pct=s.hydration_pct,
        spo2_pct=s.spo2_pct,
        activity=s.activity,
    )


def apply_custom_telemetry(base: Vitals, custom: TelemetryIn | None) -> tuple[Vitals, int, int]:
    """Overlay custom telemetry values on top of base vitals, returning `(vitals, resp_rate, activity_score)`."""
    if custom is None:
        return base, derive_resp_rate(base), derive_activity_score(base)
    activity = custom.activity or base.activity
    merged = Vitals(
        heart_rate_bpm=custom.heart_rate_bpm if custom.heart_rate_bpm is not None else base.heart_rate_bpm,
        body_temp_c=custom.body_temp_c if custom.body_temp_c is not None else base.body_temp_c,
        hydration_pct=custom.hydration_pct if custom.hydration_pct is not None else base.hydration_pct,
        spo2_pct=custom.spo2_pct if custom.spo2_pct is not None else base.spo2_pct,
        activity=activity,
    )
    resp_rate = custom.resp_rate_bpm if custom.resp_rate_bpm is not None else derive_resp_rate(merged)
    act_score = (
        custom.activity_score
        if custom.activity_score is not None
        else (derive_activity_score(merged) if custom.activity is None else (75 if activity == "marche" else 14))
    )
    return merged, resp_rate, act_score


def send_sos(
    request: Request,
    bh: BodyHealth,
    trigger: Literal["manuel", "automatique"],
    incident: Incident | None,
    log: Logger,
) -> Sos:
    """Record an SOS with position and vitals, and push it to the HQ alert banner."""
    repo: InMemoryStateRepository = request.app.state.care
    sos = repo.add_sos(
        Sos(
            id="",
            at=bh.time,
            trigger=trigger,
            incident_id=incident.id if incident else None,
            incident_title=incident.title if incident else None,
            lat=bh.lat,
            lon=bh.lon,
            vitals={m.id: m.value for m in bh.metrics},
            status="transmis",
        )
    )
    what = incident.title if incident else "SOS manuel de l'explorateur"
    alerts.record(
        request.app.state.alerts,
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


def build_summary(request: Request, at: datetime, log: Logger) -> BodyHealth:
    """Build complete unified BODYGUARD health summary, running hybrid detection and 15s escalation."""
    state = request.app.state
    repo: InMemoryStateRepository = state.care
    connected, missing = repo.read_sensor()
    snap = state.sim.snapshot(at)
    scenario = repo.scenario()
    custom = repo.read_custom_telemetry()

    if scenario is not None:
        base_vitals = scenario_vitals(scenario)
        resp_rate = scenario.resp_rate_bpm
        activity_score = scenario.activity_score
        vitals, resp_rate, activity_score = (
            apply_custom_telemetry(base_vitals, custom)
            if custom is not None
            else (base_vitals, resp_rate, activity_score)
        )
    else:
        vitals, resp_rate, activity_score = apply_custom_telemetry(snap.vitals, custom)

    metrics = assess_vitals(vitals, connected, missing)
    resp_val: int | None = resp_rate if connected else None
    resp_status = assess_resp_rate(resp_val, connected)
    statuses = {m.id: m.status for m in metrics}
    body_temp = next(m.value for m in metrics if m.id == "body_temp")

    detected = detect_hybrid(
        statuses,
        body_temp,
        resp_status=resp_status,
        resp_rate=resp_val,
        scenario=scenario,
        reports=repo.list_reports(),
        env=snap.environment,
    )
    default_source = "scenario" if scenario else "capteurs"
    for incident in repo.sync(detected, default_source, at, lat=snap.position.lat, lon=snap.position.lon):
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

    incidents = repo.incidents()
    zone_map = compute_zones(metrics, incidents)
    structures = compute_structures(incidents, metrics)
    systemic_alert, systemic_types = compute_systemic(incidents, zone_map)

    result = BodyHealth(
        time=at,
        risk=overall_risk(metrics, incidents, resp_status),
        connected=connected,
        missing=sorted(missing) if connected else list(SPECS),
        activity=vitals.activity,
        activity_score=activity_score if connected else 0,
        resp_rate_bpm=resp_val,
        resp_rate_status=resp_status,
        explorer_id=EXPLORER_ID,
        sector=EXPLORER_SECTOR,
        lat=snap.position.lat,
        lon=snap.position.lon,
        scenario_id=repo.scenario_id,
        custom_active=custom is not None,
        metrics=metrics,
        zones=zone_map,
        structures=structures,
        systemic_alert=systemic_alert,
        systemic_types=systemic_types,
        incidents=incidents,
        reports=repo.list_reports(),
        emergency_history=repo.emergency_history_list(),
        escalation=repo.escalation(at),
    )

    esc = result.escalation
    if esc.status == "awaiting_confirmation" and esc.remaining_s == 0:
        send_sos(request, result, "automatique", repo.find(esc.incident_id), log)
        result.escalation = repo.escalation(at)
        result.emergency_history = repo.emergency_history_list()
    return result


def build_history(request: Request, at: datetime, points: int = 24) -> list[HistoryPoint]:
    """Generate trend history every 10 minutes (bounded to MAX_HISTORY_POINTS)."""
    points = max(1, min(points, MAX_HISTORY_POINTS))
    sim: Simulator = request.app.state.sim
    repo: InMemoryStateRepository = request.app.state.care
    scenario, since = repo.scenario(), repo.scenario_since
    custom = repo.read_custom_telemetry()
    out: list[HistoryPoint] = []
    for k in range(points - 1, -1, -1):
        when = at - k * HISTORY_STEP
        in_scenario = scenario is not None and since is not None and when >= since
        if in_scenario and scenario is not None:
            v = scenario_vitals(scenario)
            resp = scenario.resp_rate_bpm
        else:
            v = sim.snapshot(when).vitals
            resp = derive_resp_rate(v)
        if k == 0 and custom is not None:
            v, resp, _ = apply_custom_telemetry(v, custom)
        metrics = assess_vitals(v)
        values: dict[str, float] = {m.id: m.value for m in metrics if m.value is not None}
        out.append(HistoryPoint(time=when, values=values, resp_rate=resp, risk=overall_risk(metrics)))
    return out


def _found(item, what: str):
    if item is None:
        raise HTTPException(404, f"{what} not found")
    return item


def list_scenarios() -> list[ScenarioOut]:
    return [ScenarioOut(id=k, name=s.name, description=s.description, risk=s.risk) for k, s in SCENARIOS.items()]


def handle_sensor(data: SensorIn, request: Request, clock: Clock, log: Logger) -> BodyHealth:
    repo: InMemoryStateRepository = request.app.state.care
    repo.set_sensor(data)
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
    return build_summary(request, clock(), log)


def handle_custom_telemetry(data: TelemetryIn, request: Request, clock: Clock, log: Logger) -> BodyHealth:
    repo: InMemoryStateRepository = request.app.state.care
    repo.set_custom_telemetry(data)
    log.info(
        "télémétrie personnalisée",
        component="bodyhealth",
        action="reset" if data.clear else "override",
    )
    return build_summary(request, clock(), log)


def handle_report(data: ManualReportIn, request: Request, clock: Clock, log: Logger) -> BodyHealth:
    repo: InMemoryStateRepository = request.app.state.care
    at = clock()
    snap = request.app.state.sim.snapshot(at)
    report = repo.add_report(data, at, snap.position.lat, snap.position.lon)
    log.warn(
        "signalement manuel explorateur",
        component="bodyhealth",
        report_id=report.id,
        structures=",".join(report.structure_keys),
    )
    return build_summary(request, at, log)


def handle_scenario(data: ScenarioIn, request: Request, clock: Clock, log: Logger) -> BodyHealth:
    if data.scenario_id is not None and data.scenario_id not in SCENARIOS:
        raise HTTPException(404, "scenario not found")
    repo: InMemoryStateRepository = request.app.state.care
    repo.start(data.scenario_id, clock())
    log.info("scénario santé", component="bodyhealth", scenario=data.scenario_id or "arrêt")
    return build_summary(request, clock(), log)


def handle_reset(request: Request, clock: Clock, log: Logger) -> BodyHealth:
    at = clock()
    snap = request.app.state.sim.snapshot(at)
    repo: InMemoryStateRepository = request.app.state.care
    repo.reset(at, snap.position.lat, snap.position.lon)
    log.info("réinitialisation bodyhealth", component="bodyhealth")
    return build_summary(request, at, log)


def handle_ack_incident(incident_id: str, request: Request, log: Logger) -> Incident:
    repo: InMemoryStateRepository = request.app.state.care
    incident = _found(repo.acknowledge(incident_id), "incident")
    log.info("incident acquitté", component="bodyhealth", incident_id=incident_id)
    return incident


def handle_resolve_incident(incident_id: str, request: Request, log: Logger) -> Incident:
    repo: InMemoryStateRepository = request.app.state.care
    incident = _found(repo.resolve(incident_id), "incident")
    log.info("incident résolu", component="bodyhealth", incident_id=incident_id)
    return incident


def handle_trigger_sos(data: SosIn, request: Request, clock: Clock, log: Logger) -> Sos:
    repo: InMemoryStateRepository = request.app.state.care
    bh = build_summary(request, clock(), log)
    incident = _found(repo.find(data.incident_id), "incident") if data.incident_id else None
    return send_sos(request, bh, "manuel", incident, log)


def handle_ack_sos(sos_id: str, request: Request) -> Sos:
    repo: InMemoryStateRepository = request.app.state.care
    return _found(repo.acknowledge_sos(sos_id), "sos")


async def sse_stream(
    request: Request,
    clock: Clock,
    log: Logger,
    *,
    interval_s: float = 1.0,
    max_events: int | None = None,
) -> AsyncIterator[str]:
    """Yield SSE frames pushing `summary`, `history`, and `emergency_history` every second."""
    repo: InMemoryStateRepository = request.app.state.care
    sent = 0
    try:
        while max_events is None or sent < max_events:
            if await request.is_disconnected():
                break
            at = clock()
            summary = build_summary(request, at, log)
            history = build_history(request, at, points=24)
            payload = {
                "summary": summary.model_dump(mode="json"),
                "history": [p.model_dump(mode="json") for p in history],
                "emergency_history": [e.model_dump(mode="json") for e in summary.emergency_history],
                "sos": [s.model_dump(mode="json") for s in repo.history()],
            }
            sent += 1
            yield f"id: {sent}\ndata: {json.dumps(payload)}\n\n"
            if max_events is not None and sent >= max_events:
                break
            await asyncio.sleep(interval_s)
    except asyncio.CancelledError:
        return
