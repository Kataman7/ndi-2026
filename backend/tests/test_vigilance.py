from __future__ import annotations

from datetime import timedelta

import pytest

from app.vigilance import classify


def submit(client, *ms, activity=None):
    body = {"reaction_ms": list(ms)}
    if activity is not None:
        body["activity"] = activity
    return client.post("/api/vigilance/tests", json=body)


@pytest.mark.parametrize(
    ("median", "activity", "status"),
    [(340, None, "ok"), (430, None, "ok"), (500, None, "degraded"), (600, None, "critical"), (300, 0, "critical")],
)
def test_classify(median, activity, status):
    assert classify(median, 350, activity)[1] == status


def test_score_bounds():
    assert classify(200, 350)[0] == 100
    assert classify(2000, 350)[0] == 0


def test_no_test_yet_is_overdue(client):
    state = client.get("/api/vigilance").json()
    assert state["latest"] is None and state["overdue"] is True
    assert state["baseline_ms"] == 350


def test_baseline_comes_from_the_first_three_tests(client):
    for ms in (300, 320, 310):
        assert submit(client, ms, ms + 10, ms - 10).status_code == 201
    state = client.get("/api/vigilance").json()
    assert state["baseline_ms"] == 310
    assert state["overdue"] is False
    assert [r["id"] for r in state["history"]] == [3, 2, 1]


def test_slow_reactions_raise_a_critical_alert(client):
    for _ in range(3):
        submit(client, 300)
    result = submit(client, 600, 650, 700).json()
    assert result["status"] == "critical"
    [alert] = client.get("/api/alerts?active_only=true").json()
    assert alert["kind"] == "vigilance" and alert["severity"] == "critical"


def test_overdue_after_four_hours(client, clock):
    submit(client, 300)
    clock.now += timedelta(hours=5)
    assert client.get("/api/vigilance").json()["overdue"] is True


def test_invalid_tests_are_rejected(client):
    assert submit(client).status_code == 422
    assert submit(client, 20).status_code == 422
    assert submit(client, 300, activity=2).status_code == 422
