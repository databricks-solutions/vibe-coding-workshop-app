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


def run_bash(cli, body, functions, env=None, force=False, cwd=None):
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
        "TARGET=user\n"
        f"FORCE_RECREATE={'true' if force else 'false'}\n"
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
    return subprocess.run(["bash", "-c", script], capture_output=True, text=True, env=full_env, timeout=60, cwd=cwd)


DEPLOY_FUNCS = [
    "assert_owned_by_me",
    "refuse_foreign_resource",
    "require_force_recreate",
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


def test_own_app_without_force_recreate_is_not_deleted(fake_cli):
    fake_cli.app("vibe-app", ME)
    r = run_bash(
        fake_cli,
        f'APP_NAME=vibe-app; LAKEBASE_MODE=provisioned; DEPLOY_OUTPUT="{APP_COLLISION}"\nremove_preexisting_resources',
        DEPLOY_FUNCS,
    )
    assert r.returncode != 0
    assert fake_cli.matching("apps delete") == []
    assert "--force-recreate" in r.stdout


def test_own_app_with_force_recreate_is_deleted(fake_cli):
    fake_cli.app("vibe-app", ME.upper())  # creator compare is case-insensitive
    r = run_bash(
        fake_cli,
        f'APP_NAME=vibe-app; LAKEBASE_MODE=provisioned; DEPLOY_OUTPUT="{APP_COLLISION}"\nremove_preexisting_resources',
        DEPLOY_FUNCS,
        force=True,
    )
    assert r.returncode == 0, r.stdout + r.stderr
    assert fake_cli.matching("apps delete") == ["apps delete vibe-app"]


def test_own_instance_needs_force_recreate_too(fake_cli):
    fake_cli.instance("vibe-db", ME)
    out = "Error: failed to create database_instance: instance vibe-db already exists"
    body = f'APP_NAME=vibe-app; LAKEBASE_INSTANCE=vibe-db; LAKEBASE_MODE=provisioned; DEPLOY_OUTPUT="{out}"\nremove_preexisting_resources'
    r = run_bash(fake_cli, body, DEPLOY_FUNCS)
    assert r.returncode != 0
    assert fake_cli.matching("api delete") == []
    r = run_bash(fake_cli, body, DEPLOY_FUNCS, force=True)
    assert r.returncode == 0, r.stdout + r.stderr
    assert fake_cli.matching("api delete") == ["api delete /api/2.0/database/instances/vibe-db"]


def test_instance_delete_only_in_provisioned_mode(fake_cli):
    fake_cli.instance("vibe-db", ME)
    out = "Error: failed to create database_instance: instance vibe-db already exists"
    r = run_bash(
        fake_cli,
        f'APP_NAME=vibe-app; LAKEBASE_INSTANCE=vibe-db; LAKEBASE_MODE=autoscaling; DEPLOY_OUTPUT="{out}"\nremove_preexisting_resources',
        DEPLOY_FUNCS,
        force=True,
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


STALE_FUNCS = ["assert_owned_by_me", "require_force_recreate", "cleanup_stale_apps"]


def _two_creator_workspace(cli):
    cli.apps_list(
        [
            {"name": "mine-crashed", "creator": ME, "status": {"state": "CRASHED"}},
            {"name": "mine-running", "creator": ME, "status": {"state": "RUNNING"}},
            {"name": "theirs-crashed", "creator": OTHER, "status": {"state": "CRASHED"}},
            {"name": "current-app", "creator": ME, "status": {"state": "CRASHED"}},
        ]
    )
    cli.app("mine-crashed", ME, "CRASHED")
    cli.app("theirs-crashed", OTHER, "CRASHED")


def test_cleanup_stale_apps_only_deletes_own_crashed_apps(fake_cli):
    _two_creator_workspace(fake_cli)
    r = run_bash(fake_cli, "cleanup_stale_apps current-app", STALE_FUNCS, force=True)
    assert r.returncode == 0, r.stdout + r.stderr
    assert fake_cli.matching("apps delete") == ["apps delete mine-crashed"]
    assert "theirs-crashed" not in r.stdout


def test_cleanup_stale_apps_without_force_recreate_deletes_nothing(fake_cli):
    _two_creator_workspace(fake_cli)
    r = run_bash(fake_cli, "cleanup_stale_apps current-app", STALE_FUNCS)
    assert r.returncode != 0
    assert fake_cli.matching("apps delete") == []
    assert "mine-crashed" in r.stdout and "--force-recreate" in r.stdout
    assert "theirs-crashed" not in r.stdout


def test_cleanup_stale_apps_counts_only_successful_deletes(fake_cli):
    _two_creator_workspace(fake_cli)
    (fake_cli.dir / "delete_fails_mine-crashed").touch()
    r = run_bash(fake_cli, "cleanup_stale_apps current-app", STALE_FUNCS, force=True)
    assert r.returncode == 1, r.stdout
    assert "Deleted 0" not in r.stdout
    assert "could not be deleted" in r.stdout


def test_cleanup_stale_apps_with_only_foreign_apps_deletes_nothing(fake_cli):
    fake_cli.apps_list([{"name": "theirs-crashed", "creator": OTHER, "status": {"state": "CRASHED"}}])
    r = run_bash(fake_cli, "cleanup_stale_apps current-app", STALE_FUNCS, force=True)
    assert r.returncode == 1
    assert fake_cli.matching("apps delete") == []


def _functions(text):
    return {
        m.group(1): m.group(0)
        for m in re.finditer(r"^(\w+)\(\) \{\n.*?^\}\n", text, re.MULTILINE | re.DOTALL)
    }


def test_every_delete_follows_an_ownership_check():
    text = DEPLOY_SH.read_text()
    funcs = _functions(text)
    delete_re = re.compile(
        r"^\s*(?:if\s+!?\s*)?databricks\s+(?:apps\s+delete|api\s+delete\s+\S*database/instances)"
    )

    # Outside any function there must be no delete at all.
    top_level = text
    for body in funcs.values():
        top_level = top_level.replace(body, "")
    assert not [
        line
        for line in top_level.splitlines()
        if delete_re.search(line) and not line.lstrip().startswith("#")
    ]

    checked = 0
    for name, body in funcs.items():
        lines = [line for line in body.splitlines() if not line.lstrip().startswith("#")]
        for i, line in enumerate(lines):
            if delete_re.search(line):
                checked += 1
                assert any("assert_owned_by_me" in prev for prev in lines[:i]), (
                    f"{name}: delete without a prior assert_owned_by_me"
                )
    assert checked >= 2


def test_vibe2value_deploy_forwards_force_recreate_only_when_set(monkeypatch):
    import argparse
    import importlib.util

    spec = importlib.util.spec_from_file_location("vibe2value_under_test", REPO_ROOT / "scripts" / "vibe2value.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    seen = []
    monkeypatch.setattr(mod, "load_config", lambda: {})
    monkeypatch.setattr(mod, "preflight_lakebase_name", lambda c: c)
    monkeypatch.setattr(mod, "_run_sh", lambda sh, args, cwd=None: seen.append(list(args)) or subprocess.CompletedProcess(args, 0))

    def deploy(**kw):
        ns = argparse.Namespace(full=True, watch=False, tables=False, skip_build=False, target="", **kw)
        with pytest.raises(SystemExit):
            mod.cmd_deploy(ns)
        return seen[-1]

    assert "--force-recreate" not in deploy(force_recreate=False)
    assert "--force-recreate" in deploy(force_recreate=True)
    src = (REPO_ROOT / "scripts" / "vibe2value.py").read_text()
    assert 'p_deploy.add_argument(\n        "--force-recreate"' in src
    install_src = src[src.index("def cmd_install") :]
    install_src = install_src[: install_src.index("\ndef ", 10)]
    assert "force-recreate" not in install_src


# --- Lakebase host must be present after a full deploy (Refs #172) -------------------------

HOST_FUNCS = ["app_yaml_uses_lakebase", "wait_for_lakebase_host", "fail_if_lakebase_host_missing"]
APP_YAML = """env:
  - name: USE_LAKEBASE
    value: "{use}"
  - name: LAKEBASE_HOST
    value: ""
"""
# Stub: the host shows up on discovery call number $HOST_APPEARS_ON (never when unset/0).
DISCOVER_STUB = """
discover_lakebase_host() {
    local n=$(( $(cat "$FAKE_DB_DIR/discover_calls" 2>/dev/null || echo 0) + 1 ))
    echo "$n" > "$FAKE_DB_DIR/discover_calls"
    TARGET_LAKEBASE_HOST=""
    if [[ "${HOST_APPEARS_ON:-0}" -gt 0 && $n -ge $HOST_APPEARS_ON ]]; then
        TARGET_LAKEBASE_HOST="vibe.lakebase.example.com"
    fi
}
"""
HOST_BODY = DISCOVER_STUB + """
TARGET_LAKEBASE_HOST=""
if ! wait_for_lakebase_host; then
    fail_if_lakebase_host_missing
    echo "CONTINUED_WITHOUT_HOST"
else
    echo "HOST=$TARGET_LAKEBASE_HOST"
fi
"""


def _host_run(fake_cli, tmp_path, use_lakebase, appears_on):
    (tmp_path / "app.yaml").write_text(APP_YAML.format(use="true" if use_lakebase else "false"))
    r = run_bash(
        fake_cli,
        HOST_BODY,
        HOST_FUNCS,
        env={"LAKEBASE_DISCOVERY_RETRY_SECONDS": "0", "HOST_APPEARS_ON": str(appears_on)},
        cwd=tmp_path,
    )
    calls = int((fake_cli.dir / "discover_calls").read_text())
    return r, calls


def test_empty_lakebase_host_after_polling_fails_the_deploy(fake_cli, tmp_path):
    r, calls = _host_run(fake_cli, tmp_path, use_lakebase=True, appears_on=0)
    assert r.returncode == 1, r.stdout + r.stderr
    assert calls == 6  # bounded: polled the full budget, then gave up
    assert "CONTINUED_WITHOUT_HOST" not in r.stdout
    assert "./vibe2value deploy --full" in r.stdout and "list-endpoints" in r.stdout


def test_lakebase_host_appearing_on_second_poll_succeeds(fake_cli, tmp_path):
    r, calls = _host_run(fake_cli, tmp_path, use_lakebase=True, appears_on=2)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "HOST=vibe.lakebase.example.com" in r.stdout
    assert calls == 2


def test_empty_host_is_tolerated_when_lakebase_is_off(fake_cli, tmp_path):
    r, _ = _host_run(fake_cli, tmp_path, use_lakebase=False, appears_on=0)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "CONTINUED_WITHOUT_HOST" in r.stdout


def test_post_bundle_discovery_is_wired_to_polling_and_the_failure_guard():
    text = DEPLOY_SH.read_text()
    block = text[text.index('print_step "Updating app.yaml with Lakebase connection details..."') :]
    block = block[: block.index('if [[ "$BUNDLE_ONLY" == true ]]')]
    assert "wait_for_lakebase_host" in block
    assert block.index("fail_if_lakebase_host_missing") < block.index("Could not get Lakebase host")
