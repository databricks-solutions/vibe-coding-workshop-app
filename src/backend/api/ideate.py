"""
Ideate API: a standalone space for shaping raw ideas into decision-ready briefs.

The browser sends the approved context with every call, so the steps touch no
sessions or workshop state (ideas are saved separately, see ideate_ideas.py). The one write is
/ideate/submit, which adds a committed idea to the use case catalog
(usecase_descriptions) as an inactive entry for an admin to review.
"""

import json
import logging
import math
import os
import re
import time
from collections import deque
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from src.backend.api.ideate_prompts import (
    CATALOG_PROMPT,
    SHAPE_KINDS,
    STEP_PROMPTS,
    brief_prompt_for,
    build_step_system_prompt,
)

logger = logging.getLogger(__name__)
router = APIRouter()

try:
    from src.backend.api.routes import SERVING_ENDPOINT_NAME, _stream_with_retry, call_databricks_serving_endpoint, resolve_endpoint
except Exception:  # pragma: no cover
    SERVING_ENDPOINT_NAME = ""

    async def call_databricks_serving_endpoint(*args, **kwargs):  # type: ignore
        return {"response": "", "model": "none", "usage": None}

    def resolve_endpoint(preferred):  # type: ignore
        return preferred or None

    async def _stream_with_retry(*args, **kwargs):  # type: ignore
        yield 'data: {"type": "error", "error": "LLM not available"}\n\n'

try:
    from src.backend.api.routes import (
        _get_session_user,
        _invalidate_cache,
        execute_insert,
        execute_query,
        get_industries,
        get_schema,
        is_lakebase_configured,
    )
except Exception:  # pragma: no cover
    def get_industries():  # type: ignore
        return []

    def is_lakebase_configured():  # type: ignore
        return False


MAX_CONTEXT_CHARS = 14000
AI_UNAVAILABLE = "The AI assistant isn't reachable right now. Check that a model serving endpoint is configured, then try again."
MAX_IDEA_CHARS = 200_000
MAX_FEEDBACK_CHARS = 20_000
MAX_BRIEF_CHARS = 200_000
RATE_PER_MIN = int(os.getenv("IDEATE_RATE_PER_MIN", "120"))
_rate_buckets: Dict[str, deque] = {}


class IdeateStepRequest(BaseModel):
    step: str = Field(max_length=40)
    idea: Dict[str, Any] = {}
    feedback: Optional[str] = Field(default=None, max_length=MAX_FEEDBACK_CHARS)


class IdeateBriefRequest(BaseModel):
    idea: Dict[str, Any] = {}
    feedback: Optional[str] = Field(default=None, max_length=MAX_FEEDBACK_CHARS)
    current_brief: Optional[str] = Field(default=None, max_length=MAX_BRIEF_CHARS)


class QuestionValidateRequest(BaseModel):
    question: str = Field(min_length=3, max_length=500)
    existing_questions: List[str] = []
    idea: Dict[str, Any] = {}


def _guard(request: Request, idea: Dict[str, Any]) -> Optional[JSONResponse]:
    """A bounded idea, and a per-user rate limit on LLM calls (identified users only, so a shared fallback identity is never throttled)."""
    user = _get_session_user(request)
    if len(json.dumps(idea, ensure_ascii=False, default=str)) > MAX_IDEA_CHARS:
        return JSONResponse({"error": "This idea is too large to send. Trim long answers and try again."}, status_code=413)
    if RATE_PER_MIN > 0 and user and user != "unknown":
        now = time.monotonic()
        bucket = _rate_buckets.setdefault(user, deque())
        while bucket and bucket[0] < now - 60:
            bucket.popleft()
        if len(bucket) >= RATE_PER_MIN:
            return JSONResponse({"error": "That's a lot of requests in a minute. Give it a moment and try again."}, status_code=429)
        bucket.append(now)
    return None


class IdeateSubmitRequest(BaseModel):
    idea_id: Optional[str] = None
    idea: Dict[str, Any] = {}
    business_case: Optional[Dict[str, Any]] = None
    value_profile: Optional[Dict[str, Any]] = None
    brief: Optional[str] = None
    industry: Optional[str] = None
    industry_label: str
    use_case_label: str
    category: Optional[str] = None
    use_case: Optional[str] = None


DRIVER_INPUTS = {
    "time_saved": ["baseline_minutes", "target_minutes", "events_per_day", "headcount", "people_per_event", "days_per_year", "hourly_rate"],
    "cost_avoided": ["events_per_year", "reduction_pct", "cost_per_event"],
    "revenue_uplift": ["volume_per_year", "uplift_pct", "value_per_unit"],
}
ROLLOUT_KEY = "rollout_units"
UNITS = {"minutes", "events", "people", "days", "$/hour", "$", "%", "units"}
REFRESH = {"daily", "hourly", "frequent", "streaming"}
TRANSFORMS = {"light", "medium", "heavy"}
MAX_GENIE_QUESTIONS = 6
MAX_PROVIDED_QUESTIONS = 10
MAX_GENIE_ALTERNATES = 4
MAX_IMPACT_QUESTIONS = 5
MAX_CLARIFY_QUESTIONS = 6
MAX_ROLLOUT_UNITS = 10000
VALUE_SIZES = {"$", "$$", "$$$"}
HARD_SHARES = {"mostly hard", "mixed", "mostly soft"}
BUSINESS_LINES = {"cost", "revenue", "risk", "capacity"}

# Structured steps use a generous ceiling so JSON replies never truncate mid-object on
# Sonnet 5.5 or reasoning models.
STEP_MAX_TOKENS = 8000
ANALYSIS_STEPS = {"impact", "summary"}
ANALYSIS_MAX_TOKENS = 8000
# Keep total request latency safely below the ~60s Databricks Apps proxy cutoff.
STEP_REQUEST_BUDGET_S = 48.0
STEP_ATTEMPT_TIMEOUT_S = 34.0
STEP_RETRY_MIN_REMAINING_S = 16.0
RETRY_NOTE = {
    "": "\n\nYour previous reply was cut off or not valid JSON. Keep every string concise (1 short sentence max) and return ONLY the valid JSON object.",
    "impact": "\n\nYour previous reply could not be used: it was not valid JSON, or fewer than 2 questions used the allowed input keys. "
              "Return ONLY the JSON object, with every question and input key spelled exactly as listed for its driver.",
}
STEP_TEMPERATURE = {"impact": 0.3, "summary": 0.5}
DEFAULT_TEMPERATURE = 0.6


def _mode(idea: Dict[str, Any]) -> str:
    return "insights" if idea.get("mode") == "insights" else "ideate"


def get_idea_studio_version() -> str:
    """Active Idea Studio version ('v1' default or 'v2' when configured in Workshop Parameters)."""
    try:
        from src.backend.api.routes import get_workshop_parameters_sync
        val = (get_workshop_parameters_sync().get("idea_studio_version") or "").strip().lower()
        if val in ("v1", "v2"):
            return val
    except Exception:
        pass
    env_val = os.getenv("IDEA_STUDIO_VERSION", "v1").strip().lower()
    return "v2" if env_val == "v2" else "v1"


