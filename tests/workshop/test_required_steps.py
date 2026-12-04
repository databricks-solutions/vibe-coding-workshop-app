"""Per-step ``required`` flag (learner-experience Task 2).

``required`` is DISPLAY-ONLY: it marks the steps a learner may leave out (the
Genie Ontology, Iterate & Enhance and Clean Up sections) without changing gating,
strict order (D-78), skipping or scoring. One source of truth —
``optional: true`` on a ``WORKFLOW_SECTIONS`` entry in workflowSections.ts —
flows to the generated manifest, ``engine.outline``, REST and MCP.

Tampers (each flips a green test to red):
- drop ``optional: true`` from one section -> the parity and manifest tests fail.
- stop emitting ``required`` in generate_manifest._metadata -> the explicit-key
  test fails.
- drop ``required=`` from the StepStatus build in engine.outline -> the outline
  agreement test fails.
- drop ``required=`` from the ExplainabilityPayload in _step_payload -> the MCP
  tests fail (the model default is ``True``).
"""

import asyncio
import json
import pathlib
import sys

import pytest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts import generate_manifest
from src.backend import mcp_server
from src.backend.workshop import engine

MANIFEST_PATH = REPO_ROOT / "src" / "backend" / "workshop" / "manifest.json"
OPTIONAL_SECTIONS = {"genie-ontology", "iterate-enhance", "cleanup"}
TRACKS = sorted(engine.MANIFEST.tracks)
SESSION_ID = "required-steps-session"


def _raw_manifest() -> dict:
    return json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))


def _raw_section_lists(track: dict) -> list[list[dict]]:
    """The default section list plus every composed variant's list."""

    return [track["sections"], *(variant["sections"] for variant in track.get("variants", []))]


def _expected_required() -> dict[str, bool]:
    """sectionTag -> required, from the raw manifest's section ids."""

    expected: dict[str, bool] = {}
    for track in _raw_manifest()["tracks"].values():
        for sections in _raw_section_lists(track):
            for section in sections:
                for step in section["steps"]:
                    expected[step["sectionTag"]] = section["id"] not in OPTIONAL_SECTIONS
    return expected


def _sessions_for(track_id: str) -> list[dict]:
    """Session parameters covering the default and every variant composition,
    each with every track flag ON so flag-gated steps are in the outline."""

    track = engine.MANIFEST.tracks[track_id]
    all_on = {name: True for name in track.flags}
    sessions = [{}, dict(all_on)]
    for variant in track.variants:
        sessions.append({**all_on, **variant.when})
    return sessions


# --- Source -> manifest ------------------------------------------------------


def test_ts_optional_sections_are_exactly_the_three_display_optional_sections():
    _, sections, _ = generate_manifest.parse_source(
        generate_manifest.WORKFLOW_SOURCE.read_text(encoding="utf-8")
    )
    assert {sid for sid, section in sections.items() if section.optional} == OPTIONAL_SECTIONS


def test_manifest_required_flags_match_the_ts_optional_sections():
    """TS <-> manifest parity: a step is required=false iff a TS ``optional``
    section holds it (steps 32-37, shared by two required sections, stay true)."""

    steps, sections, _ = generate_manifest.parse_source(
        generate_manifest.WORKFLOW_SOURCE.read_text(encoding="utf-8")
    )
    optional_numbers = {
        number for section in sections.values() if section.optional for number in section.steps
    }
    assert optional_numbers == {20, 21, 31, 67, 68, 69}
    assert not optional_numbers & {32, 33, 34, 35, 36, 37}
    optional_tags = {steps[number].section_tag for number in optional_numbers}

    seen = 0
    for track_id, track in _raw_manifest()["tracks"].items():
        for section_list in _raw_section_lists(track):
            for section in section_list:
                for step in section["steps"]:
                    seen += 1
                    assert "required" in step, (track_id, step["sectionTag"])
                    assert step["required"] is (step["sectionTag"] not in optional_tags), (
                        track_id,
                        section["id"],
                        step["sectionTag"],
                    )
    assert seen > 0


@pytest.mark.parametrize("track_id", TRACKS)
def test_manifest_not_required_step_numbers_equal_the_ts_optional_steps_per_track(track_id):
    """Direct TS <-> manifest parity, per track: the step numbers manifest.json
    marks ``required: false`` equal the steps of this track that the TS
    ``optional: true`` sections hold, parsed with the generator's own parser."""

    steps, sections, _ = generate_manifest.parse_source(
        generate_manifest.WORKFLOW_SOURCE.read_text(encoding="utf-8")
    )
    ts_optional = {
        number for section in sections.values() if section.optional for number in section.steps
    }
    number_for_tag = {step.section_tag: number for number, step in steps.items()}

    track = _raw_manifest()["tracks"][track_id]
    for section_list in _raw_section_lists(track):
        present = {
            number_for_tag[step["sectionTag"]]
            for section in section_list
            for step in section["steps"]
        }
        not_required = {
            number_for_tag[step["sectionTag"]]
            for section in section_list
            for step in section["steps"]
            if step["required"] is False
        }
        assert not_required == ts_optional & present, track_id
        assert not_required, track_id


@pytest.mark.parametrize("track_id", TRACKS)
def test_manifest_step_required_matches_its_section(track_id):
    track = engine.MANIFEST.tracks[track_id]
    for section_list in [track.sections, *(variant.sections for variant in track.variants)]:
        for section in section_list:
            for step in section.steps:
                assert step.required is (section.id not in OPTIONAL_SECTIONS), (
                    track_id,
                    section.id,
                    step.sectionTag,
                )


