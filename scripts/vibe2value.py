#!/usr/bin/env python3
"""
vibe2value CLI - Installer and deployment tool for Vibe Coding Workshop App.

Commands:
    install     Interactive first-time setup and deploy
    configure   Regenerate config files from templates (no deploy)
    deploy      Deploy code changes (default: code-only)
    doctor      Validate prerequisites and configuration
    uninstall   Tear down all provisioned resources
"""

import argparse
import json
import ntpath
import os
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = PROJECT_ROOT / "user-config.yaml"

sys.path.insert(0, str(Path(__file__).resolve().parent))
from brand_extractor import (
    extract_brand_assets,
    hex_to_hsl,
    looks_like_valid_url,
    _normalise_color,
    _redact_url,
    _try_brandcolorcode,
)

# Length caps applied at the prompt boundary (defense-in-depth: also enforced
# by _yaml_safe on save and by extract_brand_assets internally).
_BRAND_NAME_PROMPT_CAP = 200
_BRAND_HEX_PROMPT_CAP = 32


def _yaml_safe(v):
    """Make a value safe to store in our simple double-quoted YAML format.

    The custom YAML serializer in save_config writes values as
    ``  key: "value"``.  If *value* contains an unescaped double quote,
    embedded newline, or control character, parsing breaks (or worse: it
    could be used to inject an additional YAML key).  This helper neutralises
    those cases without losing meaningful information:

        * ``"`` is replaced with ``'`` (companies don't usually have double
          quotes in their names; apostrophes are preserved).
        * CR/LF are replaced with a single space.
        * Other ASCII control characters are stripped.
        * Length is capped at 500 characters.

    Non-string inputs are coerced to ``str``.  Returns ``""`` on any error.
    """
    try:
        if v is None:
            return ""
        s = str(v).replace('"', "'").replace("\r", "").replace("\n", " ")
        s = "".join(c for c in s if ord(c) >= 0x20 or c == "\t")
        return s[:500]
    except Exception:
        return ""

# ---------------------------------------------------------------------------
# Cross-platform subprocess helpers
# ---------------------------------------------------------------------------
# On Windows, `subprocess.run(["npm", ...], shell=False)` raises FileNotFoundError
# because `npm` is `npm.cmd` and CreateProcessW does not consult PATHEXT.
# Resolving the command via `shutil.which()` returns the full path including the
# real extension, which CreateProcessW accepts.
#
# Bash scripts cannot be executed natively by Windows; we explicitly invoke them
# through bash (Git Bash on Windows, /bin/bash on POSIX) so the shebang doesn't
# matter to the OS loader.

IS_WINDOWS = os.name == "nt"


def _resolve_exe(name: str):
    """Return the full path of `name` on PATH, honoring Windows PATHEXT."""
    return shutil.which(name)


def _is_wsl_bash_shim(path):
    """True for the WSL launchers that `where bash` finds before Git Bash.

    C:\\Windows\\System32\\bash.exe and the WindowsApps alias both start WSL,
    which then mangles Windows paths (`/bin/bash: C:Windows...: No such file`).
    """
    low = path.lower().replace("/", "\\")
    return "\\windowsapps\\" in low or low.endswith("\\system32\\bash.exe")


def _find_windows_bash():
    """Locate Git Bash on Windows, never a WSL launcher. None if absent."""
    candidates = []
    override = os.environ.get("VIBE_BASH")
    if override:
        candidates.append(override)
    for var, rel in (
        ("ProgramFiles", "Git\\bin\\bash.exe"),
        ("ProgramFiles", "Git\\usr\\bin\\bash.exe"),
        ("ProgramFiles(x86)", "Git\\bin\\bash.exe"),
        ("LocalAppData", "Programs\\Git\\bin\\bash.exe"),
    ):
        base = os.environ.get(var)
        if base:
            candidates.append(ntpath.join(base, rel))
    git = shutil.which("git")
    if git:
        # ...\Git\cmd\git.exe -> ...\Git\bin\bash.exe
        git_root = ntpath.dirname(ntpath.dirname(git))
        candidates.append(ntpath.join(git_root, "bin", "bash.exe"))
    for cand in candidates:
        if os.path.exists(cand):
            return cand
    found = shutil.which("bash")
    if found and not _is_wsl_bash_shim(found):
        return found
    return None


def _find_bash():
    """Return the path to bash for invoking .sh scripts, or None.

    On POSIX we prefer /bin/bash to mirror the existing `#!/bin/bash` shebang
    behavior exactly, falling back to PATH lookup only if /bin/bash is absent
    (e.g. NixOS-style installs). On Windows we look for Git Bash explicitly
    (VIBE_BASH override, standard install dirs, next to git.exe) and only then
    PATH, rejecting the WSL launchers.
    """
    if not IS_WINDOWS:
        if Path("/bin/bash").exists():
            return "/bin/bash"
        return shutil.which("bash")
    return _find_windows_bash()


def _run_cmd(argv, **kwargs):
    """subprocess.run wrapper that resolves argv[0] to a full path.

    On POSIX this is functionally equivalent to subprocess.run(argv, ...) since
    execvp does its own PATH lookup. On Windows it makes .cmd / .bat shims like
    npm.cmd executable through CreateProcessW (which does not search PATHEXT).
    """
    resolved = _resolve_exe(argv[0]) or argv[0]
    return subprocess.run([resolved, *argv[1:]], **kwargs)


def _run_sh(script_path, script_args, **kwargs):
    """Run a .sh script via bash on any OS.

    Always invokes bash explicitly so the script runs on Windows where the
    OS loader cannot honor the shebang.
    """
    bash = _find_bash()
    if not bash:
        msg = (
            "Git Bash not found. On Windows the deploy step needs bash.exe "
            "(ships with Git for Windows; set VIBE_BASH to its full path if needed); git.exe on PATH is not enough because "
            "bash.exe is in a separate folder (usually C:\\Program Files\\Git\\bin). "
            "Install Git for Windows (winget install Git.Git) and reopen your terminal."
            if IS_WINDOWS
            else "bash not found at /bin/bash or on PATH."
        )
        raise RuntimeError(msg)
    return subprocess.run([bash, str(script_path), *script_args], **kwargs)

# Tag all Databricks CLI calls with the workshop identity for centralized tracking
_version_file = PROJECT_ROOT / "VERSION"
os.environ.setdefault(
    "DATABRICKS_USER_AGENT_EXTRA",
    f"vibe-to-value-workshop/{_version_file.read_text().strip() if _version_file.is_file() else '0.0.0'}",
)
TEMPLATES = {
    "app.yaml": PROJECT_ROOT / "app.yaml.template",
    "databricks.yml": PROJECT_ROOT / "databricks.yml.template",
    "seed_sql": PROJECT_ROOT / "db" / "lakebase" / "dml_seed" / "03_seed_workshop_parameters.sql.template",
}

GREEN = "\033[0;32m"
YELLOW = "\033[1;33m"
RED = "\033[0;31m"
BLUE = "\033[0;34m"
CYAN = "\033[0;36m"
BOLD = "\033[1m"
NC = "\033[0m"


def info(msg):
    print(f"{CYAN}> {msg}{NC}")


def success(msg):
    print(f"{GREEN}  [ok] {msg}{NC}")


def warn(msg):
    print(f"{YELLOW}  [warn] {msg}{NC}")


def error(msg):
    print(f"{RED}  [error] {msg}{NC}")


def header(msg):
    print(f"\n{BOLD}{BLUE}{'=' * 60}{NC}")
    print(f"{BOLD}{BLUE}  {msg}{NC}")
    print(f"{BOLD}{BLUE}{'=' * 60}{NC}\n")


def step(current: int, total: int, msg: str):
    bar_width = 30
    filled = int(bar_width * current / total)
    bar = f"{'█' * filled}{'░' * (bar_width - filled)}"
    print(f"\n{BOLD}{CYAN}  [{current}/{total}] {bar} {msg}{NC}\n")


