from __future__ import annotations


def test_attention_until_the_first_vigilance_test(client):
    body = client.get("/api/hq/summary").json()
    assert body["status"] == "attention"
    assert body["vigilance"] == "unknown" and body["vigilance_overdue"] is True
    assert body["tasks_due"] == 6
    assert body["position"]["distance_to_camp_km"] > 0


def test_nominal_when_everything_is_fine(client):
    client.post("/api/vigilance/tests", json={"reaction_ms": [300]})
    assert client.get("/api/hq/summary").json()["status"] == "nominal"


def test_danger_on_critical_alert(client):
    client.post("/api/vigilance/tests", json={"reaction_ms": [300]})
    client.post("/api/alerts", json={"message": "Serpent", "kind": "snake", "severity": "critical"})
    body = client.get("/api/hq/summary").json()
    assert body["status"] == "danger"
    assert body["active_alerts"] == 1 and body["critical_alerts"] == 1


def test_degraded_vigilance_needs_attention(client):
    client.post("/api/vigilance/tests", json={"reaction_ms": [500]})
    assert client.get("/api/hq/summary").json()["status"] == "attention"


def test_critical_vigilance_is_danger(client):
    client.post("/api/vigilance/tests", json={"reaction_ms": [300], "activity": 0})
    assert client.get("/api/hq/summary").json()["status"] == "danger"


def test_text_summary_for_curl(client):
    client.post("/api/vigilance/tests", json={"reaction_ms": [300]})
    body = client.get("/api/hq/summary", headers={"User-Agent": "curl/8"}).text
    assert "QG STAR COMMAND" in body and "NOMINAL" in body
    assert "en retard" not in body


def test_text_summary_flags_an_overdue_test(client):
    assert "(test en retard)" in client.get("/api/hq/summary?format=text").text
