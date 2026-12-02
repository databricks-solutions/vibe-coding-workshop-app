"""Deploy safety (#171): deploy.sh must never delete apps or Lakebase instances it does not own.

Incident: in a shared workspace the "already exists" retry branch of deploy.sh deleted the
app (and Lakebase instance) of whoever else had picked the same name, and
``cleanup_stale_apps`` deleted every crashed app in the workspace regardless of creator.

These tests run the real deploy.sh functions under bash with a FAKE ``databricks``
executable first on PATH. The fake logs every argv to a file and serves canned JSON from a
directory, so no test can reach a workspace.
"""

import json
import os
import re
import stat
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
DEPLOY_SH = REPO_ROOT / "scripts" / "deploy.sh"

ME = "me@example.com"
OTHER = "someone.else@example.com"

FAKE_DATABRICKS = """#!/usr/bin/env bash
# Fake databricks CLI. Logs argv; serves canned JSON from $FAKE_DB_DIR.
echo "$*" >> "$FAKE_DB_DIR/calls.log"
# Drop the profile flag so subcommand matching is positional.
clean=()
skip=0
for a in "$@"; do
    if [[ $skip -eq 1 ]]; then skip=0; continue; fi
    if [[ "$a" == "--profile" ]]; then skip=1; continue; fi
    clean+=("$a")
done
case "${clean[0]} ${clean[1]}" in
    "apps get")
        name="${clean[2]}"
        [[ -f "$FAKE_DB_DIR/deleted_$name" ]] && exit 1
        [[ -f "$FAKE_DB_DIR/app_$name.json" ]] && cat "$FAKE_DB_DIR/app_$name.json" && exit 0
        exit 1
        ;;
    "apps list")
        cat "$FAKE_DB_DIR/apps_list.json" 2>/dev/null || echo "[]"
        ;;
    "apps delete")
        name="${clean[2]}"
        [[ -f "$FAKE_DB_DIR/delete_fails_$name" ]] && exit 1
        touch "$FAKE_DB_DIR/deleted_$name"
        ;;
    "api get")
        inst="${clean[2]##*/}"
        [[ -f "$FAKE_DB_DIR/instance_$inst.json" ]] && cat "$FAKE_DB_DIR/instance_$inst.json" && exit 0
        exit 1
        ;;
esac
exit 0
"""


def extract_function(name: str) -> str:
    text = DEPLOY_SH.read_text()
    m = re.search(rf"^{name}\(\) \{{\n.*?^\}}\n", text, re.MULTILINE | re.DOTALL)
    assert m, f"{name}() not found in deploy.sh"
    return m.group(0)


@pytest.fixture
def fake_cli(tmp_path):
    bindir = tmp_path / "bin"
    bindir.mkdir()
    fake = bindir / "databricks"
    fake.write_text(FAKE_DATABRICKS)
    fake.chmod(fake.stat().st_mode | stat.S_IXUSR)
    state = tmp_path / "state"
    state.mkdir()
    (state / "calls.log").write_text("")

    class Cli:
        dir = state
        bin = bindir

        def app(self, name, creator, state_="ACTIVE"):
            (state / f"app_{name}.json").write_text(
                json.dumps({"name": name, "creator": creator, "status": {"state": state_}})
            )

        def instance(self, name, creator):
            (state / f"instance_{name}.json").write_text(json.dumps({"name": name, "creator": creator}))

        def apps_list(self, apps):
            (state / "apps_list.json").write_text(json.dumps(apps))

        def calls(self):
            return (state / "calls.log").read_text().splitlines()

        def matching(self, prefix):
            return [c for c in self.calls() if c.startswith(prefix)]

    return Cli()


