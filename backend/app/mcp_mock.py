"""Deterministic in-memory NAMIB data returned by the mission MCP tools."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

_FIXTURE: dict[str, Any] = {
    "mission": {
        "simulation": True,
        "mission_id": "namib-demo",
        "explorer": {"location": "Near Sesriem, Namib-Naukluft"},
        "last_observation_at": "2026-12-03T14:26:14+02:00",
        "robots": [{"id": "CH2019", "battery_percent": 74}],
    },
    "incidents": [
        {
            "id": "inc-001",
            "robot_id": "CH2019",
            "summary": "Possible snake sighting",
            "status": "unconfirmed",
        }
    ],
    "receipts": {
        "inc-001": [
            {
                "id": "rx-001",
                "robot_id": "CH2019",
                "source_observation_id": "obs-001",
                "observed_at": "2026-12-03T14:26:14+02:00",
                "received_at": "2026-12-03T14:26:16+02:00",
            },
            {
                "id": "rx-002",
                "robot_id": "CH2019",
                "source_observation_id": "obs-001",
                "observed_at": "2026-12-03T14:26:14+02:00",
                "received_at": "2026-12-03T14:26:21+02:00",
            },
        ]
    },
}


def mock_mission_status() -> dict[str, Any]:
    return deepcopy(_FIXTURE["mission"])


def mock_incidents() -> dict[str, Any]:
    return {"simulation": True, "incidents": deepcopy(_FIXTURE["incidents"])}


def mock_incident_evidence(incident_id: str) -> dict[str, Any]:
    incident = next((item for item in _FIXTURE["incidents"] if item["id"] == incident_id), None)
    if incident is None:
        raise ValueError(f"unknown incident_id {incident_id!r}")

    receipts = deepcopy(_FIXTURE["receipts"][incident_id])
    return {
        "simulation": True,
        "incident_id": incident["id"],
        "status": incident["status"],
        "receipts": receipts,
        "received_count": len(receipts),
        "distinct_count": distinct_observation_count(receipts),
    }


def distinct_observation_count(receipts: list[dict[str, Any]]) -> int:
    return len({(receipt["robot_id"], receipt["source_observation_id"]) for receipt in receipts})
