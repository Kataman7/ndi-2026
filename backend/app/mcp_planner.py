"""« When can I go out safely? »: the next weather window for an outing.

Scans the hourly forecast for the first stretch of ``duration_h`` consecutive
hours where the air stays below ``max_air_temp_c`` and the sandstorm risk
below ``max_storm_risk_pct``. Pure function over the simulator's forecast, so
it gives the same answer as the cockpit.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from app.simulator import NAMIBIA, ForecastHour

DEFAULT_MAX_TEMP_C = 38.0
DEFAULT_MAX_STORM_PCT = 30


def _local(at: datetime) -> str:
    return at.astimezone(NAMIBIA).strftime("%d/%m %H:%M")


def find_window(
    forecast: list[ForecastHour],
    duration_h: int,
    max_air_temp_c: float = DEFAULT_MAX_TEMP_C,
    max_storm_risk_pct: int = DEFAULT_MAX_STORM_PCT,
) -> dict[str, Any]:
    def safe(h: ForecastHour) -> bool:
        return h.air_temp_c <= max_air_temp_c and h.storm_risk_pct <= max_storm_risk_pct

    for start in range(len(forecast) - duration_h + 1):
        hours = forecast[start : start + duration_h]
        if all(safe(h) for h in hours):
            return {
                "found": True,
                "start": hours[0].time,
                "end": hours[-1].time,
                "start_local": _local(hours[0].time),
                "end_local": _local(hours[-1].time),
                "hottest_c": max(h.air_temp_c for h in hours),
                "max_storm_risk_pct": max(h.storm_risk_pct for h in hours),
                "advice": f"Sortie de {duration_h} h possible à partir de {_local(hours[0].time)} (heure locale).",
            }
    hottest = max(forecast, key=lambda h: h.air_temp_c)
    stormiest = max(forecast, key=lambda h: h.storm_risk_pct)
    return {
        "found": False,
        "hours_checked": len(forecast),
        "hottest_c": hottest.air_temp_c,
        "hottest_at_local": _local(hottest.time),
        "max_storm_risk_pct": stormiest.storm_risk_pct,
        "advice": (
            f"Aucun créneau de {duration_h} h sous {max_air_temp_c} °C et {max_storm_risk_pct} % de risque de "
            "tempête : raccourcir la sortie, partir avec QrX16 ou rester au camp."
        ),
    }
