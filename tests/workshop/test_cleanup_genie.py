"""D-58 — workspace_cleanup's genie-code fork is participant-scoped and stops
for an explicit `confirm cleanup` before any delete.

Task 19: the served fork is the v2 1325 (supersedes 1033; Autoscaling only, the
Lakebase UC catalog is unregistered with the REST call behind `databricks postgres
delete-catalog`, not DROP CATALOG) over the v2 default 1324 (supersedes 140). Both
v1 rows stay active; this file pins the served v2 pair.

Same real-seed harness as the family tests (test_app_family_genie_forks.py): every
active ``section_input_prompts`` INSERT is parsed and served in place of the
Lakebase cache. workspace_cleanup is on every track's outline, so each family test
lists it in FORK_ID; this file pins what the fork itself must say.

C1 no CLI profile mechanics: 0 `--profile`, 0 `export DATABRICKS_CONFIG_PROFILE`,
   0 `~/.databrickscfg`, 0 `| python3` pipe, 0 @-mention or `@` token; the only
   bare-path hit is the fixed `<STATE_FILE>` definition.
C2 the `confirm cleanup` STOP appears before the first delete call.
C3 the MINE rule (participant prefix AND creator/owner == the current user where
   exposed) is stated once, before the first delete, and every delete call
   iterates the MINE rows.
C4 no keyword-only selection rule survives: none of 140's keyword lists, and a
   name without the prefix is "not mine: skipped".
C5 the Lakebase UC catalog unregister (DELETE /api/2.0/postgres/catalogs/...) is gated by
   the catalog rule (name contains `lakebase`; not the bundle's catalog.default /
   source_catalog.default), stated before the STOP, so the fork unregisters at most the
   default's single Lakebase UC catalog; no DROP CATALOG and no provisioned branch survive.
   Fix 1: the rule is four checks (lakebase and not a lakehouse catalog; owner == me;
   participant prefix OR exactly {lakebase_uc_catalog_name}; GET catalog status.branch in my
   project), the default 1324 states the same four, the unregister operation is polled to
   done with a deadline, and a failed unregister skips that project's delete.
C6 run_sql fails closed like the F0 run_ddl: it raises unless the statement SUCCEEDED.
"""

import re

import pytest

from src.backend.workshop import manifest

from .test_app_family_genie_forks import SEED_ROWS, seeded, store  # noqa: F401  (seeded/store are fixtures)
from .test_genie_family_genie import MARKERS, STATE_FILE_DEFINITION, _marker_counts
from .test_lakehouse_family_genie import DEFAULT_ID, _served_live

# Task 19: the v2 pair 1325 / 1324 supersedes 1033 / 140 (v1 rows stay active).
TAG, FORK, DEFAULT = "workspace_cleanup", 1325, 1324
V1_FORK, V1_DEFAULT = 1033, 140

# A call that removes something: an SDK delete / trash / stop, a raw REST DELETE,
# a DROP statement, or a CLI delete verb.
DELETE_CALL = re.compile(
    r"\.(?:delete|trash|trash_space|stop)\(|\bapi_client\.do\(\s*\"DELETE\"|"
    r"\bDROP\s+(?:SCHEMA|CATALOG)\b|\bdelete-project\b|"
    r"\bdatabricks\s+(?:jobs|pipelines|serving-endpoints|apps)\s+delete\b|\bapi\s+delete\b"
)
CONFIRM_STOP = "STOP and ask the operator to reply exactly `confirm cleanup`"
MINE_RULE = "**The MINE rule**"
PREFIX_LINE = (
    'PREFIXES = [p for p in ("{db_schema}", "{user_schema_prefix}", APP_NAME, AGENT_APP_NAME) '
    'if p and "<" not in p and "{" not in p]'
)
CREATOR_CHECK = "if creator is not None and creator.lower() != w_me.lower():"
NO_PREFIX = 'return False, "not mine: skipped (no participant prefix)"'
# Default 140's name-only selection: its keyword lists and keyword phrases.
KEYWORD_SELECTION = re.compile(
    r"\bkeywords?\s*=|\bany\(kw\b|''?loyalty''?|Loyalty Rewards|Dashboard Deployment|''?dlt''?|''?merge''?",
    re.IGNORECASE,
)


def _body():
    return SEED_ROWS[FORK]["input_template"]


def _first_delete(body):
    match = DELETE_CALL.search(body)
    assert match, "the fork has no delete call"
    return match.start()


# --- the row ----------------------------------------------------------------------


