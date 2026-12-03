"""Sensor simulator for the « Seul dans le Namib » mission.

We have no real hardware during the night, so everything the cockpit shows
comes from here: believable, deterministic values derived from the clock
(same instant + same seed = same reading, which keeps tests stable).

Model (local time = UTC+2, austral summer near Sesriem, Namibia):
- air temperature ~15 °C at 2 am, ~47 °C at 2 pm; the ground reaches ~70 °C;
- very low humidity (5-30 %), wind with gusts and the occasional sandstorm;
- the explorer walks out of camp between 6 am and 6 pm, which drives
  position, heart rate, body temperature and hydration;
- robots: QrX16 (4x4 mule following the explorer) and CH2019 (perimeter
  guard with sensors, may detect snakes).

Replace pieces with real data sources when you have them: keep the same
dataclasses and the rest of the app won't notice.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

NAMIBIA = timezone(timedelta(hours=2))
CAMP = (-24.7275, 15.3424)  # near Sesriem
HELIPAD = (-24.7402, 15.3711)
KM_PER_DEG_LAT = 110.574
MAX_FORECAST_HOURS = 72


@dataclass(frozen=True)
class Environment:
    air_temp_c: float
    ground_temp_c: float
    humidity_pct: float
    wind_kmh: float
    uv_index: float
    sandstorm: bool


@dataclass(frozen=True)
class Position:
    lat: float
    lon: float
    heading_deg: float
    distance_to_camp_km: float
    distance_to_helipad_km: float


@dataclass(frozen=True)
class Vitals:
    heart_rate_bpm: int
    body_temp_c: float
    hydration_pct: float
    spo2_pct: int
    activity: str  # "repos" | "marche"


@dataclass(frozen=True)
class Robot:
    id: str
    role: str
    battery_pct: int
    status: str  # "ok" | "alerte" | "batterie faible"
    detail: str


@dataclass(frozen=True)
class Snapshot:
    time: datetime
    environment: Environment
    position: Position
    vitals: Vitals
    robots: tuple[Robot, ...]


@dataclass(frozen=True)
class ForecastHour:
    time: datetime
    air_temp_c: float
    wind_kmh: float
    storm_risk_pct: int


def distance_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Equirectangular approximation: plenty accurate at walking scale."""
    dlat = (b[0] - a[0]) * KM_PER_DEG_LAT
    dlon = (b[1] - a[1]) * KM_PER_DEG_LAT * math.cos(math.radians((a[0] + b[0]) / 2))
    return math.hypot(dlat, dlon)


