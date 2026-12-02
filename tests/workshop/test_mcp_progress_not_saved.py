"""The MCP progress writers fail closed when the Lakebase write fails (#172, D-49).

vibe_complete_step, vibe_submit_answer and vibe_set_parameters used to ignore the
bool from ``save_session_applying_mcp_delta`` (False on any DB error) and report
success, so an agent told the learner their progress was recorded when it was lost.

For each tool:
(a) Lakebase configured + the write returns False -> isError result with code
    SESSION_NOT_SAVED (result dict, structuredContent and content text).
(b) configured + the write returns True -> the normal result model.
(c) NOT configured + the write returns False -> the normal result model (local /
    offline dev has nowhere to save, and used to work that way).
Plus: vibe_set_parameters stops at the first failed write.

TAMPER (verified): X1 drop the check in a tool -> its (a) fails; X2 return the
error without the is_lakebase_configured() guard -> every (c) fails; X3 return the
error even on True -> every (b) fails.
"""

import copy
import pathlib
import sys

import pytest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src.backend import mcp_server  # noqa: E402
from src.backend.workshop import manifest  # noqa: E402

SESSION_ID = "not-saved-session"
TRACK = "genie-accelerator"
CONFIGURED_SAVED = [(True, False), (True, True), (False, False)]


@pytest.fixture
def env(monkeypatch):
    store = {
        SESSION_ID: {
            "session_id": SESSION_ID,
            "created_by": None,
            "workshop_level": TRACK,
            "completed_gates": [],
            "captured_outputs": {},
            "session_parameters": {},
        }
    }
    writes: list = []
    state = {"saved": True}

    def delta_write(session_id, **kwargs):
        writes.append((session_id, kwargs))
        return state["saved"]

    monkeypatch.setattr(mcp_server, "load_session", lambda sid: copy.deepcopy(store.get(sid)))
    monkeypatch.setattr(mcp_server, "save_session_applying_mcp_delta", delta_write)
    monkeypatch.setattr(mcp_server, "append_session_interaction", lambda *a, **k: True, raising=False)

    def configure(configured: bool, saved: bool):
        monkeypatch.setattr(mcp_server, "is_lakebase_configured", lambda: configured)
        state["saved"] = saved

    return store, writes, configure


def _gates_before(tag):
    steps = manifest.load_manifest().track_steps(TRACK)
    target = next(s for s in steps if s.sectionTag == tag)
    return [s.sectionTag for s in steps if s.order < target.order]


def _benchmark_ready_gates():
    return _gates_before("gagent_benchmarks")


def _assert_not_saved(result, message_start):
    assert isinstance(result, dict) and result["isError"] is True, result
    assert result["error"]["code"] == "SESSION_NOT_SAVED"
    assert result["structuredContent"]["error"]["code"] == "SESSION_NOT_SAVED"
    assert result["error"]["message"].startswith(message_start)
    assert "Retry" in result["error"]["message"]
    assert any("SESSION_NOT_SAVED" in block.text for block in result["content"])


# --- vibe_complete_step --------------------------------------------------------


def _complete(store):
    store[SESSION_ID]["completed_gates"] = _gates_before("project_setup")
    return mcp_server.vibe_complete_step(SESSION_ID, "project_setup", "done")


@pytest.mark.parametrize("configured,saved", CONFIGURED_SAVED)
def test_complete_step(env, configured, saved):
    store, writes, configure = env
    configure(configured, saved)

    result = _complete(store)

    assert len(writes) == 1
    if configured and not saved:
        _assert_not_saved(result, "Step completion could not be saved")
    else:
        assert isinstance(result, mcp_server.CompleteStepResult), result
        assert result.completed_gates[-1] == "project_setup"


# --- vibe_submit_answer --------------------------------------------------------

_DECISION = "gagent_benchmarks.benchmark_confirmation"


@pytest.mark.parametrize("configured,saved", CONFIGURED_SAVED)
def test_submit_answer_decision(env, configured, saved):
    store, writes, configure = env
    store[SESSION_ID]["completed_gates"] = _benchmark_ready_gates()
    configure(configured, saved)

    result = mcp_server.vibe_submit_answer(SESSION_ID, _DECISION, "confirm")

    assert len(writes) == 1
    if configured and not saved:
        _assert_not_saved(result, "Your answer could not be saved")
    else:
        assert isinstance(result, mcp_server.SubmitAnswerResult), result
        assert result.recorded is True
        assert result.unblocks == "gagent_benchmarks"


@pytest.mark.parametrize("configured,saved", CONFIGURED_SAVED)
def test_submit_answer_post_comprehension_marker(env, configured, saved):
    store, writes, configure = env
    # A completed step's post check is answerable (D-6).
    store[SESSION_ID]["completed_gates"] = ["use_case_selection", *_gates_before("prd_generation"), "prd_generation"]
    store[SESSION_ID]["session_parameters"] = {"industry": "retail", "use_case": "curbside_eta"}
    configure(configured, saved)

    result = mcp_server.vibe_submit_answer(SESSION_ID, "prd_generation.check", "")

    assert len(writes) == 1
    if configured and not saved:
        _assert_not_saved(result, "Your answer could not be saved")
    else:
        assert isinstance(result, mcp_server.SubmitAnswerResult), result
        assert result.recorded is True


# --- vibe_set_parameters -------------------------------------------------------

_LOCK = {
    "industry": "retail",
    "use_case": "demand_forecasting",
    "use_case_label": "Demand Forecasting",
    "use_case_source": "curated",
}


@pytest.mark.parametrize("params", [{"catalog": "main"}, _LOCK], ids=["plain_merge", "use_case_lock"])
@pytest.mark.parametrize("configured,saved", CONFIGURED_SAVED)
def test_set_parameters(env, configured, saved, params):
    _, writes, configure = env
    configure(configured, saved)

    result = mcp_server.vibe_set_parameters(SESSION_ID, dict(params))

    assert len(writes) == 1
    if configured and not saved:
        _assert_not_saved(result, "The parameters could not be saved")
    else:
        assert isinstance(result, mcp_server.SetParametersResult), result
        assert result.resolved_params["catalog" if "catalog" in params else "use_case"] in {
            "main",
            "demand_forecasting",
        }


def test_set_parameters_draft_custom_stops_at_the_first_failed_write(env, monkeypatch):
    _, writes, configure = env
    configure(True, False)
    drafted: list = []
    monkeypatch.setattr(
        mcp_server,
        "_run_async_blocking",
        lambda fn: drafted.append(1) or "drafted description",
    )

    result = mcp_server.vibe_set_parameters(
        SESSION_ID,
        {
            "industry": "retail",
            "use_case_source": "custom",
            "use_case_label": "My Custom Case",
        },
        mode="draft_custom",
    )

    _assert_not_saved(result, "The parameters could not be saved")
    assert len(writes) == 1  # the second (draft) write was never attempted
    assert drafted == []  # and the FMAPI draft was never generated