def test_1325_is_the_genie_code_fork_of_1324():
    fork, default = SEED_ROWS[FORK], SEED_ROWS[DEFAULT]
    assert DEFAULT_ID[TAG] == DEFAULT and default["section_tag"] == TAG and "coding_assistant" not in default
    assert (fork["section_tag"], fork["coding_assistant"]) == (TAG, "genie-code")
    assert (fork["version"], fork["is_active"], fork["bypass_llm"]) == (2, True, default["bypass_llm"])
    assert (default["version"], default["is_active"]) == (2, True)
    assert "how_to_apply" not in fork and "section_title" not in fork
    # Each v2 row sits right after the v1 row it supersedes; the v1 rows stay active at version 1.
    order = list(SEED_ROWS)
    assert order.index(V1_DEFAULT) + 1 == order.index(DEFAULT) == order.index(V1_FORK) - 1 == order.index(FORK) - 2
    for v1 in (V1_FORK, V1_DEFAULT):
        assert (SEED_ROWS[v1]["version"], SEED_ROWS[v1]["is_active"]) == (1, True)


def test_default_catalog_rule_lists_the_forks_four_checks():
    """1324's Step 0d catalog rule states the same four checks as fork 1325's catalog rule."""
    default = SEED_ROWS[DEFAULT]["input_template"]
    rule = default[default.index("**catalog rule**"):default.index("No other catalog is ever unregistered or dropped.")]
    fork = _body()
    fork_rule = fork[fork.index(CATALOG_RULE):].split("\n\n", 1)[0]
    shared = [
        "`lakebase`", "`variables.catalog.default`", "`variables.source_catalog.default`", "`{lakehouse_default_catalog}`",
        "OR equals exactly `{lakebase_uc_catalog_name}`", "`status.branch` is under `projects/<",
    ]
    for term in shared:
        assert term in rule and term in fork_rule, term
    assert [n for n in ("1. ", "2. ", "3. ", "4. ", "5. ") if "\n" + n in rule] == ["1. ", "2. ", "3. ", "4. "]
    assert [x for x in ("(a)", "(b)", "(c)", "(d)", "(e)") if x in fork_rule] == ["(a)", "(b)", "(c)", "(d)"]
    assert "`catalog_owner` equals `{created_by}`" in rule and "(b) its owner equals the current user" in fork_rule
    # the same prefix list as the fork's PREFIXES: {db_schema}, {user_schema_prefix}, APP_NAME, AGENT_APP_NAME
    for prefix in ("`{db_schema}`", "`{user_schema_prefix}`", "your app name", "your agent app name"):
        assert prefix in rule, prefix
    assert "databricks postgres get-catalog catalogs/<CATALOG_NAME>" in rule
    assert "if it fails or times out, do NOT delete that Lakebase project in Phase 7" in default


def test_task19_v2_rows_are_autoscaling_only():
    """No provisioned branch, no DROP CATALOG for the Lakebase catalog, delete-catalog instead."""
    default = SEED_ROWS[DEFAULT]
    for row in (SEED_ROWS[FORK], default):
        text = "\n".join(row.get(f) or "" for f in ("input_template", "how_to_apply", "expected_output"))
        assert "rovisioned" not in text and "donotdelete" not in text
        assert not re.search(r"\bDROP\s+CATALOG\s+IF\s+EXISTS\b", text)
    assert "rovisioned" in SEED_ROWS[V1_DEFAULT]["input_template"] and "rovisioned" in SEED_ROWS[V1_FORK]["input_template"]
    assert default["input_template"].count("databricks postgres delete-catalog catalogs/<LAKEBASE_UC_CATALOG>") == 1
    assert "**catalog rule**" in default["input_template"]
    assert "- [ ] Lakebase UC catalog unregistered (only if you registered one in Step 9)" in default["expected_output"]


# --- C1: no profile / local config / pipes -----------------------------------------


@pytest.mark.parametrize(
    "marker",
    ["--profile", "export DATABRICKS_CONFIG_PROFILE", "~/.databrickscfg", "| python3"],
)
def test_c1_fork_has_no_local_cli_mechanics(marker):
    assert marker in SEED_ROWS[DEFAULT]["input_template"], f"default 140 no longer has {marker!r}"
    assert marker not in _body()


def test_c1_only_bare_path_is_the_state_file_definition():
    """No @-mention or other `@` token, no npm/localhost/auth login/`.sh`, and the one
    bare-path hit is the fixed `<STATE_FILE>` definition's prohibition."""
    body = _body()
    assert _marker_counts(body) == {"bare path": 1}
    assert body.count(STATE_FILE_DEFINITION) == 1
    assert MARKERS["bare path"].findall(body.replace(STATE_FILE_DEFINITION, "")) == []


# --- C2: the confirm STOP precedes every delete -------------------------------------


def test_c2_confirm_stop_precedes_the_first_delete():
    body = _body()
    assert body.count(CONFIRM_STOP) == 1
    assert body.index(CONFIRM_STOP) < _first_delete(body)


