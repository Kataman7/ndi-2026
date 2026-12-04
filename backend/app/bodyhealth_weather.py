"""bodyHealth weather card: storm and heat-rise hazards, ported from BodyGuard.

BodyGuard asks OpenWeatherMap; here the readings come from the shared
simulator (the cockpit's weather), so no API key and no network call. The
rules are BodyGuard's, with its m/s thresholds converted to km/h:
- storm now: sandstorm or wind >= 54 km/h (critical), wind >= 40 km/h (warning);
- storm ahead (next 12 h): sandstorm (critical) or wind >= 45 km/h (warning);
- heat: >= 38 °C or feels like >= 40 °C (critical); >= 32 °C, or a rise of
  3 °C or more up to >= 29 °C (warning).
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Literal

from pydantic import BaseModel

from app.simulator import Environment

LOCATION = "Sesriem, désert du Namib"
LOOKAHEAD_HOURS = 12

STORM_CRITICAL_KMH = 54.0
STORM_WARNING_KMH = 40.0
STORM_AHEAD_KMH = 45.0
HEAT_CRITICAL_C = 38.0
HEAT_FEELS_CRITICAL_C = 40.0
HEAT_WARNING_C = 32.0
HEAT_RISE_C = 3.0
HEAT_RISE_FLOOR_C = 29.0


class WeatherAlert(BaseModel):
    type: Literal["storm", "heat"]
    severity: Literal["warning", "critical"]
    title: str
    detail: str


class Weather(BaseModel):
    location: str
    temp_c: float
    feels_like_c: float
    humidity_pct: float
    wind_kmh: float
    description: str
    storm_approaching: bool
    heat_rising: bool
    alerts: list[WeatherAlert]


def feels_like(env: Environment) -> float:
    """Apparent temperature (Steadman, as used by the Australian BoM): humidity warms, wind cools."""
    vapour_hpa = env.humidity_pct / 100 * 6.105 * math.exp(17.27 * env.air_temp_c / (237.7 + env.air_temp_c))
    return round(env.air_temp_c + 0.33 * vapour_hpa - 0.70 * env.wind_kmh / 3.6 - 4.0, 1)


def describe(env: Environment) -> str:
    if env.sandstorm:
        return "Tempête de sable"
    if env.wind_kmh >= STORM_WARNING_KMH:
        return "Vent fort"
    return "Ciel dégagé" if env.uv_index > 0 else "Nuit claire"


def storm_now(env: Environment) -> WeatherAlert | None:
    wind = f"{describe(env)}, vent {env.wind_kmh:.0f} km/h."
    if env.sandstorm or env.wind_kmh >= STORM_CRITICAL_KMH:
        return WeatherAlert(
            type="storm",
            severity="critical",
            title="Tempête / vent violent",
            detail=f"{wind} S'abriter loin des crêtes exposées.",
        )
    if env.wind_kmh >= STORM_WARNING_KMH:
        return WeatherAlert(
            type="storm",
            severity="warning",
            title="Fortes rafales",
            detail=f"{wind} Préparer lunettes et protection respiratoire.",
        )
    return None


def storm_ahead(ahead: Sequence[Environment]) -> WeatherAlert | None:
    for hours, env in enumerate(ahead, start=1):
        if env.sandstorm or env.wind_kmh >= STORM_AHEAD_KMH:
            return WeatherAlert(
                type="storm",
                severity="critical" if env.sandstorm else "warning",
                title=f"Tempête en approche (~{hours} h)",
                detail=f"Prévision : {describe(env).lower()}, vent {env.wind_kmh:.0f} km/h. Prévoir un abri tôt.",
            )
    return None


def heat(env: Environment, felt: float, ahead: Sequence[Environment]) -> WeatherAlert | None:
    temp = env.air_temp_c
    peak = max([temp, *(e.air_temp_c for e in ahead)])
    rise = peak - temp
    if temp >= HEAT_CRITICAL_C or felt >= HEAT_FEELS_CRITICAL_C:
        return WeatherAlert(
            type="heat",
            severity="critical",
            title="Chaleur extrême",
            detail=f"Actuellement {temp:.1f} °C (ressenti {felt:.1f} °C). Risque élevé de coup de chaleur.",
        )
    if temp >= HEAT_WARNING_C or (rise >= HEAT_RISE_C and peak >= HEAT_RISE_FLOOR_C):
        detail = (
            f"Température en hausse de +{rise:.1f} °C (jusqu'à {peak:.1f} °C). Boire davantage, pauses à l'ombre."
            if rise >= HEAT_RISE_C
            else f"Forte chaleur ambiante ({temp:.1f} °C). Doser l'effort et boire."
        )
        return WeatherAlert(type="heat", severity="warning", title="Hausse de chaleur détectée", detail=detail)
    return None


def advisory(env: Environment, ahead: Sequence[Environment]) -> Weather:
    """Current conditions plus storm / heat alerts, from now and the next hours (`ahead`, hourly)."""
    felt = feels_like(env)
    storm = storm_now(env) or storm_ahead(ahead)
    hot = heat(env, felt, ahead)
    return Weather(
        location=LOCATION,
        temp_c=env.air_temp_c,
        feels_like_c=felt,
        humidity_pct=env.humidity_pct,
        wind_kmh=env.wind_kmh,
        description=describe(env),
        storm_approaching=storm is not None,
        heat_rising=hot is not None,
        alerts=[a for a in (storm, hot) if a is not None],
    )
