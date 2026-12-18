"""D-72 / D-77 — iterate_enhance, skill_define_strategy and skill_create_skillmd get
version-2 ``__default__`` rows that ask the LLM for a shorter output.

Same real-seed harness as the family tests (test_app_family_genie_forks.py): every
active ``section_input_prompts`` INSERT is parsed and served in place of the
Lakebase cache, which keeps the highest version per (section_tag, coding_assistant)
like routes._refresh_lakebase_cache. ``input_template`` is the column the LLM
receives (routes._section_row_to_template "input" -> mcp_server._generate_step_prompt).

C1 for each tag the served row, for a default and a genie-code session, is the v2 id
   (iterate_enhance: its v3 id).
C2 v2 == v1 byte-for-byte except input_id, version and the output length contract
   appended to input_template (with the per-tag N).
C2b Task 5: iterate_enhance v3 == v2 byte-for-byte except input_id, version, a "Your app"
   block (app name, schema prefix, use case, industry, PRD) after the opening line, and
   one sentence appended to system_prompt. It keeps the four Step 21 headings and the
   900-word cap.
C3 bypass_llm is false on all 3 v2 rows and the v3 row.
C4 no other row changed against the base commit, and v1 (and iterate v2) stay active.
"""

import shutil
import subprocess

import pytest

from scripts import seed_new_rows
from src.backend.api import routes
from src.backend.workshop import assembler

from .test_app_family_genie_forks import REPO_ROOT, SEED, SEED_ROWS, _row, seeded  # noqa: F401  (seeded is a fixture)

BASE_COMMIT = "952a487"
SIP = "section_input_prompts"
# section_tag -> (v1 input_id, v2 input_id, N words).
V2 = {
    "iterate_enhance": (14, 1034, 900),
    "skill_define_strategy": (131, 1035, 900),
    "skill_create_skillmd": (132, 1036, 1200),
}
CONTRACT = (
    "\n\n## Output length contract\n"
    "Keep the prompt you write under {n} words. Prefer a short ordered checklist over prose; "
    "name each file, command or check once; do not restate this specification, the PRD or "
    "earlier outputs; omit examples unless one is essential. If the full scope does not fit, "
    "cover the highest-value items and end with one line listing what was left out."
)
# Task 5: section_tag -> (v2 input_id, v3 input_id).
V3 = {"iterate_enhance": (1034, 1322)}
SERVED = {tag: V3[tag][1] if tag in V3 else v2 for tag, (_, v2, _) in V2.items()}
V3_LEAD = "Iterate and enhance the application based on user feedback and business needs.\n\n---\n\n"
YOUR_APP = (
    "## Your app\n\n"
    "- App name: {user_app_name}\n"
    "- Schema prefix: {user_schema_prefix}\n"
    "- Use case: {use_case} ({use_case_slug})\n"
    "- Industry: {industry}\n\n"
    "### PRD\n\n"
    "{prd_document}\n\n"
    "Use the PRD only to name the real pages, entities, tables and endpoints of THIS app in the plan; "
    "do not restate the PRD. Every enhancement must reference concrete files, pages or tables of this app.\n\n"
    "---\n\n"
)
V3_SYSTEM_SENTENCE = (
    "\nThe plan must be specific to the named app: every enhancement names its own pages, "
    "entities, tables or endpoints, never generic examples."
)
STEP21_HEADINGS = (
    "### Change Manifest\n",
    "### Smoke Tests (per enhancement)\n",
    "### Regression-Risk Surface\n",
    "### Migrations / Order of Operations\n",
)
NEW_IDS = {v2 for _, v2, _ in V2.values()} | {v3 for _, v3 in V3.values()}
MAIN_INSIGHTS_IDS = set(range(300, 306)) | set(range(1300, 1306))


def _statements(path):
    return dict(seed_new_rows.seed_rows(str(path), SIP, "input_id"))


# --- C1: the served row ------------------------------------------------------------


@pytest.mark.parametrize("tag", sorted(V2))
@pytest.mark.parametrize("assistant", [None, "genie-code"])
def test_c1_served_row_is_v2(seeded, tag, assistant):
    served = routes.get_section_input_template(tag, assistant)
    assert served["input"] == SEED_ROWS[SERVED[tag]]["input_template"]
    assert served["input"].endswith(CONTRACT.format(n=V2[tag][2]))


# --- C2: v2 = v1 + the contract ----------------------------------------------------


