"""``/session/default`` says when the session was not persisted, and
``/session/status/lakebase`` says whether Lakebase actually answers.

Before: with Lakebase off the default-session route answered success=True with no
hint that nothing was saved, and the status route's ``configured`` only checked
env vars. The UI had no way to warn that progress would be lost.
"""

from contextlib import contextmanager

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from src.backend.api import routes
from src.backend.services import lakebase

from _fake_sessions_db import FakeSessionsDB, install


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(routes.router, prefix="/api")
    return TestClient(app)


def _unconfigured(monkeypatch):
    monkeypatch.setattr(routes, "is_lakebase_configured", lambda: False)
    monkeypatch.setattr(lakebase, "is_lakebase_configured", lambda: False)


def _configured(monkeypatch):
    monkeypatch.setattr(routes, "is_lakebase_configured", lambda: True)


def test_default_session_unconfigured_is_not_persisted(client, monkeypatch):
    _unconfigured(monkeypatch)
    body = client.get("/api/session/default").json()
    assert body["success"] is True
    assert body["persisted"] is False


def test_default_session_configured_is_persisted(client, monkeypatch):
    db = FakeSessionsDB()
    install(monkeypatch, db)
    monkeypatch.setattr(routes, "is_lakebase_configured", lambda: True)
    monkeypatch.setattr(routes, "get_user_default_session", lambda created_by: None)
    monkeypatch.setattr(routes, "execute_insert", lambda *a, **k: True)
    monkeypatch.setattr(routes, "execute_query", lambda *a, **k: [])
    monkeypatch.setattr(routes, "get_schema", lambda: "test_schema")
    body = client.get("/api/session/default").json()
    assert body["success"] is True
    assert body["persisted"] is True
    assert len(db.upserts) == 1


def test_default_session_existing_row_is_persisted(client, monkeypatch):
    monkeypatch.setattr(
        routes, "get_user_default_session",
        lambda created_by: {"session_id": "abc", "completed_gates": []},
    )
    monkeypatch.setattr(routes, "delete_user_unsaved_sessions", lambda *a, **k: 0)
    body = client.get("/api/session/default").json()
    assert body["session_id"] == "abc"
    assert body["persisted"] is True


def test_status_unconfigured_reachable_is_null(client, monkeypatch):
    _unconfigured(monkeypatch)
    body = client.get("/api/session/status/lakebase").json()
    assert body["configured"] is False
    assert body["reachable"] is None


@contextmanager
def _failing_connection():
    raise RuntimeError("connection refused")
    yield  # pragma: no cover


class _Cursor:
    def execute(self, sql, params=None):
        assert sql == "SELECT 1"

    def close(self):
        pass


class _Conn:
    def cursor(self):
        return _Cursor()


@contextmanager
def _ok_connection():
    yield _Conn()


def test_status_configured_probe_failure_is_unreachable(client, monkeypatch):
    _configured(monkeypatch)
    monkeypatch.setattr(lakebase, "get_connection", _failing_connection)
    body = client.get("/api/session/status/lakebase").json()
    assert body["configured"] is True
    assert body["reachable"] is False


def test_status_configured_probe_ok_is_reachable(client, monkeypatch):
    _configured(monkeypatch)
    monkeypatch.setattr(lakebase, "get_connection", _ok_connection)
    body = client.get("/api/session/status/lakebase").json()
    assert body["reachable"] is True


def test_status_probe_timeout_is_unreachable(client, monkeypatch):
    import time

    _configured(monkeypatch)
    monkeypatch.setattr(routes, "_LAKEBASE_PROBE_TIMEOUT_SECONDS", 0.05)

    @contextmanager
    def _slow():
        time.sleep(0.3)
        yield _Conn()

    monkeypatch.setattr(lakebase, "get_connection", _slow)
    assert client.get("/api/session/status/lakebase").json()["reachable"] is False
