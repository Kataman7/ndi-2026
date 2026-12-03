from __future__ import annotations

from datetime import timedelta

from app.checklist import DEFAULT_EQUIPMENT, SortieIn, Task, check_sortie, is_due, required_battery

EQUIPMENT = {e.id: e for e in DEFAULT_EQUIPMENT}
DAY_PACK = ["radio", "gps", "balise", "trousse"]


def test_tasks_start_due_and_can_be_ticked(client, logger):
    tasks = client.get("/api/tasks").json()
    assert all(t["due"] for t in tasks)
    done = client.post("/api/tasks/done", json={"task_id": "eau"}).json()
    assert done["due"] is False and done["last_done_at"]
    assert {t["id"]: t["due"] for t in client.get("/api/tasks").json()}["eau"] is False
    assert logger.store.search(component="checklist")[0].attrs["task"] == "eau"


def test_unknown_task(client):
    assert client.post("/api/tasks/done", json={"task_id": "nope"}).status_code == 404
    assert client.post("/api/tasks/done", json={"task_id": ""}).status_code == 422


def test_due_rules(clock):
    now = clock.now
    daily = Task(id="d", title="d", category="camp", frequency="daily", last_done_at=now)
    assert not is_due(daily, now)
    assert is_due(daily, now + timedelta(days=1))
    weekly = Task(id="w", title="w", category="camp", frequency="weekly", last_done_at=now)
    assert not is_due(weekly, now + timedelta(days=6))
    assert is_due(weekly, now + timedelta(days=7))
    once = Task(id="o", title="o", category="camp", frequency="once", last_done_at=now)
    assert not is_due(once, now + timedelta(days=30))


def test_short_walk_with_the_basics_is_ready():
    result = check_sortie(SortieIn(duration_h=3, packed=DAY_PACK, water_l=3), EQUIPMENT)
    assert result.ready, result.warnings
    assert result.water_needed_l == 2.2
    assert result.total_weight_kg == 5.8


def test_missing_items_flat_batteries_and_water():
    result = check_sortie(SortieIn(duration_h=16, packed=["radio", "gps", "frontale"], water_l=2), EQUIPMENT)
    assert not result.ready
    assert result.missing == ["Balise de détresse", "Trousse de secours"]
    assert {b.id for b in result.low_battery} == {"gps", "frontale"}  # need 84 %
    assert any("Eau insuffisante" in w for w in result.warnings)


def test_long_raid_needs_solar_rations_and_the_robot():
    pack = [*DAY_PACK, "frontale", "solaire", "rations"]
    on_foot = check_sortie(SortieIn(duration_h=48, packed=pack, water_l=36), EQUIPMENT)
    assert any("au-delà de 25.0 kg" in w for w in on_foot.warnings)
    with_robot = check_sortie(SortieIn(duration_h=48, mode="robot", packed=pack, water_l=36), EQUIPMENT)
    assert not any("kg" in w for w in with_robot.warnings)
    assert check_sortie(SortieIn(duration_h=48, packed=DAY_PACK), EQUIPMENT).missing[-2:] == [
        "Panneau solaire pliable",
        "Rations (1 jour)",
    ]


def test_unknown_equipment_is_reported():
    result = check_sortie(SortieIn(duration_h=1, packed=[*DAY_PACK, "jetpack"], water_l=1), EQUIPMENT)
    assert result.warnings == ["Équipement inconnu : jetpack"]


def test_required_battery_is_capped():
    assert required_battery(1) == 24
    assert required_battery(96) == 100


def test_sortie_endpoint_and_charging(client, logger):
    body = {"duration_h": 12, "packed": [*DAY_PACK, "frontale"], "water_l": 10}
    first = client.post("/api/sortie/check", json=body).json()
    assert not first["ready"]
    assert logger.store.search(component="checklist", level="WARN")

    for item in ("gps", "frontale"):
        assert client.patch(f"/api/equipment/{item}", json={"battery_pct": 100}).status_code == 200
    assert client.post("/api/sortie/check", json=body).json()["ready"] is True


def test_equipment_endpoints_validate(client):
    assert len(client.get("/api/equipment").json()) == len(DEFAULT_EQUIPMENT)
    assert client.patch("/api/equipment/nope", json={"battery_pct": 50}).status_code == 404
    assert client.patch("/api/equipment/trousse", json={"battery_pct": 50}).status_code == 422
    assert client.patch("/api/equipment/gps", json={"battery_pct": 150}).status_code == 422
    assert client.post("/api/sortie/check", json={"duration_h": 0}).status_code == 422
