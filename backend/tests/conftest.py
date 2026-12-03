from __future__ import annotations

import io
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.logs import Logger, LogStore
from app.main import create_app

# Fixed instant: 3 Dec 2026, 14:00 in Namibia (UTC+2) — the hottest part of the day.
NOON = datetime(2026, 12, 3, 12, 0, tzinfo=UTC)


class FakeClock:
    def __init__(self, now: datetime = NOON) -> None:
        self.now = now

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def logger() -> Logger:
    return Logger(LogStore(), stream=io.StringIO())


@pytest.fixture
def web_dir(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>SPA</title>")
    (tmp_path / "assets" / "app.js").write_text("console.log(1)")
    return tmp_path


@pytest.fixture
def app(logger, clock, web_dir):
    return create_app(logger=logger, clock=clock, web_dir=web_dir)


@pytest.fixture
def client(app) -> TestClient:
    return TestClient(app)
