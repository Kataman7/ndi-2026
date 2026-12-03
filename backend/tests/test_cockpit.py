from __future__ import annotations


def test_cockpit_snapshot(client):
    body = client.get("/api/cockpit").json()
    assert body["time"].startswith("2026-12-03T12:00")
    assert set(body) == {"time", "environment", "position", "vitals", "robots"}
    assert body["environment"]["air_temp_c"] > 40
    assert [r["id"] for r in body["robots"]] == ["QrX16", "CH2019"]


def test_cockpit_follows_the_clock(client, clock):
    first = client.get("/api/cockpit").json()
    clock.now = clock.now.replace(hour=0)
    night = client.get("/api/cockpit").json()
    assert night["environment"]["air_temp_c"] < first["environment"]["air_temp_c"]


def test_forecast_default_and_bounds(client):
    assert len(client.get("/api/cockpit/forecast").json()) == 24
    assert len(client.get("/api/cockpit/forecast?hours=3").json()) == 3
    assert client.get("/api/cockpit/forecast?hours=0").status_code == 422
    assert client.get("/api/cockpit/forecast?hours=100").status_code == 422
