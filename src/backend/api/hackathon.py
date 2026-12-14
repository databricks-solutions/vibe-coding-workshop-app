"""
Hackathon feature API for the Vibe Coding Workshop.

Supports four per-hackathon personas plus optional APP_ADMINS moderation:
  - Organizer  : whoever created the hackathon (hackathons.created_by)
  - Judge      : an email the organizer/admin added to hackathon_judges
  - Participant: any signed-in user who creates/joins a team and submits
  - Voter      : any signed-in user (community people's-choice votes)
  - App Admin  : optional global moderator via APP_ADMINS env var

Persistence mirrors the rest of the app: raw SQL over Lakebase when configured
(with lazy runtime table bootstrapping via `_ensure_tables()`), otherwise an
in-memory store so the feature is fully demoable locally with
`USE_LAKEBASE=false`. All access goes through the `store` object below.
"""

import json
import logging
import os
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set
from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator, model_validator

logger = logging.getLogger(__name__)
router = APIRouter()

# LLM helper for the AI-assist ("Generate with AI") buttons. Reuses the same
# Databricks Model Serving call the rest of the app uses; degrades gracefully to
# a friendly message when no endpoint is configured (local dev).
try:
    from src.backend.services.llm import call_databricks_serving_endpoint
    LLM_AVAILABLE = True
except Exception:  # pragma: no cover
    LLM_AVAILABLE = False

    async def call_databricks_serving_endpoint(*args, **kwargs):  # type: ignore
        return {"response": "", "model": "none", "usage": None}

# Reuse the same user-resolution helper as the rest of the API.
try:
    from src.backend.api.routes import _get_session_user
except Exception:  # pragma: no cover - fallback if import order changes
    def _get_session_user(request: Request) -> str:  # type: ignore
        for h in ("x-forwarded-email", "x-forwarded-user", "x-user-email"):
            v = request.headers.get(h, "")
            if v and "@" in v:
                return v
        return os.getenv("PGUSER", "") or "local@workshop.dev"

try:
    from src.backend.services.lakebase import (
        is_lakebase_configured,
        execute_query,
        execute_insert,
        get_schema,
    )
    LAKEBASE_AVAILABLE = True
except Exception:  # pragma: no cover
    LAKEBASE_AVAILABLE = False

    def is_lakebase_configured() -> bool:  # type: ignore
        return False

    def execute_query(sql: str, params: tuple = None) -> List[Dict]:  # type: ignore
        return []

    def execute_insert(sql: str, params: tuple = None) -> bool:  # type: ignore
        return False

    def get_schema() -> str:  # type: ignore
        return "vibe_coding_workshop"


_ORIG_IS_LAKEBASE_CONFIGURED = is_lakebase_configured


def _is_production_runtime() -> bool:
    """True when running inside a real Databricks App or with Lakebase configured."""
    if os.getenv("DATABRICKS_APP_NAME", "").strip():
        return True
    if os.getenv("DATABRICKS_CLIENT_ID", "").strip():
        return True
    # Avoid calling lakebase.is_lakebase_configured() when no Postgres host env
    # vars exist locally — lakebase._get_config() tries to initialize the
    # Databricks SDK from ~/.databrickscfg, which can stall local dev/Playwright.
    has_pg_env = bool(os.getenv("PGHOST", "").strip() or os.getenv("LAKEBASE_HOST", "").strip())
    if has_pg_env or is_lakebase_configured is not _ORIG_IS_LAKEBASE_CONFIGURED:
        if is_lakebase_configured():
            return True
    return False


def _dev_auth_enabled() -> bool:
    """Dev-only persona switching gate.

    Never enabled in a real Databricks Apps deployment or when Lakebase is
    configured (defense-in-depth even if DEV_PERSONA_SWITCH is misconfigured).
    Lets local dev + Playwright act as any persona via the `x-dev-persona` header.
    """
    if _is_production_runtime():
        return False
    if os.getenv("DEV_PERSONA_SWITCH", "").lower() in ("1", "true", "yes"):
        return True
    return os.getenv("USE_LAKEBASE", "true").lower() == "false"


def _resolve_user(request: Request) -> str:
    """Caller email, honoring the dev persona override when the gate is open.

    NOTE: External modules (ideate_ideas, leaderboard_seasons) import this helper
    and expect `_get_session_user(request)` casing to remain unchanged.
    Hackathon endpoints should call `_resolve_hackathon_user(request)` instead.
    """
    if _dev_auth_enabled():
        dev = request.headers.get("x-dev-persona", "")
        if dev and "@" in dev:
            return dev.strip().lower()
    return _get_session_user(request)


def _norm_email(email: Optional[str]) -> str:
    return (email or "").strip().lower()


def _resolve_hackathon_user(request: Request) -> str:
    """Normalized (lowercased) caller email for hackathon role & ownership checks."""
    return _norm_email(_resolve_user(request))


def _app_admins() -> Set[str]:
    """Optional global facilitator/admin emails from APP_ADMINS (or LEADERBOARD_ADMINS).

    Unlike leaderboard_seasons (which opens management to everyone when unset),
    hackathons stay strictly per-hackathon organizer-only unless APP_ADMINS is set.
    """
    raw = os.environ.get("APP_ADMINS") or os.environ.get("LEADERBOARD_ADMINS") or ""
    return {_norm_email(e) for e in raw.split(",") if _norm_email(e)}


def _is_admin(email: str) -> bool:
    norm = _norm_email(email)
    return bool(norm) and norm in _app_admins()


DEFAULT_CRITERIA = ["Innovation", "Technical", "Presentation", "Impact"]
VALID_STATUSES = {"draft", "registration_open", "in_progress", "judging", "completed"}
VALID_TYPES = {"online", "offline", "hybrid"}

# Enforced lifecycle phase gates
TEAM_ACTIVE_STATUSES = {"registration_open", "in_progress"}
SUBMISSION_ACTIVE_STATUSES = {"registration_open", "in_progress"}
JUDGING_ACTIVE_STATUSES = {"in_progress", "judging"}
VOTING_ACTIVE_STATUSES = {"in_progress", "judging"}

