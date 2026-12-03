from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from app.simulator import CAMP, HELIPAD, Simulator, distance_km

# Local Namibia time = UTC+2
AFTERNOON = datetime(2026, 12, 3, 12, 0, tzinfo=UTC)  # 14:00 local
NIGHT = datetime(2026, 12, 3, 0, 0, tzinfo=UTC)  # 02:00 local
EVENING = datetime(2026, 12, 3, 18, 0, tzinfo=UTC)  # 20:00 local


@pytest.fixture
def sim() -> Simulator:
    return Simulator(seed=7)


def test_same_instant_same_reading(sim):
    assert sim.snapshot(AFTERNOON) == Simulator(seed=7).snapshot(AFTERNOON)


def test_desert_temperatures(sim):
    day, night = sim.environment(AFTERNOON), sim.environment(NIGHT)
    assert 45 <= day.air_temp_c <= 48
    assert 60 <= day.ground_temp_c <= 72
    assert 13 <= night.air_temp_c <= 17
    assert night.ground_temp_c == night.air_temp_c  # no sun
    assert day.humidity_pct < night.humidity_pct
    assert day.uv_index > 10 and night.uv_index == 0


def test_explorer_walks_out_by_day_and_sleeps_in_camp(sim):
    day, night = sim.snapshot(AFTERNOON), sim.snapshot(NIGHT)
    assert 3 < day.position.distance_to_camp_km <= 6.1
    assert day.vitals.activity == "marche"
    assert night.position.distance_to_camp_km == 0
    assert night.vitals.activity == "repos"
    assert day.vitals.heart_rate_bpm > night.vitals.heart_rate_bpm + 30
    assert day.vitals.body_temp_c > 37.5
    assert day.vitals.hydration_pct < night.vitals.hydration_pct


def test_heading_turns_back_in_the_afternoon(sim):
    morning = AFTERNOON - timedelta(hours=4)  # 10:00 local
    assert sim.position(morning).heading_deg == 60
    assert sim.position(AFTERNOON).heading_deg == 240


def test_robots(sim):
    mule, guard = sim.robots(AFTERNOON)
    assert mule.id == "QrX16" and mule.detail == "suit l'explorateur"
    assert guard.id == "CH2019"
    assert sim.robots(NIGHT)[0].battery_pct == 100
    evening_mule = sim.robots(EVENING)[0]
    assert evening_mule.detail == "garé au camp"
    assert evening_mule.battery_pct > sim.robots(EVENING.replace(hour=16))[0].battery_pct  # recharging


def test_explorer_recovers_at_night(sim):
    six_pm = EVENING.replace(hour=16)
    late = EVENING.replace(hour=21)  # 23:00 local
    assert sim.snapshot(late).vitals.hydration_pct > sim.snapshot(six_pm).vitals.hydration_pct


def test_mule_battery_runs_low_late_in_the_day(sim):
    late = datetime(2026, 12, 3, 15, 30, tzinfo=UTC)  # 17:30 local
    mule = sim.robots(late)[0]
    assert mule.battery_pct < 25
    assert mule.status == "batterie faible"


def test_random_events_happen_over_a_week():
    sim = Simulator()
    steps = [NIGHT + timedelta(minutes=15 * i) for i in range(4 * 24 * 7)]
    assert any(sim.environment(t).sandstorm for t in steps)
    assert any(sim.robots(t)[1].status == "alerte" for t in steps)
    storm = next(t for t in steps if sim.environment(t).sandstorm)
    assert sim.environment(storm).wind_kmh >= 68


def test_forecast(sim):
    hours = sim.forecast(AFTERNOON, hours=6)
    assert len(hours) == 6
    assert hours[0].time == AFTERNOON + timedelta(hours=1)
    assert all(0 <= h.storm_risk_pct <= 90 for h in hours)
    assert hours[-1].air_temp_c < hours[0].air_temp_c  # cooling towards the evening


def test_distance():
    assert distance_km(CAMP, CAMP) == 0
    assert 3 < distance_km(CAMP, HELIPAD) < 3.5


def test_forecast_clamps_the_number_of_hours(sim):
    assert len(sim.forecast(AFTERNOON, hours=10_000)) == 72
    assert len(sim.forecast(AFTERNOON, hours=-5)) == 1