QUESTION_KINDS = {
    "look_back": "look_back",
    "diagnostic": "look_back",
    "track_live": "track_live",
    "monitoring": "track_live",
    "look_ahead": "look_ahead",
    "predictive": "look_ahead",
    "what_to_do": "what_to_do",
    "prescriptive": "what_to_do",
}


def _phrase(value: Any, limit: int = 120) -> str:
    """Drop malformed/overlong suggestions instead of cutting off a condition or unit."""
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text if len(text) <= limit else ""


def _normalize_questions(data: Dict[str, Any], provided: Any) -> Optional[Dict[str, Any]]:
    """Provided questions first and verbatim, then new ones, deduped and capped."""
    out: List[str] = []
    seen: set = set()
    key_to_text: Dict[str, str] = {}

    def _q_key(s: str) -> str:
        return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()

    def add(q: str, verbatim: bool) -> Optional[str]:
        text = q.strip() if verbatim else re.sub(r"^(?:[-*•]|\d+[.)])\s*", "", re.sub(r"\s+", " ", q).strip())
        if not text:
            return None
        if not verbatim and not text.endswith("?"):
            text = text.rstrip(".") + "?"
        key = _q_key(text)
        limit = MAX_PROVIDED_QUESTIONS if verbatim else MAX_GENIE_QUESTIONS
        if not key or key in seen or len(out) >= limit:
            return key_to_text.get(key)
        seen.add(key)
        out.append(text)
        key_to_text[key] = text
        return text

    for q in provided if isinstance(provided, list) else []:
        if isinstance(q, str):
            add(q, True)

    inline_details: List[Dict[str, Any]] = []
    for q in data.get("questions") or []:
        if isinstance(q, str):
            add(q, False)
        elif isinstance(q, dict):
            q_str = str(q.get("question") or q.get("q") or "").strip()
            if q_str:
                add(q_str, False)
                inline_details.append(q)

    if not out:
        return None
    main = list(out)
    out.clear()
    for q in data.get("alternates") or []:
        if isinstance(q, str) and len(out) < MAX_GENIE_ALTERNATES:
            add(q, False)
        elif isinstance(q, dict) and len(out) < MAX_GENIE_ALTERNATES:
            q_str = str(q.get("question") or q.get("q") or "").strip()
            if q_str:
                add(q_str, False)

    explicit_details = [
        item for item in (data.get("question_details") or data.get("questionDetails") or [])
        if isinstance(item, dict)
    ]
    raw_details = explicit_details or inline_details

    details_map: Dict[str, Dict[str, Any]] = {}
    for index, item in enumerate(raw_details):
        raw_q = str(item.get("question") or item.get("q") or "").strip()
        raw_key = _q_key(raw_q)
        canonical = key_to_text.get(raw_key) if raw_key else None
        if not canonical and raw_key:
            fuzzy = [q for q in main if raw_key in _q_key(q) or _q_key(q) in raw_key]
            canonical = fuzzy[0] if len(fuzzy) == 1 else None
        if not canonical and len(raw_details) == len(main) and index < len(main):
            canonical = main[index]
        if not canonical or canonical not in main:
            continue
        raw_kind = str(item.get("kind") or item.get("type") or "").strip().lower()
        kind = QUESTION_KINDS.get(raw_kind)
        drives = str(item.get("drives_action") or item.get("drivesAction") or "").strip()[:120]
        metrics = _as_str_list(item.get("metrics") or item.get("needs_metrics") or item.get("needsMetrics"), 3)
        dimensions = _as_str_list(item.get("dimensions") or item.get("needs_dimensions") or item.get("needsDimensions"), 4)
        detail_entry: Dict[str, Any] = {}
        if kind:
            detail_entry["kind"] = kind
        if drives:
            detail_entry["drivesAction"] = drives
        if metrics:
            detail_entry["metrics"] = metrics
        if dimensions:
            detail_entry["dimensions"] = dimensions
        # A fuzzy or positional match is not safe for a specific expected answer.
        expected = _phrase(item.get("expected_result") or item.get("expectedResult"), 240)
        if expected and raw_q.rstrip("?").casefold() == canonical.rstrip("?").casefold():
            detail_entry["expectedResult"] = expected
        if detail_entry:
            details_map[canonical] = detail_entry

    res: Dict[str, Any] = {"questions": main, "alternates": out}
    if details_map:
        res["questionDetails"] = details_map
    return res


def _context_block(idea: Dict[str, Any], feedback: Optional[str], extra: str = "") -> str:
    if idea.get("priorityTest"):
        # Keep the builder's test ahead of bulky generated details when context is clipped.
        idea = {"priorityTest": idea["priorityTest"], **idea}
    context = json.dumps(idea, ensure_ascii=False, indent=1)
    if len(context) > MAX_CONTEXT_CHARS:
        context = context[:MAX_CONTEXT_CHARS] + "\n...(truncated)"
    parts = [f"APPROVED IDEA CONTEXT:\n{context}"]
    if extra:
        parts.append(extra)
    if feedback and feedback.strip():
        parts.append(f"USER FEEDBACK TO APPLY (highest priority):\n{feedback.strip()}")
    return "\n\n".join(parts)


def _parse_json(text: str) -> Optional[Dict[str, Any]]:
    if not text:
        return None
    cleaned = text.strip()
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, flags=re.IGNORECASE)
    if fenced:
        cleaned = fenced.group(1).strip()
    else:
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.IGNORECASE).strip()
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start == -1 or end <= start:
        return None
    candidate = cleaned[start:end + 1]
    for payload in (candidate, re.sub(r",\s*([}\]])", r"\1", candidate)):
        try:
            parsed = json.loads(payload, strict=False)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            continue
    return None


def _question_kind_fallback(question: str) -> str:
    q = question.lower()
    if re.search(r"\b(should|recommend|next best|what action|what should|how should|need to do|assign|prioriti[sz]e)\b", q):
        return "what_to_do"
    if re.search(r"\b(now|current|currently|still|live|real[ -]?time|today|right now|open)\b", q):
        return "track_live"
    if re.search(r"\b(next|likely|forecast|predict|risk|will|ahead|upcoming|in the next)\b", q):
        return "look_ahead"
    return "look_back"