class Simulator:
    def __init__(self, seed: int = 2026) -> None:
        self.seed = seed

    # -- building blocks ---------------------------------------------------
    def _rng(self, when: datetime, minutes: int, salt: str) -> random.Random:
        """Random source that is stable for a `minutes`-long time bucket."""
        bucket = int(when.timestamp() // (minutes * 60))
        return random.Random(f"{self.seed}:{salt}:{bucket}")

    @staticmethod
    def local_hour(when: datetime) -> float:
        local = when.astimezone(NAMIBIA)
        return local.hour + local.minute / 60

    @staticmethod
    def _daylight(hour: float) -> float:
        """0 at night, rising to 1 around 12:30."""
        return max(0.0, math.sin(math.pi * (hour - 6) / 13))

    @staticmethod
    def _fatigue_hours(hour: float) -> float:
        """Hours of effort accumulated today: grows from 6 am to 6 pm, recovers at camp by night."""
        if hour < 6:
            return 0.0
        if hour <= 18:
            return hour - 6
        return max(0.0, 12 - 2 * (hour - 18))  # resting / recharging at camp

    def _out_of_camp(self, hour: float) -> float:
        """0 in camp, 1 at the farthest point of the daily walk (around noon)."""
        return max(0.0, math.sin(math.pi * (hour - 6) / 12)) if 6 <= hour <= 18 else 0.0

    def environment(self, when: datetime) -> Environment:
        hour = self.local_hour(when)
        rng = self._rng(when, 10, "env")
        air = 31 + 16 * math.cos(2 * math.pi * (hour - 14) / 24) + rng.uniform(-0.8, 0.8)
        ground = air + 23 * self._daylight(hour)
        humidity = 5 + 25 * (1 - (air - 15) / 32)
        sandstorm = self._rng(when, 60, "storm").random() < 0.06
        wind = (68 + rng.uniform(0, 12)) if sandstorm else 14 + 9 * self._daylight(hour) + rng.uniform(-4, 6)
        return Environment(
            air_temp_c=round(air, 1),
            ground_temp_c=round(ground, 1),
            humidity_pct=round(min(max(humidity, 3), 40), 1),
            wind_kmh=round(max(wind, 0), 1),
            uv_index=round(12 * self._daylight(hour), 1),
            sandstorm=sandstorm,
        )

    def position(self, when: datetime) -> Position:
        hour = self.local_hour(when)
        out_km = 6 * self._out_of_camp(hour)
        heading = 60.0 if hour < 12 else 240.0  # out north-east in the morning, back in the afternoon
        bearing = math.radians(60.0)
        lat = CAMP[0] + out_km * math.cos(bearing) / KM_PER_DEG_LAT
        lon = CAMP[1] + out_km * math.sin(bearing) / (KM_PER_DEG_LAT * math.cos(math.radians(CAMP[0])))
        here = (lat, lon)
        return Position(
            lat=round(lat, 5),
            lon=round(lon, 5),
            heading_deg=heading,
            distance_to_camp_km=round(distance_km(here, CAMP), 2),
            distance_to_helipad_km=round(distance_km(here, HELIPAD), 2),
        )

    def vitals(self, when: datetime, env: Environment) -> Vitals:
        hour = self.local_hour(when)
        rng = self._rng(when, 5, "vitals")
        walking = self._out_of_camp(hour) > 0.05
        heat = max(0.0, env.air_temp_c - 30) / 17  # 0 (mild) .. 1 (47 °C)
        effort = 1.0 if walking else 0.0
        hours_out = self._fatigue_hours(hour)
        return Vitals(
            heart_rate_bpm=round(62 + 38 * effort + 22 * heat * effort + rng.uniform(-3, 3)),
            body_temp_c=round(36.7 + 1.5 * heat * effort + 0.3 * heat + rng.uniform(-0.1, 0.1), 1),
            hydration_pct=round(max(40.0, 100 - 3.2 * hours_out * (0.5 + heat)), 1),
            spo2_pct=round(97 + rng.uniform(-1.5, 1.5)),
            activity="marche" if walking else "repos",
        )

    def robots(self, when: datetime) -> tuple[Robot, ...]:
        hour = self.local_hour(when)
        mule_battery = round(100 - 7 * self._fatigue_hours(hour))
        snake = self._rng(when, 15, "snake").random() < 0.08
        guard_battery = round(55 + 45 * math.cos(2 * math.pi * hour / 24) ** 2)
        mule = Robot(
            id="QrX16",
            role="mule 4x4, retour automatique au camp ou à l'hélisurface",
            battery_pct=mule_battery,
            status="batterie faible" if mule_battery < 25 else "ok",
            detail="suit l'explorateur" if self._out_of_camp(hour) > 0.05 else "garé au camp",
        )
        guard = Robot(
            id="CH2019",
            role="ronde de surveillance autour du camp",
            battery_pct=guard_battery,
            status="alerte" if snake else "ok",
            detail="serpent détecté près du camp" if snake else "ronde en cours",
        )
        return (mule, guard)

    # -- public API ----------------------------------------------------------
    def snapshot(self, when: datetime) -> Snapshot:
        env = self.environment(when)
        return Snapshot(
            time=when,
            environment=env,
            position=self.position(when),
            vitals=self.vitals(when, env),
            robots=self.robots(when),
        )

    def forecast(self, when: datetime, hours: int = 24) -> list[ForecastHour]:
        hours = max(1, min(int(hours), MAX_FORECAST_HOURS))  # never trust the caller with a loop bound
        out = []
        for h in range(1, hours + 1):
            at = when + timedelta(hours=h)
            env = self.environment(at)
            risk = 90 if env.sandstorm else round(min(60, max(0, (env.wind_kmh - 15) * 2.5)))
            out.append(ForecastHour(time=at, air_temp_c=env.air_temp_c, wind_kmh=env.wind_kmh, storm_risk_pct=risk))
        return out
