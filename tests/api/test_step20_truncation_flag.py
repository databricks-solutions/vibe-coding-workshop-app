"""The step-20 (Iterate & Enhance) "cut off at the token limit" flag persists with
the session, so the warning survives a reload and step 21 can warn.

POST /session/update-step takes an optional ``truncated``; for step 20 it is
stored as ``session_parameters.truncated_step_20`` (never in step_prompts, whose
keys must stay step numbers). An emptied step-20 prompt clears it; other steps
and requests without the field leave it alone.

Offline: the real endpoint, ``lakebase.update_step_prompt`` and ``execute_insert``
run against the in-memory ``_fake_sessions_db`` row.

Tampers (each turns a test here red):
- drop the flag patch -> test_truncated_save_sets_the_flag_and_load_returns_it
- only write True (skip False) -> test_non_truncated_save_clears_the_flag
- drop the empty-prompt clear -> test_emptied_step_20_prompt_clears_the_flag
- write the flag for every step -> test_other_steps_ignore_truncated
"""

import pathlib

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

from src.backend.api import routes

from _fake_sessions_db import FakeSessionsDB, install

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
SID = "web-session"
FLAG = "truncated_step_20"


@pytest.fixture
def client(monkeypatch):
    db = FakeSessionsDB()
    db.row = {
        "session_id": SID,
        "session_name": "Saved",
        "workshop_level": "app-database",
        "completed_gates": ["use_case_selection"],
        "step_prompts": {},
        "session_parameters": {"coding_assistant": "cursor"},
    }
    install(monkeypatch, db)
    monkeypatch.setattr(routes, "get_schema", lambda: "test_schema")
    app = FastAPI()
    app.include_router(routes.router, prefix="/api")
    test_client = TestClient(app)
    test_client.db = db  # type: ignore[attr-defined]
    return test_client


def _save(client, step, text, **extra):
    response = client.post(
        "/api/session/update-step",
        json={"session_id": SID, "step_number": step, "prompt_text": text, **extra},
    )
    assert response.status_code == 200, response.text
    return response.json()


def _params(client):
    return client.db.row["session_parameters"]


def test_truncated_save_sets_the_flag_and_load_returns_it(client):
    assert _save(client, 20, "a cut-off plan", truncated=True)["success"] is True
    assert client.db.row["step_prompts"]["20"] == "a cut-off plan"
    assert _params(client)[FLAG] is True
    assert _params(client)["coding_assistant"] == "cursor"  # merged, not replaced
    loaded = client.get(f"/api/session/{SID}").json()
    assert loaded["session_parameters"][FLAG] is True
    assert "20" in {str(k) for k in loaded["step_prompts"]}
    assert all(str(k).isdigit() for k in loaded["step_prompts"])


def test_non_truncated_save_clears_the_flag(client):
    _save(client, 20, "a cut-off plan", truncated=True)
    _save(client, 20, "the full plan", truncated=False)
    assert _params(client)[FLAG] is False


def test_emptied_step_20_prompt_clears_the_flag(client):
    _save(client, 20, "a cut-off plan", truncated=True)
    _save(client, 20, "")  # clearLaterPrompts sends no `truncated`
    assert _params(client)[FLAG] is False


def test_other_steps_ignore_truncated(client):
    _save(client, 5, "step five", truncated=True)
    assert client.db.param_patches == []
    assert FLAG not in _params(client)


def test_save_without_truncated_leaves_the_flag(client):
    _save(client, 20, "a cut-off plan", truncated=True)
    patches = len(client.db.param_patches)
    _save(client, 20, "a cut-off plan, saved again")  # e.g. the periodic streaming save
    assert len(client.db.param_patches) == patches
    assert _params(client)[FLAG] is True


def test_flag_write_failure_is_not_success(client, monkeypatch):
    monkeypatch.setattr(routes, "execute_insert", lambda *a, **k: False)
    body = _save(client, 20, "a cut-off plan", truncated=True)
    assert body["success"] is False
    assert "truncation flag" in body["message"]


def test_no_seed_template_uses_the_flag_as_a_placeholder():
    # Every session_parameters key is overlaid into the assembler's workshop
    # params; the flag must never be substituted into a prompt.
    token = "{" + FLAG + "}"
    roots = [REPO_ROOT / "db", REPO_ROOT / "src" / "backend"]
    offenders = [
        str(path.relative_to(REPO_ROOT))
        for root in roots
        for path in root.rglob("*")
        if path.is_file()
        and path.suffix in {".sql", ".template", ".yaml", ".yml", ".md", ".py", ".json"}
        and token in path.read_text(encoding="utf-8", errors="ignore")
    ]
    assert offenders == []
