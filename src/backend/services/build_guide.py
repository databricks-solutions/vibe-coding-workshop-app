"""Plain-language guide for one Build Studio step (Focus layout's two beats).

V2V's certified prompts stay the single source of truth: this module only READS
a step's prompt (and expected output) and distills what a participant needs on
screen:
  goal    - one sentence, what this step gets done for their build
  why     - one sentence, why it comes now
  minutes - rough time estimate (2-25)
  needs   - what must already be in place from earlier steps, or ""
  cover   - self-guided "get your assistant to" list in plain words (3-6 items)
  dont    - hard stops the prompt states (0-2 items)
  checks  - 2-3 observable things they can see that prove it worked

Cached by SHA-256 content hash in a bounded in-memory dict. If the LLM is
unavailable, errors, or returns unparseable output, a deterministic parser
fallback reads the prompt's own step list so the UI never blocks.
"""

import hashlib
import json
import logging
import os
import re
import threading
from typing import Any, Dict, List, Optional

from src.backend.services.llm import (
    call_databricks_serving_endpoint,
    resolve_endpoint,
)

logger = logging.getLogger(__name__)

GUIDE_MODEL_ENV = "BUILD_GUIDE_ENDPOINT"
_CACHE: Dict[str, Dict[str, Any]] = {}
_LOCK = threading.Lock()
_MAX_ENTRIES = 2000

VOICE = (
    "Write in plain, direct English for someone building on Databricks today. "
    "No em dashes, no marketing filler, no jargon without context. Use 'they' or "
    "the role name rather than gendered pronouns."
)

SYSTEM = f"""You turn one step of a hands-on Databricks workshop into a short on-screen guide for a participant who is
new to this. The step is a long, precise prompt they paste into their coding assistant. You do NOT rewrite the
prompt; you tell them, in plain words, what it gets done and how to tell it worked.

{VOICE}

RULES
- Use the names in the prompt for THEIR build (the app, the screens, the tables), in plain words. Never show
  placeholders like <APP_ROOT> or {{catalog}}: say "your app folder", "your schema". The prompt's illustrative
  names (jane-d-..., alice_..., example folders) are NOT theirs: use THEIR NAMES when given, else say "your app".
- cover: the prompt's own steps, in the same order, each a short instruction they could type in their own words
  (imperative, 12 words or fewer). Skip pure housekeeping (resolve variables, load skills) unless it is the point.
  3 to 6 items.
- dont: only hard stops the prompt itself states (do not deploy yet, configuration only, stop after saving).
  0 to 2 items, each 10 words or fewer.
- checks: 2 or 3 things they can SEE when it is done: in the assistant's final reply, in their workspace, or in the
  app. Concrete and observable ("The app opens at its address and shows the shortlist"), never "it works".
  14 words or fewer each. Prefer the prompt's own "Done when" or checklist if it has one.
- needs: what must already exist from earlier steps, as a short noun phrase, or "".
- minutes: a realistic estimate for the assistant to finish and them to check, 2 to 25."""

SHAPE = """Return ONLY one JSON object:
{"goal": "<one sentence>", "why": "<one sentence>", "minutes": <int>, "needs": "<short or ''>",
 "cover": ["..."], "dont": ["..."], "checks": ["..."]}"""

_HOUSEKEEPING = re.compile(
    r"non-negotiable|resolve (your )?environment|load the required skills|read first|"
    r"set (up )?variables|mandatory reads|guardrails|constraints|file locations",
    re.I,
)
_LIST_ITEM = re.compile(r"^\s*(?:\d+[.)]|[-*\u2022])\s+(.*\S)\s*$")
_NEG_ITEM = re.compile(r"^(do not|don'?t|never|avoid|no\s|not\s|skip the)\b", re.I)
_BOLD = re.compile(r"\*\*(.+?)\*\*")
_PATHY = re.compile(r"\S*[/\\<{]\S*")