@pytest.mark.parametrize("tag", sorted(V2))
def test_c2_v2_is_v1_plus_the_contract(tag):
    v1, v2, n = V2[tag]
    old, new = SEED_ROWS[v1], SEED_ROWS[v2]
    assert (old["section_tag"], old["version"], new["version"], new["is_active"]) == (tag, 1, 2, True)
    assert "coding_assistant" not in new and list(new) == list(old)
    assert new["input_template"] == old["input_template"] + CONTRACT.format(n=n)
    rest = {k: v for k, v in new.items() if k not in ("input_id", "input_template", "version")}
    assert rest == {k: v for k, v in old.items() if k not in ("input_id", "input_template", "version")}
    # Byte level: the raw statement differs only in the id, the contract and the version.
    stmts = _statements(SEED)
    assert stmts[v2].count(CONTRACT.format(n=n)) == 1
    expected = (
        stmts[v1]
        .replace(f"VALUES\n({v1}, '{tag}',", f"VALUES\n({v2}, '{tag}',", 1)
        .replace("1, true, current_timestamp()", "2, true, current_timestamp()", 1)
    )
    assert stmts[v2].replace(CONTRACT.format(n=n), "", 1) == expected


def test_c2_each_v2_sits_right_after_its_v1():
    order = list(SEED_ROWS)
    for v1, v2, _ in V2.values():
        assert order.index(v2) == order.index(v1) + 1


# --- C2b: iterate v3 = v2 + the Your app block ---------------------------------------


@pytest.mark.parametrize("tag", sorted(V3))
def test_c2b_v3_is_v2_plus_the_your_app_block(tag):
    v2, v3 = V3[tag]
    old, new = SEED_ROWS[v2], SEED_ROWS[v3]
    assert (old["section_tag"], old["version"], new["version"], new["is_active"]) == (tag, 2, 3, True)
    assert "coding_assistant" not in new and list(new) == list(old)
    assert old["input_template"].startswith(V3_LEAD)
    assert new["input_template"] == V3_LEAD + YOUR_APP + old["input_template"][len(V3_LEAD):]
    assert new["system_prompt"] == old["system_prompt"] + V3_SYSTEM_SENTENCE
    changed = ("input_id", "input_template", "system_prompt", "version")
    assert {k: v for k, v in new.items() if k not in changed} == {k: v for k, v in old.items() if k not in changed}
    # Byte level: the raw statement differs only in the id, the block, the sentence and the version.
    stmts = _statements(SEED)
    expected = (
        stmts[v2]
        .replace(f"VALUES\n({v2}, '{tag}',\n'{V3_LEAD}", f"VALUES\n({v3}, '{tag}',\n'{V3_LEAD}{YOUR_APP}", 1)
        .replace("- Ensuring quality through testing',", "- Ensuring quality through testing" + V3_SYSTEM_SENTENCE + "',", 1)
        .replace("2, true, current_timestamp()", "3, true, current_timestamp()", 1)
    )
    assert stmts[v3] == expected


@pytest.mark.parametrize("tag", sorted(V3))
def test_c2b_v3_keeps_the_step21_headings_and_the_word_cap(tag):
    template = SEED_ROWS[V3[tag][1]]["input_template"]
    for heading in STEP21_HEADINGS:
        assert template.count(heading) == 1, heading
    assert [template.index(h) for h in STEP21_HEADINGS] == sorted(template.index(h) for h in STEP21_HEADINGS)
    assert template.endswith(CONTRACT.format(n=V2[tag][2]))


def test_c2b_v3_sits_right_after_its_v2():
    order = list(SEED_ROWS)
    for v2, v3 in V3.values():
        assert order.index(v3) == order.index(v2) + 1


# --- C2c: the assembled v3 input is grounded in this app ---------------------------

SESSION_PARAMS = {
    "user_app_name": "jane-orders-hub",
    "user_schema_prefix": "jane_d_orders_hub",
    "use_case_slug": "orders-hub",
}
PRD_TEXT = "# PRD: Orders Hub\nPages: /orders, /customers. Tables: orders, customers."


def _assemble_iterate(monkeypatch, previous_outputs):
    monkeypatch.setattr(routes, "get_effective_workshop_parameters", lambda session_id=None: dict(SESSION_PARAMS))
    return assembler.get_section_input_content(
        industry="retail", use_case="customer_analytics", section_tag="iterate_enhance",
        previous_outputs=previous_outputs,
    )


def test_c2c_assembled_input_names_the_app_and_carries_the_prd(seeded, monkeypatch):
    out = _assemble_iterate(monkeypatch, {"prd_document": PRD_TEXT})
    text = out["input"]
    for expected in (
        "- App name: jane-orders-hub\n",
        "- Schema prefix: jane_d_orders_hub\n",
        "- Use case: Customer Analytics (orders-hub)\n",
        "- Industry: Retail\n",
        f"### PRD\n\n{PRD_TEXT}\n\n",
    ):
        assert expected in text, expected
    assert text.count(PRD_TEXT) == 1
    for token in ("{user_app_name}", "{user_schema_prefix}", "{use_case}", "{use_case_slug}", "{industry}", "{prd_document}"):
        assert token not in text, token
    assert out["system_prompt"].endswith(V3_SYSTEM_SENTENCE)