# ---------------------------------------------------------------------------
# YAML helpers (PyYAML when available, simple key: value parsing otherwise)
# ---------------------------------------------------------------------------

def _strip_inline_comment(text: str) -> str:
    """Drop a trailing ``# comment`` from a YAML scalar line.

    A ``#`` only starts a comment when it is outside quotes and at the start
    of the text or preceded by whitespace (so ``#00274D`` inside quotes and
    ``a#b`` survive)."""
    quote = None
    for i, ch in enumerate(text):
        if quote:
            if ch == quote:
                quote = None
        elif ch in ('"', "'"):
            quote = ch
        elif ch == "#" and (i == 0 or text[i - 1].isspace()):
            return text[:i].rstrip()
    return text.rstrip()


def _coerce_config_value(value):
    """Map a parsed YAML value onto the types the installer has always used:
    strings for scalars (bool -> "true"/"false", None -> ""), lists stay lists."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if value is None:
        return ""
    if isinstance(value, list):
        return value
    return str(value)


def _parse_config_text_simple(text: str) -> dict:
    """Hand parser for the flat two-level user-config.yaml (no PyYAML needed)."""
    config = {}
    current_section = None
    for line in text.splitlines():
        stripped = _strip_inline_comment(line.strip())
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


def _parse_config_text(text: str) -> dict:
    """Parse user-config.yaml text into {section: {key: str | list}}.

    Uses yaml.safe_load when PyYAML is importable and the text is valid YAML;
    otherwise the hand parser. Both return the same shape and types."""
    try:
        import yaml
        data = yaml.safe_load(text)
    except Exception:
        return _parse_config_text_simple(text)
    if not isinstance(data, dict):
        return {}
    config = {}
    for section, values in data.items():
        if values is None:
            config[str(section)] = {}
        elif isinstance(values, dict):
            config[str(section)] = {str(k): _coerce_config_value(v) for k, v in values.items()}
    return config


def load_config() -> dict:
    """Load user-config.yaml into a nested dict."""
    if not CONFIG_PATH.exists():
        return {}
    return _parse_config_text(CONFIG_PATH.read_text())


def _format_config_value(v) -> str:
    if isinstance(v, list):
        if not v:
            return "[]"
        return "[" + ", ".join(f'"{_yaml_safe(i)}"' for i in v) + "]"
    return f'"{_yaml_safe(v)}"'


def _split_value_comment(rest: str):
    """Split the text after ``key:`` into (value, whitespace + comment)."""
    value = _strip_inline_comment(rest)
    tail = rest[len(value):]
    return value, tail


_CONFIG_HEADER_LINES = [
    "# =============================================================================",
    "# Vibe Coding Workshop - User Configuration",
    "# =============================================================================",
    "# Generated by vibe2value. Edit values here, then run:",
    "#   ./vibe2value configure    (regenerate config files)",
    "#   ./vibe2value deploy       (push code changes)",
    "#   ./vibe2value deploy --full (full infrastructure deploy)",
    "# =============================================================================",
    "",
]


def _render_config_section(section: str, values) -> list:
    lines = [f"{section}:"]
    if isinstance(values, dict):
        for k, v in values.items():
            lines.append(f"  {k}: {_format_config_value(v)}")
    return lines


def _update_config_text(text: str, config: dict) -> str:
    """Return *text* with *config*'s values applied in place.

    Comments, blank lines, ordering and keys/sections not in *config* are kept;
    a line is only rewritten when its parsed value differs. New keys go at the
    end of their section, new sections at the end of the file."""
    old = _parse_config_text(text)
    lines = text.split("\n")
    trailing_nl = text.endswith("\n")
    if trailing_nl:
        lines.pop()

    # Locate each top-level section and the key lines inside it.
    sections = {}  # name -> {"header": idx, "last": idx, "keys": {key: idx}}
    current = None
    for idx, line in enumerate(lines):
        body = line.strip()
        if not body or body.startswith("#"):
            continue
        if not line[:1].isspace() and _strip_inline_comment(body).endswith(":"):
            name = _strip_inline_comment(body)[:-1].strip()
            current = sections.setdefault(name, {"header": idx, "last": idx, "keys": {}})
        elif current is not None and line[:1].isspace() and ":" in body:
            key = body.partition(":")[0].strip()
            current["keys"].setdefault(key, idx)
            current["last"] = idx

    inserts = {}  # line idx -> new lines to insert after it
    new_sections = []
    for section, values in config.items():
        if not isinstance(values, dict):
            if section not in sections:
                new_sections.append(section)
            continue
        info_ = sections.get(section)
        if info_ is None:
            new_sections.append(section)
            continue
        for key, val in values.items():
            idx = info_["keys"].get(key)
            if idx is None:
                inserts.setdefault(info_["last"], []).append(f"  {key}: {_format_config_value(val)}")
                continue
            if old.get(section, {}).get(key) == _coerce_config_value(val):
                continue
            line = lines[idx]
            indent = line[: len(line) - len(line.lstrip())]
            rest = line.partition(":")[2].lstrip()
            _, tail = _split_value_comment(rest)
            lines[idx] = f"{indent}{key}: {_format_config_value(val)}{tail}"

    out = []
    for idx, line in enumerate(lines):
        out.append(line)
        out.extend(inserts.get(idx, []))
    for section in new_sections:
        if out and out[-1].strip():
            out.append("")
        out.extend(_render_config_section(section, config[section]))
    return "\n".join(out) + "\n"


def save_config(config: dict):
    """Write config dict to user-config.yaml.

    An existing file is updated in place (comments, ordering and unknown keys
    survive); a missing file is written fresh in the generated format."""
    if CONFIG_PATH.exists():
        text = _update_config_text(CONFIG_PATH.read_text(), config)
    else:
        lines = list(_CONFIG_HEADER_LINES)
        for section, values in config.items():
            lines.extend(_render_config_section(section, values))
            lines.append("")
        text = "\n".join(lines) + "\n"
    with open(CONFIG_PATH, "w") as f:
        f.write(text)


def merge_config(existing: dict, updates: dict) -> dict:
    """Overlay *updates* onto *existing* section by section so keys the caller
    doesn't set (e.g. app.analysis_endpoint) are preserved."""
    merged = {section: dict(values) if isinstance(values, dict) else values
              for section, values in existing.items()}
    for section, values in updates.items():
        if isinstance(values, dict) and isinstance(merged.get(section), dict):
            merged[section].update(values)
        else:
            merged[section] = values
    return merged


