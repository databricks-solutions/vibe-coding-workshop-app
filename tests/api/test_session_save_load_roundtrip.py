"""A saved session reads back through the real save_session / load_session.

The fake DB stands in for the Lakebase ``sessions`` row; POST /session/save and
GET /session/{id} both run the real lakebase code against it.
"""

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from src.backend.api import routes

from _fake_sessions_db import FakeSessionsDB, install


@pytest.fixture
def db(monkeypatch):
    fake = FakeSessionsDB()
    install(monkeypatch, fake)
    monkeypatch.setattr(routes, "is_lakebase_configured", lambda: True)
    monkeypatch.setattr(routes, "execute_insert", lambda *a, **k: True)
    monkeypatch.setattr(routes, "execute_query", lambda *a, **k: [])
    monkeypatch.setattr(routes, "get_schema", lambda: "test_schema")
    return fake


@pytest.fixture
def client(db):
    app = FastAPI()
    app.include_router(routes.router, prefix="/api")
    return TestClient(app)


def test_saved_session_loads_back_saved(client, db):
    saved = client.post(
        "/api/session/save",
        json={"session_id": "rt-1", "session_name": "Round trip", "session_description": "d", "step_prompts": {}},
    )
    assert saved.status_code == 200
    assert saved.json()["success"] is True
    assert len(db.upserts) == 1

    loaded = client.get("/api/session/rt-1")
    assert loaded.status_code == 200
    body = loaded.json()
    assert body["success"] is True
    assert body["prerequisites_completed"] is False
    assert body["session_name"] == "Round trip"
    assert body["is_saved"] is True