def strip_em_dashes(text: str) -> str:
    """Replace em/en dashes with plain punctuation."""
    t = re.sub(r"\s*[\u2014\u2013]\s*", ", ", text)
    return re.sub(r",\s*,", ",", t)


def _excerpt(prompt: str, limit: int = 11000) -> str:
    """Head of the prompt plus any Done-when / checklist tail."""
    head = prompt[:limit]
    tails: List[str] = []
    for m in re.finditer(
        r"(?im)^#+\s*(done when|checklist|expected result|verify|deliverables)\b.*$",
        prompt,
    ):
        if m.start() >= limit:
            tails.append(prompt[m.start() : m.start() + 1500])
    return head + ("\n\n[...]\n\n" + "\n\n".join(tails) if tails else "")


def _clean(text: str, limit: int = 90) -> str:
    """One participant-readable line: strip markdown, paths, placeholders, em dashes."""
    t = re.sub(r"`[^`]*`", " ", text)
    t = t.replace("`", " ")
    t = re.sub(r"\[ ?\]|\( ?\)", " ", t)
    t = _PATHY.sub(" ", t)
    t = re.sub(r"[*_#|]+", "", t)
    t = strip_em_dashes(t)
    t = re.sub(r"\s+", " ", t).strip(" .:;,-\u2014\u2013")
    if len(t) > limit:
        t = t[:limit].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return t


def _lead(item: str) -> str:
    """Extract the leading action phrase from a list item."""
    m = _BOLD.search(item)
    return m.group(1) if m else re.split(r"\s[\u2014\u2013-]\s|:\s|\.\s", item, 1)[0]


def _list_blocks(prompt: str) -> List[List[str]]:
    blocks: List[List[str]] = []
    cur: List[str] = []
    for line in prompt.splitlines():
        m = _LIST_ITEM.match(line)
        if m:
            cur.append(m.group(1))
        elif line.strip() == "" and cur:
            continue
        else:
            if cur:
                blocks.append(cur)
            cur = []
    if cur:
        blocks.append(cur)
    return blocks


def fallback(title: str, description: str, prompt: str) -> Dict[str, Any]:
    """Deterministic parser when the LLM is unavailable."""
    items: List[str] = []
    negs: List[str] = []
    raw: List[str] = []

    m = re.search(r"following steps:\s*\n(.*?)(?:\n\s*\n(?!\s*-)|\n#)", prompt, re.S)
    if m:
        raw = [
            match.group(1)
            for line in m.group(1).splitlines()
            if (match := _LIST_ITEM.match(line))
        ]
    if not raw:
        blocks = _list_blocks(prompt)
        best = max(blocks, key=len, default=[])
        raw = best if len(best) >= 2 else []

    for entry in raw:
        if _NEG_ITEM.match(entry.strip("*_ ")):
            negs.append(entry)
        else:
            items.append(_lead(entry))

    if not items:
        for h in re.findall(
            r"(?m)^###?\s*(?:Step\s*[\d.]+[a-z]?\s*[:\u2014-]\s*)?(.+)$", prompt
        ):
            if not _HOUSEKEEPING.search(h):
                items.append(h)

    if not items:
        body = re.sub(r"(?m)^\s*>\s?", "", prompt)
        sents = re.split(r"(?<=[.!?])\s+", re.sub(r"\s+", " ", body))
        items = [x for x in sents if 25 <= len(x) and not x.startswith("#")][:3]

    clean_items: List[str] = []
    for it in items:
        c = _clean(it)
        if c and not _HOUSEKEEPING.search(c) and c not in clean_items:
            clean_items.append(c)

    dont: List[str] = []
    for neg in negs:
        c = _clean(neg, 80)
        if c and c not in dont:
            dont.append(c)

    return {
        "goal": _clean(description or title, 220) or (clean_items[0] if clean_items else "Complete this step"),
        "why": "",
        "minutes": 10,
        "needs": "",
        "cover": clean_items[:6],
        "dont": dont[:2],
        "checks": [
            "Your assistant finished without errors",
            "You can see what this step made in your workspace",
        ],
        "fallback": True,
    }