@router.post("/ideate/questions/validate", summary="Validate and enrich one user-authored Genie question")
async def validate_ideate_question(body: QuestionValidateRequest, request: Request):
    blocked = _guard(request, body.idea)
    if blocked:
        return blocked
    question = re.sub(r"\s+", " ", body.question).strip()
    key = re.sub(r"[^a-z0-9]+", " ", question.lower()).strip()
    existing = {re.sub(r"[^a-z0-9]+", " ", q.lower()).strip() for q in body.existing_questions if isinstance(q, str)}
    if key in existing:
        return {
            "valid": False,
            "duplicate": True,
            "kind": _question_kind_fallback(question),
            "drivesAction": "",
            "metrics": [],
            "dimensions": [],
            "clearerQuestion": "",
            "message": "This question is already in your set.",
            "aiAssisted": False,
        }

    fallback = {
        "valid": len(question) >= 12,
        "duplicate": False,
        "kind": _question_kind_fallback(question),
        "drivesAction": "",
        "metrics": [],
        "dimensions": [],
        "clearerQuestion": "",
        "message": "Question added. Add a decision, measure, or time window if you want it to be more testable.",
        "aiAssisted": False,
    }
    system = """You validate one business question that will be tested in a Databricks Genie.
Preserve the user's intent. Return ONLY JSON:
{
  "valid": true,
  "kind": "look_back|track_live|look_ahead|what_to_do",
  "drives_action": "under 14 words",
  "metrics": ["up to 3 business measures"],
  "dimensions": ["up to 4 grains or slices"],
  "clearer_question": "optional clearer wording ending in ?; blank when original is already clear",
  "message": "one concise validation note"
}
Classification rules: historical/diagnostic=look_back; current/live/real-time monitoring=track_live; future/risk/prediction=look_ahead; recommendation/action=what_to_do. Never invent exact metric values."""
    prompt = json.dumps({
        "question": question,
        "existingQuestions": body.existing_questions[:10],
        "idea": body.idea,
    }, ensure_ascii=False, default=str)
    try:
        result = await call_databricks_serving_endpoint(
            prompt=prompt[:MAX_CONTEXT_CHARS],
            system_prompt=system,
            max_tokens=1800,
            temperature=0.1,
            feature="idea-studio",
            action="validate",
            detail="question",
        )
        parsed = _parse_json((result.get("response") or "").strip())
        if not parsed:
            raise ValueError("question validation was not JSON")
        kind = QUESTION_KINDS.get(str(parsed.get("kind") or "").strip().lower()) or fallback["kind"]
        clearer = re.sub(r"\s+", " ", str(parsed.get("clearer_question") or parsed.get("clearerQuestion") or "")).strip()[:500]
        if clearer and not clearer.endswith("?"):
            clearer = clearer.rstrip(".") + "?"
        return {
            "valid": bool(parsed.get("valid", True)),
            "duplicate": False,
            "kind": kind,
            "drivesAction": str(parsed.get("drives_action") or parsed.get("drivesAction") or "").strip()[:120],
            "metrics": _as_str_list(parsed.get("metrics"), 3),
            "dimensions": _as_str_list(parsed.get("dimensions"), 4),
            "clearerQuestion": clearer if clearer.lower() != question.lower() else "",
            "message": str(parsed.get("message") or "").strip()[:220],
            "aiAssisted": True,
        }
    except Exception as e:
        logger.info(f"[Ideate] question validation fallback: {e}")
        return fallback


def _slug(text: str, used: set) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", (text or "item").lower()).strip("-")[:40] or "item"
    slug, n = base, 2
    while slug in used:
        slug, n = f"{base}-{n}", n + 1
    used.add(slug)
    return slug


def _as_str_list(value: Any, limit: int = 6) -> List[str]:
    if not isinstance(value, list):
        return []
    return [str(v).strip() for v in value if str(v).strip()][:limit]


def _normalize_map(data: Dict[str, Any]) -> Dict[str, Any]:
    used: set = set()
    branches = []
    placed_id, adjacent = None, []
    for b in (data.get("branches") or [])[:4]:
        leaves = []
        for leaf in (b.get("leaves") or [])[:5]:
            lid = _slug(leaf.get("name", ""), used)
            leaves.append({
                "id": lid,
                "name": str(leaf.get("name", "")).strip(),
                "problem": str(leaf.get("problem", "")).strip(),
                "valuePool": str(leaf.get("value_pool", "")).strip(),
                "personas": _as_str_list(leaf.get("personas"), 3),
                "surfaces": _as_str_list(leaf.get("surfaces"), 3),
            })
            if leaf.get("placed") and not placed_id:
                placed_id = lid
            elif leaf.get("adjacent"):
                adjacent.append(lid)
        if leaves:
            branches.append({"id": _slug(b.get("name", ""), used), "name": str(b.get("name", "")).strip(), "leaves": leaves})
    if not placed_id and branches:
        placed_id = branches[0]["leaves"][0]["id"]
    return {
        "branches": branches,
        "placedLeafId": placed_id,
        "adjacentLeafIds": [a for a in adjacent if a != placed_id][:2],
        "rationale": str(data.get("rationale", "")).strip(),
        "assumptions": _as_str_list(data.get("assumptions")),
    }


def _num(value: Any) -> Optional[float]:
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    return n if math.isfinite(n) and n >= 0 else None


