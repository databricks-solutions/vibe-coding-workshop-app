"""Windows installer fixes (#55): Git Bash detection and the PowerShell 5.1-safe
prerequisites script. Offline; Windows is simulated by monkeypatching.
"""

import importlib.util
import re
import shutil
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = REPO_ROOT / "scripts"
PS1 = SCRIPTS / "install-prerequisites.ps1"

GIT_BASH = "C:\\Program Files\\Git\\bin\\bash.exe"
WSL_APPS = "C:\\Users\\u\\AppData\\Local\\Microsoft\\WindowsApps\\bash.exe"
WSL_SYS32 = "C:\\Windows\\System32\\bash.exe"


@pytest.fixture
def v2v(monkeypatch):
    monkeypatch.syspath_prepend(str(SCRIPTS))
    spec = importlib.util.spec_from_file_location("vibe2value_win_under_test", SCRIPTS / "vibe2value.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture
def win(v2v, monkeypatch):
    """Simulate Windows: env vars set, only `existing` paths exist, `which` table."""
    def setup(existing=(), which=None, env=None):
        which = which or {}
        monkeypatch.setattr(v2v, "IS_WINDOWS", True)
        for k in ("VIBE_BASH", "ProgramFiles", "ProgramFiles(x86)", "LocalAppData"):
            monkeypatch.delenv(k, raising=False)
        monkeypatch.setenv("ProgramFiles", "C:\\Program Files")
        monkeypatch.setenv("ProgramFiles(x86)", "C:\\Program Files (x86)")
        monkeypatch.setenv("LocalAppData", "C:\\Users\\u\\AppData\\Local")
        for k, v in (env or {}).items():
            monkeypatch.setenv(k, v)
        monkeypatch.setattr(v2v.os.path, "exists", lambda p: p in set(existing))
        monkeypatch.setattr(shutil, "which", lambda name: which.get(name))
        return v2v
    return setup


def test_windowsapps_shim_rejected_when_git_bash_exists(win):
    m = win(existing=[GIT_BASH], which={"bash": WSL_APPS})
    assert m._find_bash() == GIT_BASH


def test_windowsapps_shim_rejected_when_nothing_else(win):
    assert win(which={"bash": WSL_APPS})._find_bash() is None


def test_system32_shim_rejected(win):
    assert win(which={"bash": WSL_SYS32})._find_bash() is None
    assert win(which={"bash": WSL_SYS32.lower()})._find_bash() is None


def test_vibe_bash_override_honoured(win):
    custom = "D:\\tools\\git\\bin\\bash.exe"
    m = win(existing=[custom, GIT_BASH], env={"VIBE_BASH": custom})
    assert m._find_bash() == custom


def test_vibe_bash_override_ignored_when_missing(win):
    m = win(existing=[GIT_BASH], env={"VIBE_BASH": "D:\\nope\\bash.exe"})
    assert m._find_bash() == GIT_BASH


def test_bash_derived_from_git_exe(win):
    derived = "D:\\Git\\bin\\bash.exe"
    m = win(existing=[derived], which={"git": "D:\\Git\\cmd\\git.exe"})
    assert m._find_bash() == derived


def test_path_bash_accepted_when_not_a_shim(win):
    other = "E:\\msys\\usr\\bin\\bash.exe"
    assert win(which={"bash": other})._find_bash() == other


def test_posix_unchanged(v2v, monkeypatch):
    monkeypatch.setattr(v2v, "IS_WINDOWS", False)
    monkeypatch.setattr(shutil, "which", lambda name: "/usr/local/bin/bash")
    monkeypatch.setattr(v2v.Path, "exists", lambda self: str(self) == "/bin/bash")
    assert v2v._find_bash() == "/bin/bash"
    monkeypatch.setattr(v2v.Path, "exists", lambda self: False)
    assert v2v._find_bash() == "/usr/local/bin/bash"


def test_missing_bash_message_mentions_vibe_bash(win, monkeypatch):
    m = win()
    msgs = []
    monkeypatch.setattr(m, "error", lambda s, *a, **k: msgs.append(str(s)))
    with pytest.raises(RuntimeError, match="VIBE_BASH"):
        m._run_sh("x.sh", [])
    m.check_prerequisites()
    assert any("Git Bash" in s and "VIBE_BASH" in s for s in msgs)


def test_install_prerequisites_ps1_is_ascii():
    data = PS1.read_bytes()
    bad = [b for b in data if b > 127]
    assert not bad, "install-prerequisites.ps1 must be pure ASCII (PowerShell 5.1 reads BOM-less files as ANSI)"


def test_install_prerequisites_ps1_merges_path():
    text = PS1.read_text(encoding="ascii")
    assert re.search(r'GetEnvironmentVariable\("Path", "Machine"\)', text)
    assert re.search(r'GetEnvironmentVariable\("Path", "User"\)', text)
    assert "$env:Path" in text
    # Session entries are kept, not replaced, and the result is de-duplicated.
    assert re.search(r'\$userPath\s*\+\s*";"\s*\+\s*\$env:Path\)\s*-split\s*";"', text)
    assert "ToLowerInvariant" in text
