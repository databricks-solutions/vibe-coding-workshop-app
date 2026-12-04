"""The agent-app steps name the participant's app, not the workshop app.

`{app_name}` is the global workshop parameter (the workshop app's own name);
`{user_app_name}` is the per-user participant name. uc_resources_foundation,
appkit_agent_app_proxy_chat and appkit_chat_feedback_mlflow always mean the
participant's app, so the served rows (default and genie-code fork) use
`{user_app_name}` and the rendered prompt shows the session's name.
"""

import pytest

from src.backend.api import routes
from src.backend.workshop import assembler

from .test_app_family_genie_forks import INDUSTRY, USE_CASE, _cache_rows, seeded  # noqa: F401  (seeded is a fixture)

TAGS = ("uc_resources_foundation", "appkit_agent_app_proxy_chat", "appkit_chat_feedback_mlflow")
ASSISTANTS = (None, "genie-code")
WORKSHOP_APP = "workshop-host-app-xyz"
USER_APP = "jane-d-fleet-ops"


@pytest.mark.parametrize("tag", TAGS)
def test_served_rows_carry_no_workshop_app_placeholder(tag):
    rows = [r for r in _cache_rows() if r["section_tag"] == tag]
    assert {r["coding_assistant"] for r in rows} == {routes.DEFAULT_CODING_ASSISTANT_KEY, "genie-code"}
    for row in rows:
        assert "{app_name}" not in row["input_template"], (tag, row["coding_assistant"])
        assert "{user_app_name}" in row["input_template"], (tag, row["coding_assistant"])


@pytest.mark.parametrize("assistant", ASSISTANTS)
@pytest.mark.parametrize("tag", TAGS)
def test_rendered_prompt_shows_the_participants_app_name(seeded, monkeypatch, tag, assistant):  # noqa: F811
    params = dict(
        routes.get_workshop_parameters_sync(),
        app_name=WORKSHOP_APP,
        user_app_name=USER_APP,
    )
    monkeypatch.setattr(routes, "get_workshop_parameters_sync", lambda: dict(params))
    body = assembler.get_section_input_content(
        industry=INDUSTRY,
        use_case=USE_CASE,
        section_tag=tag,
        coding_assistant_override=assistant,
    )["input"]
    assert USER_APP in body
    assert WORKSHOP_APP not in body
    assert "{user_app_name}" not in body and "{app_name}" not in body
