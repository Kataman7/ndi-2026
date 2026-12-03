from __future__ import annotations

import pytest

from app import mcp_mock


def test_mock_mission_status_is_seeded_and_returns_copies():
    mission = mcp_mock.mock_mission_status()
    assert mission["simulation"] is True
    assert mission["mission_id"] == "namib-demo"
    assert mission["explorer"]["location"] == "Near Sesriem, Namib-Naukluft"
    assert mission["last_observation_at"] == "2026-12-03T14:26:14+02:00"
    assert mission["robots"] == [{"id": "CH2019", "battery_percent": 74}]

    mission["robots"][0]["battery_percent"] = 0
    assert mcp_mock.mock_mission_status()["robots"][0]["battery_percent"] == 74


def test_mock_incidents_and_evidence_share_the_fixture():
    incidents = mcp_mock.mock_incidents()
    assert incidents["simulation"] is True
    assert incidents["incidents"] == [
        {
            "id": "inc-001",
            "robot_id": "CH2019",
            "summary": "Possible snake sighting",
            "status": "unconfirmed",
        }
    ]

    evidence = mcp_mock.mock_incident_evidence("inc-001")
    assert evidence["simulation"] is True
    assert evidence["incident_id"] == incidents["incidents"][0]["id"]
    assert evidence["status"] == "unconfirmed"
    assert evidence["received_count"] == 2
    assert evidence["distinct_count"] == 1
    assert [receipt["id"] for receipt in evidence["receipts"]] == ["rx-001", "rx-002"]
    assert {receipt["robot_id"] for receipt in evidence["receipts"]} == {"CH2019"}
    assert {receipt["source_observation_id"] for receipt in evidence["receipts"]} == {"obs-001"}
    assert {receipt["observed_at"] for receipt in evidence["receipts"]} == {"2026-12-03T14:26:14+02:00"}
    assert len({receipt["received_at"] for receipt in evidence["receipts"]}) == 2


def test_distinct_observations_use_the_robot_and_observation_pair():
    receipts = [
        {"robot_id": "CH2019", "source_observation_id": "obs-1"},
        {"robot_id": "CH2019", "source_observation_id": "obs-1"},
        {"robot_id": "CH2019", "source_observation_id": "obs-2"},
        {"robot_id": "QrX16", "source_observation_id": "obs-1"},
    ]
    assert mcp_mock.distinct_observation_count(receipts) == 3


@pytest.mark.parametrize("incident_id", ["inc-999", ""])
def test_mock_evidence_rejects_unknown_incidents(incident_id):
    with pytest.raises(ValueError, match="unknown incident_id"):
        mcp_mock.mock_incident_evidence(incident_id)