def _option(o: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(o, dict):
        return None
    value = _num(o.get("value"))
    label = str(o.get("label", "")).strip()
    return {"label": label, "value": value} if label and value is not None else None


def _input(a: Any, keys: List[str], taken: set) -> Optional[Dict[str, Any]]:
    """One assumed formula input, or None when it is unknown, a duplicate, or not a number."""
    if not isinstance(a, dict):
        return None
    key = str(a.get("key", "")).strip()
    value = _num(a.get("value"))
    if key not in keys or key in taken or value is None:
        return None
    taken.add(key)
    unit = str(a.get("unit", "")).strip()
    return {
        "key": key,
        "label": str(a.get("label", key.replace("_", " "))).strip(),
        "value": value,
        "unit": unit if unit in UNITS else "units",
        "why": str(a.get("why", "")).strip(),
    }


def _secondary_levers(data: Dict[str, Any], primary: str) -> List[Dict[str, Any]]:
    """Up to two extra levers, each a different driver, so the same value is never counted twice."""
    levers, used = [], {primary}
    for lever in data.get("secondary") or []:
        if not isinstance(lever, dict) or len(levers) >= 2:
            continue
        driver = str(lever.get("driver", "")).strip()
        if driver not in DRIVER_INPUTS or driver in used:
            continue
        taken: set = set()
        inputs = [i for i in (_input(a, DRIVER_INPUTS[driver], taken) for a in lever.get("inputs") or []) if i]
        if not inputs:
            continue
        used.add(driver)
        levers.append({"driver": driver, "label": str(lever.get("label", "")).strip(), "inputs": inputs})
    return levers


def _rollout(data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    r = data.get("rollout")
    if not isinstance(r, dict):
        return None
    unit = str(r.get("unit", "")).strip()[:30]
    if not unit:
        return None
    pilot = min(MAX_ROLLOUT_UNITS, max(1.0, _num(r.get("pilot")) or 1.0))
    full = min(MAX_ROLLOUT_UNITS, max(pilot, _num(r.get("full")) or pilot))
    return {"unit": unit, "pilot": pilot, "full": full, "why": str(r.get("why", "")).strip()}


def _normalize_impact(data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    driver = str(data.get("driver", "")).strip()
    if driver not in DRIVER_INPUTS:
        return None
    keys = DRIVER_INPUTS[driver]
    rollout = _rollout(data)
    askable = keys + ([ROLLOUT_KEY] if rollout else [])
    questions, asked = [], set()
    for q in (data.get("questions") or [])[:MAX_IMPACT_QUESTIONS + 2]:
        if len(questions) >= MAX_IMPACT_QUESTIONS:
            break
        key = str((q or {}).get("key", "")).strip()
        if key not in askable or key in asked or not q.get("question"):
            continue
        options = [o for o in (_option(x) for x in (q.get("options") or [])[:4]) if o]
        if len(options) < 2:
            continue
        estimate = _option(q.get("estimate")) or options[len(options) // 2]
        unit = str(q.get("unit", "")).strip()
        asked.add(key)
        questions.append({
            "key": key,
            "question": str(q["question"]).strip(),
            "unit": unit if unit in UNITS else "units",
            "options": options,
            "estimate": estimate,
            "why": str(q.get("why", "")).strip(),
        })
    if len([q for q in questions if q["key"] != ROLLOUT_KEY]) < 2:
        return None
    assumed = []
    for a in data.get("assumed") or []:
        item = _input(a, keys, asked)
        if item:
            item["fromAnswer"] = bool(a.get("from_answer"))
            assumed.append(item)
    capture = _num(data.get("capture_rate"))
    cost = data.get("cost") if isinstance(data.get("cost"), dict) else {}
    refresh = str(cost.get("refresh", "daily")).strip().lower()
    transforms = str(cost.get("transforms", "medium")).strip().lower()
    return {
        "driver": driver,
        "driverLabel": str(data.get("driver_label", "")).strip(),
        "scope": str(data.get("scope", "")).strip(),
        "questions": questions,
        "assumed": assumed,
        "secondary": _secondary_levers(data, driver),
        "rollout": rollout,
        "captureRate": min(1.0, max(0.1, capture)) if capture is not None else None,
        "captureWhy": str(data.get("capture_why", "")).strip(),
        "cost": {
            "dataGbPerDay": min(10000.0, max(0.01, _num(cost.get("data_gb_per_day")) or 1.0)),
            "refresh": refresh if refresh in REFRESH else "daily",
            "transforms": transforms if transforms in TRANSFORMS else "medium",
            "users": int(min(10000, max(1, _num(cost.get("users")) or 10))),
            "hoursPerDay": int(min(24, max(1, _num(cost.get("hours_per_day")) or 10))),
        },
    }


def _normalize_summary(data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if not data.get("subtitle") or not data.get("what_we_build"):
        return None
    text = lambda v: str(v or "").strip()  # noqa: E731
    metric = data.get("metric") if isinstance(data.get("metric"), dict) else {}
    stack = data.get("stack") if isinstance(data.get("stack"), dict) else {}
    risks = [
        {"risk": text(r.get("risk")), "guard": text(r.get("guard"))}
        for r in (data.get("risks") or [])[:3]
        if isinstance(r, dict) and r.get("risk")
    ]
    key_results = [
        {"kr": text(kr.get("kr"))[:90], "target": text(kr.get("target"))[:80]}
        for kr in (data.get("key_results") or data.get("keyResults") or [])[:3]
        if isinstance(kr, dict) and text(kr.get("kr")) and text(kr.get("target"))
    ]
    out: Dict[str, Any] = {
        "subtitle": text(data.get("subtitle")),
        "problemToday": text(data.get("problem_today")),
        "whoItsFor": text(data.get("who_its_for")),
        "metric": {"label": text(metric.get("label")), "today": text(metric.get("today")), "target": text(metric.get("target"))},
        "whatWeBuild": text(data.get("what_we_build")),
        "workflowSteps": _as_str_list(data.get("workflow_steps"), 4),
        "stack": {k: text(stack.get(k)) or "Not needed" for k in ("data", "shape", "serve", "use")},
        "risks": risks,
        "nextSteps": _as_str_list(data.get("next_steps"), 3),
        "decision": text(data.get("decision")),
        "valueStory": text(data.get("value_story")),
        "costOfInaction": text(data.get("cost_of_inaction")),
        "pilotSuccess": text(data.get("pilot_success")),
        "killCriterion": text(data.get("kill_criterion")),
        "sponsor": text(data.get("sponsor")),
        "unlocksNext": _as_str_list(data.get("unlocks_next"), 2),
    }
    if key_results:
        out["keyResults"] = key_results
    return out


def _catalog_industries() -> Dict[str, str]:
    """Live catalog industries as {key: label}, without the empty prompt row or the Sample industry."""
    try:
        return {i["value"]: i["label"] for i in get_industries() if i.get("value") and i["value"] != "sample"}
    except Exception as e:  # pragma: no cover
        logger.warning(f"[Ideate] Could not load catalog industries: {e}")
        return {}


# What every approach builds. Genie is how people ask their own questions, so it is
# only left out when the model gives a reason. Keep in step with engine/surfaces.ts.
SHAPE_BUNDLES = {
    "insight": ("Genie", "Dashboard"),
    "ask": ("Genie", "Dashboard"),
    "monitor": ("Genie", "Dashboard"),
    "signal": ("Genie", "Dashboard"),
    "copilot": ("App", "Genie", "Dashboard"),
    "automation": ("Agent", "App", "Genie", "Dashboard"),
}
SURFACE_ORDER = ("App", "Agent", "Genie", "Dashboard", "Lakebase", "Lakehouse")
SURFACE_KEYWORDS = (
    ("genie", "Genie"), ("dashboard", "Dashboard"), ("ai/bi", "Dashboard"), ("agent", "Agent"),
    ("lakebase", "Lakebase"), ("lakehouse", "Lakehouse"), ("pipeline", "Lakehouse"), ("app", "App"),
)
MAX_ASK_EXAMPLES = 3


def _canonical_surface(name: str) -> Optional[str]:
    n = name.strip().lower()
    return next((surface for key, surface in SURFACE_KEYWORDS if key in n), None)


def _shape_build(kind: str, o: Dict[str, Any]) -> Dict[str, Any]:
    """Surfaces, Genie placement and example questions for one approach, with the bundle enforced."""
    no_genie_why = str(o.get("no_genie_why") or "").strip()[:200]
    given = {s for s in (_canonical_surface(x) for x in _as_str_list(o.get("surfaces"))) if s}
    wanted = set(SHAPE_BUNDLES.get(kind, SHAPE_BUNDLES["insight"])) | given
    if no_genie_why:
        wanted.discard("Genie")
    surfaces = [s for s in SURFACE_ORDER if s in wanted]
    has_genie = "Genie" in surfaces
    placement = str(o.get("genie_placement") or "").strip().lower()
    if placement not in ("in_app", "genie_space"):
        placement = "in_app" if "App" in surfaces else "genie_space"
    out: Dict[str, Any] = {
        "surfaces": surfaces,
        "geniePlacement": placement,
        "askExamples": _as_str_list(o.get("ask_examples"), MAX_ASK_EXAMPLES) if has_genie else [],
    }
    if not has_genie:
        out["noGenieWhy"] = no_genie_why
    return out


def _clarify_question(q: Dict[str, Any], qid: str) -> Dict[str, Any]:
    options = _as_str_list(q.get("options"), 4)
    dimension = str(q.get("dimension", "functional")).strip() or "functional"
    rec = q.get("recommended")
    rec = rec if isinstance(rec, int) and not isinstance(rec, bool) and 0 <= rec < len(options) else -1
    requested_multi = bool(q.get("multi"))
    multi = len(options) > 1 and (dimension in {"scope", "nfr"} or (requested_multi and dimension in {"user", "trigger"}))
    raw_max = q.get("max_picks")
    max_picks: Optional[int] = None
    if multi:
        ceiling = 3 if dimension in {"scope", "nfr"} else 2
        default = ceiling
        candidate = raw_max if isinstance(raw_max, int) and not isinstance(raw_max, bool) else default
        max_picks = max(2, min(candidate, ceiling, len(options)))
    out = {
        "id": qid,
        "dimension": dimension,
        "question": str(q.get("question", "")).strip(),
        "why": str(q.get("why", "")).strip(),
        "options": options,
        "recommended": rec,
        "multi": multi,
    }
    if max_picks is not None:
        out["maxPicks"] = max_picks
    return out


MAX_WORKFLOW_STEPS = 4
CUSTOMER_KEYWORDS = ("customer", "passenger", "shopper", "patient", "guest", "borrower", "member", "traveler", "traveller", "buyer", "client", "policyholder", "diner", "subscriber", "consumer")
SYSTEM_KEYWORDS = ("genie", "agent", "copilot", "dashboard", "databricks", "lakehouse", "lakebase", "model", "system", "ai", "automation", "alert", "board", "app", "assistant", "early warning")
JARGON_ACTOR_PATTERNS = re.compile(
    r"\b(?:databricks\s+app|ai/bi\s+dashboard|unity\s+catalog|declarative\s+pipelines?|model\s+serving|data\s+warehouse|lakehouse|lakebase|databricks|dwh|genie(?:\s+space)?|dashboard|app)\b",
    re.IGNORECASE,
)
JARGON_ACTION_PATTERNS = re.compile(
    r"\s+\b(?:in|on|via|through|inside|using|from)\s+(?:the\s+)?(?:databricks\s+app|ai/bi\s+dashboard|unity\s+catalog|lakehouse|lakebase|databricks|data\s+warehouse|dwh|genie(?:\s+space)?|app|dashboard)\b",
    re.IGNORECASE,
)


def _scrub_workflow_actor(actor: str) -> str:
    cleaned = JARGON_ACTOR_PATTERNS.sub("", actor).strip(" -–—:/,.")
    if not cleaned:
        return "Automated alert"
    return re.sub(r"\s+", " ", cleaned)


def _scrub_workflow_action(action: str) -> str:
    cleaned = JARGON_ACTION_PATTERNS.sub("", action)
    cleaned = JARGON_ACTOR_PATTERNS.sub("the system", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def _infer_actor_kind(raw_actor: str, given: str) -> str:
    low = raw_actor.lower()
    if given == "customer" or any(k in low for k in CUSTOMER_KEYWORDS):
        return "customer"
    if given == "system" or any(k in low for k in SYSTEM_KEYWORDS):
        return "system"
    return "persona"


def _normalize_workflow(raw: Any, *, proposed: bool = True) -> List[Dict[str, Any]]:
    """Fail-open normalization for the optional 2-4 step actor workflow."""
    if not isinstance(raw, list):
        return []
    used: set = set()
    steps: List[Dict[str, Any]] = []
    for item in raw:
        if not isinstance(item, dict) or len(steps) >= MAX_WORKFLOW_STEPS:
            continue
        raw_actor = str(item.get("actor") or "").strip()
        raw_action = str(item.get("action") or "").strip()
        if not raw_actor or not raw_action:
            continue
        given_kind = str(item.get("kind") or "").strip().lower()
        kind = _infer_actor_kind(raw_actor, given_kind)
        actor = (_scrub_workflow_actor(raw_actor) if kind == "system" or JARGON_ACTOR_PATTERNS.search(raw_actor) else raw_actor)[:44]
        action = _scrub_workflow_action(raw_action)[:110]
        if not actor or not action:
            continue
        handoff = _scrub_workflow_action(str(item.get("handoff") or "").strip())[:28]
        node: Dict[str, Any] = {
            "id": _slug(f"{actor}-{len(steps) + 1}", used),
            "actor": actor,
            "kind": kind,
            "action": action,
        }
        if proposed and kind != "system":
            ai_action = _scrub_workflow_action(_phrase(item.get("ai_action") or item.get("aiAction"), 110))
            ai_words = re.findall(r"\w+", ai_action.casefold())
            if ai_words and ai_words != re.findall(r"\w+", action.casefold()):
                node["aiAction"] = ai_action
        if handoff:
            node["handoff"] = handoff
        steps.append(node)
    if len(steps) < 2:
        return []
    steps[-1].pop("handoff", None)
    return steps


def _current_workflow(raw: Any, idea: Dict[str, Any], feedback: Optional[str]) -> List[Dict[str, Any]]:
    """Require a builder quote for every current step. Never splice partial evidence into a new sequence."""
    if not isinstance(raw, list) or not 2 <= len(raw) <= MAX_WORKFLOW_STEPS:
        return []
    intent = idea.get("confirmedIntent")
    sources = [idea.get("rawIdea"), feedback]
    if isinstance(intent, dict):
        sources.append(intent.get("statement"))
    for field, key in (("answers", "answer"), ("currentWorkflow", "action")):
        items = idea.get(field)
        if isinstance(items, list):
            sources.extend(item.get(key) for item in items if isinstance(item, dict))
    texts = [" ".join(s.split()).casefold() for s in sources if isinstance(s, str)]
    for node in raw:
        if not isinstance(node, dict) or not _phrase(node.get("actor"), 44) or not _phrase(node.get("action"), 110):
            return []
        quote = _phrase(node.get("evidence") or node["action"], 300).casefold()
        if not quote or quote == "not sure yet" or not any(quote in text for text in texts):
            return []
    steps = _normalize_workflow(raw, proposed=False)
    return steps if len(steps) == len(raw) else []


def _normalize(step: str, data: Dict[str, Any], idea: Optional[Dict[str, Any]] = None,
               feedback: Optional[str] = None) -> Optional[Dict[str, Any]]:
    idea = idea or {}
    if step == "questions":
        return _normalize_questions(data, idea.get("providedQuestions"))
    if step == "map":
        result = _normalize_map(data)
        return result if result["branches"] else None
    if step == "clarify":
        used: set = set()
        questions = [
            _clarify_question(q, _slug(q.get("question", ""), used))
            for q in (data.get("questions") or [])[:MAX_CLARIFY_QUESTIONS]
            if isinstance(q, dict) and q.get("question")
        ]
        return {"questions": questions} if questions else None
    if step in ("followup", "workflow"):
        reply: Dict[str, Any] = {}
        workflow = _normalize_workflow(data.get("workflow"))
        if workflow or step == "workflow":
            reply["workflow"] = workflow
        current = _current_workflow(data.get("current_workflow") or data.get("currentWorkflow"), idea, feedback)
        if current:
            reply["currentWorkflow"] = current
        if step == "workflow":
            return reply
        f = data.get("followup")
        reply["followup"] = None
        if isinstance(f, dict) and f.get("question"):
            q = _clarify_question({"dimension": "business", **f}, _slug("followup-" + str(f.get("question")), set()))
            q["multi"] = False
            q.pop("maxPicks", None)
            reply["followup"] = {**q, "isFollowup": True}
        return reply
    if step == "shape":
        used = set()
        options = []
        kinds = SHAPE_KINDS[_mode(idea)]
        recommended = False
        for o in (data.get("options") or [])[:3]:
            kind = str(o.get("kind", "")).strip().lower()
            kind = kind if kind in kinds else kinds[0]
            lever = str(o.get("value_lever", "")).strip()
            size = str(o.get("value_size", "")).strip()
            share = str(o.get("hard_share", "")).strip().lower()
            is_rec = bool(o.get("recommended")) and not recommended
            recommended = recommended or is_rec
            decision_style = str(o.get("decision_style") or o.get("decisionStyle") or "").strip()[:48]
            cadence = str(o.get("cadence") or o.get("decision_cadence") or "").strip()[:40]
            policy_conflicts = _as_str_list(o.get("policy_conflicts") or o.get("policyConflicts"), 3)
            opt_entry: Dict[str, Any] = {
                "id": _slug(kind + "-" + o.get("title", ""), used),
                "kind": kind,
                "title": str(o.get("title", "")).strip(),
                "value": str(o.get("value", "")).strip(),
                "valueLever": lever if lever in DRIVER_INPUTS else None,
                "valueSize": size if size in VALUE_SIZES else None,
                "timeToValue": str(o.get("time_to_value", "")).strip()[:30],
                "hardShare": share if share in HARD_SHARES else None,
                "effort": str(o.get("effort", "M")).strip().upper()[:1] or "M",
                "riskiestAssumption": str(o.get("riskiest_assumption", "")).strip(),
                "cheapTest": str(o.get("cheap_test", "")).strip(),
                **_shape_build(kind, o),
                "recommended": is_rec,
                "recommendedWhy": str(o.get("recommended_why", "")).strip() if is_rec else "",
            }
            if policy_conflicts:
                opt_entry["policyConflicts"] = policy_conflicts
            if decision_style:
                opt_entry["decisionStyle"] = decision_style
            if cadence:
                opt_entry["cadence"] = cadence
            if kind in SHAPE_KINDS["ideate"]:
                for src, dest in (("ai_action", "aiAction"), ("human_action", "humanAction"), ("exception", "exception")):
                    phrase = _phrase(o.get(src) or o.get(dest))
                    if phrase:
                        opt_entry[dest] = phrase
            options.append(opt_entry)
        # Do not endorse a conflicting choice when a compatible alternative exists.
        if any(not opt.get("policyConflicts") for opt in options):
            for opt in options:
                if opt.get("policyConflicts") and opt["recommended"]:
                    opt.update(recommended=False, recommendedWhy="")
        return {"options": options, "assumptions": _as_str_list(data.get("assumptions"))} if options else None
    if step == "challenge":
        pushbacks = _as_str_list(data.get("pushbacks"), 3)
        return {"pushbacks": pushbacks} if pushbacks else None
    if step == "gaps":
        dims = [
            {"key": str(d.get("key", "")), "covered": bool(d.get("covered")), "gap": str(d.get("gap", "")).strip()}
            for d in (data.get("dimensions") or [])
            if d.get("key")
        ]
        return {"dimensions": dims} if dims else None
    if step == "impact":
        return _normalize_impact(data)
    if step == "summary":
        return _normalize_summary(data)
    if step == "spark":
        if not data.get("statement"):
            return None
        industry = str(data.get("industry", "")).strip()
        aliases = _as_str_list(data.get("aliases"), 3)
        primary_entity = str(data.get("primary_entity") or data.get("primaryEntity") or "").strip()[:80]
        affected_systems = _as_str_list(data.get("affected_systems") or data.get("affectedSystems"), 5)
        constraints = _as_str_list(data.get("constraints"), 6)
        open_questions = _as_str_list(data.get("open_questions") or data.get("openQuestions"), 5)
        spark_out: Dict[str, Any] = {
            "title": str(data.get("title", "")).strip(),
            "statement": str(data.get("statement", "")).strip(),
            "valueHypothesis": str(data.get("value_hypothesis", "")).strip(),
            "businessLine": line if (line := str(data.get("business_line", "")).strip().lower()) in BUSINESS_LINES else None,
            "industry": industry,
            "industryAlternatives": [a for a in _as_str_list(data.get("industry_alternatives"), 3) if a.lower() != industry.lower()],
            "catalogIndustry": str(data.get("catalog_industry") or "").strip() or None,
            "assumptions": _as_str_list(data.get("assumptions")),
        }
        if aliases:
            spark_out["aliases"] = aliases
        if primary_entity:
            spark_out["primaryEntity"] = primary_entity
        if affected_systems:
            spark_out["affectedSystems"] = affected_systems
        if constraints:
            spark_out["constraints"] = constraints
        if open_questions:
            spark_out["openQuestions"] = open_questions
        return spark_out
    return data


@router.post("/ideate/step", summary="Run one structured Ideate step")
async def ideate_step(body: IdeateStepRequest, request: Request):
    if body.step not in STEP_PROMPTS:
        return JSONResponse({"error": f"Unknown step '{body.step}'"}, status_code=400)
    blocked = _guard(request, body.idea)
    if blocked:
        return blocked

    version = get_idea_studio_version()
    system_prompt = build_step_system_prompt(body.step, _mode(body.idea), version=version)
    extra = f"CURRENT STEP: {body.idea.get('currentStep', '')}" if body.step == "challenge" else ""
    catalog: Dict[str, str] = {}
    if body.step == "spark":
        catalog = _catalog_industries()
        listing = "\n".join(f"- {k}: {v}" for k, v in catalog.items()) or "(none available)"
        extra = f"CATALOG INDUSTRIES:\n{listing}"
    prompt = _context_block(body.idea, body.feedback, extra)

    import asyncio

    analysis = os.getenv("IDEATE_ANALYSIS_ENDPOINT", "").strip()
    endpoint = resolve_endpoint(analysis) if analysis and body.step in ANALYSIS_STEPS else None
    max_tokens = ANALYSIS_MAX_TOKENS if body.step in ANALYSIS_STEPS else STEP_MAX_TOKENS
    deadline = time.monotonic() + STEP_REQUEST_BUDGET_S
    timed_out = False

    for attempt in range(2):
        remaining = deadline - time.monotonic()
        if attempt > 0 and remaining < STEP_RETRY_MIN_REMAINING_S:
            logger.warning(f"[Ideate] {body.step} skipping attempt {attempt + 1}; only {remaining:.1f}s remaining")
            break
        attempt_timeout = min(STEP_ATTEMPT_TIMEOUT_S, max(5.0, remaining))
        try:
            result = await asyncio.wait_for(
                call_databricks_serving_endpoint(
                    prompt=prompt if attempt == 0 else prompt + RETRY_NOTE.get(body.step, RETRY_NOTE[""]),
                    system_prompt=system_prompt,
                    max_tokens=max_tokens,
                    temperature=STEP_TEMPERATURE.get(body.step, DEFAULT_TEMPERATURE),
                    endpoint_name=endpoint,
                    feature="idea-studio",
                    action="step",
                    detail=body.step,
                ),
                timeout=attempt_timeout,
            )
        except asyncio.TimeoutError:
            timed_out = True
            logger.warning(f"[Ideate] {body.step} timed out on attempt {attempt + 1} after {attempt_timeout:.1f}s")
            if attempt == 0 and (deadline - time.monotonic()) >= STEP_RETRY_MIN_REMAINING_S:
                continue
            return JSONResponse({"error": "That step took too long. Please click Try again."}, status_code=504)

        text = (result.get("response") or "").strip()
        if not text or text.startswith("[Error]") or text.startswith("[Mock Response"):
            return JSONResponse({"error": AI_UNAVAILABLE, "detail": text[:300]}, status_code=503)
        usage = result.get("usage") or {}
        completion_tokens = usage.get("completion_tokens") if isinstance(usage, dict) else None
        truncated = (
            result.get("source") == "llm_reasoning_exhausted"
            or (isinstance(completion_tokens, int) and completion_tokens >= int(max_tokens * 0.95))
        )
        parsed = _parse_json(text)
        normalized = _normalize(body.step, parsed, body.idea, body.feedback) if parsed else None
        if normalized is not None and body.step == "spark":
            key = normalized.get("catalogIndustry")
            normalized["catalogIndustry"] = key if key in catalog else None
            normalized["catalogIndustryLabel"] = catalog.get(key, "")
        if normalized is not None:
            model = result.get("model") or ""
            configured = {m for m in (SERVING_ENDPOINT_NAME, analysis) if m}
            return {"step": body.step, "data": normalized, "model": model, "fallback": bool(configured) and model not in configured}
        logger.warning(
            f"[Ideate] {body.step} returned unparseable output on attempt {attempt + 1} "
            f"(chars={len(text)}, completion_tokens={completion_tokens}, max_tokens={max_tokens}, truncated={truncated})"
        )

    if timed_out:
        return JSONResponse({"error": "That step took too long. Please click Try again."}, status_code=504)
    return JSONResponse({"error": "The AI returned something unexpected. Please try again."}, status_code=502)


@router.post("/ideate/brief", summary="Stream the Ideate initiative brief")
async def ideate_brief(body: IdeateBriefRequest, request: Request):
    blocked = _guard(request, body.idea)
    if blocked:
        return blocked
    extra = ""
    if body.current_brief and body.feedback:
        extra = f"CURRENT BRIEF (revise it, keep what works):\n{body.current_brief[:MAX_CONTEXT_CHARS]}"
    version = get_idea_studio_version()
    messages = [
        {"role": "system", "content": brief_prompt_for(_mode(body.idea), version=version)},
        {"role": "user", "content": _context_block(body.idea, body.feedback, extra)},
    ]
    detail = "revise" if body.current_brief and body.feedback else "generate"
    return StreamingResponse(
        _stream_with_retry(
            messages,
            max_tokens=6000,
            temperature=0.5,
            section_tag="ideate_brief",
            feature="idea-studio",
            action="brief",
            detail=detail,
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"},
    )


def _key(text: str, limit: int = 60) -> str:
    return re.sub(r"[^a-z0-9]+", "_", (text or "").lower()).strip("_")[:limit] or "use_case"


def _catalog_context(idea: Dict[str, Any]) -> Dict[str, Any]:
    """Project only selected outputs from the saved revision, never the draft history."""
    approved = idea.get("approved") or []
    context = {key: idea[key] for key in ("title", "industry", "revision") if key in idea}
    if "spark" in approved:
        context["confirmedIntent"] = idea.get("spark")
    if "clarify" in approved:
        answers = idea.get("answers") or {}
        context["answers"] = [
            {"dimension": q.get("dimension"), "question": q.get("question"), "answer": answers[q["id"]]}
            for q in idea.get("questions") or []
            if isinstance(q, dict) and answers.get(q.get("id")) not in (None, "", "Not sure yet")
        ]
    if "shape" in approved and idea.get("chosenShapeId"):
        context["chosenShape"] = next((
            s for s in idea.get("shapes") or []
            if isinstance(s, dict) and s.get("id") == idea["chosenShapeId"]
        ), None)
    if "questions" in approved:
        questions = [q for q in idea.get("genieQuestions") or [] if isinstance(q, str)]
        details = idea.get("questionDetails") or {}
        context["genieQuestions"] = questions
        context["questionDetails"] = {
            q: {key: details[q][key] for key in ("kind", "drivesAction", "metrics", "dimensions") if key in details[q]}
            for q in questions if isinstance(details.get(q), dict)
        }
    for status, key in (("accepted", "acceptedAssumptions"), ("question", "openQuestions"), ("open", "unconfirmedAssumptions")):
        items = [a.get("text") for a in idea.get("assumptions") or []
                 if isinstance(a, dict) and a.get("status") == status and a.get("step") in approved]
        if items:
            context[key] = items
    return context


async def _catalog_template(body: IdeateSubmitRequest) -> str:
    """Use case description in the catalog's format; falls back to the brief if the model is unavailable."""
    context = json.dumps(_catalog_context(body.idea), ensure_ascii=False)
    # For oversized revisions prefer the approved brief to incomplete JSON.
    parts = [f"APPROVED IDEA CONTEXT:\n{context}"] if len(context) <= MAX_CONTEXT_CHARS else []
    if body.business_case and "impact" in (body.idea.get("approved") or []):
        parts.append(f"BUSINESS CASE FIGURES:\n{json.dumps(body.business_case, ensure_ascii=False, indent=1)}")
    if body.brief:
        parts.append(f"BRIEF:\n{body.brief[:MAX_CONTEXT_CHARS]}")
    result = await call_databricks_serving_endpoint(
        prompt="\n\n".join(parts),
        system_prompt=CATALOG_PROMPT,
        max_tokens=4500,
        temperature=0.4,
        feature="idea-studio",
        action="submit",
        detail="catalog",
    )
    text = (result.get("response") or "").strip()
    if text and not text.startswith("[Error]") and not text.startswith("[Mock Response"):
        return re.sub(r"^```(?:markdown)?\s*|\s*```$", "", text).strip()
    return (body.brief or "").strip()


def _outcome_map_position(schema: str, industry: str, category: Optional[str]) -> Dict[str, Optional[int]]:
    """Column and card order on the industry's outcome map, so the entry lands in the right place when activated."""
    if not category:
        return {"category_order": None, "display_order": None}
    try:
        rows = execute_query(
            f"SELECT category, MAX(category_order) AS co, MAX(display_order) AS dmax FROM {schema}.usecase_descriptions "
            f"WHERE industry = %s AND category IS NOT NULL GROUP BY category",
            (industry,),
        ) or []
    except Exception:
        return {"category_order": None, "display_order": None}
    for r in rows:
        if (r.get("category") or "").lower() == category.lower():
            return {"category_order": r.get("co"), "display_order": int(r.get("dmax") or 0) + 1}
    next_col = max([int(r.get("co") or 0) for r in rows] or [0]) + 1
    return {"category_order": next_col, "display_order": 1}


@router.post("/ideate/submit", summary="Submit a committed idea to the use case catalog (inactive)")
async def ideate_submit(body: IdeateSubmitRequest, request: Request):
    from src.backend.api import ideate_ideas as ideas

    user = _get_session_user(request)
    if not user or user == "unknown":
        return JSONResponse({"error": "Sign in to submit an idea."}, status_code=401)
    idea_id = (body.idea_id or body.idea.get("id") or "").strip()
    if not idea_id:
        return JSONResponse({"error": "Save the idea first and provide its idea id."}, status_code=400)
    if body.idea_id and body.idea.get("id") and body.idea_id != body.idea.get("id"):
        return JSONResponse({"error": "The submitted idea id does not match the payload."}, status_code=400)
    row = ideas._get_row(idea_id)
    if not row or row.get("deleted_at"):
        return JSONResponse({"error": "Save this idea before submitting it for review."}, status_code=404)
    if row.get("created_by") != user:
        return JSONResponse({"error": "Only the idea owner can submit it for review."}, status_code=403)
    current_idea = dict(row.get("payload") or {})
    revision = ideas._revision(current_idea)
    if revision is None:
        return JSONResponse({"error": "The saved idea needs a positive integer revision before submission."}, status_code=400)
    supplied_revision = ideas._revision(body.idea) if body.idea else revision
    if supplied_revision != revision:
        return JSONResponse({"error": "The submitted payload is stale. Save and submit the current idea revision."}, status_code=409)
    if "brief" not in ideas._approved(current_idea) or not str(current_idea.get("brief") or "").strip():
        return JSONResponse({"error": "Approve and save the brief before submitting this idea."}, status_code=400)
    if row.get("review_status") == "approved" and row.get("approved_revision") == revision:
        return JSONResponse({"error": "This revision is already approved.", "review": ideas._review_metadata(row)}, status_code=409)
    if not is_lakebase_configured():
        return JSONResponse({"error": "The use case catalog isn't reachable from this app right now."}, status_code=503)
    label = body.use_case_label.strip()
    industry_label = body.industry_label.strip()
    if not label or not industry_label:
        return JSONResponse({"error": "Pick an industry and give the use case a name."}, status_code=400)

    schema = get_schema()
    old_ref = row.get("catalog_ref") if isinstance(row.get("catalog_ref"), dict) else None
    industry = (old_ref or {}).get("industry") or (body.industry or "").strip() or _key(industry_label, 100)
    existing = execute_query(f"SELECT industry_label FROM {schema}.usecase_descriptions WHERE industry = %s LIMIT 1", (industry,))
    if existing:
        industry_label = existing[0].get("industry_label") or industry_label

    taken = {r.get("use_case") for r in execute_query(
        f"SELECT DISTINCT use_case FROM {schema}.usecase_descriptions WHERE industry = %s", (industry,)
    ) or []}
    if old_ref:
        use_case = old_ref.get("useCase")
    elif body.use_case and body.use_case in taken:
        use_case = body.use_case
    else:
        base = _key(label)
        use_case, n = base, 2
        while use_case in taken:
            use_case, n = f"{base}_{n}", n + 1

    body.idea = current_idea
    body.brief = str(current_idea.get("brief") or "")
    template = await _catalog_template(body)
    if not template:
        return JSONResponse({"error": AI_UNAVAILABLE}, status_code=503)

    version_rows = execute_query(
        f"SELECT COALESCE(MAX(version), 0) AS v FROM {schema}.usecase_descriptions WHERE industry = %s AND use_case = %s",
        (industry, use_case),
    )
    version = int((old_ref or {}).get("version") or 0)
    if not version:
        version = int((version_rows or [{}])[0].get("v") or 0) + 1
    category = (body.category or "").strip() or None

    # Resubmission updates the idea's linked catalog row and makes it inactive again.
    if old_ref:
        update_params = (template, label, category, industry, use_case, version)
        updated = execute_insert(
            f"UPDATE {schema}.usecase_descriptions SET prompt_template = %s, use_case_label = %s, "
            f"category = COALESCE(%s, category), is_active = FALSE, source = 'ideate_pending', updated_at = CURRENT_TIMESTAMP "
            f"WHERE industry = %s AND use_case = %s AND version = %s",
            update_params,
        )
        if not updated:
            updated = execute_insert(
                f"UPDATE {schema}.usecase_descriptions SET prompt_template = %s, use_case_label = %s, "
                f"category = COALESCE(%s, category), is_active = FALSE, updated_at = CURRENT_TIMESTAMP "
                f"WHERE industry = %s AND use_case = %s AND version = %s",
                update_params,
            )
        if not updated:
            return JSONResponse({"error": "Couldn't update the linked catalog entry. Please try again."}, status_code=500)
        catalog_ref = {"industry": industry, "useCase": use_case, "version": version}
        if not ideas.mark_submitted(idea_id, user, revision, catalog_ref):
            previous_status = row.get("review_status")
            previous_source = {
                "approved": "ideate_approved",
                "changes_requested": "ideate_changes",
                "rejected": "ideate_rejected",
                "pending": "ideate_pending",
            }.get(previous_status, "ideate_pending")
            execute_insert(
                f"UPDATE {schema}.usecase_descriptions SET is_active = %s, source = %s, updated_at = CURRENT_TIMESTAMP "
                f"WHERE industry = %s AND use_case = %s AND version = %s",
                (previous_status == "approved", previous_source, industry, use_case, version),
            )
            return JSONResponse({"error": "The idea changed while it was being submitted. Save and try again."}, status_code=409)
        _invalidate_cache()
        if body.value_profile:
            from src.backend.api.value_profiles import put_profile
            put_profile(industry, use_case, body.value_profile, "submitted")
        logger.info(f"[Ideate] Resubmitted {industry}/{use_case} v{version} rev {revision} by {user}")
        return {
            "ideaId": idea_id, "industry": industry, "industryLabel": industry_label,
            "useCase": use_case, "useCaseLabel": label, "version": version,
            "review": ideas._review_metadata(ideas._get_row(idea_id) or {}),
        }

    position = _outcome_map_position(schema, industry, category)

    base_cols = "industry, industry_label, use_case, use_case_label, prompt_template, version, is_active, inserted_at, updated_at, created_by"
    base_vals = (industry, industry_label, use_case, label, template, version, user)
    ok = execute_insert(
        f"INSERT INTO {schema}.usecase_descriptions ({base_cols}, category, category_order, display_order, source) "
        f"VALUES (%s, %s, %s, %s, %s, %s, FALSE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, %s, %s, %s, %s, 'ideate_pending')",
        base_vals + (category, position["category_order"], position["display_order"]),
    )
    if not ok:
        ok = execute_insert(
            f"INSERT INTO {schema}.usecase_descriptions ({base_cols}, category, category_order, display_order) "
            f"VALUES (%s, %s, %s, %s, %s, %s, FALSE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, %s, %s, %s, %s)",
            base_vals + (category, position["category_order"], position["display_order"]),
        )
    if not ok:
        ok = execute_insert(
            f"INSERT INTO {schema}.usecase_descriptions ({base_cols}) "
            f"VALUES (%s, %s, %s, %s, %s, %s, FALSE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, %s)",
            base_vals,
        )
    if not ok:
        return JSONResponse({"error": "Couldn't save to the use case catalog. Please try again."}, status_code=500)

    catalog_ref = {"industry": industry, "useCase": use_case, "version": version}
    if not ideas.mark_submitted(idea_id, user, revision, catalog_ref):
        execute_insert(
            f"DELETE FROM {schema}.usecase_descriptions "
            f"WHERE industry = %s AND use_case = %s AND version = %s AND created_by = %s AND is_active = FALSE",
            (industry, use_case, version, user),
        )
        return JSONResponse({"error": "The idea changed while it was being submitted. Save and try again."}, status_code=409)
    _invalidate_cache()
    if body.value_profile:
        from src.backend.api.value_profiles import put_profile
        put_profile(industry, use_case, body.value_profile, "submitted")
    logger.info(f"[Ideate] Submitted {industry}/{use_case} v{version} rev {revision} (inactive) by {user}")
    return {
        "ideaId": idea_id, "industry": industry, "industryLabel": industry_label,
        "useCase": use_case, "useCaseLabel": label, "version": version,
        "review": ideas._review_metadata(ideas._get_row(idea_id) or {}),
    }