UPDATABLE_HACKATHON_FIELDS = {
    "title",
    "description",
    "short_description",
    "status",
    "hackathon_type",
    "location",
    "venue",
    "registration_start",
    "registration_end",
    "start_date",
    "end_date",
    "submission_deadline",
    "max_participants",
    "max_team_size",
    "min_team_size",
    "total_prize_pool",
    "prize_description",
    "rules",
    "topics",
    "judging_criteria",
    "has_team_matching",
    "has_chat",
    "has_voting",
    "hide_results_until_completed",
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _new_id() -> str:
    return str(uuid.uuid4())


def _iso(value: Any) -> Optional[str]:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    s = str(value).strip()
    return s or None


def _parse_iso_utc(value: Any) -> Optional[datetime]:
    """Parse an ISO timestamp or datetime into a UTC-aware datetime (or None)."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    s = str(value).strip()
    if not s:
        return None
    try:
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _validate_http_url(url: str, field_name: str) -> str:
    cleaned = (url or "").strip()
    if not cleaned:
        return ""
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"{field_name} must be a valid http:// or https:// URL")
    return cleaned


# =============================================================================
# Runtime DDL bootstrap (mirrors 10_hackathons.sql, 11_hackathon_teams_submissions.sql,
# and 20_hackathon_ga_fields.sql so code-only upgrades never fail on missing tables)
# =============================================================================

_DDL_STATEMENTS = [
    """CREATE TABLE IF NOT EXISTS {schema}.hackathons (
        hackathon_id VARCHAR(36) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        short_description VARCHAR(500),
        status VARCHAR(30) NOT NULL DEFAULT 'draft',
        hackathon_type VARCHAR(20) DEFAULT 'online',
        location VARCHAR(255),
        venue VARCHAR(255),
        registration_start TIMESTAMP WITHOUT TIME ZONE,
        registration_end TIMESTAMP WITHOUT TIME ZONE,
        start_date TIMESTAMP WITHOUT TIME ZONE,
        end_date TIMESTAMP WITHOUT TIME ZONE,
        submission_deadline TIMESTAMP WITHOUT TIME ZONE,
        max_participants INTEGER DEFAULT 100,
        max_team_size INTEGER DEFAULT 4,
        min_team_size INTEGER DEFAULT 1,
        total_prize_pool NUMERIC(12,2) DEFAULT 0,
        prize_description TEXT,
        rules TEXT,
        topics JSONB DEFAULT '[]',
        judging_criteria JSONB DEFAULT '["Innovation","Technical","Presentation","Impact"]',
        has_team_matching BOOLEAN DEFAULT TRUE,
        has_chat BOOLEAN DEFAULT TRUE,
        has_voting BOOLEAN DEFAULT TRUE,
        hide_results_until_completed BOOLEAN DEFAULT FALSE,
        created_by VARCHAR(255) NOT NULL,
        created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    )""",
    "CREATE INDEX IF NOT EXISTS idx_hackathons_created_by ON {schema}.hackathons(created_by)",
    "CREATE INDEX IF NOT EXISTS idx_hackathons_status ON {schema}.hackathons(status)",
    "ALTER TABLE {schema}.hackathons ADD COLUMN IF NOT EXISTS hide_results_until_completed BOOLEAN DEFAULT FALSE",
    """CREATE TABLE IF NOT EXISTS {schema}.hackathon_judges (
        hackathon_id VARCHAR(36) NOT NULL,
        judge_email VARCHAR(255) NOT NULL,
        status VARCHAR(20) DEFAULT 'active',
        assigned_by VARCHAR(255),
        created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (hackathon_id, judge_email)
    )""",
    "CREATE INDEX IF NOT EXISTS idx_hackathon_judges_email ON {schema}.hackathon_judges(judge_email)",
    """CREATE TABLE IF NOT EXISTS {schema}.hackathon_teams (
        team_id VARCHAR(36) PRIMARY KEY,
        hackathon_id VARCHAR(36) NOT NULL,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        leader_email VARCHAR(255) NOT NULL,
        max_members INTEGER DEFAULT 4,
        is_public BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    )""",
    "CREATE INDEX IF NOT EXISTS idx_hackathon_teams_hackathon ON {schema}.hackathon_teams(hackathon_id)",
    """CREATE TABLE IF NOT EXISTS {schema}.hackathon_team_members (
        team_id VARCHAR(36) NOT NULL,
        member_email VARCHAR(255) NOT NULL,
        role VARCHAR(20) DEFAULT 'member',
        joined_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (team_id, member_email)
    )""",
    "CREATE INDEX IF NOT EXISTS idx_hackathon_team_members_email ON {schema}.hackathon_team_members(member_email)",
    """CREATE TABLE IF NOT EXISTS {schema}.hackathon_submissions (
        submission_id VARCHAR(36) PRIMARY KEY,
        hackathon_id VARCHAR(36) NOT NULL,
        team_id VARCHAR(36) NOT NULL,
        submitted_by VARCHAR(255) NOT NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        repo_url TEXT,
        demo_url TEXT,
        video_url TEXT,
        slides_url TEXT,
        is_submitted BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
    )""",
    "CREATE INDEX IF NOT EXISTS idx_hackathon_submissions_hackathon ON {schema}.hackathon_submissions(hackathon_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_hackathon_submissions_team ON {schema}.hackathon_submissions(team_id)",
    """CREATE TABLE IF NOT EXISTS {schema}.hackathon_scores (
        score_id VARCHAR(36) PRIMARY KEY,
        submission_id VARCHAR(36) NOT NULL,
        judge_email VARCHAR(255) NOT NULL,
        criteria JSONB DEFAULT '{}',
        overall NUMERIC(5,2) DEFAULT 0,
        feedback TEXT,
        ai_assisted BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT uq_submission_judge UNIQUE (submission_id, judge_email)
    )""",
    "CREATE INDEX IF NOT EXISTS idx_hackathon_scores_submission ON {schema}.hackathon_scores(submission_id)",
    """CREATE TABLE IF NOT EXISTS {schema}.hackathon_votes (
        submission_id VARCHAR(36) NOT NULL,
        voter_email VARCHAR(255) NOT NULL,
        created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (submission_id, voter_email)
    )""",
]

_tables_lock = threading.Lock()
_tables_ready_schema: Optional[str] = None


def _reset_tables_ready() -> None:
    """Reset the runtime DDL cache (used by tests)."""
    global _tables_ready_schema
    with _tables_lock:
        _tables_ready_schema = None


def _use_db() -> bool:
    if not LAKEBASE_AVAILABLE:
        return False
    if is_lakebase_configured is not _ORIG_IS_LAKEBASE_CONFIGURED:
        return is_lakebase_configured()
    if os.getenv("USE_LAKEBASE", "true").strip().lower() in ("0", "false", "no"):
        return False
    has_pg_env = bool(os.getenv("PGHOST", "").strip() or os.getenv("LAKEBASE_HOST", "").strip())
    if not has_pg_env:
        return False
    return is_lakebase_configured()


def _ensure_tables() -> str:
    """Ensure all hackathon tables & GA columns exist in Lakebase, returning schema."""
    global _tables_ready_schema
    schema = get_schema()
    if _tables_ready_schema == schema:
        return schema
    with _tables_lock:
        if _tables_ready_schema == schema:
            return schema
        ok = True
        for stmt in _DDL_STATEMENTS:
            if not execute_insert(stmt.replace("{schema}", schema)):
                ok = False
                logger.warning("[Hackathon] Runtime DDL statement failed during _ensure_tables()")
                break
        if ok:
            _tables_ready_schema = schema
    return schema


def _exec_write(sql: str, params: tuple = None) -> None:
    """Execute a write statement and fail closed (503) if Lakebase rejects it."""
    ok = execute_insert(sql, params)
    if not ok:
        raise HTTPException(
            status_code=503,
            detail="Database write failed. Please try again.",
        )


# =============================================================================
# Storage layer: Lakebase-backed or in-memory, behind one interface.
# =============================================================================


class _MemoryStore:
    """Dict-of-lists store used when Lakebase is not configured (local dev)."""

    def __init__(self):
        self.hackathons: List[Dict] = []
        self.judges: List[Dict] = []
        self.teams: List[Dict] = []
        self.members: List[Dict] = []
        self.submissions: List[Dict] = []
        self.scores: List[Dict] = []
        self.votes: List[Dict] = []
        self._seed()

    def _seed(self):
        """A handful of rich, varied demo hackathons across the lifecycle, so the
        list, detail, judging, and results screens all look alive out of the box
        (local/in-memory mode only — Lakebase/prod starts empty)."""
        DEMO_ORG = "demo-organizer@databricks.com"

        def _hackathon(hid, **kw):
            row = {
                "hackathon_id": hid, "status": "registration_open",
                "hackathon_type": "hybrid", "location": "", "venue": "",
                "registration_start": None, "registration_end": None,
                "start_date": None, "end_date": None, "submission_deadline": None,
                "max_participants": 100, "max_team_size": 4, "min_team_size": 1,
                "total_prize_pool": 0, "prize_description": "", "rules": "",
                "topics": [], "judging_criteria": list(DEFAULT_CRITERIA),
                "has_team_matching": False, "has_chat": False, "has_voting": True,
                "hide_results_until_completed": False,
                "created_by": DEMO_ORG, "created_at": _now(), "updated_at": _now(),
                "description": "", "short_description": "",
            }
            row.update(kw)
            self.hackathons.append(row)
            return hid

        def _team(hid, tid, name, leader, members, max_members=4):
            self.teams.append({
                "team_id": tid, "hackathon_id": hid, "name": name,
                "description": f"{name} — a passionate build team.",
                "leader_email": leader, "max_members": max_members,
                "is_public": True, "created_at": _now(),
            })
            self.members.append({"team_id": tid, "member_email": leader,
                                 "role": "leader", "joined_at": _now()})
            for m in members:
                self.members.append({"team_id": tid, "member_email": m,
                                     "role": "member", "joined_at": _now()})

        def _submission(hid, tid, sid, leader, title, desc):
            self.submissions.append({
                "submission_id": sid, "hackathon_id": hid, "team_id": tid,
                "submitted_by": leader, "title": title, "description": desc,
                "repo_url": "https://github.com/databricks-solutions/vibe-coding-workshop-app",
                "demo_url": "https://example.com/demo", "video_url": "",
                "slides_url": "", "is_submitted": True,
                "created_at": _now(), "updated_at": _now(),
            })

        def _score(sid, judge, criteria, feedback, ai=False):
            overall = round(sum(criteria.values()) / len(criteria), 2) if criteria else 0.0
            self.scores.append({
                "score_id": _new_id(), "submission_id": sid, "judge_email": judge,
                "criteria": criteria, "overall": overall, "feedback": feedback,
                "ai_assisted": ai, "created_at": _now(), "updated_at": _now(),
            })

        def _votes(sid, voters):
            for v in voters:
                self.votes.append({"submission_id": sid, "voter_email": v,
                                   "created_at": _now()})

        # --- 1) Registration open: the flagship, accepting teams -------------
        h1 = _hackathon(
            "demo-hackathon-0001", title="V2V Build-Off 2026",
            short_description="A one-day Databricks build-off.",
            description="Ship a data + AI app on Databricks in a day. Best end-to-end Vibe-to-Value build wins.",
            status="registration_open", location="San Francisco, CA", venue="Databricks HQ",
            max_participants=120, total_prize_pool=5000,
            prize_description="Glory, swag, and bragging rights.",
            rules="Build something new during the event. AI assistants encouraged. One submission per team.",
            topics=["Data Engineering", "GenAI", "Analytics"],
        )
        _team(h1, "demo-t1a", "The Data Wranglers", "sam.participant@databricks.com",
              ["riley.participant@databricks.com"])
        _team(h1, "demo-t1b", "Lakehouse Llamas", "morgan.builder@databricks.com", [])

        # --- 2) In progress: teams heads-down building -----------------------
        h2 = _hackathon(
            "demo-hackathon-0002", title="GenAI Agents Sprint",
            short_description="48 hours to build a production agent.",
            description="Design, build, and trace a GenAI agent on Databricks. Bonus for MLflow evaluation.",
            status="in_progress", hackathon_type="online", max_participants=80,
            total_prize_pool=10000, prize_description="$10k prize pool + mentorship",
            topics=["GenAI", "Agents", "MLflow"],
            judging_criteria=["Innovation", "Technical", "Impact"],
        )
        _team(h2, "demo-t2a", "Prompt Pilots", "sam.participant@databricks.com", [])
        _submission(h2, "demo-t2a", "demo-s2a", "sam.participant@databricks.com",
                    "SupportSense Agent",
                    "A support-triage agent with tool-calling over the docs Vector Search index.")

        # --- 3) Judging: submissions in, judges scoring ----------------------
        h3 = _hackathon(
            "demo-hackathon-0003", title="Lakehouse Analytics Cup",
            short_description="Best AI/BI dashboard + Genie space wins.",
            description="Turn raw data into insight: medallion pipeline, AI/BI dashboard, and a Genie space.",
            status="judging", hackathon_type="hybrid", location="Austin, TX",
            venue="Convention Center", total_prize_pool=7500,
            prize_description="Cash + a conference pass", topics=["Analytics", "Genie", "AI/BI"],
            judging_criteria=["Innovation", "Technical", "Presentation", "Impact"],
        )
        self.judges.append({"hackathon_id": h3, "judge_email": "jordan.judge@databricks.com",
                            "status": "active", "assigned_by": DEMO_ORG, "created_at": _now()})
        _team(h3, "demo-t3a", "Insight Engine", "sam.participant@databricks.com", [])
        _team(h3, "demo-t3b", "Query Quokkas", "morgan.builder@databricks.com", [])
        _submission(h3, "demo-t3a", "demo-s3a", "sam.participant@databricks.com",
                    "ChurnLens", "Customer-churn dashboard with a Genie space for ad-hoc questions.")
        _submission(h3, "demo-t3b", "demo-s3b", "morgan.builder@databricks.com",
                    "RevenuePulse", "Real-time revenue analytics with anomaly alerts.")
        _score("demo-s3a", "jordan.judge@databricks.com",
               {"Innovation": 8, "Technical": 9, "Presentation": 7, "Impact": 8},
               "Strong technical execution; tighten the demo narrative.")
        _votes("demo-s3a", ["casey.voter@databricks.com", "riley.participant@databricks.com"])
        _votes("demo-s3b", ["sam.participant@databricks.com"])

        # --- 4) Completed: a finished event with a clear winner --------------
        h4 = _hackathon(
            "demo-hackathon-0004", title="Reverse ETL Rumble 2025",
            short_description="Last year's champions — see the results.",
            description="Sync gold tables back to operational apps. A completed event, kept for reference.",
            status="completed", hackathon_type="online", total_prize_pool=3000,
            prize_description="Winner's trophy", topics=["Reverse ETL", "Apps"],
            judging_criteria=["Innovation", "Technical", "Impact"],
        )
        self.judges.append({"hackathon_id": h4, "judge_email": "jordan.judge@databricks.com",
                            "status": "active", "assigned_by": DEMO_ORG, "created_at": _now()})
        _team(h4, "demo-t4a", "Sync Squad", "sam.participant@databricks.com", [])
        _team(h4, "demo-t4b", "Pipeline Pros", "morgan.builder@databricks.com", [])
        _submission(h4, "demo-t4a", "demo-s4a", "sam.participant@databricks.com",
                    "ActivateAI", "One-click reverse-ETL from gold tables to a CRM, with a control app.")
        _submission(h4, "demo-t4b", "demo-s4b", "morgan.builder@databricks.com",
                    "SyncFlow", "Scheduled syncs with lineage-aware change detection.")
        _score("demo-s4a", "jordan.judge@databricks.com",
               {"Innovation": 9, "Technical": 9, "Impact": 10},
               "Outstanding — production-ready and genuinely useful. Clear winner.")
        _score("demo-s4b", "jordan.judge@databricks.com",
               {"Innovation": 7, "Technical": 8, "Impact": 7},
               "Solid engineering; would love to see the user-facing story fleshed out.")
        _votes("demo-s4a", ["casey.voter@databricks.com", "riley.participant@databricks.com",
                            "morgan.builder@databricks.com"])
        _votes("demo-s4b", ["sam.participant@databricks.com"])

    @staticmethod
    def _match(rows: List[Dict], **kw) -> List[Dict]:
        return [r for r in rows if all(r.get(k) == v for k, v in kw.items())]


_memory = _MemoryStore()


class HackathonStore:
    """Facade dispatching to Lakebase or the in-memory store with batched reads
    and fail-closed writes."""

    # ---- hackathons --------------------------------------------------------
    def list_hackathons(self) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"SELECT * FROM {s}.hackathons ORDER BY created_at DESC"
            )
        return sorted(_memory.hackathons, key=lambda r: r["created_at"], reverse=True)

    def list_counts_by_hackathon(self) -> tuple[Dict[str, int], Dict[str, int]]:
        """Return ({hid: team_count}, {hid: submission_count}) in 2 SQL queries."""
        if _use_db():
            s = _ensure_tables()
            team_rows = execute_query(
                f"SELECT hackathon_id, COUNT(*) AS cnt FROM {s}.hackathon_teams GROUP BY hackathon_id"
            )
            sub_rows = execute_query(
                f"SELECT hackathon_id, COUNT(*) AS cnt FROM {s}.hackathon_submissions GROUP BY hackathon_id"
            )
            return (
                {r["hackathon_id"]: int(r["cnt"]) for r in team_rows},
                {r["hackathon_id"]: int(r["cnt"]) for r in sub_rows},
            )
        team_counts: Dict[str, int] = {}
        for t in _memory.teams:
            team_counts[t["hackathon_id"]] = team_counts.get(t["hackathon_id"], 0) + 1
        sub_counts: Dict[str, int] = {}
        for sub in _memory.submissions:
            sub_counts[sub["hackathon_id"]] = sub_counts.get(sub["hackathon_id"], 0) + 1
        return team_counts, sub_counts

    def judged_hackathon_ids(self, email: str) -> Set[str]:
        norm = _norm_email(email)
        if not norm:
            return set()
        if _use_db():
            s = _ensure_tables()
            rows = execute_query(
                f"SELECT hackathon_id FROM {s}.hackathon_judges WHERE LOWER(judge_email) = %s",
                (norm,),
            )
            return {r["hackathon_id"] for r in rows}
        return {
            j["hackathon_id"]
            for j in _memory.judges
            if _norm_email(j.get("judge_email")) == norm
        }

    def get_hackathon(self, hid: str) -> Optional[Dict]:
        if _use_db():
            s = _ensure_tables()
            rows = execute_query(
                f"SELECT * FROM {s}.hackathons WHERE hackathon_id = %s", (hid,)
            )
            return rows[0] if rows else None
        rows = _MemoryStore._match(_memory.hackathons, hackathon_id=hid)
        return rows[0] if rows else None

    def create_hackathon(self, row: Dict) -> None:
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"""INSERT INTO {s}.hackathons
                    (hackathon_id, title, description, short_description, status,
                     hackathon_type, location, venue, registration_start,
                     registration_end, start_date, end_date, submission_deadline,
                     max_participants, max_team_size, min_team_size,
                     total_prize_pool, prize_description, rules, topics,
                     judging_criteria, has_team_matching, has_chat, has_voting,
                     hide_results_until_completed, created_by, created_at, updated_at)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,
                            %s::jsonb,%s::jsonb,%s,%s,%s,%s,%s,%s,%s)""",
                (
                    row["hackathon_id"], row["title"], row["description"],
                    row["short_description"], row["status"], row["hackathon_type"],
                    row["location"], row["venue"], row["registration_start"],
                    row["registration_end"], row["start_date"], row["end_date"],
                    row["submission_deadline"], row["max_participants"],
                    row["max_team_size"], row["min_team_size"],
                    row["total_prize_pool"], row["prize_description"], row["rules"],
                    _json(row["topics"]), _json(row["judging_criteria"]),
                    row["has_team_matching"], row["has_chat"], row["has_voting"],
                    row["hide_results_until_completed"],
                    row["created_by"], row["created_at"], row["updated_at"],
                ),
            )
            return
        _memory.hackathons.append(dict(row))

    def update_hackathon(self, hid: str, fields: Dict) -> None:
        safe = {k: v for k, v in fields.items() if k in UPDATABLE_HACKATHON_FIELDS}
        if not safe:
            return
        safe["updated_at"] = _now()
        if _use_db():
            s = _ensure_tables()
            sets, params = [], []
            for k, v in safe.items():
                if k in ("judging_criteria", "topics"):
                    sets.append(f"{k} = %s::jsonb")
                    params.append(_json(v))
                else:
                    sets.append(f"{k} = %s")
                    params.append(v)
            params.append(hid)
            _exec_write(
                f"UPDATE {s}.hackathons SET {', '.join(sets)} WHERE hackathon_id = %s",
                tuple(params),
            )
            return
        for r in _memory.hackathons:
            if r["hackathon_id"] == hid:
                r.update(safe)

    def delete_hackathon(self, hid: str) -> None:
        """Delete a hackathon and all child rows (votes, scores, submissions, members, teams, judges)."""
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"""DELETE FROM {s}.hackathon_votes
                    WHERE submission_id IN (
                        SELECT submission_id FROM {s}.hackathon_submissions WHERE hackathon_id = %s
                    )""",
                (hid,),
            )
            _exec_write(
                f"""DELETE FROM {s}.hackathon_scores
                    WHERE submission_id IN (
                        SELECT submission_id FROM {s}.hackathon_submissions WHERE hackathon_id = %s
                    )""",
                (hid,),
            )
            _exec_write(
                f"DELETE FROM {s}.hackathon_submissions WHERE hackathon_id = %s",
                (hid,),
            )
            _exec_write(
                f"""DELETE FROM {s}.hackathon_team_members
                    WHERE team_id IN (
                        SELECT team_id FROM {s}.hackathon_teams WHERE hackathon_id = %s
                    )""",
                (hid,),
            )
            _exec_write(
                f"DELETE FROM {s}.hackathon_teams WHERE hackathon_id = %s",
                (hid,),
            )
            _exec_write(
                f"DELETE FROM {s}.hackathon_judges WHERE hackathon_id = %s",
                (hid,),
            )
            _exec_write(
                f"DELETE FROM {s}.hackathons WHERE hackathon_id = %s",
                (hid,),
            )
            return
        sub_ids = {sub["submission_id"] for sub in _memory.submissions if sub["hackathon_id"] == hid}
        team_ids = {t["team_id"] for t in _memory.teams if t["hackathon_id"] == hid}
        _memory.votes = [v for v in _memory.votes if v["submission_id"] not in sub_ids]
        _memory.scores = [sc for sc in _memory.scores if sc["submission_id"] not in sub_ids]
        _memory.submissions = [sub for sub in _memory.submissions if sub["hackathon_id"] != hid]
        _memory.members = [m for m in _memory.members if m["team_id"] not in team_ids]
        _memory.teams = [t for t in _memory.teams if t["hackathon_id"] != hid]
        _memory.judges = [j for j in _memory.judges if j["hackathon_id"] != hid]
        _memory.hackathons = [h for h in _memory.hackathons if h["hackathon_id"] != hid]

    # ---- judges ------------------------------------------------------------
    def list_judges(self, hid: str) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"SELECT * FROM {s}.hackathon_judges WHERE hackathon_id = %s ORDER BY created_at",
                (hid,),
            )
        return _MemoryStore._match(_memory.judges, hackathon_id=hid)

    def add_judge(self, hid: str, email: str, by: str) -> None:
        norm = _norm_email(email)
        if not norm or self.is_judge(hid, norm):
            return
        row = {"hackathon_id": hid, "judge_email": norm, "status": "active",
               "assigned_by": _norm_email(by), "created_at": _now()}
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"""INSERT INTO {s}.hackathon_judges
                    (hackathon_id, judge_email, status, assigned_by, created_at)
                    VALUES (%s,%s,%s,%s,%s)
                    ON CONFLICT (hackathon_id, judge_email) DO NOTHING""",
                (hid, norm, "active", row["assigned_by"], row["created_at"]),
            )
            return
        _memory.judges.append(row)

    def add_judges_bulk(self, hid: str, emails: List[str], by: str) -> None:
        existing = {_norm_email(j.get("judge_email")) for j in self.list_judges(hid)}
        by_norm = _norm_email(by)
        for e in emails:
            norm = _norm_email(e)
            if "@" not in norm or norm in existing:
                continue
            existing.add(norm)
            now = _now()
            if _use_db():
                s = _ensure_tables()
                _exec_write(
                    f"""INSERT INTO {s}.hackathon_judges
                        (hackathon_id, judge_email, status, assigned_by, created_at)
                        VALUES (%s,%s,%s,%s,%s)
                        ON CONFLICT (hackathon_id, judge_email) DO NOTHING""",
                    (hid, norm, "active", by_norm, now),
                )
            else:
                _memory.judges.append({
                    "hackathon_id": hid, "judge_email": norm, "status": "active",
                    "assigned_by": by_norm, "created_at": now,
                })

    def remove_judge(self, hid: str, email: str) -> None:
        norm = _norm_email(email)
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"DELETE FROM {s}.hackathon_judges WHERE hackathon_id = %s AND LOWER(judge_email) = %s",
                (hid, norm),
            )
            return
        _memory.judges = [
            j for j in _memory.judges
            if not (j["hackathon_id"] == hid and _norm_email(j.get("judge_email")) == norm)
        ]

    def is_judge(self, hid: str, email: str) -> bool:
        norm = _norm_email(email)
        if not norm:
            return False
        if _use_db():
            s = _ensure_tables()
            rows = execute_query(
                f"SELECT 1 FROM {s}.hackathon_judges WHERE hackathon_id = %s AND LOWER(judge_email) = %s LIMIT 1",
                (hid, norm),
            )
            return bool(rows)
        return any(
            _norm_email(j.get("judge_email")) == norm
            for j in _memory.judges
            if j["hackathon_id"] == hid
        )

    # ---- teams + members ---------------------------------------------------
    def list_teams(self, hid: str) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"SELECT * FROM {s}.hackathon_teams WHERE hackathon_id = %s ORDER BY created_at",
                (hid,),
            )
        return sorted(_MemoryStore._match(_memory.teams, hackathon_id=hid),
                      key=lambda r: r["created_at"])

    def get_team(self, tid: str) -> Optional[Dict]:
        if _use_db():
            s = _ensure_tables()
            rows = execute_query(
                f"SELECT * FROM {s}.hackathon_teams WHERE team_id = %s", (tid,)
            )
            return rows[0] if rows else None
        rows = _MemoryStore._match(_memory.teams, team_id=tid)
        return rows[0] if rows else None

    def create_team(self, row: Dict) -> None:
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"""INSERT INTO {s}.hackathon_teams
                    (team_id, hackathon_id, name, description, leader_email,
                     max_members, is_public, created_at)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",
                (row["team_id"], row["hackathon_id"], row["name"], row["description"],
                 row["leader_email"], row["max_members"], row["is_public"],
                 row["created_at"]),
            )
        else:
            _memory.teams.append(dict(row))

    def delete_team(self, tid: str) -> None:
        """Delete a team along with its members, submission, scores, and votes."""
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"""DELETE FROM {s}.hackathon_votes
                    WHERE submission_id IN (
                        SELECT submission_id FROM {s}.hackathon_submissions WHERE team_id = %s
                    )""",
                (tid,),
            )
            _exec_write(
                f"""DELETE FROM {s}.hackathon_scores
                    WHERE submission_id IN (
                        SELECT submission_id FROM {s}.hackathon_submissions WHERE team_id = %s
                    )""",
                (tid,),
            )
            _exec_write(
                f"DELETE FROM {s}.hackathon_submissions WHERE team_id = %s",
                (tid,),
            )
            _exec_write(
                f"DELETE FROM {s}.hackathon_team_members WHERE team_id = %s",
                (tid,),
            )
            _exec_write(
                f"DELETE FROM {s}.hackathon_teams WHERE team_id = %s",
                (tid,),
            )
            return
        sub_ids = {sub["submission_id"] for sub in _memory.submissions if sub["team_id"] == tid}
        _memory.votes = [v for v in _memory.votes if v["submission_id"] not in sub_ids]
        _memory.scores = [sc for sc in _memory.scores if sc["submission_id"] not in sub_ids]
        _memory.submissions = [sub for sub in _memory.submissions if sub["team_id"] != tid]
        _memory.members = [m for m in _memory.members if m["team_id"] != tid]
        _memory.teams = [t for t in _memory.teams if t["team_id"] != tid]

    def list_members(self, tid: str) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"SELECT * FROM {s}.hackathon_team_members WHERE team_id = %s ORDER BY joined_at",
                (tid,),
            )
        return sorted(
            _MemoryStore._match(_memory.members, team_id=tid),
            key=lambda r: r.get("joined_at") or "",
        )

    def list_members_for_hackathon(self, hid: str) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"""SELECT m.* FROM {s}.hackathon_team_members m
                    JOIN {s}.hackathon_teams t ON t.team_id = m.team_id
                    WHERE t.hackathon_id = %s
                    ORDER BY m.joined_at""",
                (hid,),
            )
        team_ids = {t["team_id"] for t in _memory.teams if t["hackathon_id"] == hid}
        return sorted(
            [m for m in _memory.members if m["team_id"] in team_ids],
            key=lambda r: r.get("joined_at") or "",
        )

    def add_member(self, tid: str, email: str, role: str = "member") -> None:
        norm = _norm_email(email)
        if any(_norm_email(m.get("member_email")) == norm for m in self.list_members(tid)):
            return
        row = {"team_id": tid, "member_email": norm, "role": role, "joined_at": _now()}
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"""INSERT INTO {s}.hackathon_team_members
                    (team_id, member_email, role, joined_at) VALUES (%s,%s,%s,%s)
                    ON CONFLICT (team_id, member_email) DO NOTHING""",
                (tid, norm, role, row["joined_at"]),
            )
        else:
            _memory.members.append(row)

    def remove_member(self, tid: str, email: str) -> None:
        norm = _norm_email(email)
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"DELETE FROM {s}.hackathon_team_members WHERE team_id = %s AND LOWER(member_email) = %s",
                (tid, norm),
            )
            return
        _memory.members = [
            m for m in _memory.members
            if not (m["team_id"] == tid and _norm_email(m.get("member_email")) == norm)
        ]

    def set_team_leader(self, tid: str, new_leader_email: str) -> None:
        norm = _norm_email(new_leader_email)
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"UPDATE {s}.hackathon_teams SET leader_email = %s WHERE team_id = %s",
                (norm, tid),
            )
            _exec_write(
                f"UPDATE {s}.hackathon_team_members SET role = 'member' WHERE team_id = %s",
                (tid,),
            )
            _exec_write(
                f"""UPDATE {s}.hackathon_team_members SET role = 'leader'
                    WHERE team_id = %s AND LOWER(member_email) = %s""",
                (tid, norm),
            )
            return
        for t in _memory.teams:
            if t["team_id"] == tid:
                t["leader_email"] = norm
        for m in _memory.members:
            if m["team_id"] == tid:
                m["role"] = "leader" if _norm_email(m.get("member_email")) == norm else "member"

    def teams_for_user(self, hid: str, email: str) -> List[str]:
        """team_ids in this hackathon the user belongs to."""
        norm = _norm_email(email)
        if _use_db():
            s = _ensure_tables()
            rows = execute_query(
                f"""SELECT m.team_id FROM {s}.hackathon_team_members m
                    JOIN {s}.hackathon_teams t ON t.team_id = m.team_id
                    WHERE t.hackathon_id = %s AND LOWER(m.member_email) = %s""",
                (hid, norm),
            )
            return [r["team_id"] for r in rows]
        team_ids = {t["team_id"] for t in _memory.teams if t["hackathon_id"] == hid}
        return [
            m["team_id"] for m in _memory.members
            if _norm_email(m.get("member_email")) == norm and m["team_id"] in team_ids
        ]

    # ---- submissions -------------------------------------------------------
    def list_submissions(self, hid: str) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"SELECT * FROM {s}.hackathon_submissions WHERE hackathon_id = %s ORDER BY created_at",
                (hid,),
            )
        return sorted(_MemoryStore._match(_memory.submissions, hackathon_id=hid),
                      key=lambda r: r["created_at"])

    def get_submission_by_team(self, tid: str) -> Optional[Dict]:
        if _use_db():
            s = _ensure_tables()
            rows = execute_query(
                f"SELECT * FROM {s}.hackathon_submissions WHERE team_id = %s", (tid,)
            )
            return rows[0] if rows else None
        rows = _MemoryStore._match(_memory.submissions, team_id=tid)
        return rows[0] if rows else None

    def get_submission(self, sid: str) -> Optional[Dict]:
        if _use_db():
            s = _ensure_tables()
            rows = execute_query(
                f"SELECT * FROM {s}.hackathon_submissions WHERE submission_id = %s", (sid,)
            )
            return rows[0] if rows else None
        rows = _MemoryStore._match(_memory.submissions, submission_id=sid)
        return rows[0] if rows else None

    def upsert_submission(self, row: Dict) -> None:
        existing = self.get_submission_by_team(row["team_id"])
        if existing:
            sid = existing["submission_id"]
            fields = {k: row[k] for k in
                      ("title", "description", "repo_url", "demo_url",
                       "video_url", "slides_url")}
            fields["updated_at"] = _now()
            if _use_db():
                s = _ensure_tables()
                sets = ", ".join(f"{k} = %s" for k in fields)
                _exec_write(
                    f"UPDATE {s}.hackathon_submissions SET {sets} WHERE submission_id = %s",
                    tuple(list(fields.values()) + [sid]),
                )
            else:
                existing.update(fields)
            return
        if _use_db():
            s = _ensure_tables()
            _exec_write(
                f"""INSERT INTO {s}.hackathon_submissions
                    (submission_id, hackathon_id, team_id, submitted_by, title,
                     description, repo_url, demo_url, video_url, slides_url,
                     is_submitted, created_at, updated_at)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (row["submission_id"], row["hackathon_id"], row["team_id"],
                 row["submitted_by"], row["title"], row["description"],
                 row["repo_url"], row["demo_url"], row["video_url"],
                 row["slides_url"], True, row["created_at"], row["updated_at"]),
            )
        else:
            _memory.submissions.append(dict(row))

    # ---- scores ------------------------------------------------------------
    def list_scores(self, sid: str) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"SELECT * FROM {s}.hackathon_scores WHERE submission_id = %s ORDER BY updated_at DESC",
                (sid,),
            )
        return _MemoryStore._match(_memory.scores, submission_id=sid)

    def list_scores_for_hackathon(self, hid: str) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"""SELECT sc.* FROM {s}.hackathon_scores sc
                    JOIN {s}.hackathon_submissions sub ON sub.submission_id = sc.submission_id
                    WHERE sub.hackathon_id = %s
                    ORDER BY sc.updated_at DESC""",
                (hid,),
            )
        sub_ids = {sub["submission_id"] for sub in _memory.submissions if sub["hackathon_id"] == hid}
        return [sc for sc in _memory.scores if sc["submission_id"] in sub_ids]

    def get_score(self, sid: str, judge: str) -> Optional[Dict]:
        norm = _norm_email(judge)
        return next(
            (s for s in self.list_scores(sid) if _norm_email(s.get("judge_email")) == norm),
            None,
        )

    def upsert_score(self, sid: str, judge: str, criteria: Dict, overall: float,
                     feedback: str, ai_assisted: bool = False) -> None:
        norm = _norm_email(judge)
        existing = self.get_score(sid, norm)
        if _use_db():
            s = _ensure_tables()
            if existing:
                _exec_write(
                    f"""UPDATE {s}.hackathon_scores
                        SET criteria = %s::jsonb, overall = %s, feedback = %s,
                            ai_assisted = %s, updated_at = %s
                        WHERE submission_id = %s AND LOWER(judge_email) = %s""",
                    (_json(criteria), overall, feedback, ai_assisted, _now(), sid, norm),
                )
            else:
                _exec_write(
                    f"""INSERT INTO {s}.hackathon_scores
                        (score_id, submission_id, judge_email, criteria, overall,
                         feedback, ai_assisted, created_at, updated_at)
                        VALUES (%s,%s,%s,%s::jsonb,%s,%s,%s,%s,%s)""",
                    (_new_id(), sid, norm, _json(criteria), overall, feedback,
                     ai_assisted, _now(), _now()),
                )
            return
        if existing:
            existing.update({"criteria": criteria, "overall": overall,
                             "feedback": feedback, "ai_assisted": ai_assisted,
                             "updated_at": _now()})
        else:
            _memory.scores.append({
                "score_id": _new_id(), "submission_id": sid, "judge_email": norm,
                "criteria": criteria, "overall": overall, "feedback": feedback,
                "ai_assisted": ai_assisted,
                "created_at": _now(), "updated_at": _now(),
            })

    # ---- votes -------------------------------------------------------------
    def list_votes(self, sid: str) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"SELECT * FROM {s}.hackathon_votes WHERE submission_id = %s", (sid,)
            )
        return _MemoryStore._match(_memory.votes, submission_id=sid)

    def list_votes_for_hackathon(self, hid: str) -> List[Dict]:
        if _use_db():
            s = _ensure_tables()
            return execute_query(
                f"""SELECT v.* FROM {s}.hackathon_votes v
                    JOIN {s}.hackathon_submissions sub ON sub.submission_id = v.submission_id
                    WHERE sub.hackathon_id = %s""",
                (hid,),
            )
        sub_ids = {sub["submission_id"] for sub in _memory.submissions if sub["hackathon_id"] == hid}
        return [v for v in _memory.votes if v["submission_id"] in sub_ids]

    def toggle_vote(self, sid: str, voter: str) -> bool:
        """Returns True if the vote is now ON, False if it was removed."""
        norm = _norm_email(voter)
        has = any(_norm_email(v.get("voter_email")) == norm for v in self.list_votes(sid))
        if _use_db():
            s = _ensure_tables()
            if has:
                _exec_write(
                    f"DELETE FROM {s}.hackathon_votes WHERE submission_id = %s AND LOWER(voter_email) = %s",
                    (sid, norm),
                )
                return False
            _exec_write(
                f"""INSERT INTO {s}.hackathon_votes (submission_id, voter_email, created_at)
                    VALUES (%s,%s,%s) ON CONFLICT DO NOTHING""",
                (sid, norm, _now()),
            )
            return True
        if has:
            _memory.votes = [
                v for v in _memory.votes
                if not (v["submission_id"] == sid and _norm_email(v.get("voter_email")) == norm)
            ]
            return False
        _memory.votes.append({"submission_id": sid, "voter_email": norm, "created_at": _now()})
        return True


def _json(value: Any) -> str:
    return json.dumps(value)


store = HackathonStore()


# =============================================================================
# Helpers: role resolution + normalization
# =============================================================================

def _can_manage(hackathon: Dict, email: str) -> bool:
    norm = _norm_email(email)
    return _norm_email(hackathon.get("created_by")) == norm or _is_admin(norm)


def _role_for(hackathon: Dict, email: str, is_judge_flag: Optional[bool] = None) -> str:
    norm = _norm_email(email)
    if _norm_email(hackathon.get("created_by")) == norm:
        return "organizer"
    if is_judge_flag is None:
        is_judge_flag = store.is_judge(hackathon["hackathon_id"], norm)
    if is_judge_flag:
        return "judge"
    return "participant"


def _display_name(email: str) -> str:
    if email and "@" in email:
        return email.split("@")[0].replace(".", " ").replace("_", " ").title()
    return (email or "Unknown").title()


def _coerce_criteria(value: Any) -> List[str]:
    """judging_criteria may come back from Postgres as a JSON string."""
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            if isinstance(parsed, list):
                return parsed
        except Exception:
            pass
    return list(DEFAULT_CRITERIA)


def _coerce_list(value: Any) -> List[str]:
    """A jsonb array column may come back as a JSON string from Postgres."""
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            if isinstance(parsed, list):
                return parsed
        except Exception:
            pass
    return []


def _coerce_dict(value: Any) -> Dict:
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return {}


# =============================================================================
# Pydantic models
# =============================================================================

def _validate_optional_ts(v: Optional[str]) -> Optional[str]:
    if v is None:
        return None
    s = str(v).strip()
    if not s:
        return None
    if _parse_iso_utc(s) is None:
        raise ValueError(f"Invalid ISO timestamp: {s}")
    return s


class HackathonCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = ""
    short_description: str = Field(default="", max_length=500)
    hackathon_type: str = "online"
    location: str = Field(default="", max_length=255)
    venue: str = Field(default="", max_length=255)
    registration_start: Optional[str] = None
    registration_end: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    submission_deadline: Optional[str] = None
    max_participants: int = Field(default=100, ge=1, le=100000)
    max_team_size: int = Field(default=4, ge=1, le=50)
    min_team_size: int = Field(default=1, ge=1, le=50)
    total_prize_pool: float = Field(default=0, ge=0)
    prize_description: str = ""
    rules: str = ""
    topics: List[str] = Field(default_factory=list)
    judging_criteria: List[str] = Field(default_factory=lambda: list(DEFAULT_CRITERIA))
    # Kept optional for backward compatibility with older clients; no longer shown in UI.
    has_team_matching: bool = False
    has_chat: bool = False
    has_voting: bool = True
    hide_results_until_completed: bool = False

    @field_validator("title")
    @classmethod
    def _clean_title(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Title cannot be blank")
        return s

    @field_validator("hackathon_type")
    @classmethod
    def _clean_type(cls, v: str) -> str:
        t = (v or "online").strip().lower()
        if t not in VALID_TYPES:
            raise ValueError(f"hackathon_type must be one of {sorted(VALID_TYPES)}")
        return t

    @field_validator(
        "registration_start", "registration_end", "start_date", "end_date", "submission_deadline",
        mode="before",
    )
    @classmethod
    def _clean_ts(cls, v: Optional[str]) -> Optional[str]:
        return _validate_optional_ts(v)

    @field_validator("judging_criteria")
    @classmethod
    def _clean_criteria(cls, v: List[str]) -> List[str]:
        cleaned = [c.strip() for c in v if c and c.strip()]
        if not cleaned:
            raise ValueError("At least one judging criterion is required")
        return cleaned

    @model_validator(mode="after")
    def _check_team_bounds(self) -> "HackathonCreate":
        if self.min_team_size > self.max_team_size:
            raise ValueError("min_team_size cannot exceed max_team_size")
        return self


class HackathonUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    short_description: Optional[str] = Field(default=None, max_length=500)
    status: Optional[str] = None
    hackathon_type: Optional[str] = None
    location: Optional[str] = Field(default=None, max_length=255)
    venue: Optional[str] = Field(default=None, max_length=255)
    registration_start: Optional[str] = None
    registration_end: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    submission_deadline: Optional[str] = None
    max_participants: Optional[int] = Field(default=None, ge=1, le=100000)
    max_team_size: Optional[int] = Field(default=None, ge=1, le=50)
    min_team_size: Optional[int] = Field(default=None, ge=1, le=50)
    total_prize_pool: Optional[float] = Field(default=None, ge=0)
    prize_description: Optional[str] = None
    rules: Optional[str] = None
    topics: Optional[List[str]] = None
    judging_criteria: Optional[List[str]] = None
    has_team_matching: Optional[bool] = None
    has_chat: Optional[bool] = None
    has_voting: Optional[bool] = None
    hide_results_until_completed: Optional[bool] = None

    @field_validator("title")
    @classmethod
    def _clean_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        s = v.strip()
        if not s:
            raise ValueError("Title cannot be blank")
        return s

    @field_validator("hackathon_type")
    @classmethod
    def _clean_type(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        t = v.strip().lower()
        if t not in VALID_TYPES:
            raise ValueError(f"hackathon_type must be one of {sorted(VALID_TYPES)}")
        return t

    @field_validator(
        "registration_start", "registration_end", "start_date", "end_date", "submission_deadline",
        mode="before",
    )
    @classmethod
    def _clean_ts(cls, v: Optional[str]) -> Optional[str]:
        return _validate_optional_ts(v)

    @field_validator("judging_criteria")
    @classmethod
    def _clean_criteria(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        cleaned = [c.strip() for c in v if c and c.strip()]
        if not cleaned:
            raise ValueError("At least one judging criterion is required")
        return cleaned


class JudgeAdd(BaseModel):
    judge_email: Optional[str] = None
    judge_emails: Optional[List[str]] = None


class TeamCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    description: str = ""
    max_members: int = Field(default=4, ge=1, le=50)
    is_public: bool = True

    @field_validator("name")
    @classmethod
    def _clean_name(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Team name cannot be blank")
        return s


class SubmissionUpsert(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = ""
    repo_url: str = ""
    demo_url: str = ""
    video_url: str = ""
    slides_url: str = ""

    @field_validator("title")
    @classmethod
    def _clean_title(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Project title cannot be blank")
        return s

    @field_validator("repo_url")
    @classmethod
    def _clean_repo(cls, v: str) -> str:
        return _validate_http_url(v, "repo_url")

    @field_validator("demo_url")
    @classmethod
    def _clean_demo(cls, v: str) -> str:
        return _validate_http_url(v, "demo_url")

    @field_validator("video_url")
    @classmethod
    def _clean_video(cls, v: str) -> str:
        return _validate_http_url(v, "video_url")

    @field_validator("slides_url")
    @classmethod
    def _clean_slides(cls, v: str) -> str:
        return _validate_http_url(v, "slides_url")


class ScoreSubmit(BaseModel):
    criteria: Dict[str, float] = Field(default_factory=dict)
    feedback: str = ""
    ai_assisted: bool = False  # True if the feedback was AI-drafted (transparency)


# =============================================================================
# Endpoints
# =============================================================================

# Suggested demo personas for the dev-only switcher (never shown in prod).
DEV_PERSONAS = [
    {"email": "demo-organizer@databricks.com", "name": "Demo Organizer", "hint": "Owns the seeded hackathons"},
    {"email": "alex.organizer@databricks.com", "name": "Alex (Organizer)", "hint": "Create & manage hackathons"},
    {"email": "sam.participant@databricks.com", "name": "Sam (Participant)", "hint": "Form a team & submit"},
    {"email": "riley.participant@databricks.com", "name": "Riley (Participant)", "hint": "Join a team"},
    {"email": "jordan.judge@databricks.com", "name": "Jordan (Judge)", "hint": "Score submissions"},
    {"email": "casey.voter@databricks.com", "name": "Casey (Voter)", "hint": "Community votes"},
]


@router.get("/hackathons/dev/persona-config")
async def dev_persona_config(request: Request) -> Dict:
    """Tells the frontend whether the dev persona switcher is available, the
    suggested personas, and who the backend currently resolves the caller as.
    Returns enabled=False in production so the UI hides it."""
    return {
        "enabled": _dev_auth_enabled(),
        "current": _resolve_hackathon_user(request),
        "personas": DEV_PERSONAS,
    }


@router.get("/hackathons")
async def list_hackathons(request: Request) -> List[Dict]:
    me = _resolve_hackathon_user(request)
    is_admin = _is_admin(me)
    hackathons = store.list_hackathons()
    team_counts, sub_counts = store.list_counts_by_hackathon()
    judged_ids = store.judged_hackathon_ids(me)

    out = []
    for h in hackathons:
        hid = h["hackathon_id"]
        can_manage = _can_manage(h, me)
        # Hide drafts from everyone except the organizer and APP_ADMINS.
        if h["status"] == "draft" and not can_manage:
            continue
        out.append({
            "hackathon_id": hid,
            "title": h["title"],
            "short_description": h.get("short_description") or "",
            "description": h.get("description") or "",
            "status": h["status"],
            "hackathon_type": h.get("hackathon_type") or "online",
            "prize_description": h.get("prize_description") or "",
            "has_voting": bool(h.get("has_voting", True)),
            "hide_results_until_completed": bool(h.get("hide_results_until_completed") or False),
            "team_count": team_counts.get(hid, 0),
            "submission_count": sub_counts.get(hid, 0),
            "your_role": _role_for(h, me, is_judge_flag=(hid in judged_ids)),
            "can_manage": can_manage,
            "is_admin": is_admin,
            "created_by": h["created_by"],
            "created_at": _iso(h.get("created_at")),
        })
    return out


@router.post("/hackathons")
async def create_hackathon(body: HackathonCreate, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    row = {
        "hackathon_id": _new_id(),
        "title": body.title,
        "description": body.description,
        "short_description": body.short_description,
        "status": "draft",
        "hackathon_type": body.hackathon_type,
        "location": body.location,
        "venue": body.venue,
        "registration_start": body.registration_start,
        "registration_end": body.registration_end,
        "start_date": body.start_date,
        "end_date": body.end_date,
        "submission_deadline": body.submission_deadline,
        "max_participants": body.max_participants,
        "max_team_size": body.max_team_size,
        "min_team_size": body.min_team_size,
        "total_prize_pool": body.total_prize_pool,
        "prize_description": body.prize_description,
        "rules": body.rules,
        "topics": [t.strip() for t in (body.topics or []) if t and t.strip()],
        "judging_criteria": body.judging_criteria or list(DEFAULT_CRITERIA),
        "has_team_matching": body.has_team_matching,
        "has_chat": body.has_chat,
        "has_voting": body.has_voting,
        "hide_results_until_completed": body.hide_results_until_completed,
        "created_by": me,
        "created_at": _now(),
        "updated_at": _now(),
    }
    store.create_hackathon(row)
    logger.info(f"[Hackathon] Created '{body.title}' by {me}")
    return {"hackathon_id": row["hackathon_id"]}


@router.get("/hackathons/{hid}")
async def get_hackathon_detail(hid: str, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")

    can_manage = _can_manage(h, me)
    if h["status"] == "draft" and not can_manage:
        raise HTTPException(status_code=404, detail="Hackathon not found")

    raw_judges = store.list_judges(hid)
    is_judge_flag = any(_norm_email(j.get("judge_email")) == me for j in raw_judges)
    role = _role_for(h, me, is_judge_flag=is_judge_flag)

    raw_teams = store.list_teams(hid)
    raw_members = store.list_members_for_hackathon(hid)
    raw_submissions = store.list_submissions(hid)
    raw_scores = store.list_scores_for_hackathon(hid)
    raw_votes = store.list_votes_for_hackathon(hid)

    members_by_team: Dict[str, List[Dict]] = {}
    my_team_ids: Set[str] = set()
    for m in raw_members:
        tid = m["team_id"]
        members_by_team.setdefault(tid, []).append(m)
        if _norm_email(m.get("member_email")) == me:
            my_team_ids.add(tid)

    sub_by_team = {sub["team_id"]: sub for sub in raw_submissions}
    team_by_id = {t["team_id"]: t for t in raw_teams}

    scores_by_sub: Dict[str, List[Dict]] = {}
    for sc in raw_scores:
        scores_by_sub.setdefault(sc["submission_id"], []).append(sc)

    votes_by_sub: Dict[str, List[Dict]] = {}
    for v in raw_votes:
        votes_by_sub.setdefault(v["submission_id"], []).append(v)

    teams = []
    for t in raw_teams:
        tid = t["team_id"]
        members = members_by_team.get(tid, [])
        teams.append({
            "team_id": tid,
            "name": t["name"],
            "description": t.get("description") or "",
            "leader_email": _norm_email(t["leader_email"]),
            "leader_name": _display_name(t["leader_email"]),
            "max_members": int(t.get("max_members") or 4),
            "members": [
                {
                    "email": _norm_email(m["member_email"]),
                    "name": _display_name(m["member_email"]),
                    "role": m.get("role", "member"),
                }
                for m in members
            ],
            "member_count": len(members),
            "has_submission": tid in sub_by_team,
            "is_mine": tid in my_team_ids,
        })

    submissions = []
    for sub in raw_submissions:
        sid = sub["submission_id"]
        team = team_by_id.get(sub["team_id"], {})
        all_scores = scores_by_sub.get(sid, [])
        all_votes = votes_by_sub.get(sid, [])
        my_score = next(
            (s for s in all_scores if _norm_email(s.get("judge_email")) == me),
            None,
        )
        submissions.append({
            "submission_id": sid,
            "team_id": sub["team_id"],
            "team_name": team.get("name", "Unknown team"),
            "title": sub["title"],
            "description": sub.get("description") or "",
            "repo_url": sub.get("repo_url") or "",
            "demo_url": sub.get("demo_url") or "",
            "video_url": sub.get("video_url") or "",
            "slides_url": sub.get("slides_url") or "",
            "vote_count": len(all_votes),
            "voted_by_me": any(_norm_email(v.get("voter_email")) == me for v in all_votes),
            "scored_by_me": my_score is not None if role == "judge" else False,
            "my_score": (
                {
                    "criteria": _coerce_dict(my_score.get("criteria")),
                    "feedback": my_score.get("feedback") or "",
                    "ai_assisted": bool(my_score.get("ai_assisted")),
                }
                if my_score and role == "judge"
                else None
            ),
            "ai_assisted_count": sum(1 for s in all_scores if s.get("ai_assisted")),
            "judge_count": len(all_scores),
        })

    judges = [
        {"email": _norm_email(j["judge_email"]), "name": _display_name(j["judge_email"])}
        for j in raw_judges
    ]

    return {
        "hackathon_id": h["hackathon_id"],
        "title": h["title"],
        "description": h.get("description") or "",
        "short_description": h.get("short_description") or "",
        "status": h["status"],
        "hackathon_type": h.get("hackathon_type") or "online",
        "location": h.get("location") or "",
        "venue": h.get("venue") or "",
        "registration_start": _iso(h.get("registration_start")),
        "registration_end": _iso(h.get("registration_end")),
        "start_date": _iso(h.get("start_date")),
        "end_date": _iso(h.get("end_date")),
        "submission_deadline": _iso(h.get("submission_deadline")),
        "max_participants": int(h.get("max_participants") or 100),
        "max_team_size": int(h.get("max_team_size") or 4),
        "min_team_size": int(h.get("min_team_size") or 1),
        "total_prize_pool": float(h.get("total_prize_pool") or 0),
        "prize_description": h.get("prize_description") or "",
        "rules": h.get("rules") or "",
        "topics": _coerce_list(h.get("topics")),
        "judging_criteria": _coerce_criteria(h.get("judging_criteria")),
        "has_team_matching": bool(h.get("has_team_matching", False)),
        "has_chat": bool(h.get("has_chat", False)),
        "has_voting": bool(h.get("has_voting", True)),
        "hide_results_until_completed": bool(h.get("hide_results_until_completed") or False),
        "created_by": h["created_by"],
        "organizer_name": _display_name(h["created_by"]),
        "your_role": role,
        "your_email": me,
        "can_manage": can_manage,
        "is_admin": _is_admin(me),
        "participant_count": len(raw_members),
        "my_team_ids": list(my_team_ids),
        "teams": teams,
        "submissions": submissions,
        "judges": judges,
    }


@router.patch("/hackathons/{hid}")
async def update_hackathon(hid: str, body: HackathonUpdate, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if not _can_manage(h, me):
        raise HTTPException(status_code=403, detail="Only the organizer or an app admin can edit this hackathon")

    # Use exclude_unset so explicitly cleared optional fields (e.g. timestamps set to None)
    # are persisted while omitted fields remain untouched.
    fields = body.model_dump(exclude_unset=True)
    # Guard non-nullable fields if caller passed explicit null
    for non_null in (
        "title", "description", "short_description", "status", "hackathon_type",
        "location", "venue", "max_participants", "max_team_size", "min_team_size",
        "total_prize_pool", "prize_description", "rules", "topics", "judging_criteria",
        "has_team_matching", "has_chat", "has_voting", "hide_results_until_completed",
    ):
        if non_null in fields and fields[non_null] is None:
            del fields[non_null]

    if "status" in fields and fields["status"] not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid status")

    effective_min = int(fields.get("min_team_size", h.get("min_team_size") or 1))
    effective_max = int(fields.get("max_team_size", h.get("max_team_size") or 4))
    if effective_min > effective_max:
        raise HTTPException(status_code=400, detail="min_team_size cannot exceed max_team_size")

    if "topics" in fields and fields["topics"] is not None:
        fields["topics"] = [t.strip() for t in fields["topics"] if t and t.strip()]

    if not fields:
        return {"success": True}
    store.update_hackathon(hid, fields)
    return {"success": True}


@router.delete("/hackathons/{hid}")
async def delete_hackathon(hid: str, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if not _can_manage(h, me):
        raise HTTPException(status_code=403, detail="Only the organizer or an app admin can delete this hackathon")
    store.delete_hackathon(hid)
    logger.info(f"[Hackathon] Deleted '{h['title']}' ({hid}) by {me}")
    return {"success": True}


@router.post("/hackathons/{hid}/judges")
async def add_judge(hid: str, body: JudgeAdd, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if not _can_manage(h, me):
        raise HTTPException(status_code=403, detail="Only the organizer or an app admin can add judges")

    raw = body.judge_emails if body.judge_emails is not None else [body.judge_email]
    organizer = _norm_email(h.get("created_by"))
    seen, emails = set(), []
    for e in raw:
        if not e or "@" not in e:
            continue
        norm = _norm_email(e)
        if norm == organizer or norm in seen:
            continue
        seen.add(norm)
        emails.append(norm)
    if not emails:
        raise HTTPException(
            status_code=400,
            detail="At least one valid email is required (the organizer can't be a judge of their own hackathon)",
        )

    # Conflict-of-interest guard: a competing team member cannot be assigned as a judge.
    team_member_emails = {
        _norm_email(m.get("member_email"))
        for m in store.list_members_for_hackathon(hid)
    }
    conflicts = [e for e in emails if e in team_member_emails]
    if conflicts:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot assign competing team participant(s) as judges: {', '.join(conflicts)}",
        )

    store.add_judges_bulk(hid, emails, me)
    return {"success": True, "added": len(emails)}


@router.delete("/hackathons/{hid}/judges/{email}")
async def remove_judge_endpoint(hid: str, email: str, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if not _can_manage(h, me):
        raise HTTPException(status_code=403, detail="Only the organizer or an app admin can remove judges")
    store.remove_judge(hid, _norm_email(email))
    return {"success": True}


@router.get("/hackathons/{hid}/judge-candidates")
async def judge_candidates(hid: str, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if not _can_manage(h, me):
        raise HTTPException(status_code=403, detail="Only the organizer or an app admin can view judge candidates")

    try:
        from src.backend.services.lakebase import get_workshop_users
        result = get_workshop_users() or {}
        users = result.get("users", []) if isinstance(result, dict) else (result or [])
    except Exception:
        users = []

    assigned = {_norm_email(j.get("judge_email")) for j in store.list_judges(hid)}
    team_members = {
        _norm_email(m.get("member_email"))
        for m in store.list_members_for_hackathon(hid)
    }
    organizer = _norm_email(h.get("created_by"))

    candidates = []
    for u in users:
        email = _norm_email(u.get("email"))
        if not email or email == organizer or email in assigned or email in team_members:
            continue
        candidates.append({
            "email": email,
            "name": u.get("display_name") or _display_name(email),
        })
    return {"candidates": candidates}


@router.post("/hackathons/{hid}/teams")
async def create_team(hid: str, body: TeamCreate, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if h["status"] not in TEAM_ACTIVE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Teams can only be created while registration is open or the hackathon is in progress",
        )
    if store.is_judge(hid, me):
        raise HTTPException(
            status_code=400,
            detail="Assigned judges cannot create or join a team in the same hackathon",
        )
    if store.teams_for_user(hid, me):
        raise HTTPException(status_code=400, detail="You are already on a team in this hackathon")

    all_members = store.list_members_for_hackathon(hid)
    max_participants = int(h.get("max_participants") or 100)
    if len(all_members) >= max_participants:
        raise HTTPException(status_code=400, detail="This hackathon has reached its maximum participant limit")

    tid = _new_id()
    hack_max = int(h.get("max_team_size") or 4)
    max_members = max(1, min(int(body.max_members or hack_max), hack_max))
    store.create_team({
        "team_id": tid,
        "hackathon_id": hid,
        "name": body.name,
        "description": body.description,
        "leader_email": me,
        "max_members": max_members,
        "is_public": body.is_public,
        "created_at": _now(),
    })
    store.add_member(tid, me, role="leader")
    return {"team_id": tid}


@router.post("/hackathons/{hid}/teams/{tid}/join")
async def join_team(hid: str, tid: str, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if h["status"] not in TEAM_ACTIVE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Teams can only be joined while registration is open or the hackathon is in progress",
        )
    if store.is_judge(hid, me):
        raise HTTPException(
            status_code=400,
            detail="Assigned judges cannot create or join a team in the same hackathon",
        )
    team = store.get_team(tid)
    if not team or team["hackathon_id"] != hid:
        raise HTTPException(status_code=404, detail="Team not found")
    if store.teams_for_user(hid, me):
        raise HTTPException(status_code=400, detail="You are already on a team in this hackathon")

    all_members = store.list_members_for_hackathon(hid)
    max_participants = int(h.get("max_participants") or 100)
    if len(all_members) >= max_participants:
        raise HTTPException(status_code=400, detail="This hackathon has reached its maximum participant limit")

    members = [m for m in all_members if m["team_id"] == tid]
    if len(members) >= int(team.get("max_members") or 4):
        raise HTTPException(status_code=400, detail="This team is full")
    store.add_member(tid, me, role="member")
    return {"success": True}


@router.post("/hackathons/{hid}/teams/{tid}/leave")
async def leave_team(hid: str, tid: str, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if h["status"] not in TEAM_ACTIVE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="You can only leave a team while registration is open or the hackathon is in progress",
        )
    team = store.get_team(tid)
    if not team or team["hackathon_id"] != hid:
        raise HTTPException(status_code=404, detail="Team not found")

    members = store.list_members(tid)
    if not any(_norm_email(m.get("member_email")) == me for m in members):
        raise HTTPException(status_code=400, detail="You are not a member of this team")

    remaining = [m for m in members if _norm_email(m.get("member_email")) != me]
    if not remaining:
        if store.get_submission_by_team(tid) is not None:
            raise HTTPException(
                status_code=400,
                detail="You are the only member on a team with a submission. Delete the team instead.",
            )
        store.delete_team(tid)
        return {"success": True, "team_deleted": True}

    store.remove_member(tid, me)
    if _norm_email(team["leader_email"]) == me:
        next_leader = _norm_email(remaining[0]["member_email"])
        store.set_team_leader(tid, next_leader)
        return {"success": True, "team_deleted": False, "new_leader": next_leader}

    return {"success": True, "team_deleted": False}


@router.delete("/hackathons/{hid}/teams/{tid}")
async def delete_team_endpoint(hid: str, tid: str, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    team = store.get_team(tid)
    if not team or team["hackathon_id"] != hid:
        raise HTTPException(status_code=404, detail="Team not found")

    is_manager = _can_manage(h, me)
    is_leader = _norm_email(team["leader_email"]) == me
    if not is_leader and not is_manager:
        raise HTTPException(status_code=403, detail="Only the team leader or organizer can delete this team")
    if not is_manager and h["status"] not in TEAM_ACTIVE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Teams can only be deleted by their leader while registration is open or in progress",
        )
    store.delete_team(tid)
    return {"success": True}


@router.delete("/hackathons/{hid}/teams/{tid}/members/{email}")
async def remove_team_member_endpoint(hid: str, tid: str, email: str, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    team = store.get_team(tid)
    if not team or team["hackathon_id"] != hid:
        raise HTTPException(status_code=404, detail="Team not found")

    is_manager = _can_manage(h, me)
    is_leader = _norm_email(team["leader_email"]) == me
    if not is_leader and not is_manager:
        raise HTTPException(status_code=403, detail="Only the team leader or organizer can remove team members")
    if not is_manager and h["status"] not in TEAM_ACTIVE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Team rosters are locked after the in-progress phase",
        )

    target = _norm_email(email)
    if target == _norm_email(team["leader_email"]):
        raise HTTPException(status_code=400, detail="Use leave or delete team instead of removing the leader")
    members = store.list_members(tid)
    if not any(_norm_email(m.get("member_email")) == target for m in members):
        raise HTTPException(status_code=404, detail="Member not found on this team")

    store.remove_member(tid, target)
    return {"success": True}


@router.post("/hackathons/{hid}/teams/{tid}/submit")
async def upsert_submission(hid: str, tid: str, body: SubmissionUpsert, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if h["status"] not in SUBMISSION_ACTIVE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Submissions are only accepted while registration is open or the hackathon is in progress",
        )
    deadline = _parse_iso_utc(h.get("submission_deadline"))
    if deadline and datetime.now(timezone.utc) > deadline:
        raise HTTPException(status_code=400, detail="The submission deadline has passed")

    team = store.get_team(tid)
    if not team or team["hackathon_id"] != hid:
        raise HTTPException(status_code=404, detail="Team not found")
    if _norm_email(team["leader_email"]) != me:
        raise HTTPException(status_code=403, detail="Only the team leader can submit")

    min_size = int(h.get("min_team_size") or 1)
    members = store.list_members(tid)
    if len(members) < min_size:
        raise HTTPException(
            status_code=400,
            detail=f"Your team needs at least {min_size} member(s) before submitting",
        )

    existing = store.get_submission_by_team(tid)
    store.upsert_submission({
        "submission_id": existing["submission_id"] if existing else _new_id(),
        "hackathon_id": hid,
        "team_id": tid,
        "submitted_by": me,
        "title": body.title,
        "description": body.description,
        "repo_url": body.repo_url,
        "demo_url": body.demo_url,
        "video_url": body.video_url,
        "slides_url": body.slides_url,
        "created_at": existing["created_at"] if existing else _now(),
        "updated_at": _now(),
    })
    return {"success": True}


@router.post("/hackathons/{hid}/submissions/{sid}/score")
async def score_submission(hid: str, sid: str, body: ScoreSubmit, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if h["status"] not in JUDGING_ACTIVE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Scoring is only open while the hackathon is in progress or in judging",
        )
    if not store.is_judge(hid, me):
        raise HTTPException(status_code=403, detail="Only assigned judges can score submissions")
    sub = store.get_submission(sid)
    if not sub or sub["hackathon_id"] != hid:
        raise HTTPException(status_code=404, detail="Submission not found")

    criteria_names = _coerce_criteria(h.get("judging_criteria"))
    cleaned: Dict[str, float] = {}
    for name in criteria_names:
        try:
            val = float(body.criteria.get(name, 0))
        except (TypeError, ValueError):
            val = 0.0
        cleaned[name] = max(0.0, min(10.0, val))
    overall = round(sum(cleaned.values()) / len(cleaned), 2) if cleaned else 0.0
    ai_assisted = bool(body.ai_assisted and body.feedback.strip())
    store.upsert_score(sid, me, cleaned, overall, body.feedback, ai_assisted=ai_assisted)
    return {"success": True, "overall": overall}


@router.post("/hackathons/{hid}/submissions/{sid}/vote")
async def vote_submission(hid: str, sid: str, request: Request) -> Dict:
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")
    if not h.get("has_voting", True):
        raise HTTPException(status_code=400, detail="Community voting is disabled for this hackathon")
    if h["status"] not in VOTING_ACTIVE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Community voting is only open while the hackathon is in progress or in judging",
        )
    sub = store.get_submission(sid)
    if not sub or sub["hackathon_id"] != hid:
        raise HTTPException(status_code=404, detail="Submission not found")
    now_on = store.toggle_vote(sid, me)
    return {"voted": now_on, "vote_count": len(store.list_votes(sid))}


@router.get("/hackathons/{hid}/results")
async def hackathon_results(hid: str, request: Request) -> Dict:
    """Compute-on-read leaderboard: rank by avg judge overall, tie-break on votes."""
    me = _resolve_hackathon_user(request)
    h = store.get_hackathon(hid)
    if not h:
        raise HTTPException(status_code=404, detail="Hackathon not found")

    can_manage = _can_manage(h, me)
    if h["status"] == "draft" and not can_manage:
        raise HTTPException(status_code=404, detail="Hackathon not found")

    hide_until_completed = bool(h.get("hide_results_until_completed") or False)
    results_hidden = hide_until_completed and h["status"] != "completed"
    role = _role_for(h, me)

    if results_hidden and not can_manage:
        return {
            "hackathon_id": hid,
            "title": h["title"],
            "status": h["status"],
            "your_role": role,
            "can_manage": False,
            "has_voting": bool(h.get("has_voting", True)),
            "results_hidden": True,
            "results": [],
        }

    raw_submissions = store.list_submissions(hid)
    raw_teams = store.list_teams(hid)
    raw_scores = store.list_scores_for_hackathon(hid)
    raw_votes = store.list_votes_for_hackathon(hid)

    team_by_id = {t["team_id"]: t for t in raw_teams}
    scores_by_sub: Dict[str, List[Dict]] = {}
    for sc in raw_scores:
        scores_by_sub.setdefault(sc["submission_id"], []).append(sc)
    votes_by_sub: Dict[str, int] = {}
    for v in raw_votes:
        votes_by_sub[v["submission_id"]] = votes_by_sub.get(v["submission_id"], 0) + 1

    rows = []
    for sub in raw_submissions:
        sid = sub["submission_id"]
        scores = scores_by_sub.get(sid, [])
        judge_count = len(scores)
        avg = round(sum(float(s.get("overall", 0)) for s in scores) / judge_count, 2) if judge_count else 0.0
        votes = votes_by_sub.get(sid, 0)
        team = team_by_id.get(sub["team_id"], {})
        feedback_items = [
            {
                "judge_name": _display_name(s.get("judge_email") or ""),
                "overall": float(s.get("overall") or 0),
                "feedback": s.get("feedback") or "",
                "ai_assisted": bool(s.get("ai_assisted")),
                "criteria": _coerce_dict(s.get("criteria")),
            }
            for s in scores
        ]
        rows.append({
            "submission_id": sid,
            "team_name": team.get("name", "Unknown team"),
            "title": sub["title"],
            "avg_score": avg,
            "judge_count": judge_count,
            "vote_count": votes,
            "repo_url": sub.get("repo_url") or "",
            "demo_url": sub.get("demo_url") or "",
            "ai_assisted_count": sum(1 for s in scores if s.get("ai_assisted")),
            "feedback_items": feedback_items,
        })

    rows.sort(key=lambda r: (r["avg_score"], r["vote_count"]), reverse=True)
    for i, r in enumerate(rows, start=1):
        r["rank"] = i

    return {
        "hackathon_id": hid,
        "title": h["title"],
        "status": h["status"],
        "your_role": role,
        "can_manage": can_manage,
        "has_voting": bool(h.get("has_voting", True)),
        "results_hidden": results_hidden,
        "results": rows,
    }


# =============================================================================
# AI assist: generate field text with an LLM ("Generate with AI")
# =============================================================================

class AIGenerateRequest(BaseModel):
    field: str = Field(..., description="hackathon_description | hackathon_short | team_description | submission_description | judge_feedback")
    context: Dict[str, Any] = Field(default_factory=dict)


_AI_TELEMETRY_FIELDS = {
    "hackathon_description": "hackathon-description",
    "hackathon_short": "hackathon-short",
    "team_description": "team-description",
    "submission_description": "submission-description",
    "judge_feedback": "judge-feedback",
}


def _build_ai_prompt(field: str, ctx: Dict[str, Any]) -> str:
    """Turn a field + context into a focused instruction for the LLM."""
    def g(key: str, default: str = "") -> str:
        v = ctx.get(key, default)
        return str(v).strip() if v is not None else default

    if field == "hackathon_description":
        return (
            "You are helping an organizer launch a hackathon. Write an engaging "
            "1-2 paragraph description that motivates people to participate. "
            f"Title: '{g('title', 'an upcoming hackathon')}'. "
            f"Theme/notes: {g('notes', 'open theme')}. "
            f"Format: {g('hackathon_type', 'online')}. "
            "Cover the goal, who should join, and what makes it exciting. "
            "Return only the description text, no headings or preamble."
        )
    if field == "hackathon_short":
        return (
            "Write a single punchy sentence (max 15 words) summarizing this "
            f"hackathon for a card. Title: '{g('title')}'. "
            f"Notes: {g('notes')}. Return only the sentence."
        )
    if field == "team_description":
        return (
            "Write a short, energetic team bio (1-2 sentences) for a hackathon team. "
            f"Team name: '{g('team_name', 'our team')}'. "
            f"Hackathon: '{g('hackathon_title')}'. "
            f"Notes: {g('notes', 'a passionate builder team')}. "
            "Return only the bio text."
        )
    if field == "submission_description":
        return (
            "Write a compelling project summary (2-3 sentences) for a hackathon "
            "submission that will be read by judges. "
            f"Project title: '{g('title', 'our project')}'. "
            f"What it does / notes: {g('notes', 'an innovative build')}. "
            f"Hackathon: '{g('hackathon_title')}'. "
            "Emphasize the problem solved, approach, and impact. "
            "Return only the summary text."
        )
    if field == "judge_feedback":
        crit = ctx.get("scores") or {}
        crit_str = ", ".join(f"{k}: {v}/10" for k, v in crit.items()) if isinstance(crit, dict) else ""
        return (
            "You are a hackathon judge. Write constructive, encouraging feedback "
            "(2-4 sentences) for a project submission based on the scores given. "
            f"Project: '{g('title', 'the project')}'. "
            f"Scores — {crit_str or 'not yet scored'}. "
            f"Notes: {g('notes', '')}. "
            "Be specific, balance strengths with one area to improve. "
            "Return only the feedback text."
        )
    return (
        f"Write helpful text for the field '{field}'. Context: {ctx}. "
        "Return only the text."
    )


@router.post("/hackathons/ai/generate")
async def hackathon_ai_generate(body: AIGenerateRequest, request: Request) -> Dict:
    """Generate field text with the LLM. Auth is implicit (any signed-in user)."""
    _ = _resolve_hackathon_user(request)
    prompt = _build_ai_prompt(body.field, body.context)
    result = await call_databricks_serving_endpoint(
        prompt=prompt,
        max_tokens=512,
        temperature=0.8,
        feature="hackathon",
        action="ai-generate",
        detail=_AI_TELEMETRY_FIELDS.get(body.field, "other"),
    )
    text = (result.get("response") or "").strip()
    available = bool(text) and not text.startswith("[Error]")
    return {
        "text": text if available else "",
        "model": result.get("model", "unknown"),
        "available": available,
        "notice": text if not available else "",
    }
