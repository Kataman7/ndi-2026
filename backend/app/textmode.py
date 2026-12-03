"""Défi « curl-moi ça »: the same data as plain text, 80 columns, for terminals.

`curl HOST/` shows the cockpit; `curl HOST/api/cockpit`, `/api/alerts`,
`/api/hq/summary` answer in text too. Detection: User-Agent of a terminal
client (unless it asks for JSON), `Accept: text/plain`, or `?format=text`.
"""

from __future__ import annotations

import textwrap
from collections.abc import Iterable

from fastapi import Request
from fastapi.responses import PlainTextResponse

from app.simulator import NAMIBIA, ForecastHour, Snapshot

WIDTH = 80
TERMINAL_AGENTS = ("curl/", "wget/", "httpie/", "xh/", "powershell/")


def is_terminal(request: Request) -> bool:
    if request.query_params.get("format") == "text":
        return True
    accept = request.headers.get("accept", "")
    ua = request.headers.get("user-agent", "").lower()
    if any(ua.startswith(agent) or f" {agent}" in ua for agent in TERMINAL_AGENTS):
        return "application/json" not in accept
    return accept.startswith("text/plain") and "text/html" not in accept


def text(body: str, status_code: int = 200) -> PlainTextResponse:
    return PlainTextResponse(body, status_code=status_code, headers={"Vary": "User-Agent, Accept"})


def wrap(s: str) -> str:
    return "\n".join(textwrap.fill(p, WIDTH, break_long_words=True) if p else "" for p in s.split("\n"))


def rule(ch: str = "-") -> str:
    return ch * WIDTH


def box(title: str) -> str:
    inner = WIDTH - 4
    return f"+{'-' * (WIDTH - 2)}+\n| {title[:inner].center(inner)} |\n+{'-' * (WIDTH - 2)}+"


def row(label: str, value: str) -> str:
    return wrap(f"{label:<22}{value}")


def render_cockpit(snap: Snapshot) -> str:
    env, pos, v = snap.environment, snap.position, snap.vitals
    local = snap.time.astimezone(NAMIBIA).strftime("%d/%m %H:%M")
    lines = [
        f"COCKPIT — {local} (heure locale)",
        rule("="),
        row("Air / sol", f"{env.air_temp_c} °C / {env.ground_temp_c} °C"),
        row("Humidité / vent", f"{env.humidity_pct} % / {env.wind_kmh} km/h" + ("  TEMPÊTE" if env.sandstorm else "")),
        row("UV", str(env.uv_index)),
        row("Position", f"{pos.lat}, {pos.lon}  cap {pos.heading_deg:.0f}°"),
        row("Camp / hélisurface", f"{pos.distance_to_camp_km} km / {pos.distance_to_helipad_km} km"),
        row("Pouls / température", f"{v.heart_rate_bpm} bpm / {v.body_temp_c} °C  ({v.activity})"),
        row("Hydratation / SpO2", f"{v.hydration_pct} % / {v.spo2_pct} %"),
        rule(),
    ]
    lines += [row(r.id, f"{r.battery_pct} %  {r.status}: {r.detail}") for r in snap.robots]
    return "\n".join(lines) + "\n"


def render_alerts(alerts: Iterable) -> str:
    items = list(alerts)
    lines = [f"ALERTES ACTIVES ({len(items)})", rule("=")]
    lines += [wrap(f"[{a.severity.upper():<8}] {a.message} ({a.source})") for a in items] or ["Rien à signaler."]
    return "\n".join(lines) + "\n"


def render_forecast(hours: Iterable[ForecastHour]) -> str:
    lines = ["PRÉVISIONS", rule("="), f"{'heure':<8}{'air °C':>8}{'vent km/h':>12}{'risque tempête':>18}"]
    for h in hours:
        local = h.time.astimezone(NAMIBIA).strftime("%H:%M")
        lines.append(f"{local:<8}{h.air_temp_c:>8}{h.wind_kmh:>12}{h.storm_risk_pct:>17}%")
    return "\n".join(lines) + "\n"


def render_home(snap: Snapshot, alerts: Iterable, forecast: Iterable[ForecastHour]) -> str:
    intro = wrap(
        "Assistant de l'explorateur, mission « Seul dans le Namib ». Version terminal : mêmes données, "
        "texte brut sur 80 colonnes."
    )
    help_ = "Commandes : curl HOST/api/cockpit  |  /api/alerts  |  /api/hq/summary"
    parts = [box("NUIT DE L'INFO 2026 — SEUL DANS LE NAMIB"), intro + "\n", render_cockpit(snap)]
    parts += [render_alerts(alerts), render_forecast(forecast), rule() + "\n" + help_]
    return "\n".join(parts) + "\n"