def get_placeholder_map(config: dict) -> dict:
    """Map __PLACEHOLDER__ tokens to config values."""
    ws = config.get("workspace", {})
    lb = config.get("lakebase", {})
    app = config.get("app", {})
    user = config.get("user", {})
    tags = config.get("tags", {})
    meta = config.get("_metadata", {})
    branding = config.get("branding", {})
    target = meta.get("target", "development")
    return {
        "__WORKSPACE_HOST__": ws.get("host", ""),
        "__WORKSPACE_URL__": ws.get("host", "").rstrip("/") + "/",
        "__WORKSPACE_ORG_ID__": ws.get("org_id", ""),
        "__LAKEBASE_INSTANCE_NAME__": lb.get("instance_name", ""),
        "__LAKEBASE_CATALOG__": lb.get("catalog", ""),
        "__LAKEBASE_SCHEMA__": lb.get("schema", ""),
        "__LAKEBASE_HOST__": "",  # discovered at deploy time
        "__LAKEBASE_USER__": user.get("email", ""),
        "__LAKEBASE_UC_CATALOG__": lb.get("uc_catalog", lb.get("catalog", "") + "_lakebase"),
        "__APP_NAME__": app.get("name", ""),
        "__SERVING_ENDPOINT__": app.get("serving_endpoint", "databricks-claude-sonnet-5-5"),
        "__IDEATE_ANALYSIS_ENDPOINT__": app.get("analysis_endpoint", ""),
        "__DEFAULT_WAREHOUSE__": lb.get("warehouse", ""),
        "__ENDPOINT_NAME__": lb.get("endpoint_name", ""),
        "__LAKEBASE_MODE__": lb.get("mode", "autoscaling"),
        "__TAG_PROJECT__": tags.get("project", "vibe_coding_workshop"),
        "__TAG_ENVIRONMENT__": tags.get("environment", "") or target,
        "__TAG_MANAGED_BY__": tags.get("managed_by", "vibe2value"),
        "__TAG_CUSTOM__": tags.get("custom_tags", ""),
        "__DEPLOYER_EMAIL__": user.get("email", ""),
        "__INSTALLER_VERSION__": meta.get("installer_version", "2.0.0"),
        "__COMPANY_BRAND_URL__": branding.get("customer_url", ""),
        "__COMPANY_NAME__": branding.get("company_name", ""),
        "__COMPANY_PRIMARY_COLOR__": branding.get("primary_color", ""),
        "__COMPANY_SECONDARY_COLOR__": branding.get("secondary_color", ""),
        "__COMPANY_ACCENT_COLOR__": branding.get("accent_color", ""),
        "__COMPANY_LOGO_URL__": branding.get("logo_url", ""),
    }


# ---------------------------------------------------------------------------
# Template rendering
# ---------------------------------------------------------------------------

def render_template(template_path: Path, output_path: Path, placeholders: dict,
                    flags: dict | None = None):
    """Replace __PLACEHOLDER__ tokens and process conditional blocks.

    Conditional blocks use the syntax:
        # __IF_FLAG_NAME__
        ... content ...
        # __ENDIF_FLAG_NAME__

    If flags["FLAG_NAME"] is truthy, the content (and markers) are kept.
    If falsy, the entire block including markers is removed.
    """
    content = template_path.read_text()
    if flags:
        import re as _re
        for flag_name, enabled in flags.items():
            pattern = (
                rf"^[^\S\n]*#\s*__IF_{flag_name}__\s*\n"
                rf"(.*?)"
                rf"^[^\S\n]*#\s*__ENDIF_{flag_name}__\s*\n"
            )
            if enabled:
                content = _re.sub(pattern, r"\1", content, flags=_re.MULTILINE | _re.DOTALL)
            else:
                content = _re.sub(pattern, "", content, flags=_re.MULTILINE | _re.DOTALL)
    for token, value in placeholders.items():
        content = content.replace(token, value)
    output_path.write_text(content)
    return output_path


# ---------------------------------------------------------------------------
# Prerequisites
# ---------------------------------------------------------------------------

MIN_DATABRICKS_CLI_VERSION = (0, 287, 0)


def _which_any(*names):
    """Return (canonical_name, full_path) for the first name found on PATH, else None."""
    for n in names:
        path = shutil.which(n)
        if path:
            return n, path
    return None


def check_prerequisites() -> bool:
    """Check that required tools are installed."""
    all_ok = True
    # On POSIX we keep the strict python3-only requirement (today's behavior).
    # On Windows the python.org / winget installer ships only `python.exe`, so
    # we accept either name there.
    python_names = ("python3", "python") if IS_WINDOWS else ("python3",)
    checks = [
        (python_names, "Python 3"),
        (("node",), "Node.js"),
        (("npm",), "npm"),
        (("databricks",), "Databricks CLI"),
    ]
    for names, label in checks:
        found = _which_any(*names)
        if not found:
            error(f"{label}: NOT FOUND")
            all_ok = False
            continue
        cmd_used, _ = found
        version = ""
        try:
            # _run_cmd resolves Windows .cmd shims (e.g. npm -> npm.cmd) so the
            # version probe doesn't silently fail on Windows.
            result = _run_cmd([cmd_used, "--version"], capture_output=True, text=True, timeout=10)
            version = result.stdout.strip().split("\n")[0] if result.stdout else ""
        except Exception:
            pass
        success(f"{label}: {version}")

        if cmd_used == "databricks" and version:
            import re as _re
            m = _re.search(r"v?(\d+)\.(\d+)\.(\d+)", version)
            if m:
                cli_ver = tuple(int(x) for x in m.groups())
                if cli_ver < MIN_DATABRICKS_CLI_VERSION:
                    min_str = ".".join(str(x) for x in MIN_DATABRICKS_CLI_VERSION)
                    error(
                        f"Databricks CLI {version} is too old. "
                        f"Lakebase Autoscaling requires v{min_str}+. "
                        f"Update with: brew upgrade databricks  (macOS) "
                        f"or  curl -fsSL https://raw.githubusercontent.com/databricks/setup-cli/main/install.sh | sh"
                    )
                    all_ok = False

    # Windows-only: the deploy pipeline shells out to bash scripts via _run_sh.
    # Surface a clear error early instead of a cryptic FileNotFoundError later.
    if IS_WINDOWS:
        if _find_bash():
            success("bash: found (Git Bash)")
        else:
            error(
                "bash: Git Bash NOT FOUND (Git Bash is required). The deploy step runs .sh scripts via "
                "Git Bash (bash.exe), which ships with Git for Windows. Set VIBE_BASH to "
                "its full path if it is installed somewhere unusual. Note: having "
                "git.exe on PATH is not enough -- bash.exe lives in a separate folder "
                "(usually C:\\Program Files\\Git\\bin) that some Git installs leave off "
                "PATH. Install/repair Git for Windows: winget install Git.Git  "
                "(or run: powershell -ExecutionPolicy Bypass -File scripts\\install-prerequisites.ps1), "
                "then reopen your terminal."
            )
            all_ok = False

    return all_ok


