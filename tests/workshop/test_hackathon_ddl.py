"""DDL contract tests for the Hackathons GA schema and additive migration."""

import pathlib
import re

REPO_ROOT = pathlib.Path(__file__).resolve().parents[2]
DDL_DIR = REPO_ROOT / "db" / "lakebase" / "ddl"
DDL_10 = DDL_DIR / "10_hackathons.sql"
DDL_11 = DDL_DIR / "11_hackathon_teams_submissions.sql"
DDL_20 = DDL_DIR / "20_hackathon_ga_fields.sql"


def _strip_comments(sql: str) -> str:
    return "\n".join(line.split("--", 1)[0] for line in sql.splitlines())


def test_hackathon_ddl_files_exist_and_are_non_destructive():
    for path in (DDL_10, DDL_11, DDL_20):
        assert path.exists(), f"Missing DDL file: {path}"
        body = _strip_comments(path.read_text())
        assert "${schema}." in body, f"{path.name} must qualify objects with ${{schema}}."
        for bad in ("DROP ", "TRUNCATE ", "DELETE "):
            assert bad not in body.upper(), f"Destructive SQL '{bad}' found in {path.name}"


def test_ddl_20_adds_hide_results_until_completed_idempotently():
    body = _strip_comments(DDL_20.read_text())
    assert re.search(
        r"ALTER\s+TABLE\s+\$\{schema\}\.hackathons\s+"
        r"ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+hide_results_until_completed\s+BOOLEAN\s+DEFAULT\s+FALSE",
        body,
        re.IGNORECASE,
    ), f"Expected idempotent ALTER in {DDL_20.name}"


def test_runtime_ddl_covers_all_seven_tables_and_ga_column():
    from src.backend.api import hackathon as hk_mod

    joined = "\n".join(hk_mod._DDL_STATEMENTS)
    for table in (
        "hackathons",
        "hackathon_judges",
        "hackathon_teams",
        "hackathon_team_members",
        "hackathon_submissions",
        "hackathon_scores",
        "hackathon_votes",
    ):
        assert f"CREATE TABLE IF NOT EXISTS {{schema}}.{table}" in joined
    assert "ADD COLUMN IF NOT EXISTS hide_results_until_completed BOOLEAN DEFAULT FALSE" in joined