@pytest.mark.parametrize("previous_outputs", [None, {"prd_document": ""}])
def test_c2c_missing_prd_gets_the_assembler_placeholder(seeded, monkeypatch, previous_outputs):
    # Same as every other {prd_document} step: no literal token reaches the LLM.
    text = _assemble_iterate(monkeypatch, previous_outputs)["input"]
    assert "{prd_document}" not in text
    assert "### PRD\n\n[" in text and "- App name: jane-orders-hub\n" in text


# --- C3: still LLM-generated -------------------------------------------------------


@pytest.mark.parametrize("input_id", sorted(NEW_IDS))
def test_c3_new_rows_are_not_bypassed(input_id):
    assert SEED_ROWS[input_id].get("bypass_llm", False) is False


# --- C4: nothing else changed ------------------------------------------------------


def test_c4_no_other_row_changed(tmp_path):
    if shutil.which("git") is None:
        pytest.skip("git binary not available")
    blob = subprocess.run(
        ["git", "-C", str(REPO_ROOT), "show", f"{BASE_COMMIT}:db/lakebase/dml_seed/02_seed_section_input_prompts.sql"],
        capture_output=True,
        text=True,
    )
    assert blob.returncode == 0, f"{BASE_COMMIT} missing from the repo; fetch full history"
    base_path = tmp_path / "02_base.sql"
    base_path.write_text(blob.stdout)
    base, head = _statements(base_path), _statements(SEED)
    # Main's Insights rows (defaults 300-305, forks 1300-1305) arrived with the merge of main.
    # 1124: the D-144 ontology_domain genie-code v3 row (genie-default-ontology PR 1).
    # 320/321/1320/1321: the D-168 v2 Insights rows (activation, alerts).
    # 943/944: semlayer_locate_upload updated on main (6b289a7).
    # 1125: the D-223 skill_apply_contracts genie-code v2 row.
    # 1322 (in NEW_IDS): the Task 5 iterate_enhance v3 row.
    # 1323: the Task 18 sync_from_lakebase v2 row (verified Autoscaling create-catalog).
    # 1324/1325: the Task 19 workspace_cleanup v2 default and genie-code fork (Autoscaling only).
    # 1326/1327/1328: the Task 20 v2 defaults (deploy_lakehouse_assets, genie_silver_metadata_generate,
    # deploy_di_assets): column comments live in the pipeline; TVF date params are STRING.
    # 1329: the Task 20 deploy_lakehouse_assets genie-code v2 fork (read-only column-comment check).
    # 1330/1331: the Task 21 wire_ui_agent v3 default and genie-code v2 fork (real status keys; model-serving scope).
    # 1332/1333/1334: the Task 22 track_a rows (`lakebase_instance` -> `lakebase_project`);
    # 1335-1339: the Task 22 fix-1 rows that name Provisioned Lakebase as retired.
    # 1340, 1341, 1342, 1343, 1344, 1345, 1346: the final fix wave rows (the track_a_agent_eval_deploy and workspace_setup_deploy v2 defaults (real apps get status keys) 1340/1341; the gagent_describe v2 default and genie-code v3 fork (version 2 Genie column_configs fields) 1342/1343; the setup_lakebase and cursor_copilot_ui_design v2 defaults (lint/typecheck/build/test + bundle validate gate; apps validate optional) 1344/1345; the sync_from_lakebase genie-code v2 fork (the database CLI group is retired Provisioned Lakebase) 1346).
    # 1347-1352: the learner-experience v2 rows (uc_resources_foundation, appkit_agent_app_proxy_chat,
    # appkit_chat_feedback_mlflow: default + genie-code fork) naming the app with {user_app_name}.
    # 1353-1358: Unity Ontology defaults and Genie Code forks.
    assert set(head) - set(base) == NEW_IDS | MAIN_INSIGHTS_IDS | {1124} | {320, 321, 1320, 1321} | {1125} | {1323} | {1324, 1325} | {1326, 1327, 1328, 1329} | {1330, 1331} | {1332, 1333, 1334} | {1335, 1336, 1337, 1338, 1339} | {1340, 1341, 1342, 1343, 1344, 1345, 1346} | {1347, 1348, 1349, 1350, 1351, 1352} | {1353, 1354, 1355, 1356, 1357, 1358}
    assert {pk: head[pk] for pk in base if pk not in {943, 944}} == {pk: s for pk, s in base.items() if pk not in {943, 944}}
    for v1, _, _ in V2.values():
        assert _row(head[v1])["is_active"] is True
    for v2, _ in V3.values():
        assert _row(head[v2])["is_active"] is True