def _parse_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    if not raw_text:
        return None
    start = raw_text.find("{")
    end = raw_text.rfind("}")
    if start < 0 or end <= start:
        return None
    candidate = raw_text[start : end + 1]
    try:
        parsed = json.loads(candidate)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        # Tolerate trailing commas before } or ]
        repaired = re.sub(r",\s*([}\]])", r"\1", candidate)
        try:
            parsed = json.loads(repaired)
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None


def _tidy(g: Dict[str, Any], fb: Dict[str, Any]) -> Dict[str, Any]:
    def _s(v: Any, n: int = 220) -> str:
        return strip_em_dashes(str(v or "").strip())[:n]

    def _lst(v: Any, lo: int, hi: int, n: int = 120) -> Optional[List[str]]:
        if not isinstance(v, list):
            return None
        out = [_s(x, n) for x in v if str(x or "").strip()]
        return out[:hi] if len(out) >= lo else None

    try:
        mins = max(2, min(25, int(g.get("minutes") or 10)))
    except Exception:
        mins = 10

    return {
        "goal": _s(g.get("goal")) or fb["goal"],
        "why": _s(g.get("why")),
        "minutes": mins,
        "needs": _s(g.get("needs"), 90),
        "cover": _lst(g.get("cover"), 2, 6) or fb["cover"],
        "dont": _lst(g.get("dont"), 0, 2, 80) or [],
        "checks": _lst(g.get("checks"), 1, 3) or fb["checks"],
    }


def clear_cache() -> None:
    """Clear the in-memory guide cache (used in tests)."""
    with _LOCK:
        _CACHE.clear()


async def build_step_guide(
    tag: str,
    title: str,
    description: str,
    prompt: str,
    expected: str = "",
    assistant: str = "",
    project: str = "",
    names: str = "",
) -> Dict[str, Any]:
    """Return a cached plain-language guide for a Build Studio step."""
    key_payload = json.dumps(
        [tag, title, description, prompt, expected, assistant, project, names],
        ensure_ascii=False,
    )
    key = hashlib.sha256(key_payload.encode("utf-8")).hexdigest()[:24]

    with _LOCK:
        cached = _CACHE.get(key)
        if cached is not None:
            return cached

    fb = fallback(title, description, prompt)
    if not prompt or not prompt.strip():
        return fb

    user_msg = (
        f"STEP: {title}\n"
        f"WHAT V2V SAYS IT IS FOR: {description}\n"
        f"THEIR BUILD: {project or 'unnamed'}\n"
        f"THEIR ASSISTANT: {assistant or 'a coding assistant'}\n"
        f"THEIR NAMES: {names or 'not known'}\n\n"
        f"THE PROMPT THEY WILL PASTE:\n{_excerpt(prompt)}\n\n"
        f"WHAT IT SHOULD PRODUCE (technical):\n{(expected or '')[:2500]}\n\n"
        f"{SHAPE}"
    )

    preferred = os.getenv(GUIDE_MODEL_ENV, "").strip() or None
    endpoint = resolve_endpoint(preferred) if preferred else None

    out: Optional[Dict[str, Any]] = None
    try:
        result = await call_databricks_serving_endpoint(
            prompt=user_msg,
            endpoint_name=endpoint,
            max_tokens=1000,
            temperature=0.2,
            system_prompt=SYSTEM,
            feature="build-studio",
            action="build-guide",
            detail=tag[:40] if tag else None,
        )
        raw = str(result.get("response") or "")
        if raw and not raw.startswith("[Error]") and not raw.startswith("[Mock Response"):
            parsed = _parse_json_object(raw)
            if parsed:
                out = _tidy(parsed, fb)
    except Exception as exc:
        logger.warning("[build_guide] Falling back to deterministic parser for %s: %s", tag, exc)

    if out is None:
        return fb

    with _LOCK:
        if len(_CACHE) >= _MAX_ENTRIES:
            _CACHE.pop(next(iter(_CACHE)))
        _CACHE[key] = out
    return out
