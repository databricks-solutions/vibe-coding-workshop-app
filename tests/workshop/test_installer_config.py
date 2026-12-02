"""Installer config handling: user-config.yaml parsing/saving (#175), the
Lakebase-name preflight (#174) and project-id validation (#55).

Offline only: every config lives under tmp_path, the databricks CLI is never run.
"""

import builtins
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = REPO_ROOT / "scripts"
EXAMPLE = REPO_ROOT / "user-config.yaml.example"
DEPLOY_SH = SCRIPTS / "deploy.sh"


@pytest.fixture
def v2v(tmp_path, monkeypatch):
    """vibe2value imported as a module, with CONFIG_PATH pointing into tmp_path."""
    monkeypatch.syspath_prepend(str(SCRIPTS))
    spec = importlib.util.spec_from_file_location("vibe2value_under_test", SCRIPTS / "vibe2value.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    monkeypatch.setattr(mod, "CONFIG_PATH", tmp_path / "user-config.yaml")
    monkeypatch.setattr(mod, "PROJECT_ROOT", tmp_path)
    return mod


@pytest.fixture
def example_cfg(v2v):
    shutil.copy(EXAMPLE, v2v.CONFIG_PATH)
    return v2v.CONFIG_PATH


def _block_yaml(monkeypatch):
    real_import = builtins.__import__

    def fake_import(name, *a, **kw):
        if name == "yaml" or name.startswith("yaml."):
            raise ImportError("PyYAML unavailable (simulated)")
        return real_import(name, *a, **kw)

    monkeypatch.setattr(builtins, "__import__", fake_import)


def _assert_example_parses_clean(config):
    assert config["workspace"]["profile"] == ""
    assert config["workspace"]["host"] == "https://your-workspace.cloud.databricks.com"
    assert config["lakebase"]["mode"] == "autoscaling"
    assert config["lakebase"]["create_catalog"] == "false"
    assert config["lakebase"]["min_cu"] == "0.5"
    assert config["database"]["backend"] == "lakebase"
    assert config["app"]["analysis_endpoint"] == ""
    assert config["_metadata"]["created_resources"] == []
    assert config["_metadata"]["target"] == "user"
    assert config["branding"]["primary_color"] == ""


# 1 ---------------------------------------------------------------------------
def test_example_parses_clean(v2v, example_cfg):
    _assert_example_parses_clean(v2v.load_config())


# 2 ---------------------------------------------------------------------------
def _old_load_config(path):
    """Verbatim copy of the pre-#175 hand parser, kept as a regression oracle."""
    config = {}
    current_section = None
    with open(path) as f:
        for line in f:
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            if stripped.endswith(":") and not stripped.startswith("-"):
                current_section = stripped[:-1].strip()
                config[current_section] = {}
            elif ":" in stripped and current_section is not None:
                key, _, value = stripped.partition(":")
                key = key.strip()
                value = value.strip().strip('"').strip("'")
                if value == "[]":
                    value = []
                config[current_section][key] = value
    return config


OLD_FORMAT = '''# =============================================================================
# Vibe Coding Workshop - User Configuration
# =============================================================================

workspace:
  host: "https://adb-1.azuredatabricks.net"
  profile: "my-profile"

lakebase:
  mode: "provisioned"
  instance_name: "mcp-vibe-workshop-lb"
  create_catalog: "true"
  min_cu: "0.5"
  max_cu: "2"
  endpoint_name: ""

app:
  name: "mcp-vibe-coding-workshop-app"

branding:
  company_name: "Acme & Sons #1"
  primary_color: "#00274D"

_metadata:
  installed_at: "2026-01-01T00:00:00+00:00"
  target: "user"
  created_resources: []
'''


def test_matches_old_parser_on_comment_free_file(v2v, tmp_path, monkeypatch):
    v2v.CONFIG_PATH.write_text(OLD_FORMAT)
    oracle = _old_load_config(v2v.CONFIG_PATH)
    assert v2v.load_config() == oracle
    _block_yaml(monkeypatch)
    assert v2v.load_config() == oracle


def test_old_save_format_round_trips_through_new_loader(v2v):
    cfg = {"lakebase": {"mode": "autoscaling", "min_cu": "0.5"}, "_metadata": {"created_resources": []}}
    v2v.save_config(cfg)  # no file yet: fresh write in the generated format
    assert v2v.CONFIG_PATH.read_text().startswith("# ====")
    assert v2v.load_config() == cfg == _old_load_config(v2v.CONFIG_PATH)


def test_scalars_are_coerced_to_the_old_types(v2v):
    v2v.CONFIG_PATH.write_text(
        "lakebase:\n  create_catalog: true\n  min_cu: 0.5\n  max_cu: 2\n  warehouse:\n  nothing: null\n"
        "top_level_scalar: 1\n"
    )
    assert v2v.load_config() == {
        "lakebase": {"create_catalog": "true", "min_cu": "0.5", "max_cu": "2", "warehouse": "", "nothing": ""}
    }


# 3 ---------------------------------------------------------------------------
def test_no_pyyaml_fallback_parses_example_clean(v2v, example_cfg, monkeypatch):
    with_yaml = v2v.load_config()
    _block_yaml(monkeypatch)
    without_yaml = v2v.load_config()
    _assert_example_parses_clean(without_yaml)
    assert without_yaml == with_yaml


def test_fallback_keeps_hash_inside_quotes(v2v, monkeypatch):
    v2v.CONFIG_PATH.write_text('branding:\n  primary_color: "#00274D"   # brand\n  note: a#b # c\n')
    _block_yaml(monkeypatch)
    assert v2v.load_config() == {"branding": {"primary_color": "#00274D", "note": "a#b"}}


# 4 ---------------------------------------------------------------------------
def test_save_config_preserves_comments_and_changes_only_target(v2v, example_cfg):
    before = example_cfg.read_text().splitlines()
    config = v2v.load_config()
    config["lakebase"]["mode"] = "provisioned"
    config["app"]["git_repo_url"] = "https://example.com/r.git"
    v2v.save_config(config)
    after = example_cfg.read_text().splitlines()

    new_line = '  git_repo_url: "https://example.com/r.git"'
    assert after.count(new_line) == 1
    after_wo_new = [l for l in after if l != new_line]
    assert len(after_wo_new) == len(before)
    changed = [(b, a) for b, a in zip(before, after_wo_new) if b != a]
    assert len(changed) == 1
    assert changed[0][1].startswith('  mode: "provisioned"')
    assert changed[0][1].endswith('# "autoscaling" (default, scale-to-zero) or "provisioned" (fixed CU)')
    assert after.index(new_line) > after.index("app:")
    # every original comment line / inline comment is still there
    assert [l for l in before if l.lstrip().startswith("#")] == [l for l in after if l.lstrip().startswith("#")]
    reloaded = v2v.load_config()
    assert reloaded == config


def test_save_config_unchanged_config_is_byte_identical(v2v, example_cfg):
    before = example_cfg.read_bytes()
    v2v.save_config(v2v.load_config())
    assert example_cfg.read_bytes() == before


def test_save_config_appends_new_section_and_keeps_unknown_keys(v2v, example_cfg):
    config = v2v.load_config()
    del config["tags"]["custom_tags"]  # not in the dict -> must stay in the file
    config["extra"] = {"k": "v"}
    v2v.save_config(config)
    text = example_cfg.read_text()
    assert '  custom_tags: ""' in text
    assert text.rstrip().endswith('extra:\n  k: "v"')
    assert v2v.load_config()["extra"] == {"k": "v"}


# 5 ---------------------------------------------------------------------------
def test_merge_config_keeps_unprompted_keys(v2v, example_cfg):
    existing = v2v.load_config()
    existing["app"]["analysis_endpoint"] = "databricks-claude-opus-4"
    existing["app"]["git_repo_url"] = "https://example.com/r.git"
    updates = {
        "app": {"name": "new-app", "serving_endpoint": "ep"},
        "lakebase": {"mode": "autoscaling"},
    }
    merged = v2v.merge_config(existing, updates)
    assert merged["app"]["analysis_endpoint"] == "databricks-claude-opus-4"
    assert merged["app"]["git_repo_url"] == "https://example.com/r.git"
    assert merged["app"]["name"] == "new-app"
    assert merged["database"]["backend"] == "lakebase"
    assert merged["lakebase"]["instance_name"] == existing["lakebase"]["instance_name"]
    assert existing["app"]["name"] != "new-app"  # inputs are not mutated

    v2v.save_config(merged)
    assert v2v.load_config()["app"]["analysis_endpoint"] == "databricks-claude-opus-4"


# 6 ---------------------------------------------------------------------------
def _detected_mode(tmp_path, lakebase_lines):
    (tmp_path / "user-config.yaml").write_text("lakebase:\n" + lakebase_lines)
    src = DEPLOY_SH.read_text()
    m = re.search(r'DETECTED_MODE=\$\(\$PYTHON_BIN -c "\n(.*?)\n" 2>/dev/null\)', src, re.S)
    assert m, "mode detector not found in deploy.sh"
    script = f'PROJECT_ROOT="{tmp_path}"\nPYTHON_BIN="{sys.executable}"\nDETECTED_MODE=$($PYTHON_BIN -c "\n{m.group(1)}\n")\necho "$DETECTED_MODE"\n'
    r = subprocess.run(["bash", "-c", script], capture_output=True, text=True, check=True)
    return r.stdout.strip()


@pytest.mark.parametrize(
    "line, expected",
    [
        ('  mode: "provisioned"   # fixed CU\n', "provisioned"),
        ("  mode: provisioned   # fixed CU\n", "provisioned"),
        ("  mode: 'provisioned'\n", "provisioned"),
        ('  mode: "autoscaling"   # "provisioned" is the other one\n', "autoscaling"),
    ],
)
def test_deploy_sh_mode_detector_ignores_inline_comments(tmp_path, line, expected):
    assert _detected_mode(tmp_path, line) == expected


# 7 ---------------------------------------------------------------------------
def _write_state(root, target, project_ids):
    d = root / ".databricks" / "bundle" / target
    d.mkdir(parents=True)
    state = {
        f"resources.postgres_projects.p{i}": {
            "__id__": f"projects/{pid}",
            "state": {"display_name": "x", "project_id": pid},
        }
        for i, pid in enumerate(project_ids)
    }
    state["resources.apps.a"] = {"__id__": "an-app", "state": {"name": "an-app"}}
    (d / "resources.json").write_text(json.dumps({"state_version": 2, "state": state}))


@pytest.fixture
def pf(v2v, monkeypatch):
    """Preflight harness: stubs the project probe, the CLI and cmd_configure."""
    h = type("H", (), {})()
    h.taken = {}  # slug -> probe result (absent => free)
    h.probes = []
    h.configured = []
    h.cli = []
    monkeypatch.setattr(v2v, "_lakebase_project_taken", lambda slug, profile: (h.probes.append(slug), h.taken.get(slug))[1])
    monkeypatch.setattr(v2v, "cmd_configure", lambda args, config=None: h.configured.append(config))

    def fake_run(argv, **kw):
        h.cli.append(argv)
        raise OSError("databricks CLI must not run in tests")

    monkeypatch.setattr(v2v, "_run_cmd", fake_run)
    monkeypatch.setattr(sys.stdin, "isatty", lambda: False)
    h.v2v = v2v
    return h


def _cfg(name, mode="autoscaling", target="user"):
    return {
        "workspace": {"host": "https://h", "profile": ""},
        "lakebase": {"mode": mode, "instance_name": name},
        "_metadata": {"target": target},
    }


def test_preflight_keeps_name_when_bundle_owns_project(pf, v2v):
    _write_state(v2v.PROJECT_ROOT, "user", ["v2vdb"])
    v2v.CONFIG_PATH.write_text('lakebase:\n  mode: "autoscaling"\n  instance_name: "v2vdb"   # keep\n')
    before = v2v.CONFIG_PATH.read_bytes()
    pf.taken["v2vdb"] = {"deleted": False, "purge_time": ""}
    cfg = _cfg("v2vdb")
    out = v2v.preflight_lakebase_name(cfg)
    assert out["lakebase"]["instance_name"] == "v2vdb"
    assert v2v.CONFIG_PATH.read_bytes() == before
    assert pf.configured == []
    assert pf.probes == ["v2vdb"]  # no -vN candidates probed


def test_preflight_renames_foreign_project_to_v2(pf, v2v):
    _write_state(v2v.PROJECT_ROOT, "user", ["something-else"])
    v2v.CONFIG_PATH.write_text('lakebase:\n  mode: "autoscaling"\n  instance_name: "v2vdb"\n')
    pf.taken["v2vdb"] = {"deleted": False, "purge_time": ""}
    out = v2v.preflight_lakebase_name(_cfg("v2vdb"))
    assert out["lakebase"]["instance_name"] == "v2vdb-v2"
    assert 'instance_name: "v2vdb-v2"' in v2v.CONFIG_PATH.read_text()
    assert len(pf.configured) == 1


def test_preflight_renames_owned_project_in_retention_window(pf, v2v):
    _write_state(v2v.PROJECT_ROOT, "user", ["v2vdb"])
    v2v.CONFIG_PATH.write_text('lakebase:\n  mode: "autoscaling"\n  instance_name: "v2vdb"\n')
    pf.taken["v2vdb"] = {"deleted": True, "purge_time": "2026-12-09T00:00:00Z"}
    out = v2v.preflight_lakebase_name(_cfg("v2vdb"))
    assert out["lakebase"]["instance_name"] == "v2vdb-v2"
    assert len(pf.configured) == 1


def test_preflight_uses_bundle_summary_when_state_file_missing(pf, v2v, monkeypatch):
    v2v.CONFIG_PATH.write_text('lakebase:\n  mode: "autoscaling"\n  instance_name: "v2vdb"\n')
    pf.taken["v2vdb"] = {"deleted": False, "purge_time": ""}
    summary = {"resources": {"postgres_projects": {"p": {"id": "projects/v2vdb"}}}}

    def fake_run(argv, **kw):
        pf.cli.append(argv)
        return subprocess.CompletedProcess(argv, 0, stdout=json.dumps(summary), stderr="")

    monkeypatch.setattr(v2v, "_run_cmd", fake_run)
    out = v2v.preflight_lakebase_name(_cfg("v2vdb"), "dev")
    assert out["lakebase"]["instance_name"] == "v2vdb"
    assert pf.cli == [["databricks", "bundle", "summary", "--output", "json", "--target", "dev"]]
    assert pf.configured == []


def test_preflight_treats_failed_ownership_checks_as_foreign(pf, v2v):
    v2v.CONFIG_PATH.write_text('lakebase:\n  mode: "autoscaling"\n  instance_name: "v2vdb"\n')
    pf.taken["v2vdb"] = {"deleted": False, "purge_time": ""}
    out = v2v.preflight_lakebase_name(_cfg("v2vdb"))  # no state file, CLI raises
    assert out["lakebase"]["instance_name"] == "v2vdb-v2"


# 7 (cont.) project-id validation (#55) -----------------------------------------
def test_preflight_rejects_invalid_project_id_before_probing(pf, v2v):
    with pytest.raises(SystemExit) as exc:
        v2v.preflight_lakebase_name(_cfg("v2v_db"))
    assert exc.value.code == 1
    assert pf.probes == [] and pf.cli == [] and pf.configured == []


@pytest.mark.parametrize("name", ["v2vdb", "mcp-vibe-workshop-lb", "a", "a1", "a" * 63])
def test_preflight_accepts_valid_project_ids(pf, v2v, name):
    assert v2v.preflight_lakebase_name(_cfg(name))["lakebase"]["instance_name"] == name
    assert pf.probes == [name]


@pytest.mark.parametrize("name", ["v2v_db", "1abc", "-abc", "abc-", "Abc", "a" * 64, "", "a b"])
def test_project_id_pattern_rejects(v2v, name):
    assert not v2v._LAKEBASE_PROJECT_ID_RE.match(name)


def test_preflight_skips_validation_for_provisioned(pf, v2v):
    out = v2v.preflight_lakebase_name(_cfg("Some_Instance", mode="provisioned"))
    assert out["lakebase"]["instance_name"] == "Some_Instance"
    assert pf.probes == []


# 8 create_catalog default (#176) -----------------------------------------------
# configure/render must default create_catalog to "false" like install does, so a
# config without the key renders no database_catalogs block.
def test_render_flags_default_create_catalog_off_when_key_missing(v2v):
    flags = v2v.render_flags({"lakebase": {"mode": "provisioned"}})
    assert flags["CREATE_CATALOG"] is False
    assert flags["LAKEBASE_PROVISIONED"] is True


def test_render_flags_explicit_true_enables_create_catalog(v2v):
    assert v2v.render_flags({"lakebase": {"create_catalog": "true"}})["CREATE_CATALOG"] is True


def test_render_flags_explicit_false_disables_create_catalog(v2v):
    assert v2v.render_flags({"lakebase": {"create_catalog": "false"}})["CREATE_CATALOG"] is False
