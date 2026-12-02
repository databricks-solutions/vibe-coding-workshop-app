"""Step 21 (redeploy_test) warns over MCP when the step-20 plan was truncated.

The web app stores the Iterate & Enhance "cut off at the token limit" flag as
``session_parameters.truncated_step_20``. The MCP step payload for redeploy_test
(from vibe_get_step / vibe_next_step and as vibe_complete_step's ``next``)
carries ``warnings`` with the same text as the web notice; without the flag, and
on every other step, ``warnings`` stays None, as the payload's other optional
fields do.

Tampers (each turns a test here red):
- drop the population in _step_payload -> test_flagged_session_warns_on_redeploy_test
- warn on every step -> test_other_steps_never_warn
- treat a truthy non-True value as set -> test_absent_or_false_flag_does_not_warn
"""

import copy
import pathlib
import sys

import pytest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.backend import mcp_server
from src.backend.api import routes
from src.backend.workshop import manifest

TRACK = "app-only"
SESSION_ID = "step21-warning-session"


def _steps():
    return manifest.load_manifest().track_steps(TRACK)


def _step(tag):
    return next(s for s in _steps() if s.sectionTag == tag)


def _state(params):
    return mcp_server.engine.SessionState(session_parameters=dict(params))


@pytest.fixture(autouse=True)
def _no_live_prompt(monkeypatch):
    # Render step payloads without a live assembler / FMAPI data call.
    monkeypatch.setattr(
        mcp_server.assembler,
        "get_section_input_content",
        lambda **kwargs: {"input": "PROMPT", "user_trigger_prompt": "GO"},
    )


def test_flagged_session_warns_on_redeploy_test():
    payload = mcp_server._step_payload(TRACK, _state({"truncated_step_20": True}), _step("redeploy_test"), session_id="s")
    assert payload.warnings == [mcp_server.TRUNCATED_PLAN_WARNING]
    assert payload.model_dump(mode="json")["warnings"] == [mcp_server.TRUNCATED_PLAN_WARNING]


@pytest.mark.parametrize("params", [{}, {"truncated_step_20": False}, {"truncated_step_20": "true"}])
def test_absent_or_false_flag_does_not_warn(params):
    payload = mcp_server._step_payload(TRACK, _state(params), _step("redeploy_test"), session_id="s")
    assert payload.warnings is None
    assert payload.model_dump(mode="json")["warnings"] is None


def test_other_steps_never_warn():
    state = _state({"truncated_step_20": True})
    for step in _steps():
        if step.sectionTag == "redeploy_test":
            continue
        assert mcp_server._step_payload(TRACK, state, step, session_id="s").warnings is None, step.sectionTag


def test_warning_matches_the_web_notice_and_flag_key():
    assert routes.TRUNCATION_FLAG_STEPS[20] == mcp_server.TRUNCATED_PLAN_FLAG
    web = (REPO_ROOT / "src" / "utils" / "truncationFlag.ts").read_text(encoding="utf-8")
    assert f"'{mcp_server.TRUNCATED_PLAN_WARNING}'" in web
    assert f"20: '{mcp_server.TRUNCATED_PLAN_FLAG}'" in web


@pytest.fixture
def session_store(monkeypatch):
    through = [s.sectionTag for s in _steps()]
    through = through[: through.index("iterate_enhance")]
    store = {
        SESSION_ID: {
            "session_id": SESSION_ID,
            "created_by": None,
            "workshop_level": TRACK,
            "completed_gates": ["use_case_selection", *through],
            "captured_outputs": {"use_case_brief": "demo brief"},
            "session_parameters": {"use_case": "demo", "use_case_label": "Demo", "truncated_step_20": True},
        }
    }

    def load_session(session_id):
        record = store.get(session_id)
        return copy.deepcopy(record) if record is not None else None

    def save_session(session_id, **fields):
        record = store.setdefault(session_id, {"session_id": session_id})
        record.update(copy.deepcopy({k: v for k, v in fields.items() if v is not None}))
        return True

    monkeypatch.setattr(mcp_server, "load_session", load_session)
    monkeypatch.setattr(mcp_server, "save_session", save_session)
    monkeypatch.setattr(mcp_server, "is_lakebase_configured", lambda: True)
    return store


def test_complete_next_and_get_step_carry_the_warning(session_store):
    result = mcp_server.vibe_complete_step(SESSION_ID, "iterate_enhance", "a plan")
    assert not isinstance(result, dict), result
    assert result.next.sectionTag == "redeploy_test"
    assert result.next.warnings == [mcp_server.TRUNCATED_PLAN_WARNING]

    got = mcp_server.vibe_get_step(SESSION_ID, "redeploy_test")
    assert not isinstance(got, dict), got
    assert got.warnings == [mcp_server.TRUNCATED_PLAN_WARNING]
    # The flag is the web app's: MCP progress writes keep it.
    assert session_store[SESSION_ID]["session_parameters"]["truncated_step_20"] is True