# --- engine.outline ---------------------------------------------------------


@pytest.mark.parametrize("track_id", TRACKS)
def test_engine_outline_required_agrees_with_the_manifest(track_id):
    expected = _expected_required()
    for parameters in _sessions_for(track_id):
        state = engine.SessionState(session_parameters=dict(parameters))
        outline = engine.outline(track_id, state)
        assert outline, (track_id, parameters)
        for item in outline:
            assert item.required is expected[item.sectionTag], (track_id, parameters, item.sectionTag)


def test_every_track_outline_has_required_and_optional_steps():
    """Every track ends in at least one optional step (Clean Up) and opens with
    a required one; genie-accelerator's ontology steps are optional when on."""

    for track_id in TRACKS:
        state = engine.SessionState(session_parameters=_sessions_for(track_id)[1])
        outline = engine.outline(track_id, state)
        assert outline[0].required is True, track_id
        assert any(item.required is False for item in outline), track_id
    genie = engine.outline(
        "genie-accelerator",
        engine.SessionState(session_parameters={"includeGenieOntology": True}),
    )
    by_tag = {item.sectionTag: item.required for item in genie}
    for tag in ("ontology_domain", "ontology_pages", "ontology_routing", "workspace_cleanup"):
        assert by_tag[tag] is False, tag


def test_required_is_display_only_strict_order_still_gates_optional_steps():
    """An optional step is still locked until its predecessor is done (D-78)."""

    outline = engine.outline("genie-accelerator", engine.SessionState())
    cleanup = next(item for item in outline if item.sectionTag == "workspace_cleanup")
    assert cleanup.required is False
    assert cleanup.status == "locked"


# --- MCP --------------------------------------------------------------------


@pytest.fixture
def mcp_session(monkeypatch):
    """In-process MCP harness: a mutable (track, state) the tools load, and a
    stubbed assembler so _step_payload renders without FMAPI or data calls."""

    current: dict = {}

    def _load(session_id, context=None, track=None, _record_out=None):
        return current["state"], session_id, track or current["track"]

    monkeypatch.setattr(mcp_server, "_load_session_and_track", _load)
    monkeypatch.setattr(
        mcp_server.assembler,
        "get_section_input_content",
        lambda **kwargs: {"input": "PROMPT", "user_trigger_prompt": "GO"},
    )
    return current


def _resolved_state(parameters: dict, gates: list[str]) -> engine.SessionState:
    return engine.SessionState(
        completed_gates=["use_case_selection", *gates],
        captured_outputs={"use_case_brief": "demo brief"},
        session_parameters={"use_case": "demo", "use_case_label": "Demo", **parameters},
    )


@pytest.mark.parametrize("track_id", TRACKS)
def test_mcp_get_and_next_step_carry_required(mcp_session, track_id):
    expected = _expected_required()
    parameters = _sessions_for(track_id)[1]
    tags = [item.sectionTag for item in engine.outline(track_id, _resolved_state(parameters, []))]
    saw_optional = False
    for index, tag in enumerate(tags):
        mcp_session["track"] = track_id
        mcp_session["state"] = _resolved_state(parameters, tags[:index])

        nxt = mcp_server.vibe_next_step(SESSION_ID).root
        assert nxt.sectionTag == tag, (track_id, index)
        assert nxt.required is expected[tag], (track_id, tag)

        got = mcp_server.vibe_get_step(SESSION_ID, tag)
        assert not isinstance(got, dict), f"unexpected error for {tag}: {got}"
        assert got.required is expected[tag], (track_id, tag)
        assert got.model_dump()["required"] is expected[tag]
        saw_optional = saw_optional or not expected[tag]
    assert saw_optional, track_id


def test_mcp_structured_content_and_outline_items_carry_required(mcp_session):
    """The wire payload (tool.run structuredContent) and the outline the start /
    switch tools and session-state resource return all carry ``required``."""

    track_id = "genie-accelerator"
    outline = engine.outline(track_id, _resolved_state({}, []))
    tags = [item.sectionTag for item in outline]
    cleanup_index = tags.index("workspace_cleanup")
    mcp_session["track"] = track_id
    mcp_session["state"] = _resolved_state({}, tags[:cleanup_index])

    tools = {tool.name: tool for tool in mcp_server.mcp._tool_manager.list_tools()}
    # vibe_next_step lands on workspace_cleanup: every earlier outline gate is done.
    for name, arguments, expected_tag, expected_required in (
        ("vibe_get_step", {"session_id": SESSION_ID, "sectionTag": "workspace_cleanup"}, "workspace_cleanup", False),
        ("vibe_next_step", {"session_id": SESSION_ID}, "workspace_cleanup", False),
        ("vibe_get_step", {"session_id": SESSION_ID, "sectionTag": "project_setup"}, "project_setup", True),
    ):
        _, structured = asyncio.run(tools[name].run(arguments, convert_result=True))
        payload = structured.get("result", structured)
        assert payload["sectionTag"] == expected_tag, name
        assert payload["required"] is expected_required, (name, expected_tag)

    items = mcp_server._outline_items(track_id, mcp_session["state"])
    assert {item.sectionTag: item.required for item in items}["workspace_cleanup"] is False
    assert all("required" in item.model_dump() for item in items)
