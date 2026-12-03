from __future__ import annotations

import pytest

CURL = {"User-Agent": "curl/8.5.0"}


def assert_fits(body: str) -> None:
    assert body.endswith("\n")
    too_wide = [line for line in body.splitlines() if len(line) > 80]
    assert not too_wide, too_wide


def test_curl_home_is_an_80_column_cockpit(client):
    res = client.get("/", headers=CURL)
    assert res.headers["content-type"].startswith("text/plain")
    assert "SEUL DANS LE NAMIB" in res.text
    assert "COCKPIT" in res.text and "PRÉVISIONS" in res.text and "QrX16" in res.text
    assert_fits(res.text)


@pytest.mark.parametrize(
    "path", ["/api/cockpit", "/api/cockpit/forecast?hours=12", "/api/alerts", "/api/hq/summary", "/api/health"]
)
def test_curl_api_routes_answer_text(client, path):
    res = client.get(path, headers=CURL)
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/plain")
    assert res.headers["vary"] == "User-Agent, Accept"
    assert_fits(res.text)


def test_alerts_text_lists_active_alerts(client):
    assert "Rien à signaler." in client.get("/api/alerts", headers=CURL).text
    client.post("/api/alerts", json={"message": "Serpent " * 20, "severity": "critical", "kind": "snake"})
    body = client.get("/api/alerts", headers=CURL).text
    assert "[CRITICAL" in body
    assert_fits(body)


def test_detection_rules(client):
    assert client.get("/api/cockpit", headers={**CURL, "Accept": "application/json"}).json()["robots"]
    assert client.get("/api/cockpit?format=text").text.startswith("COCKPIT")
    assert client.get("/api/cockpit", headers={"Accept": "text/plain"}).text.startswith("COCKPIT")
    assert client.get("/api/cockpit", headers={"Accept": "text/plain, text/html"}).json()
    assert client.get("/", headers={"User-Agent": "Mozilla/5.0 (X11) Wget/1.21"}).text.startswith("+")


def test_unknown_page_in_terminal_is_text_404(client):
    res = client.get("/nope", headers=CURL)
    assert res.status_code == 404
    assert res.text == "404 - introuvable\n"


def test_sandstorm_is_flagged(client, app):
    from dataclasses import replace

    sim = app.state.sim
    original = sim.environment
    sim.environment = lambda when: replace(original(when), sandstorm=True)
    assert "TEMPÊTE" in client.get("/api/cockpit", headers=CURL).text