def check_auth(profile: str = "") -> dict:
    """Check Databricks CLI authentication, return user info."""
    cmd = ["databricks", "current-user", "me", "--output", "json"]
    if profile:
        cmd.extend(["--profile", profile])
    try:
        result = _run_cmd(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode == 0:
            user_info = json.loads(result.stdout)
            return user_info
    except Exception:
        pass
    return {}


def _detect_headless() -> tuple:
    """Best-effort detection of environments without a usable browser.

    Returns ``(is_headless, reason)``. The detector is intentionally biased
    toward declaring "headless": a false positive prints a help message and
    exits 1 (recoverable via ``VIBE2VALUE_FORCE_BROWSER=1``), whereas a
    false negative lets ``databricks auth login`` hang on its
    ``localhost:8020`` callback that cannot be reached from a browser on
    another device.

    Detection signals, in priority order:
      * Explicit overrides: ``VIBE2VALUE_FORCE_BROWSER`` (off),
        ``VIBE2VALUE_NO_BROWSER_AUTH`` (on).
      * Definitive: generic ``CI`` flag; well-known CI markers
        (``GITHUB_ACTIONS`` etc.); Databricks Apps container env vars.
      * Strong: ``DATABRICKS_RUNTIME_VERSION`` (set inside all Databricks
        compute); Linux session with no ``DISPLAY``/``WAYLAND_DISPLAY``;
        non-TTY stdin.

    Pure function: reads only ``os.environ``, ``sys.platform`` and
    ``sys.stdin.isatty()``. Safe to call from any context; all exceptions
    are caught and treated as "not headless".
    """
    truthy = ("1", "true", "yes")

    try:
        if os.environ.get("VIBE2VALUE_FORCE_BROWSER", "").lower() in truthy:
            return False, ""
        if os.environ.get("VIBE2VALUE_NO_BROWSER_AUTH", "").lower() in truthy:
            return True, "VIBE2VALUE_NO_BROWSER_AUTH is set"

        if os.environ.get("CI", "").lower() in truthy:
            return True, "CI=true (running in a CI system)"
        for v in ("GITHUB_ACTIONS", "GITLAB_CI", "CIRCLECI", "JENKINS_URL",
                  "BUILDKITE", "TF_BUILD", "TEAMCITY_VERSION"):
            if os.environ.get(v):
                return True, f"{v} is set (CI system detected)"
        if os.environ.get("DATABRICKS_APP_PORT") or os.environ.get("DATABRICKS_APP_NAME"):
            return True, "running inside a Databricks App container"

        if os.environ.get("DATABRICKS_RUNTIME_VERSION"):
            return True, ("DATABRICKS_RUNTIME_VERSION is set "
                          "(running inside Databricks compute)")
        if sys.platform.startswith("linux"):
            if not os.environ.get("DISPLAY") and not os.environ.get("WAYLAND_DISPLAY"):
                return True, ("no DISPLAY / WAYLAND_DISPLAY on Linux "
                              "(no graphical session)")
        if not sys.stdin.isatty():
            return True, "stdin is not a TTY (non-interactive invocation)"
    except Exception:
        return False, ""

    return False, ""


def discover_profile(host: str) -> str:
    """Find the Databricks CLI profile that matches a workspace host URL.

    When multiple profiles point to the same host, prefer a named profile
    over the generic 'DEFAULT' profile.
    """
    try:
        result = _run_cmd(
            ["databricks", "auth", "profiles", "--output", "json"],
            capture_output=True, text=True, timeout=15,
        )
        if result.returncode == 0:
            data = json.loads(result.stdout)
            profiles = data.get("profiles", data) if isinstance(data, dict) else data
            host_clean = host.rstrip("/").lower()
            matches = []
            for p in profiles:
                p_host = (p.get("host", "") or "").rstrip("/").lower()
                if p_host == host_clean:
                    matches.append(p.get("name", ""))
            if matches:
                named = [m for m in matches if m.upper() != "DEFAULT"]
                return named[0] if named else matches[0]
    except Exception:
        pass
    return ""



# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------

def _run_deploy(phase_flags: list, config: dict, label: str, step_num: int,
                total: int) -> int:
    """Run deploy.sh with the given flags. Returns exit code."""
    deploy_sh = PROJECT_ROOT / "scripts" / "deploy.sh"
    target = config.get("_metadata", {}).get("target", "user")
    profile = config.get("workspace", {}).get("profile", "")
    args = ["--target", target] + phase_flags
    if profile:
        args.extend(["--profile", profile])
    result = _run_sh(deploy_sh, args, cwd=PROJECT_ROOT)
    if result.returncode != 0:
        print()
        header("INSTALL FAILED")
        error(f"Failed at step {step_num}/{total}: {label}")
        print(f"  Your configuration is saved in {CYAN}user-config.yaml{NC}.")
        print(f"  Fix the issue above, then run {CYAN}./vibe2value deploy --full{NC} to retry.")
        print()
        sys.exit(result.returncode)
    return result.returncode


def cmd_install(args):
    """Interactive first-time setup and deploy."""
    TOTAL = 7
    header("VIBE2VALUE INSTALL")

    # ── Step 1: Prerequisites ─────────────────────────────────────────
    step(1, TOTAL, "Checking prerequisites")
    if not check_prerequisites():
        error("Missing prerequisites. Please install the tools above and retry.")
        sys.exit(1)

    # ── Step 2: Workspace URL ─────────────────────────────────────────
    step(2, TOTAL, "Workspace connection")
    existing_config = load_config()
    default_host = existing_config.get("workspace", {}).get("host", "")

    if default_host:
        host = input(f"  Databricks workspace URL [{default_host}]: ").strip() or default_host
    else:
        host = input("  Databricks workspace URL: ").strip()

    if not host:
        error("Workspace URL is required.")
        sys.exit(1)
    host = host.rstrip("/")
    if not host.startswith("https://"):
        host = "https://" + host

    # ── Step 3: Authenticate ──────────────────────────────────────────
    step(3, TOTAL, "Authenticating")
    profile = existing_config.get("workspace", {}).get("profile", "")
    user_info = check_auth(profile) if profile else {}

    # Ambient-credential fallback: if the pinned profile failed (stale, not
    # present on this machine, etc.) try resolving via env vars before
    # declaring the environment headless. This is what makes the installer
    # work transparently inside a Databricks App container, where the
    # platform injects DATABRICKS_HOST / DATABRICKS_TOKEN /
    # DATABRICKS_CLIENT_ID automatically. Also catches any other host that
    # exports DATABRICKS_* variables (CI runners with secrets, dev shells
    # with `databricks auth env`, etc.).
    if not user_info:
        ambient = check_auth("")  # no --profile: respects DATABRICKS_* env vars
        if ambient:
            if profile:
                info(f"Using ambient Databricks credentials from environment "
                     f"(saved profile '{profile}' is not usable on this machine).")
            else:
                info("Using ambient Databricks credentials from environment.")
            user_info = ambient
            profile = ""  # propagate to deploy.sh so it also uses env vars

    # Fail fast in headless environments (Databricks Web Terminal, notebook
    # %sh, SSH session, CI runner, Databricks Apps container, piped runs,
    # ...) before attempting browser OAuth. The CLI's `databricks auth login`
    # uses a `localhost:8020` redirect_uri that a browser on any other
    # device cannot reach, so the login would hang indefinitely. This
    # applies whether or not stdin is a TTY -- the localhost callback
    # can't reach this machine either way. Override with
    # VIBE2VALUE_FORCE_BROWSER=1 for the rare laptop case where detection
    # is wrong (e.g. stray DATABRICKS_RUNTIME_VERSION export).
    if not user_info:
        headless, headless_reason = _detect_headless()
        if headless:
            error(f"Not authenticated and the environment looks headless "
                  f"({headless_reason}).")
            print( "  Browser OAuth uses a localhost:8020 callback that cannot")
            print( "  be reached from a browser on another device. Configure")
            print( "  credentials and re-run with one of:")
            print(f"    1. export DATABRICKS_HOST={host}")
            print( "       export DATABRICKS_TOKEN=dapi…")
            print( "    2. databricks configure --token --profile <name>")
            print( "    3. ~/.databrickscfg block with client_id/client_secret "
                   "(service-principal M2M)")
            print( "  To force the browser flow anyway: VIBE2VALUE_FORCE_BROWSER=1")
            sys.exit(1)

    if not user_info:
        info("Opening browser for authentication...")
        auth_cmd = ["databricks", "auth", "login", "--host", host]
        _run_cmd(auth_cmd)
        profile = discover_profile(host)
        user_info = check_auth(profile)

    if not user_info:
        error("Authentication failed. Run 'databricks auth login --host <URL>' manually.")
        sys.exit(1)

    email = user_info.get("userName", "")
    success(f"Authenticated as: {email}")
    if profile:
        success(f"Using CLI profile: {profile}")

    # ── Step 4: Configure resources ───────────────────────────────────
    step(4, TOTAL, "Configure resources")
    defaults = {
        # "mcp-" prefixed: this branch enables the MCP mount by default, so a fresh install
        # is the MCP workshop variant. The prefix isolates the app + Lakebase from a plain
        # vibe-coding-workshop-app deployment (see user-config.yaml.example). 28 chars, within
        # the 2-30 app-name limit enforced below.
        "app_name": existing_config.get("app", {}).get("name", "mcp-vibe-coding-workshop-app"),
        "instance_name": existing_config.get("lakebase", {}).get("instance_name", "mcp-vibe-workshop-lb"),
        "catalog": existing_config.get("lakebase", {}).get("catalog", "vibe_coding_workshop_catalog"),
        "schema": existing_config.get("lakebase", {}).get("schema", "vibe_coding_workshop"),
        "endpoint": existing_config.get("app", {}).get("serving_endpoint", "databricks-claude-sonnet-5-5"),
        "warehouse": existing_config.get("lakebase", {}).get("warehouse", ""),
        "lakebase_mode": existing_config.get("lakebase", {}).get("mode", "autoscaling"),
        "min_cu": existing_config.get("lakebase", {}).get("min_cu", "0.5"),
        "max_cu": existing_config.get("lakebase", {}).get("max_cu", "2"),
        "brand_url": existing_config.get("branding", {}).get("customer_url", ""),
    }

    while True:
        app_name = input(f"  App name [{defaults['app_name']}]: ").strip() or defaults["app_name"]
        if len(app_name) < 2 or len(app_name) > 30:
            print(f"  [error] App name must be 2-30 characters (got {len(app_name)}). Please try again.")
            continue
        if not all(c.isalnum() or c == '-' for c in app_name):
            print("  [error] App name can only contain letters, numbers, and hyphens. Please try again.")
            continue
        break

    # Lakebase mode selection
    default_mode = defaults["lakebase_mode"]
    mode_prompt = f"  Lakebase mode - (a)utoscaling or (p)rovisioned [{default_mode}]: "
    mode_input = input(mode_prompt).strip().lower()
    if mode_input in ("a", "autoscaling"):
        lakebase_mode = "autoscaling"
    elif mode_input in ("p", "provisioned"):
        lakebase_mode = "provisioned"
    else:
        lakebase_mode = default_mode

    instance_label = "Lakebase project" if lakebase_mode == "autoscaling" else "Lakebase instance"
    while True:
        instance_name = input(f"  {instance_label} [{defaults['instance_name']}]: ").strip() or defaults["instance_name"]
        if lakebase_mode == "autoscaling" and not _LAKEBASE_PROJECT_ID_RE.match(instance_name):
            print(f"  [error] Invalid Lakebase project id '{instance_name}': {_LAKEBASE_PROJECT_ID_HINT}. Please try again.")
            continue
        break

    if lakebase_mode == "autoscaling":
        min_cu = input(f"  Min CU (minimum 0.5) [{defaults['min_cu']}]: ").strip() or defaults["min_cu"]
        max_cu = input(f"  Max CU [{defaults['max_cu']}]: ").strip() or defaults["max_cu"]
    else:
        min_cu = defaults["min_cu"]
        max_cu = defaults["max_cu"]

    catalog = input(f"  Catalog [{defaults['catalog']}]: ").strip() or defaults["catalog"]
    create_catalog = existing_config.get("lakebase", {}).get("create_catalog", "false").lower() == "true"
    endpoint = input(f"  Model endpoint [{defaults['endpoint']}]: ").strip() or defaults["endpoint"]

    # Optional: customer website URL for branding
    # ------------------------------------------------------------------
    # Branding pipeline (purely additive, fully fault-isolated):
    #   1. Read the URL the user typed (any non-empty value is preserved
    #      as customer_url even if extraction returns nothing).
    #   2. Attempt site-based extraction (UA-hardened, SSRF-guarded).
    #   3. Show what was found, then offer two optional override prompts:
    #        - Company display name (default = extracted or humanised domain)
    #        - Primary brand color hex (default = extracted, often empty)
    #      Both prompts accept blank to skip; both are wrapped in absolute
    #      exception guards so a broken stdin never aborts the install.
    # The customer URL stored in user-config.yaml -> seeded into
    # workshop_parameters.company_brand_url is ALWAYS the user-typed URL,
    # never a brandcolorcode.com URL.
    # ------------------------------------------------------------------
    brand_url_input = (
        input(f"  Customer website URL for branding, e.g. www.databricks.com (optional) [{defaults['brand_url']}]: ").strip()
        or defaults["brand_url"]
    )
    brand_url = ""
    brand_extracted = {}
    if brand_url_input:
        # Cap user-typed URL length to a sane bound before doing anything else
        brand_url_input = brand_url_input[:2048]
        url_candidate = brand_url_input if brand_url_input.startswith("http") else "https://" + brand_url_input

        # ------------------------------------------------------------------
        # Quick validation: the URL that lands in workshop_parameters MUST be
        # a real, safe URL.  ``looks_like_valid_url`` checks scheme +
        # hostname shape + SSRF / scheme-injection guards.  If it fails, we
        # warn, store nothing, and skip extraction + override prompts.  This
        # is the ONLY gate between user input and the workshop_parameters
        # row -- the value we assign to ``brand_url`` below is exactly what
        # the user typed (with ``https://`` prepended if they omitted it).
        # ------------------------------------------------------------------
        if not looks_like_valid_url(url_candidate):
            warn(
                f"{brand_url_input!r} does not look like a valid URL "
                "(expected something like 'www.databricks.com'). Skipping branding."
            )
            brand_url = ""
            brand_extracted = {}
        else:
            # Preserve the user-typed URL unconditionally so it lands in
            # branding.customer_url -> __COMPANY_BRAND_URL__ -> workshop_parameters
            # even when extraction is fully blocked.  This fixes the
            # "both pipelines populated empty" bug from the previous installer.
            brand_url = url_candidate
            info(f"Extracting brand assets from {_redact_url(url_candidate)}...")
            try:
                brand_extracted = extract_brand_assets(url_candidate) or {}
            except Exception:
                warn("Could not reach or parse the website; continuing with defaults.")
                brand_extracted = {}

            # Report what extraction found (user can override below)
            try:
                success(
                    f"Brand extracted: name={brand_extracted.get('company_name') or '(none)'!r}, "
                    f"logo={'yes' if brand_extracted.get('logo_url') else 'no'}, "
                    f"colors={'yes' if brand_extracted.get('primary_color') else 'no'}"
                )
            except Exception:
                pass

            # Optional override prompts.  Wrapped in absolute exception guards
            # so a broken stdin / unexpected error never aborts the install.
            try:
                extracted_name = brand_extracted.get("company_name", "") or ""
                name_default = extracted_name[:_BRAND_NAME_PROMPT_CAP]
                name_prompt = (
                    f"  Company display name, e.g. Databricks [{name_default}]: "
                    if name_default
                    else "  Company display name, e.g. Databricks (optional): "
                )
                company_input = input(name_prompt).strip()[:_BRAND_NAME_PROMPT_CAP]
                name_was_overridden = False
                if company_input:
                    if company_input != extracted_name:
                        name_was_overridden = True
                    brand_extracted["company_name"] = company_input
                elif name_default:
                    brand_extracted["company_name"] = name_default

                # If the user supplied a better/longer company name (e.g. typed
                # "American Airlines" instead of accepting "Aa"), AND we still
                # have no primary color, re-attempt the curated brandcolorcode
                # lookup with the corrected name.  This unlocks color extraction
                # for WAF-blocked sites whose 2-char humanised domain was too
                # short for the title-validation gate inside extract_brand_assets.
                try:
                    if (
                        name_was_overridden
                        and not brand_extracted.get("primary_color")
                        and brand_extracted.get("company_name")
                    ):
                        extra_colors = _try_brandcolorcode(brand_extracted["company_name"])
                        if extra_colors:
                            brand_extracted["primary_color"] = extra_colors[0]
                            if len(extra_colors) >= 2 and not brand_extracted.get("secondary_color"):
                                brand_extracted["secondary_color"] = extra_colors[1]
                            if len(extra_colors) >= 3 and not brand_extracted.get("accent_color"):
                                brand_extracted["accent_color"] = extra_colors[2]
                            info(f"Found curated brand colors for {brand_extracted['company_name']!r}.")
                except Exception:
                    pass

                color_default = brand_extracted.get("primary_color", "") or ""
                color_prompt = (
                    f"  Primary brand color hex, e.g. #C8102E (optional) [{color_default}]: "
                    if color_default else
                    "  Primary brand color hex, e.g. #C8102E (optional): "
                )
                color_input = input(color_prompt).strip()[:_BRAND_HEX_PROMPT_CAP]
                if color_input:
                    try:
                        normalized = _normalise_color(color_input)
                        if normalized:
                            brand_extracted["primary_color"] = normalized
                        else:
                            warn(f"Invalid hex color {color_input!r}; keeping previous value.")
                    except Exception:
                        warn("Could not parse color input; keeping previous value.")
            except (KeyboardInterrupt, EOFError):
                # User control -- must propagate so Ctrl+C still aborts the install
                raise
            except Exception:
                warn("Skipping branding prompts due to unexpected error; install continues.")

    # ── Step 5: Save configuration ────────────────────────────────────
    step(5, TOTAL, "Saving configuration & generating files")
    target = existing_config.get("_metadata", {}).get("target", "user")
    config = merge_config(existing_config, {
        "workspace": {
            "host": host,
            "profile": profile,
        },
        "lakebase": {
            "mode": lakebase_mode,
            "instance_name": instance_name,
            "catalog": catalog,
            "create_catalog": "true" if create_catalog else "false",
            "schema": defaults["schema"],
            "database": "databricks_postgres",
            "warehouse": defaults["warehouse"],
            "uc_catalog": catalog.replace("_catalog", "_lakebase") if "_catalog" in catalog else catalog + "_lakebase",
            "min_cu": min_cu,
            "max_cu": max_cu,
            "endpoint_name": "",
        },
        "app": {
            "name": app_name,
            "serving_endpoint": endpoint,
        },
        "user": {
            "email": email,
        },
        "tags": {
            "project": existing_config.get("tags", {}).get("project", "vibe_coding_workshop"),
            "environment": "",
            "managed_by": "vibe2value",
            "custom_tags": existing_config.get("tags", {}).get("custom_tags", ""),
        },
        "branding": {
            "customer_url": brand_url,
            "company_name": brand_extracted.get("company_name", ""),
            "logo_url": brand_extracted.get("logo_url", ""),
            "primary_color": brand_extracted.get("primary_color", ""),
            "secondary_color": brand_extracted.get("secondary_color", ""),
            "accent_color": brand_extracted.get("accent_color", ""),
        },
        "_metadata": {
            "installed_at": datetime.now(timezone.utc).isoformat(),
            "installer_version": "2.0.0",
            "target": target,
            "created_resources": [],
        },
    })

    save_config(config)
    success(f"Saved {CONFIG_PATH.name}")
    cmd_configure(args, config=config)
    config = preflight_lakebase_name(config)  # avoid autoscaling name-retention collisions

    # ── Step 6: Build frontend ────────────────────────────────────────
    step(6, TOTAL, "Building frontend")
    tsc = PROJECT_ROOT / "node_modules" / ".bin" / ("tsc.cmd" if IS_WINDOWS else "tsc")
    dist = PROJECT_ROOT / "dist"

    # Honor the user's configured npm registry over the lockfile's baked host, so
    # customers (public npmjs) and restricted networks (an org mirror set in their
    # own .npmrc/env) both resolve packages. NPM_CONFIG_OMIT="" ensures dev deps
    # (typescript/vite) install even under a global omit=dev / NODE_ENV=production.
    npm_env = {**os.environ, "NPM_CONFIG_REPLACE_REGISTRY_HOST": "always", "NPM_CONFIG_OMIT": ""}
    info("Installing frontend dependencies...")
    _run_cmd(["npm", "install", "--include=dev"], cwd=PROJECT_ROOT, env=npm_env)

    if tsc.exists():
        info("Running npm build...")
        if _run_cmd(["npm", "run", "build"], cwd=PROJECT_ROOT).returncode != 0:
            error("Frontend build failed")
            sys.exit(1)
        success("Frontend built")
    elif dist.is_dir() and any(dist.iterdir()):
        warn("npm dependencies incomplete (registry unreachable?) - using existing dist/ build.")
    else:
        error("Frontend dependencies did not install and no prebuilt dist/ exists.\n"
              "  If your network blocks the public npm registry, point npm at your\n"
              "  organization's mirror:  npm config set registry <your-registry-url>\n"
              "  then re-run. (Customers on open networks need no change.)")
        sys.exit(1)

    # ── Step 7: Full deploy ─────────────────────────────────────────
    step(7, TOTAL, "Deploying to Databricks")
    info("Running full deployment (infrastructure, code, permissions, tables)...")
    info("This may take several minutes on first deploy...")
    _run_deploy([], config, "Full deploy", 7, TOTAL)
    success("Deployment complete")

    # ── Done ──────────────────────────────────────────────────────────
    print()
    header("INSTALL COMPLETE")
    step(TOTAL, TOTAL, "Done!")
    print(f"  {GREEN}All {TOTAL} steps completed successfully.{NC}")
    print()
    print(f"  {BOLD}Next time you make changes:{NC}")
    print(f"    {CYAN}./vibe2value deploy{NC}        Code-only deploy")
    print(f"    {CYAN}./vibe2value deploy --full{NC}  Full infrastructure deploy")
    print(f"    {CYAN}./vibe2value doctor{NC}         Validate your setup")
    print()


def render_flags(config: dict) -> dict:
    """Template flags derived from user-config. A missing create_catalog means off, same as install."""
    lb = config.get("lakebase", {})
    lakebase_mode = lb.get("mode", "autoscaling")
    return {
        "CREATE_CATALOG": lb.get("create_catalog", "false").lower() == "true",
        "LAKEBASE_PROVISIONED": lakebase_mode == "provisioned",
        "LAKEBASE_AUTOSCALING": lakebase_mode == "autoscaling",
    }


def cmd_configure(args, config=None):
    """Regenerate config files from templates."""
    if config is None:
        config = load_config()
    if not config:
        error("No user-config.yaml found. Run './vibe2value install' first.")
        sys.exit(1)

    info("Rendering config files from templates...")
    placeholders = get_placeholder_map(config)
    flags = render_flags(config)

    rendered = []
    for name, tmpl_path in TEMPLATES.items():
        if not tmpl_path.exists():
            warn(f"Template not found: {tmpl_path.name}")
            continue
        if name == "seed_sql":
            out_path = tmpl_path.parent / tmpl_path.name.replace(".template", "")
        else:
            out_path = PROJECT_ROOT / name
        render_template(tmpl_path, out_path, placeholders, flags=flags)
        rendered.append(out_path.relative_to(PROJECT_ROOT))

    for r in rendered:
        success(f"Generated {r}")

    # Generate public/brand-config.json for frontend branding
    branding = config.get("branding", {})
    brand_config_path = PROJECT_ROOT / "public" / "brand-config.json"
    brand_config_path.parent.mkdir(parents=True, exist_ok=True)
    brand_json = {
        "company_name": branding.get("company_name", ""),
        "logo_url": branding.get("logo_url", ""),
        "primary_color": branding.get("primary_color", ""),
        "primary_color_hsl": hex_to_hsl(branding.get("primary_color", "")) if branding.get("primary_color") else "",
        "secondary_color": branding.get("secondary_color", ""),
        "secondary_color_hsl": hex_to_hsl(branding.get("secondary_color", "")) if branding.get("secondary_color") else "",
        "accent_color": branding.get("accent_color", ""),
        "accent_color_hsl": hex_to_hsl(branding.get("accent_color", "")) if branding.get("accent_color") else "",
    }
    brand_config_path.write_text(json.dumps(brand_json, indent=2) + "\n")
    success(f"Generated public/brand-config.json")
    print()


def _lakebase_project_taken(slug: str, profile: str):
    """Probe whether an autoscaling Lakebase project name is unavailable.

    Returns None when the name is free (or can't be determined), else a dict
    {'deleted': bool, 'purge_time': str}. A soft-deleted project stays inside a
    multi-day retention window during which its name is still reserved yet is
    invisible to list-projects and the UI -- the usual cause of Terraform's
    opaque "project slug already exists". Any probe error is treated as "free"
    so this check can never block a deploy that would otherwise succeed."""
    if not slug:
        return None
    cmd = ["databricks", "api", "get", f"/api/2.0/postgres/projects/{slug}"]
    if profile:
        cmd += ["--profile", profile]
    try:
        r = _run_cmd(cmd, capture_output=True, text=True)
    except Exception:
        return None
    if r.returncode != 0:
        return None
    try:
        data = json.loads(r.stdout or "{}")
    except (ValueError, TypeError):
        return None
    if not data.get("project_id"):
        return None
    return {"deleted": bool(data.get("delete_time")), "purge_time": data.get("purge_time", "")}


_LAKEBASE_PROJECT_ID_RE = re.compile(r"^[a-z]([a-z0-9-]{0,61}[a-z0-9])?\Z")
_LAKEBASE_PROJECT_ID_HINT = (
    "lowercase letters, numbers and hyphens only; must start with a letter; no underscores"
)


def _project_id_matches(candidate, slug: str) -> bool:
    return isinstance(candidate, str) and candidate in (slug, f"projects/{slug}")


def _lakebase_project_owned(slug: str, target: str, profile: str) -> bool:
    """True when this bundle's deployed state already owns Lakebase project *slug*.

    Looks at .databricks/bundle/<target>/resources.json first, then falls back to
    ``databricks bundle summary``. Any failure of both checks means "not owned"."""
    if not slug:
        return False
    state_file = PROJECT_ROOT / ".databricks" / "bundle" / target / "resources.json"
    try:
        state = json.loads(state_file.read_text()).get("state", {})
        for key, entry in state.items():
            if not key.startswith("resources.postgres_projects."):
                continue
            if _project_id_matches(entry.get("__id__"), slug):
                return True
            if _project_id_matches((entry.get("state") or {}).get("project_id"), slug):
                return True
        return False
    except (OSError, ValueError, AttributeError, TypeError):
        pass  # state file missing/unreadable -> ask the CLI

    cmd = ["databricks", "bundle", "summary", "--output", "json", "--target", target]
    if profile:
        cmd += ["--profile", profile]
    try:
        r = _run_cmd(cmd, capture_output=True, text=True, cwd=PROJECT_ROOT)
        if r.returncode != 0:
            return False
        projects = (json.loads(r.stdout or "{}").get("resources") or {}).get("postgres_projects") or {}
        return any(_project_id_matches(p.get("id"), slug) for p in projects.values())
    except Exception:
        return False


def preflight_lakebase_name(config: dict, target: str = "") -> dict:
    """Ensure the autoscaling Lakebase project name is free before a full deploy.

    Autoscaling project names can't be reused until Databricks purges a deleted
    project (a multi-day retention window), so an uninstall+reinstall or a retry
    after a partial deploy can fail with an opaque Terraform error. This resolves
    a free name up front: interactive users confirm/override a suggestion,
    non-interactive runs auto-select it. A name this bundle already owns (and that
    is not in a retention window) is kept. No-op for provisioned mode or when the
    name is already free; fully fault-isolated."""
    lb = config.get("lakebase", {})
    if lb.get("mode", "autoscaling") != "autoscaling":
        return config
    profile = config.get("workspace", {}).get("profile", "")
    slug = lb.get("instance_name", "")
    if not _LAKEBASE_PROJECT_ID_RE.match(slug):
        error(f"Invalid Lakebase project id '{slug}' (lakebase.instance_name in {CONFIG_PATH.name}): "
              f"{_LAKEBASE_PROJECT_ID_HINT}.")
        sys.exit(1)
    state = _lakebase_project_taken(slug, profile)
    if state is None:
        return config
    target = target or config.get("_metadata", {}).get("target", "") or "production"
    if not state["deleted"] and _lakebase_project_owned(slug, target, profile):
        info(f"Lakebase project '{slug}' already belongs to this bundle; keeping the name.")
        return config

    suggestion = f"{slug}-{int(time.time())}"
    for n in range(2, 12):
        cand = f"{slug}-v{n}"
        if _lakebase_project_taken(cand, profile) is None:
            suggestion = cand
            break

    print()
    if state["deleted"]:
        warn(f"Lakebase project name '{slug}' is in a post-delete retention window.")
        if state["purge_time"]:
            print(f"  The name frees up on {CYAN}{state['purge_time']}{NC} and can't be reused until then.")
    else:
        warn(f"Lakebase project name '{slug}' already exists in this workspace.")

    new_name = suggestion
    if sys.stdin.isatty():
        resp = input(f"  Use '{suggestion}' instead? [Enter to accept / type another name]: ").strip()
        if resp:
            new_name = resp
    else:
        info(f"Non-interactive run: auto-selecting '{suggestion}'.")

    if new_name != slug:
        config.setdefault("lakebase", {})["instance_name"] = new_name
        save_config(config)
        cmd_configure(None, config=config)
    success(f"Using Lakebase project name '{new_name}'.")
    return config


def cmd_deploy(args):
    """Deploy code changes. Default is code-only."""
    config = load_config()

    deploy_sh = PROJECT_ROOT / "scripts" / "deploy.sh"
    deploy_args = []

    # Determine target
    if config:
        ws = config.get("workspace", {})
        profile = ws.get("profile", "")

        meta = config.get("_metadata", {})
        target = getattr(args, "target", "") or meta.get("target", "") or "production"
        deploy_args.extend(["--target", target])
        if profile:
            deploy_args.extend(["--profile", profile])
    else:
        warn("No user-config.yaml found. Using deploy.sh defaults.")

    # Deploy mode
    if getattr(args, "full", False):
        if config:
            config = preflight_lakebase_name(config, target)  # avoid autoscaling name-retention collisions
    elif getattr(args, "tables", False):
        deploy_args.append("--tables-only")
    elif getattr(args, "watch", False):
        deploy_args.append("--watch")
    else:
        deploy_args.append("--code-only")
        if getattr(args, "skip_build", False):
            deploy_args.append("--skip-build")

    if getattr(args, "force_recreate", False):
        deploy_args.append("--force-recreate")

    info(f"Running: {deploy_sh} {' '.join(deploy_args)}")
    print()
    result = _run_sh(deploy_sh, deploy_args, cwd=PROJECT_ROOT)
    sys.exit(result.returncode)


def cmd_doctor(args):
    """Validate prerequisites and configuration."""
    header("VIBE2VALUE DOCTOR")
    all_ok = True

    # Prerequisites
    info("Checking prerequisites...")
    if not check_prerequisites():
        all_ok = False
    info(f"Using bash: {_find_bash() or 'not found'}")
    print()

    # Config file
    info("Checking configuration...")
    if CONFIG_PATH.exists():
        config = load_config()
        success(f"user-config.yaml exists")
        ws_host = config.get("workspace", {}).get("host", "")
        app_name = config.get("app", {}).get("name", "")
        if ws_host:
            success(f"Workspace: {ws_host}")
        else:
            warn("Workspace host not set")
            all_ok = False
        if app_name:
            success(f"App: {app_name}")
        else:
            warn("App name not set")
            all_ok = False
    else:
        warn("user-config.yaml not found (run './vibe2value install')")
        all_ok = False
    print()

    # Generated files
    info("Checking generated files...")
    for name in ["databricks.yml", "app.yaml"]:
        p = PROJECT_ROOT / name
        if p.exists():
            success(f"{name} exists")
        else:
            warn(f"{name} missing")
            all_ok = False
    print()

    # Databricks CLI auth
    info("Checking Databricks CLI authentication...")
    profile = ""
    if CONFIG_PATH.exists():
        config = load_config()
        profile = config.get("workspace", {}).get("profile", "")
    info(f"Using profile: {profile or '(default)'}")
    user_info = check_auth(profile)
    if user_info:
        success(f"Authenticated as: {user_info.get('userName', 'unknown')}")
    else:
        error("Not authenticated. Run 'databricks auth login --host <URL>'")
        all_ok = False
    print()

    if all_ok:
        print(f"{GREEN}{BOLD}All checks passed!{NC}")
    else:
        print(f"{YELLOW}{BOLD}Some checks failed. See warnings above.{NC}")

    return 0 if all_ok else 1


def cmd_uninstall(args):
    """Tear down all provisioned resources."""
    header("VIBE2VALUE UNINSTALL")

    config = load_config()
    if not config:
        error("No user-config.yaml found. Nothing to uninstall.")
        sys.exit(1)

    ws = config.get("workspace", {})
    app_cfg = config.get("app", {})
    lb = config.get("lakebase", {})
    meta = config.get("_metadata", {})

    print(f"  Workspace:  {ws.get('host', 'unknown')}")
    print(f"  App:        {app_cfg.get('name', 'unknown')}")
    print(f"  Instance:   {lb.get('instance_name', 'unknown')}")
    print(f"  Catalog:    {lb.get('catalog', 'unknown')}")
    print(f"  Schema:     {lb.get('schema', 'unknown')}")
    print()

    if getattr(args, "dry_run", False):
        info("DRY RUN: Would destroy the resources above. No changes made.")
        return

    if not getattr(args, "force", False):
        confirmation = input(f"  {RED}Type 'UNINSTALL' to confirm: {NC}")
        if confirmation != "UNINSTALL":
            print("  Aborted.")
            sys.exit(0)
    print()

    profile = ws.get("profile", "")
    profile_flag = ["--profile", profile] if profile else []
    destroy_failed = False

    def _tail(s):
        s = (s or "").strip()
        return s.splitlines()[-1] if s else "unknown error"

    # Step 1: Drop tables (best-effort; Step 3 also removes them with the bundle)
    if not getattr(args, "keep_data", False):
        info("Step 1: Dropping Lakebase tables...")
        setup_lakebase_sh = PROJECT_ROOT / "scripts" / "setup-lakebase.sh"
        drop_env = {**os.environ, "DATABRICKS_HOST": ws.get("host", "")}
        if profile:
            drop_env["DATABRICKS_CONFIG_PROFILE"] = profile  # match deploy.sh so CLI auth resolves
        # Uninstall is an explicit, confirmed destroy: opt in to setup-lakebase.sh's
        # destructive guard (D-35). The schema is the one rendered into app.yaml.
        drop_env["VIBE_CONFIRM_DESTRUCTIVE_RESEED"] = lb.get("schema", "")
        if _run_sh(setup_lakebase_sh, ["--drop", "--yes"], cwd=PROJECT_ROOT, env=drop_env).returncode == 0:
            success("Lakebase tables dropped")
        else:
            warn("Could not drop tables now; they will be removed when the bundle is destroyed.")
    else:
        info("Step 1: Skipping table drop (--keep-data)")

    # Step 2: Delete app (best-effort; Step 3 is authoritative for teardown)
    info("Step 2: Deleting Databricks App...")
    app_name = app_cfg.get("name", "")
    if app_name:
        r = _run_cmd(["databricks", "apps", "delete", app_name] + profile_flag,
                     capture_output=True, text=True)
        if r.returncode == 0:
            success(f"Deleted app: {app_name}")
        elif "does not exist" in (r.stderr or "").lower():
            info(f"App '{app_name}' was already gone.")
        else:
            warn(f"App delete reported: {_tail(r.stderr)} (bundle destroy below will remove it).")

    # Step 3: Destroy bundle (authoritative teardown). Retry a few times because
    # a resource freshly deleted in Step 2 can still be mid-teardown, making the
    # first destroy fail transiently ("please try again"). Only returncode 0 counts
    # as success -- a persistent failure is reported honestly rather than masked,
    # because masking it is what silently orphans cloud resources.
    info("Step 3: Destroying DAB bundle...")
    target = meta.get("target", "user")
    destroy_cmd = ["databricks", "bundle", "destroy", "-t", target, "--auto-approve"] + profile_flag
    for attempt in (1, 2, 3):
        r = _run_cmd(destroy_cmd, cwd=PROJECT_ROOT, capture_output=True, text=True)
        if r.returncode == 0:
            success("Bundle destroyed")
            break
        if attempt < 3:
            warn(f"Destroy attempt {attempt} did not complete ({_tail(r.stderr)}); retrying...")
            time.sleep(15)
        else:
            destroy_failed = True
            warn(f"Could not destroy bundle after {attempt} attempts: {_tail(r.stderr)}")

    # Step 4: Clean local bundle state (always safe to remove locally)
    info("Step 4: Cleaning local generated files and bundle state...")
    try:
        bundle_state = PROJECT_ROOT / ".databricks"
        if bundle_state.exists():
            shutil.rmtree(bundle_state)
            success("Removed .databricks/ bundle state directory")
    except OSError as e:
        warn(f"Could not remove .databricks/: {e}")

    # If the bundle destroy did not complete, KEEP the config and generated files so
    # the user can retry the teardown -- deleting them would orphan the remaining
    # cloud resources with no local config left to target them.
    if destroy_failed:
        print()
        warn("Kept user-config.yaml and generated files because the bundle destroy did not "
             "complete. Resolve the issue above, then re-run './vibe2value uninstall'.")
        header("UNINSTALL INCOMPLETE")
        return 1

    for f in [
        CONFIG_PATH,
        PROJECT_ROOT / "databricks.yml",
        PROJECT_ROOT / "app.yaml",
        PROJECT_ROOT / "db" / "lakebase" / "dml_seed" / "03_seed_workshop_parameters.sql",
        PROJECT_ROOT / "public" / "brand-config.json",
    ]:
        try:
            if f.exists():
                f.unlink()
                success(f"Removed {f.name}")
        except OSError as e:
            warn(f"Could not remove {f.name}: {e}")

    print()
    header("UNINSTALL COMPLETE")


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        prog="vibe2value",
        description="Installer and deployment tool for Vibe Coding Workshop App",
    )
    subparsers = parser.add_subparsers(dest="command", help="Available commands")

    # install
    p_install = subparsers.add_parser("install", help="Interactive first-time setup and deploy")
    p_install.add_argument("--target", "-t", default="", help="Deploy target")

    # configure
    subparsers.add_parser("configure", help="Regenerate config files from templates")

    # deploy
    p_deploy = subparsers.add_parser("deploy", help="Deploy code changes")
    p_deploy.add_argument("--full", action="store_true", help="Full infrastructure deploy")
    p_deploy.add_argument("--watch", "-w", action="store_true", help="Continuous sync mode")
    p_deploy.add_argument("--tables", action="store_true", help="Reseed database only")
    p_deploy.add_argument("--skip-build", action="store_true", help="Skip frontend build")
    p_deploy.add_argument(
        "--force-recreate",
        action="store_true",
        help="Allow deleting an existing app/Lakebase instance you own when a full deploy hits 'already exists'",
    )
    p_deploy.add_argument("--target", "-t", default="", help="Deploy target")

    # doctor
    subparsers.add_parser("doctor", help="Validate prerequisites and configuration")

    # uninstall
    p_uninstall = subparsers.add_parser("uninstall", help="Tear down all provisioned resources")
    p_uninstall.add_argument("--force", action="store_true", help="Skip confirmation")
    p_uninstall.add_argument("--dry-run", action="store_true", help="Show what would be deleted")
    p_uninstall.add_argument("--keep-data", action="store_true", help="Preserve Lakebase tables")

    args = parser.parse_args()

    if not args.command:
        parser.print_help()
        sys.exit(0)

    commands = {
        "install": cmd_install,
        "configure": cmd_configure,
        "deploy": cmd_deploy,
        "doctor": cmd_doctor,
        "uninstall": cmd_uninstall,
    }

    sys.exit(commands[args.command](args) or 0)


if __name__ == "__main__":
    main()