# --- C3: every delete is gated by the MINE rule -------------------------------------


def test_c3_mine_rule_is_stated_once_before_any_delete():
    body = _body()
    assert body.count(MINE_RULE) == 1
    assert body.count(PREFIX_LINE) == 1 and body.count(CREATOR_CHECK) == 1
    assert max(body.index(MINE_RULE), body.index(PREFIX_LINE), body.index(CREATOR_CHECK)) < _first_delete(body)
    rule = body[body.index(MINE_RULE):].split("\n\n", 1)[0]
    for prefix in ("`{db_schema}`", "`{user_schema_prefix}`", "`APP_NAME`", "`AGENT_APP_NAME`"):
        assert prefix in rule, prefix
    assert "AND, where the object exposes a creator or owner, that creator/owner equals the current user" in rule


def test_c3_every_delete_iterates_the_mine_rows():
    lines = [line for line in _body().splitlines() if DELETE_CALL.search(line)]
    assert lines
    # A delete either sits on a `for x in mine[...]` line or inside that loop's indented body
    # (Task 19: the catalog unregister polls its operation inside the loop).
    all_lines = _body().splitlines()
    loose = []
    for i, line in enumerate(all_lines):
        if not DELETE_CALL.search(line) or re.match(r"\s*for \w+ in mine\[\"[^\"]+\"\]:", line):
            continue
        head = next((up for up in reversed(all_lines[:i]) if up and not up[0].isspace()), "")
        if not (line[0].isspace() and re.match(r"for \w+ in mine\[\"[^\"]+\"\]:\s*$", head)):
            loose.append(line)
    assert loose == [], loose
    assert 'for a in mine["App"]:' in _body()


# --- C4: no keyword-only selection ---------------------------------------------------


def test_c4_no_keyword_selection_survives():
    assert KEYWORD_SELECTION.search(SEED_ROWS[DEFAULT]["input_template"]), "default 140 lost its keyword lists"
    assert KEYWORD_SELECTION.findall(_body()) == []
    assert _body().count(NO_PREFIX) == 1
    assert "is listed as `not mine: skipped` and is never deleted" in _body()


# --- C5: unregister only the default's single Lakebase UC catalog -----------------

CATALOG_RULE = "**The catalog rule**"
CATALOG_CHECKS = [
    "def is_my_lakebase_catalog(name, owner):",
    'excluded = {c.lower() for c in LAKEHOUSE_CATALOGS | {"{lakehouse_default_catalog}"} if c and "<" not in c and "{" not in c}',
    'if "lakebase" not in n:',
    "if n in excluded:",
    # Task 19 (fix 1): (b) owner, (c) prefix OR the configured Step 9 name, (d) branch in my project.
    'if (owner or "").lower() != w_me.lower():',
    'named = "<" not in LAKEBASE_UC_CATALOG and "{" not in LAKEBASE_UC_CATALOG and n == LAKEBASE_UC_CATALOG.lower()',
    "if not named and not is_mine(name)[0]:",
    'cat = w.api_client.do("GET", "/api/2.0/postgres/catalogs/" + name)',
    'pid = next((p for p in PROJECT_IDS if branch.startswith("projects/" + p + "/")), None)',
    "CATALOG_PROJECT[name] = pid",
]
CATALOG_EXCLUDES = ("`lakebase`", "`variables.catalog.default`", "`variables.source_catalog.default`")