def run_bash(cli, body, functions, env=None):
    """Run `body` in bash with the named deploy.sh functions + print helpers loaded."""
    helpers = "\n".join(
        extract_function(n)
        for n in ["print_step", "print_success", "print_warning", "print_error", *functions]
    )
    script = (
        "set -e\n"
        "GREEN=;YELLOW=;RED=;BLUE=;CYAN=;BOLD=;NC=\n"
        "PYTHON_BIN=python3\n"
        f"CURRENT_USER={ME}\n"
        "PROFILE_FLAG=''\n"
        "sleep() { :; }\n"
        f"{helpers}\n{body}\n"
    )
    full_env = {
        "PATH": f"{cli.bin}:{os.environ['PATH']}",
        "FAKE_DB_DIR": str(cli.dir),
        "DATABRICKS_CONFIG_FILE": "/dev/null",
        "HOME": str(cli.dir),
    }
    full_env.update(env or {})
    return subprocess.run(["bash", "-c", script], capture_output=True, text=True, env=full_env, timeout=60)


DEPLOY_FUNCS = [
    "assert_owned_by_me",
    "refuse_foreign_resource",
    "wait_for_app_deletion",
    "remove_preexisting_resources",
]
APP_COLLISION = "Error: failed to create app: app with name vibe-app already exists"


def test_foreign_creator_blocks_every_delete(fake_cli):
    fake_cli.app("vibe-app", OTHER)
    r = run_bash(
        fake_cli,
        f'APP_NAME=vibe-app; LAKEBASE_MODE=provisioned; DEPLOY_OUTPUT="{APP_COLLISION}"\nremove_preexisting_resources',
        DEPLOY_FUNCS,
    )
    assert r.returncode != 0, r.stdout
    assert fake_cli.matching("apps delete") == []
    assert OTHER in r.stdout
    assert "app.name" in r.stdout


def test_unreadable_creator_is_treated_as_not_owned(fake_cli):
    # no app_vibe-app.json -> `apps get` fails -> creator unknown
    r = run_bash(
        fake_cli,
        f'APP_NAME=vibe-app; LAKEBASE_MODE=provisioned; DEPLOY_OUTPUT="{APP_COLLISION}"\nremove_preexisting_resources',
        DEPLOY_FUNCS,
    )
    assert r.returncode != 0
    assert fake_cli.matching("apps delete") == []


def test_foreign_lakebase_instance_is_not_deleted(fake_cli):
    fake_cli.instance("vibe-db", OTHER)
    out = "Error: failed to create database_instance: instance vibe-db already exists"
    r = run_bash(
        fake_cli,
        f'APP_NAME=vibe-app; LAKEBASE_INSTANCE=vibe-db; LAKEBASE_MODE=provisioned; DEPLOY_OUTPUT="{out}"\nremove_preexisting_resources',
        DEPLOY_FUNCS,
    )
    assert r.returncode != 0
    assert fake_cli.matching("api delete") == []


def test_instance_delete_only_in_provisioned_mode(fake_cli):
    fake_cli.instance("vibe-db", ME)
    out = "Error: failed to create database_instance: instance vibe-db already exists"
    r = run_bash(
        fake_cli,
        f'APP_NAME=vibe-app; LAKEBASE_INSTANCE=vibe-db; LAKEBASE_MODE=autoscaling; DEPLOY_OUTPUT="{out}"\nremove_preexisting_resources',
        DEPLOY_FUNCS,
    )
    assert r.returncode == 0, r.stdout + r.stderr
    assert fake_cli.matching("api delete") == []


def test_capitalised_failed_to_create_app_is_detected(fake_cli):
    """The CLI prints `Failed to create app` with a capital F; the guard must still fire."""
    fake_cli.app("vibe-app", OTHER)
    out = "Error: Failed to create app vibe-app: already exists"
    r = run_bash(
        fake_cli,
        f'APP_NAME=vibe-app; LAKEBASE_MODE=provisioned; DEPLOY_OUTPUT="{out}"\nremove_preexisting_resources',
        DEPLOY_FUNCS,
    )
    assert r.returncode != 0
    assert OTHER in r.stdout  # ownership was actually checked, not skipped


def test_wait_for_app_deletion_asks_for_json(fake_cli):
    run_bash(fake_cli, "wait_for_app_deletion vibe-app", ["wait_for_app_deletion"])
    gets = fake_cli.matching("apps get")
    assert gets and all("--output json" in g for g in gets)
