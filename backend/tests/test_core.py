from __future__ import annotations

import io
import json

from fastapi.testclient import TestClient

from app.logs import Logger, LogStore
from app.main import create_app


def test_health(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_request_id_is_generated_and_echoed(client):
    generated = client.get("/api/health").headers["x-request-id"]
    assert len(generated) == 12
    assert client.get("/api/health", headers={"X-Request-ID": "abc"}).headers["x-request-id"] == "abc"


def test_access_log_is_correlated(client, logger):
    client.get("/api/health", headers={"X-Request-ID": "rid-1"})
    [entry] = logger.store.search(request_id="rid-1")
    assert entry.component == "http"
    assert entry.attrs["status"] == 200


def test_logs_are_json_lines_on_the_stream():
    stream = io.StringIO()
    Logger(LogStore(), stream=stream).warn("chaud", component="sensors", temp=47)
    line = json.loads(stream.getvalue())
    assert line["level"] == "WARN"
    assert line["attrs"] == {"temp": 47}


def test_unknown_api_route_is_json_404(client):
    res = client.get("/api/nope")
    assert res.status_code == 404
    assert res.json() == {"error": "not found"}


def test_spa_index_assets_and_fallback(client):
    assert "SPA" in client.get("/").text
    assert "SPA" in client.get("/admin/logs").text  # deep link -> index.html
    asset = client.get("/assets/app.js")
    assert asset.text == "console.log(1)"
    assert "immutable" in asset.headers["cache-control"]


def test_spa_does_not_escape_web_dir(client):
    res = client.get("/..%2F..%2Fetc%2Fpasswd")
    assert "SPA" in res.text


def test_placeholder_when_front_not_built(tmp_path, logger):
    client = TestClient(create_app(logger=logger, web_dir=tmp_path / "missing"))
    assert "Frontend not built" in client.get("/").text