def test_c5_catalog_unregister_is_gated_by_the_catalog_rule():
    body = _body()
    stop = body.index(CONFIRM_STOP)
    assert body.count(CATALOG_RULE) == 1 and body.index(MINE_RULE) < body.index(CATALOG_RULE) < stop
    rule = body[body.index(CATALOG_RULE):].split("\n\n", 1)[0]
    assert all(term in rule for term in CATALOG_EXCLUDES), rule
    for check in CATALOG_CHECKS:
        assert body.count(check) == 1 and body.index(check) < stop, check
    fn = body[body.index(CATALOG_CHECKS[0]):body.index(CATALOG_CHECKS[-1])]
    pos = [fn.index(check) for check in CATALOG_CHECKS[1:-1]]
    assert pos == sorted(pos), "the catalog checks are out of order"
    assert 'LAKEBASE_UC_CATALOG = "{lakebase_uc_catalog_name}"' in body
    for clause in ("(b) its owner equals the current user", "OR equals exactly `{lakebase_uc_catalog_name}`",
                   "`status.branch` is under `projects/<your project_id>/`"):
        assert clause in rule, clause
    assert body.count("Add every `project_id` to `PROJECT_IDS` before classifying any catalog.") == 1
    assert body.count("Add the two catalog names to `LAKEHOUSE_CATALOGS` before classifying any catalog.") == 1
    assert "classified ONLY by `is_my_lakebase_catalog(name, owner)` (the catalog rule)" in body
    # Task 19: the catalog is unregistered (delete-catalog REST), never dropped.
    unregisters = [line.strip() for line in body.splitlines() if re.search(r'"DELETE", "/api/2.0/postgres/catalogs/', line)]
    assert unregisters == ['op = w.api_client.do("DELETE", "/api/2.0/postgres/catalogs/" + c.name)']
    assert stop < body.index(unregisters[0])
    # Fix 1: the operation is polled to done with a deadline; an error fails it; a failed
    # unregister blocks that project's delete.
    poll = body[body.index("def wait_operation(op):"):]
    poll = poll[: poll.index("\n\n")]
    for part in ("deadline = time.monotonic() + LRO_TIMEOUT_S", 'while not op.get("done"):', "raise TimeoutError(",
                 'op = w.api_client.do("GET", "/api/2.0/postgres/" + op["name"])', 'if op.get("error"):', "raise RuntimeError("):
        assert part in poll, part
    # Task 19b: a NotFound on the operation poll fails closed (it is not "already unregistered").
    assert "except NotFound as err:" in poll and 'raise RuntimeError("operation " + str(op.get("name")) + " not found while polling")' in poll
    assert poll.index('op = w.api_client.do("GET"') < poll.index("except NotFound as err:")
    loop = body[body.index('for c in mine["Lakebase UC catalog"]:'):body.index('for a in mine["App"]:')]
    assert 'blocked[CATALOG_PROJECT[c.name]] = "skipped: catalog "' in loop
    # Task 19b: NotFound is caught around the DELETE alone; the poll sits in its own try whose
    # failure (any exception) blocks the project delete.
    delete_try = loop[loop.index("    try:\n"):loop.index("    except NotFound:\n")]
    assert [line.strip() for line in delete_try.strip().splitlines()] == ["try:", 'op = w.api_client.do("DELETE", "/api/2.0/postgres/catalogs/" + c.name)']
    assert loop.count("except NotFound") == 1
    after = loop[loop.index("    except NotFound:\n"):]
    assert after.index("continue  # skipped (not found)") < after.index("        wait_operation(op)\n")
    poll_try = after[after.rindex("    try:\n", 0, after.index("        wait_operation(op)\n")):]
    assert poll_try.index("wait_operation(op)") < poll_try.index("    except Exception as err:") < poll_try.index("blocked[CATALOG_PROJECT[c.name]]")
    skip, delete = loop.index("if lp.id in blocked:"), loop.index('w.api_client.do("DELETE", "/api/2.0/postgres/projects/" + lp.id)')
    assert loop.index('for lp in mine["Lakebase project"]:') < skip < loop.index("continue", skip) < delete
    assert [line for line in body.splitlines() if re.search(r"\bDROP\s+CATALOG\s+IF\b", line)] == []


# --- C6: run_sql fails closed --------------------------------------------------------

_RUN_SQL_SHAPE = [
    "def run_sql(statement):",
    "w.statement_execution.execute_statement(",
    'statement=statement, wait_timeout="30s"',
    "deadline = time.monotonic() + SQL_TIMEOUT_S",
    "while resp.status.state in (StatementState.PENDING, StatementState.RUNNING):",
    "if time.monotonic() > deadline:",
    "w.statement_execution.cancel_execution(resp.statement_id)",
    "raise TimeoutError(",
    "resp = w.statement_execution.get_statement(resp.statement_id)",
    "if resp.status.state != StatementState.SUCCEEDED:  # FAILED / CANCELED / CLOSED",
    "raise RuntimeError(",
]


def test_c6_run_sql_raises_unless_succeeded():
    body = _body()
    fn = body[body.index(_RUN_SQL_SHAPE[0]):]
    fn = fn[: fn.index("\n\n")]
    pos = [fn.find(part) for part in _RUN_SQL_SHAPE]
    assert -1 not in pos, [part for part, at in zip(_RUN_SQL_SHAPE, pos) if at == -1]
    assert pos == sorted(pos)
    assert "StatementState.FAILED" not in fn


# --- served on every track ----------------------------------------------------------


def _tracks():
    m = manifest.load_manifest()
    return sorted(t for t in m.tracks if TAG in [s.sectionTag for s in m.track_steps(t)])


@pytest.mark.parametrize("track", _tracks())
def test_every_track_serves_1325(seeded, track):
    served = _served_live(track, TAG)
    assert CONFIRM_STOP in served and PREFIX_LINE in served
    assert '"/api/2.0/postgres/catalogs/" + c.name' in served and "rovisioned" not in served  # the v2 1325
    assert "--profile" not in served and "export DATABRICKS_CONFIG_PROFILE" not in served
