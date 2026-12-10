"""
API Routes for Vibe Coding Workshop Application
All UI data is served from these endpoints

Configuration is loaded from:
  - Lakebase tables (PostgreSQL) for industries, use_cases, usecase_descriptions, section_input_prompts
  - prompts_config.yaml for workflow_steps and prerequisites (UI-only config)
  
The system uses Lakebase as the primary source of truth with YAML fallback.
"""

import os
import re
import json
import logging
import math
import time
import asyncio
import yaml
from dataclasses import asdict
from pathlib import Path
import uuid
from fastapi import APIRouter, HTTPException, Response, UploadFile, File, Form, Request
from fastapi.responses import StreamingResponse, FileResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator
from typing import List, Dict, Literal, Optional, Any, AsyncGenerator
from datetime import datetime, timezone

from src.backend.contrib import COMMUNITY_COLLECTION_ID, COMMUNITY_COLLECTION_LABEL, is_contributed_key

SECTION_TAG_RE = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")


def _validate_section_tag(section_tag: str) -> None:
    """Reject section_tag values that could enable path traversal in the uploads dir.
    Allowed: letters, digits, underscore, hyphen; 1-64 chars. All real tags conform.
    """
    if not isinstance(section_tag, str) or not SECTION_TAG_RE.match(section_tag):
        raise HTTPException(status_code=400, detail="invalid section_tag")

router = APIRouter()
logger = logging.getLogger(__name__)

_HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}){1,2}$")


def _hex_to_oklch(hex_color: str) -> str:
    """Convert '#RRGGBB' or '#RGB' to the 'L C H' triple used inside CSS
    ``oklch(...)`` custom properties (e.g. ``0.6300 0.1600 145.0``).

    Mirrors ``scripts/brand_extractor.hex_to_oklch`` so the branding block can
    emit drop-in oklch values without importing the installer-only module.
    Returns '' on any error or malformed input -- never raises.
    """
    if not hex_color or not isinstance(hex_color, str) or not _HEX_COLOR_RE.match(hex_color):
        return ""
    try:
        h = hex_color.lstrip("#")
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]

        def _lin(c: float) -> float:
            return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

        r, g, b = (_lin(c) for c in srgb)

        l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
        m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
        s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
        l_, m_, s_ = (v ** (1.0 / 3.0) if v > 0 else 0.0 for v in (l, m, s))

        L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_
        a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_
        bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_

        C = math.sqrt(a * a + bb * bb)
        H = math.degrees(math.atan2(bb, a)) % 360.0
        return f"{L:.4f} {C:.4f} {H:.1f}"
    except Exception:
        return ""

# =============================================================================
# CONFIGURATION SOURCE (Lakebase + YAML fallback)
# =============================================================================

# Lakebase configuration (PostgreSQL tables)
USE_LAKEBASE = os.getenv("USE_LAKEBASE", "true").lower() == "true"

# Import Lakebase service
try:
    from src.backend.services.lakebase import (
        is_lakebase_configured,
        execute_query,
        execute_insert,
        get_schema,
        PSYCOPG2_AVAILABLE
    )
    LAKEBASE_SERVICE_AVAILABLE = True
except ImportError:
    LAKEBASE_SERVICE_AVAILABLE = False
    PSYCOPG2_AVAILABLE = False
    logger.warning("Lakebase service not available - using YAML fallback")
    
    def is_lakebase_configured():
        return False
    def execute_query(sql, params=None):
        return []
    def execute_insert(sql, params=None):
        return False
    def get_schema():
        return os.getenv("LAKEBASE_SCHEMA", "")

# YAML fallback path (for workflow_steps, prerequisites, and fallback data)
CONFIG_PATH = Path(__file__).parent.parent / "prompts_config.yaml"

# Cache for Lakebase data
_lakebase_cache = {
    "usecase_descriptions": None,
    "section_input_prompts": None,
    "collections": None,
    "collection_members": None,
    "contrib_overrides": None,
    "last_refresh": None
}

# Cache TTL in seconds (refresh every 30 seconds for faster updates)
CACHE_TTL = 30

def clear_lakebase_cache():
    """Clear the Lakebase cache to force a refresh on next request."""
    global _lakebase_cache
    _lakebase_cache = {
        "usecase_descriptions": None,
        "section_input_prompts": None,
        "collections": None,
        "collection_members": None,
        "contrib_overrides": None,
        "last_refresh": None
    }
    logger.info("Lakebase cache cleared")

def load_yaml_config() -> Dict:
    """Load configuration from YAML file (fallback + UI config)."""
    try:
        with open(CONFIG_PATH, 'r', encoding='utf-8') as f:
            return yaml.safe_load(f)
    except Exception as e:
        logger.error(f"Failed to load config from {CONFIG_PATH}: {e}")
        return {}

# Load YAML config at startup (for workflow_steps and prerequisites)
_yaml_config = load_yaml_config()

def get_yaml_config() -> Dict:
    """Get the loaded YAML configuration."""
    global _yaml_config
    if not _yaml_config:
        _yaml_config = load_yaml_config()
    return _yaml_config

# =============================================================================
# LAKEBASE DATA ACCESS (using PostgreSQL/psycopg2)
# =============================================================================

def _invalidate_lakebase_cache():
    """Invalidate the Lakebase cache to force a refresh on next access."""
    global _lakebase_cache
    _lakebase_cache["last_refresh"] = None
    logger.info("[Cache] Lakebase cache invalidated - will refresh on next access")

# ---------- Use Case Library collections ----------
# Mirrors db/lakebase/ddl/12_usecase_collections.sql minus the ALTER on
# usecase_descriptions (the app principal does not own that table). Applied
# once per process when the tables are missing; failures are logged and the
# app keeps working off plain industries.
_LIBRARY_RUNTIME_DDL = [
    """CREATE TABLE IF NOT EXISTS {schema}.usecase_collections (
        collection_id VARCHAR(100) PRIMARY KEY,
        kind VARCHAR(20) NOT NULL DEFAULT 'industry',
        label VARCHAR(255) NOT NULL,
        description TEXT,
        icon VARCHAR(50),
        color VARCHAR(20),
        display_order INTEGER NOT NULL DEFAULT 100,
        is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_by VARCHAR(255)
    )""",
    """CREATE TABLE IF NOT EXISTS {schema}.usecase_collection_members (
        collection_id VARCHAR(100) NOT NULL,
        home_industry VARCHAR(100) NOT NULL,
        use_case VARCHAR(100) NOT NULL,
        category VARCHAR(100),
        category_order INTEGER,
        display_order INTEGER,
        added_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        added_by VARCHAR(255),
        PRIMARY KEY (collection_id, home_industry, use_case)
    )""",
    """INSERT INTO {schema}.usecase_collections (collection_id, kind, label, display_order, is_enabled, updated_by)
       SELECT DISTINCT ON (industry) industry, 'industry', industry_label,
              CASE industry WHEN 'sample' THEN 1 WHEN 'retail' THEN 2 WHEN 'cpg' THEN 3 WHEN 'travel' THEN 4 ELSE 100 END,
              TRUE, 'migration'
       FROM {schema}.usecase_descriptions
       ORDER BY industry, version DESC
       ON CONFLICT (collection_id) DO NOTHING""",
    """DELETE FROM {schema}.usecase_descriptions
       WHERE use_case = '_placeholder'
         AND industry IN (SELECT collection_id FROM {schema}.usecase_collections)""",
]

_library_runtime_ddl_attempted = False


def library_capabilities(schema: str) -> Dict[str, bool]:
    """Which Library schema pieces exist: collection tables and the source column."""
    rows = execute_query(
        """SELECT to_regclass(%s) IS NOT NULL AS collections,
                  to_regclass(%s) IS NOT NULL AS members,
                  EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = %s AND table_name = 'usecase_descriptions'
                            AND column_name = 'source') AS source,
                  EXISTS (SELECT 1 FROM information_schema.columns
                          WHERE table_schema = %s AND table_name = 'usecase_descriptions'
                            AND column_name = 'resource_url') AS resources""",
        (f"{schema}.usecase_collections", f"{schema}.usecase_collection_members", schema, schema),
    )
    row = rows[0] if rows else {}
    return {
        "tables": bool(row.get("collections") and row.get("members")),
        "source": bool(row.get("source")),
        "resources": bool(row.get("resources")),
    }


def ensure_library_schema(schema: str) -> Dict[str, bool]:
    global _library_runtime_ddl_attempted
    caps = library_capabilities(schema)
    if caps["tables"] or _library_runtime_ddl_attempted:
        return caps
    _library_runtime_ddl_attempted = True
    for stmt in _LIBRARY_RUNTIME_DDL:
        try:
            ok = execute_insert(stmt.format(schema=schema))
        except Exception as e:
            logger.warning(f"[Library] Runtime migration step raised: {e}")
            ok = False
        if not ok:
            logger.warning("[Library] Runtime migration step failed; run setup-lakebase.sh to apply 12_usecase_collections.sql")
            break
    return library_capabilities(schema)


_community_collection_ensured = False


def _ensure_community_collection(schema: str) -> None:
    """Materialize the Partner & Community collection once so admins can switch it off."""
    global _community_collection_ensured
    if _community_collection_ensured:
        return
    _community_collection_ensured = True
    try:
        from src.backend.contrib import registry
        if not registry.get_catalog().use_cases:
            return
        row = _community_collection_row()
        execute_insert(
            f"""INSERT INTO {schema}.usecase_collections
                (collection_id, kind, label, description, icon, color, display_order, is_enabled, updated_by)
                VALUES (%s, %s, %s, %s, %s, %s, %s, TRUE, 'contrib')
                ON CONFLICT (collection_id) DO NOTHING""",
            (row["collection_id"], row["kind"], row["label"], row["description"], row["icon"], row["color"], row["display_order"]),
        )
    except Exception as e:
        logger.warning(f"[Contrib] Couldn't create the {COMMUNITY_COLLECTION_ID} collection: {e}")


def _load_library_collections(schema: str):
    """Return (collections, members) or (None, None) when the tables are absent."""
    if not ensure_library_schema(schema)["tables"]:
        return None, None
    _ensure_community_collection(schema)
    collections = execute_query(
        f"""SELECT collection_id, kind, label, description, icon, color, display_order, is_enabled
            FROM {schema}.usecase_collections"""
    )
    members = execute_query(
        f"""SELECT collection_id, home_industry, use_case, category, category_order, display_order
            FROM {schema}.usecase_collection_members"""
    )
    return collections or [], members or []


def _load_contrib_overrides(schema: str) -> Dict[str, Dict]:
    try:
        from src.backend.contrib import overrides as contrib_overrides
        return contrib_overrides.load_all(schema)
    except Exception as e:
        logger.warning(f"[Contrib] Overrides unavailable: {e}")
        return {}


def _refresh_lakebase_cache():
    """Refresh Lakebase data from PostgreSQL tables."""
    import time
    
    global _lakebase_cache
    
    # Check if cache is still valid
    if _lakebase_cache["last_refresh"]:
        elapsed = time.time() - _lakebase_cache["last_refresh"]
        if elapsed < CACHE_TTL:
            return  # Cache is still valid
    
    if not LAKEBASE_SERVICE_AVAILABLE or not is_lakebase_configured():
        logger.info("Lakebase not configured - using YAML fallback")
        return
    
    schema = get_schema()
    
    try:
        # Fetch latest usecase_descriptions (PostgreSQL syntax with DISTINCT ON).
        # Includes optional outcome-map grouping fields (category, category_order,
        # display_order). On legacy databases that haven't run the
        # 09_add_category_columns.sql migration yet, retry without those columns
        # so existing deployments don't break.
        resource_columns = "resource_url, resource_label" if library_capabilities(schema).get("resources") else "NULL AS resource_url, NULL AS resource_label"
        usecase_desc_sql_with_category = f"""
            SELECT DISTINCT ON (industry, use_case)
                industry, industry_label, use_case, use_case_label, prompt_template, version,
                category, category_order, display_order, is_certified, {resource_columns}
            FROM {schema}.usecase_descriptions
            WHERE is_active = TRUE
            ORDER BY industry, use_case, version DESC
        """
        try:
            usecase_descriptions = execute_query(usecase_desc_sql_with_category)
        except Exception as col_err:
            logger.info(f"Category columns not yet present ({col_err}); falling back to legacy SELECT. Run 09_add_category_columns.sql to enable outcome-map grouping.")
            usecase_desc_sql_legacy = f"""
                SELECT DISTINCT ON (industry, use_case)
                    industry, industry_label, use_case, use_case_label, prompt_template, version
                FROM {schema}.usecase_descriptions
                WHERE is_active = TRUE
                ORDER BY industry, use_case, version DESC
            """
            usecase_descriptions = execute_query(usecase_desc_sql_legacy)
        
        if usecase_descriptions:
            _lakebase_cache["usecase_descriptions"] = usecase_descriptions
            
            # Fetch latest section_input_prompts (PostgreSQL syntax with DISTINCT ON)
            # Keyed by (section_tag, coding_assistant) so we cache the latest active row
            # for both the Default and any per-assistant forks.
            section_prompts_sql = f"""
                SELECT DISTINCT ON (section_tag, coding_assistant)
                    section_tag, coding_assistant, input_template, system_prompt,
                    section_title, section_description,
                    order_number, version, how_to_apply, expected_output, user_trigger_prompt, bypass_llm,
                    how_to_apply_images, expected_output_images
                FROM {schema}.section_input_prompts
                WHERE is_active = TRUE
                ORDER BY section_tag, coding_assistant, version DESC
            """
            section_prompts = execute_query(section_prompts_sql)
            
            if section_prompts:
                _lakebase_cache["section_input_prompts"] = section_prompts

            collections, members = _load_library_collections(schema)
            _lakebase_cache["collections"] = collections
            _lakebase_cache["collection_members"] = members
            _lakebase_cache["contrib_overrides"] = _load_contrib_overrides(schema)
            
            _lakebase_cache["last_refresh"] = time.time()
            logger.info(f"Lakebase cache refreshed: {len(_lakebase_cache['usecase_descriptions'])} use cases, {len(_lakebase_cache.get('section_input_prompts', []))} section prompts")
        else:
            logger.info("No data from Lakebase - tables may not exist yet, using YAML fallback")
        
    except Exception as e:
        logger.warning(f"Failed to refresh Lakebase cache: {e}")

def get_usecase_descriptions_from_lakebase() -> List[Dict]:
    """Get use case descriptions from Lakebase cache or refresh if needed."""
    if USE_LAKEBASE and LAKEBASE_SERVICE_AVAILABLE:
        schema = get_schema()
        logger.info(f"[DB Connection] Fetching configurations from Lakebase schema: {schema}")
        _refresh_lakebase_cache()
        if _lakebase_cache["usecase_descriptions"]:
            logger.info(f"[Lakebase] Loaded {len(_lakebase_cache['usecase_descriptions'])} use case descriptions from database")
            return _lakebase_cache["usecase_descriptions"]
    return None  # Fallback to YAML

def get_section_input_prompts_from_lakebase() -> List[Dict]:
    """Get section input prompts from Lakebase cache or refresh if needed."""
    if USE_LAKEBASE and LAKEBASE_SERVICE_AVAILABLE:
        schema = get_schema()
        logger.info(f"[DB Connection] Fetching section input prompts from Lakebase schema: {schema}")
        _refresh_lakebase_cache()
        if _lakebase_cache["section_input_prompts"]:
            logger.info(f"[Lakebase] Loaded {len(_lakebase_cache['section_input_prompts'])} section input prompts from database")
            return _lakebase_cache["section_input_prompts"]
    return None  # Fallback to YAML


# =============================================================================
# CODING-ASSISTANT PROMPT FORKS
# =============================================================================
# Each section_input_prompts row carries a coding_assistant key:
#   '__default__' (shared prompt) | 'genie-code' | 'coda'.
# Forks override only the prompt content fields (input_template, system_prompt,
# bypass_llm); shared fields (title, description, how_to_apply, expected_output,
# images, order_number, step_enabled) remain authoritative on the '__default__'
# row. Runtime resolution prefers the fork row for the session's assistant and
# falls back to the '__default__' row when no fork exists.

DEFAULT_CODING_ASSISTANT_KEY = "__default__"
FORKABLE_CODING_ASSISTANTS = ("genie-code", "coda")
ALLOWED_CODING_ASSISTANT_KEYS = (DEFAULT_CODING_ASSISTANT_KEY,) + FORKABLE_CODING_ASSISTANTS


def _normalize_coding_assistant(value: Optional[str]) -> str:
    """Collapse any non-forkable id (or None/empty) to DEFAULT_CODING_ASSISTANT_KEY."""
    if value in FORKABLE_CODING_ASSISTANTS:
        return value  # type: ignore[return-value]
    return DEFAULT_CODING_ASSISTANT_KEY


def _validate_coding_assistant_key(value: Optional[str]) -> str:
    """Validate explicit coding_assistant input from API callers.
    Empty/None → DEFAULT_CODING_ASSISTANT_KEY. Unknown values → HTTP 400.
    """
    if value is None or value == "":
        return DEFAULT_CODING_ASSISTANT_KEY
    if value not in ALLOWED_CODING_ASSISTANT_KEYS:
        raise HTTPException(
            status_code=400,
            detail=(
                f"invalid coding_assistant '{value}'. "
                f"Allowed: {', '.join(ALLOWED_CODING_ASSISTANT_KEYS)}"
            ),
        )
    return value


def _get_session_coding_assistant(session_id: Optional[str]) -> str:
    """Read the selected coding_assistant from session_parameters.
    Returns DEFAULT_CODING_ASSISTANT_KEY when no session, no row, or a
    non-forkable selection is present.
    """
    if not session_id:
        return DEFAULT_CODING_ASSISTANT_KEY
    if not LAKEBASE_SERVICE_AVAILABLE or not is_lakebase_configured():
        return DEFAULT_CODING_ASSISTANT_KEY
    try:
        schema = get_schema()
        sql = f"""
            SELECT COALESCE(session_parameters, '{{}}') as session_parameters
            FROM {schema}.sessions
            WHERE session_id = %s
        """
        rows = execute_query(sql, (session_id,))
        if not rows:
            return DEFAULT_CODING_ASSISTANT_KEY
        params = rows[0].get("session_parameters") or {}
        if isinstance(params, str):
            try:
                params = json.loads(params)
            except json.JSONDecodeError:
                params = {}
        return _normalize_coding_assistant(params.get("coding_assistant"))
    except Exception as e:  # pragma: no cover - defensive: never break runtime on session read
        logger.warning(f"[Session] Failed to read coding_assistant for {session_id}: {e}")
        return DEFAULT_CODING_ASSISTANT_KEY


def _parse_image_field(value: Any) -> List[Any]:
    """Normalize a possibly-JSON-encoded images field into a list."""
    if not value:
        return []
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, list) else []
        except json.JSONDecodeError:
            return []
    return value if isinstance(value, list) else []


def _section_row_to_template(row: Dict[str, Any]) -> Dict[str, Any]:
    """Convert a section_input_prompts row into the legacy template dict shape.

    Text fields use `or ""` (not a default arg): a nullable column deserializes
    to a key that is PRESENT with value None, so `.get(k, "")` would leak None
    downstream and crash the assembler's `.replace` substitution.
    """
    return {
        "input": row.get("input_template") or "",
        "system_prompt": row.get("system_prompt") or "",
        "how_to_apply": row.get("how_to_apply") or "",
        "expected_output": row.get("expected_output") or "",
        "user_trigger_prompt": row.get("user_trigger_prompt") or "",
        "how_to_apply_images": _parse_image_field(row.get("how_to_apply_images")),
        "expected_output_images": _parse_image_field(row.get("expected_output_images")),
        "section_title": row.get("section_title") or "",
        "section_description": row.get("section_description") or "",
        "order_number": row.get("order_number", 99),
        "bypass_llm": row.get("bypass_llm", False),
    }


def get_section_input_template(
    section_tag: str, coding_assistant: Optional[str]
) -> Dict[str, Any]:
    """Fork-aware resolver for a single section's template.

    Prompt content (input_template, system_prompt, bypass_llm) is taken from the
    fork row when one exists for (section_tag, coding_assistant); otherwise from
    the Default row. Shared fields (title, description, how_to_apply,
    expected_output, images, order_number) are ALWAYS taken from the Default row
    — fork rows may carry stale snapshots of shared fields that the UI
    deliberately renders read-only.
    """
    assistant = _normalize_coding_assistant(coding_assistant)
    rows = get_section_input_prompts_from_lakebase() or []
    by_key: Dict[tuple, Dict[str, Any]] = {}
    for r in rows:
        key = (r.get("section_tag"), r.get("coding_assistant") or DEFAULT_CODING_ASSISTANT_KEY)
        by_key[key] = r

    default_row = by_key.get((section_tag, DEFAULT_CODING_ASSISTANT_KEY))
    fork_row = (
        by_key.get((section_tag, assistant))
        if assistant != DEFAULT_CODING_ASSISTANT_KEY
        else None
    )

    if not default_row and not fork_row:
        return {}

    # Prompt content: fork wins if present, otherwise default.
    content_source = fork_row or default_row
    # Shared fields: always default when available, fallback to content source.
    shared_source = default_row or content_source

    template = _section_row_to_template(content_source or {})
    if shared_source is not None and shared_source is not content_source:
        shared = _section_row_to_template(shared_source)
        # Carry shared fields from the Default row regardless of fork content.
        for key in (
            "section_title",
            "section_description",
            "how_to_apply",
            "expected_output",
            "user_trigger_prompt",
            "how_to_apply_images",
            "expected_output_images",
            "order_number",
        ):
            template[key] = shared.get(key, template.get(key))
    return template


# =============================================================================
# UNIFIED CONFIG ACCESS (Lakebase with YAML fallback)
# =============================================================================

def get_config() -> Dict:
    """Get configuration - uses Lakebase for dynamic content, YAML for UI config."""
    return get_yaml_config()  # For backward compatibility

# Databricks SDK - handles authentication automatically when running as Databricks App
try:
    from databricks.sdk import WorkspaceClient
    DATABRICKS_SDK_AVAILABLE = True
except ImportError:
    DATABRICKS_SDK_AVAILABLE = False
    WorkspaceClient = None
    logger.warning("Databricks SDK not available - LLM features will use mock responses")

# ============== Databricks Configuration ==============

# When running as a Databricks App, the SDK automatically uses OAuth credentials
# injected by the platform - no token needed!

# Serving-endpoint seam: lives in src.backend.services.llm (D-20); re-exported
# here so routes.<name> and every in-routes caller keep working unchanged.
from src.backend.services.llm import (
    SERVING_ENDPOINT_NAME,
    FALLBACK_ENDPOINTS,
    get_workspace_client,
    get_available_serving_endpoints,
    get_best_available_endpoint,
    _extract_text,
    _supports_temperature,
    call_databricks_serving_endpoint,
    resolve_endpoint,
)

# ============== Data Models ==============

class SelectOption(BaseModel):
    value: str
    label: str

class Industry(BaseModel):
    value: str
    label: str

class UseCase(BaseModel):
    value: str
    label: str

class ImageMetadata(BaseModel):
    """Metadata for an uploaded image"""
    id: str
    filename: str
    path: str
    uploaded_at: str
    uploaded_by: Optional[str] = None

class GeneratedContent(BaseModel):
    prompt: str
    input: str
    input_template: Optional[str] = None  # Raw input template with variables for user reference
    how_to_apply: Optional[str] = None  # Instructions on how to apply the generated prompt
    expected_output: Optional[str] = None  # Sample expected output with links/images
    how_to_apply_images: List[ImageMetadata] = []  # Images for "How to Apply" section
    expected_output_images: List[ImageMetadata] = []  # Images for "Expected Output" section
    source: Optional[str] = None  # 'llm_generated', 'mock_llm', 'input_only_no_llm', 'fallback_due_to_error'
    model: Optional[str] = None   # Model name used (if LLM was called)
    usage: Optional[Dict[str, int]] = None  # Token usage stats
    error: Optional[str] = None   # Error message if there was a fallback

class PromptRequest(BaseModel):
    industry: str
    use_case: str
    section_tag: str
    use_llm: bool = True  # If True, generates prompt using LLM; if False, returns input as prompt
    previous_outputs: Optional[Dict[str, str]] = None  # Outputs from previous steps, e.g., {"prd_document": "..."}
    session_id: Optional[str] = None  # If provided, uses session-specific parameter overrides
    # Optional explicit override of the coding assistant used for fork resolution.
    # When omitted (the existing behavior), the assistant is read from the session's
    # session_parameters.coding_assistant (or DEFAULT when there is no session).
    # The Test Scenario tab uses this to pick a fork without creating a session.
    coding_assistant: Optional[str] = None

class TestPromptRequest(BaseModel):
    """Request model for testing prompt generation with custom values (used in Configuration page)"""
    industry: str = "sample"  # Default to sample industry for testing
    use_case: str = "booking_app"  # Default to booking app for testing
    section_tag: str  # Which section this is for (used for variable substitution)
    system_prompt: str  # Custom system prompt to test
    input_template: str  # Custom input template to test
    bypass_llm: bool = False  # If True, return input_template as-is without LLM processing
    coding_assistant: Optional[str] = None  # Informational only: which fork is being tested

class MetadataCsvRequest(BaseModel):
    """Request model for processing uploaded schema metadata CSV"""
    csv_content: str
    session_id: Optional[str] = None
    industry: str = "sample"
    use_case: str = "booking_app"
    section_tag: str = "bronze_table_metadata_upload"

class LLMRequest(BaseModel):
    """Request model for LLM endpoint calls"""
    prompt: str
    max_tokens: int = 2048
    temperature: float = 0.7
    endpoint_name: Optional[str] = None  # Override default endpoint

class LLMResponse(BaseModel):
    """Response model from LLM endpoint"""
    response: str
    model: str
    usage: Optional[Dict[str, int]] = None

class EnhancedPromptRequest(BaseModel):
    """Request to generate and optionally enhance prompt with LLM"""
    industry: str
    use_case: str
    section_tag: str
    enhance_with_llm: bool = False
    custom_instructions: Optional[str] = None

class WorkflowStep(BaseModel):
    id: int
    icon: str
    title: str
    description: str
    color: str
    input: Optional[str] = None
    section_tag: str
    option_label: Optional[str] = None

class Prerequisite(BaseModel):
    id: int
    icon: str
    icon_color: str
    title: str
    description: str
    links: List[Dict[str, str]]
    command: Optional[str] = None
    is_optional: bool = False


# =============================================================================
# CONFIGURATION MANAGEMENT MODELS (Admin UI)
# =============================================================================

class PromptConfigCreate(BaseModel):
    """Request to create/update a prompt configuration (new version)"""
    industry: str = Field(..., min_length=1, description="Industry identifier")
    industry_label: str = Field(..., min_length=1, description="Display label for industry")
    use_case: str = Field(..., min_length=1, description="Use case identifier")
    use_case_label: str = Field(..., min_length=1, description="Display label for use case")
    prompt_template: str = Field(..., description="The prompt template text")
    path_type: str = Field(default="use_case", description="Entry type: 'use_case' or 'skill'")
    category: Optional[str] = Field(default=None, description="Outcome-map column title (e.g. 'Agentic AI Operations'). NULL for Sample / legacy.")
    category_order: Optional[int] = Field(default=None, description="Outcome-map column position (1, 2, 3) within the industry.")
    display_order: Optional[int] = Field(default=None, description="Card order within the column.")
    is_certified: Optional[bool] = Field(default=None, description="Certified flag. None = inherit from previous version; True/False sets it. Certified use cases sort to the top and show a Certified badge.")


class PromptConfigResponse(BaseModel):
    """Response model for prompt configuration"""
    config_id: Optional[int] = None
    industry: str
    industry_label: str
    use_case: str
    use_case_label: str
    prompt_template: str
    version: int
    is_active: bool = True
    inserted_at: Optional[str] = None
    updated_at: Optional[str] = None
    created_by: Optional[str] = None
    path_type: str = "use_case"
    category: Optional[str] = None
    category_order: Optional[int] = None
    display_order: Optional[int] = None
    is_certified: bool = False


class SectionInputCreate(BaseModel):
    """Request to create/update section input (new version)"""
    section_tag: str = Field(..., min_length=1, description="Section identifier")
    section_title: Optional[str] = Field(None, description="Display title")
    section_description: Optional[str] = Field(None, description="Brief description")
    input_template: str = Field(..., description="Input template text for LLM")
    system_prompt: str = Field(..., description="System prompt for LLM")
    order_number: Optional[int] = Field(None, description="Display order on UI (ascending)")
    how_to_apply: Optional[str] = Field(None, description="Instructions on how to apply the generated prompt")
    expected_output: Optional[str] = Field(None, description="Sample expected output with links/images")
    bypass_llm: Optional[bool] = Field(None, description="If True, return input_template as-is without LLM processing. None = inherit from previous version.")
    coding_assistant: Optional[str] = Field(
        None,
        description="Coding assistant key. Defaults to '__default__' (shared prompt). Allowed: '__default__', 'genie-code', 'coda'.",
    )


class SectionInputResponse(BaseModel):
    """Response model for section input"""
    input_id: Optional[int] = None
    section_tag: str
    section_title: Optional[str] = None
    section_description: Optional[str] = None
    input_template: str
    system_prompt: str
    order_number: Optional[int] = None
    how_to_apply: Optional[str] = None
    expected_output: Optional[str] = None
    how_to_apply_images: List[ImageMetadata] = []
    expected_output_images: List[ImageMetadata] = []
    bypass_llm: bool = False  # If True, return input_template as-is without LLM processing
    coding_assistant: Optional[str] = "__default__"
    step_enabled: bool = True
    version: int
    is_active: bool = True
    inserted_at: Optional[str] = None
    updated_at: Optional[str] = None
    created_by: Optional[str] = None


class StepVisibilityUpdate(BaseModel):
    """Request to toggle a step's visibility.

    When `coding_assistant` is omitted or equals the Default sentinel, the
    update lands on the Default source of truth:
      * real section_tags -> section_input_prompts.step_enabled (unchanged path)
      * '__prerequisites__' -> step_visibility_overrides with coding_assistant='__default__'
    When `coding_assistant` is 'coda' or 'genie-code', the update is an UPSERT
    into step_visibility_overrides for that assistant.
    """
    enabled: bool = Field(..., description="Whether the step should be enabled")
    coding_assistant: Optional[str] = Field(
        None,
        description="Coding assistant key. Defaults to '__default__'. Allowed: '__default__', 'genie-code', 'coda'.",
    )


class IndustryCreate(BaseModel):
    """Request to add a new industry"""
    industry: str = Field(..., min_length=1, description="Industry identifier (lowercase, no spaces)")
    industry_label: str = Field(..., min_length=1, description="Display label for the industry")


class UseCaseCreate(BaseModel):
    """Request to add a new use case under an industry"""
    industry: str = Field(..., min_length=1, description="Parent industry identifier")
    use_case: str = Field(..., min_length=1, description="Use case identifier (lowercase, no spaces)")
    use_case_label: str = Field(..., min_length=1, description="Display label for the use case")
    prompt_template: Optional[str] = Field(default="", description="Initial use case description (from builder)")


class ConfigVersionInfo(BaseModel):
    """Version information for a configuration"""
    version: int
    inserted_at: Optional[str] = None
    updated_at: Optional[str] = None
    created_by: Optional[str] = None
    is_active: bool = True


# ============== Data Store (Lakebase with YAML fallback) ==============

COLLECTION_KIND_ORDER = {"industry": 0, "function": 1, "solution": 2}
_LEGACY_INDUSTRY_ORDER = ["sample", "retail", "cpg", "travel"]


def _collection_rows_by_id(lakebase_data: List[Dict]) -> Dict[str, Dict]:
    """Collections keyed by id, synthesizing enabled industry rows for any home
    industry that predates the collections table."""
    by_id = {c["collection_id"]: dict(c) for c in (_lakebase_cache.get("collections") or [])}
    for row in lakebase_data:
        ind = row.get("industry")
        if ind and ind not in by_id:
            by_id[ind] = {
                "collection_id": ind,
                "kind": "industry",
                "label": row.get("industry_label") or ind.title(),
                "description": None,
                "icon": None,
                "color": None,
                "display_order": _LEGACY_INDUSTRY_ORDER.index(ind) + 1 if ind in _LEGACY_INDUSTRY_ORDER else 100,
                "is_enabled": True,
            }
    if any(r.get("source") == "contributed" for r in lakebase_data) and COMMUNITY_COLLECTION_ID not in by_id:
        by_id[COMMUNITY_COLLECTION_ID] = _community_collection_row()
    return by_id


# ---------- Contributed use cases (contrib/) ----------

def reject_contributed_write(use_case: str) -> None:
    """Contributed content lives in contrib/ and changes only by pull request."""
    if is_contributed_key(use_case):
        raise HTTPException(
            status_code=409,
            detail="This use case is contributed through the contrib/ folder. Change it with a pull request; "
                   "admins can hide it or move it in the Library.",
        )


def reject_repository_managed_home(industry: str, use_case: str) -> None:
    """Never create or mutate database-backed content inside Partner & Community."""
    if industry == COMMUNITY_COLLECTION_ID and not is_contributed_key(use_case):
        raise HTTPException(
            status_code=409,
            detail="Partner & Community is populated only by validated files in contrib/. "
                   "Submit or update the use case through a pull request.",
        )


def _community_collection_row() -> Dict:
    return {
        "collection_id": COMMUNITY_COLLECTION_ID,
        "kind": "solution",
        "label": COMMUNITY_COLLECTION_LABEL,
        "description": "Use cases contributed by partners, companies, groups and individuals.",
        "icon": "Handshake",
        "color": "teal",
        "display_order": 1,
        "is_enabled": True,
    }


def _contrib_rows(db_rows: List[Dict], include_unlisted: bool = False) -> List[Dict]:
    """Contributed rows placed into this install's collections, after admin overrides.

    Never raises: a contrib problem must not take down the native catalog.
    """
    try:
        from src.backend.contrib import merge, registry
        raw = registry.catalog_rows()
        if not raw:
            return []
        collections = _lakebase_cache.get("collections") or []
        known = {c["collection_id"] for c in collections} | {r.get("industry") for r in db_rows if r.get("industry")}
        labels = {r.get("industry"): r.get("industry_label") for r in db_rows if r.get("industry")}
        labels.update({c["collection_id"]: c.get("label") for c in collections})
        return merge.resolve_rows(raw, known, labels, _lakebase_cache.get("contrib_overrides") or {}, include_unlisted)
    except Exception as e:
        logger.warning(f"[Contrib] Contributed use cases unavailable: {e}")
        return []


def _members_with_contrib(contrib_rows: List[Dict]) -> List[Dict]:
    """DB cross-listings plus file-declared ones; an admin's DB row wins for the same placement."""
    members = list(_lakebase_cache.get("collection_members") or [])
    if not contrib_rows:
        return members
    from src.backend.contrib import merge
    known = {c["collection_id"] for c in (_lakebase_cache.get("collections") or [])}
    known |= {r["industry"] for r in contrib_rows}
    taken = {(m.get("collection_id"), m.get("home_industry"), m.get("use_case")) for m in members}
    for m in merge.synthesize_members(contrib_rows, known):
        if (m["collection_id"], m["home_industry"], m["use_case"]) not in taken:
            members.append(m)
    return members


def _collection_option(c: Dict) -> Dict:
    return {
        "value": c["collection_id"],
        "label": "Sample" if c["collection_id"] == "sample" else c.get("label") or c["collection_id"],
        "kind": c.get("kind") or "industry",
        "icon": c.get("icon"),
        "color": c.get("color"),
        "description": c.get("description"),
    }


def _visible_collections(lakebase_data: List[Dict], members: Optional[List[Dict]] = None) -> List[Dict]:
    """Enabled collections that contain at least one live use case (home or cross-listed)."""
    live = {(r.get("industry"), r.get("use_case")) for r in lakebase_data if r.get("use_case") != "_placeholder"}
    with_content = {ind for ind, _ in live}
    for m in members if members is not None else (_lakebase_cache.get("collection_members") or []):
        if (m.get("home_industry"), m.get("use_case")) in live:
            with_content.add(m.get("collection_id"))
    by_id = _collection_rows_by_id(lakebase_data)
    visible = [c for cid, c in by_id.items() if c.get("is_enabled") and cid in with_content]
    visible.sort(key=lambda c: (COLLECTION_KIND_ORDER.get(c.get("kind"), 9), c.get("display_order") or 100, c.get("label") or ""))
    return [_collection_option(c) for c in visible]


def _apply_collections_to_use_cases(
    use_cases_map: Dict[str, List[Dict]], lakebase_data: List[Dict], members: Optional[List[Dict]] = None
) -> Dict[str, List[Dict]]:
    """Drop disabled collections and add cross-listed entries under their collections."""
    by_id = _collection_rows_by_id(lakebase_data)
    entries = {(ind, e["value"]): e for ind, lst in use_cases_map.items() for e in lst if e.get("value")}
    result = {ind: lst for ind, lst in use_cases_map.items() if by_id.get(ind, {}).get("is_enabled", True)}
    for m in members if members is not None else (_lakebase_cache.get("collection_members") or []):
        cid = m.get("collection_id")
        home = m.get("home_industry")
        base = entries.get((home, m.get("use_case")))
        if not base or not by_id.get(cid, {}).get("is_enabled") or cid == home:
            continue
        entry = {k: v for k, v in base.items() if k not in ("category", "category_order", "display_order")}
        if m.get("category"):
            entry["category"] = m["category"]
            entry["category_order"] = m.get("category_order")
            entry["display_order"] = m.get("display_order")
        entry["home_industry"] = home
        entry["home_label"] = (by_id.get(home) or {}).get("label") or home
        result.setdefault(cid, [{"value": "", "label": "Select a use case..."}]).append(entry)
    return result


def get_industries() -> List[Dict]:
    """Get industries - from Lakebase or YAML fallback.
    
    Industries are controlled by the is_active flag in the database.
    The database query already filters to only return active use cases (is_active=TRUE).
    """
    # Custom label overrides (value -> label)
    label_overrides = {
        "sample": "Sample"
    }
    
    # Priority order for industries (first in list = first in dropdown)
    priority_order = ["sample", "retail", "cpg", "travel"]
    
    # Try Lakebase first - data is already filtered by is_active=TRUE in the SQL query
    db_rows = get_usecase_descriptions_from_lakebase()
    contrib = _contrib_rows(db_rows or [])
    lakebase_data = db_rows + contrib if db_rows else None
    if lakebase_data and _lakebase_cache.get("collections") is not None:
        return [{"value": "", "label": "Select an industry..."}] + _visible_collections(lakebase_data, _members_with_contrib(contrib))
    if lakebase_data:
        # Extract unique industries from Lakebase (only active use cases are returned)
        industries_dict = {}
        for row in lakebase_data:
            # Skip placeholder rows: a brand-new industry is represented by a
            # single `_placeholder` use case until a real one is added. It must
            # not surface in the workshop (nothing to run yet).
            if row.get("use_case") == "_placeholder":
                continue
            industry = row.get("industry")
            if industry and industry not in industries_dict:
                # Use override label if available, otherwise use database label
                label = label_overrides.get(industry, row.get("industry_label", industry.title()))
                industries_dict[industry] = {"value": industry, "label": label}
        
        # Build ordered list: start with placeholder
        industries = [{"value": "", "label": "Select an industry..."}]
        
        # Add industries in priority order first
        for industry in priority_order:
            if industry in industries_dict:
                industries.append(industries_dict.pop(industry))
        
        # Add any remaining industries (not in priority list)
        for industry_data in industries_dict.values():
            industries.append(industry_data)
        
        return industries
    
    # Fallback to YAML
    logger.info("[YAML Fallback] Using industries from prompts_config.yaml")
    industries = list(get_config().get('industries', []))
    present = {i.get("value") for i in industries}
    for row in contrib:
        if row["industry"] not in present:
            present.add(row["industry"])
            industries.append({"value": row["industry"], "label": row["industry_label"]})
    return industries

SKILL_USE_CASES = {"build_skill"}

def _derive_path_type(row: Dict) -> str:
    """Derive path_type from row data, falling back to convention if column missing."""
    return row.get("path_type") or ("skill" if row.get("use_case") in SKILL_USE_CASES else "use_case")

def get_use_cases_map() -> Dict[str, List[Dict]]:
    """Get use cases map - from Lakebase or YAML fallback. Includes path_type
    plus optional outcome-map grouping (category, category_order, display_order)
    per entry so the frontend OutcomeMapGrid can render data-driven columns.
    """
    # Try Lakebase first
    db_rows = get_usecase_descriptions_from_lakebase()
    contrib = _contrib_rows(db_rows or [])
    lakebase_data = db_rows + contrib if db_rows else None
    if lakebase_data:
        use_cases_map = _group_use_case_entries(lakebase_data)
        if _lakebase_cache.get("collections") is not None:
            use_cases_map = _apply_collections_to_use_cases(use_cases_map, lakebase_data, _members_with_contrib(contrib))
        return use_cases_map
    
    # Fallback to YAML (no path_type in YAML — default to 'use_case')
    logger.info("[YAML Fallback] Using use_cases from prompts_config.yaml")
    yaml_data = get_config().get('use_cases', {})
    for industry_key, uc_list in yaml_data.items():
        for uc in uc_list:
            if uc.get("value"):
                uc.setdefault("path_type", "skill" if uc["value"] in SKILL_USE_CASES else "use_case")
    if contrib:
        yaml_data = {k: list(v) for k, v in yaml_data.items()}
        for industry, entries in _group_use_case_entries(contrib).items():
            yaml_data.setdefault(industry, [entries[0]]).extend(entries[1:])
    return yaml_data


def _group_use_case_entries(rows: List[Dict]) -> Dict[str, List[Dict]]:
    """Group catalog rows into picker entries by home collection."""
    use_cases_map: Dict[str, List[Dict]] = {}
    for row in rows:
        industry = row.get("industry")
        use_case = row.get("use_case")
        # Skip placeholder rows so a half-created industry never renders a
        # "(No use cases yet)" card in the workshop grids.
        if use_case == "_placeholder":
            continue
        if industry and use_case:
            if industry not in use_cases_map:
                use_cases_map[industry] = [{"value": "", "label": "Select a use case..."}]
            entry = {
                "value": use_case,
                "label": row.get("use_case_label", use_case.title()),
                "path_type": _derive_path_type(row),
                "is_certified": bool(row.get("is_certified")),
            }
            if row.get("resource_url"):
                entry["resource_url"] = row["resource_url"]
                entry["resource_label"] = row.get("resource_label")
            elif row.get("contribution", {}).get("featured_resource"):
                featured = row["contribution"]["featured_resource"]
                entry["resource_url"] = featured.get("url")
                entry["resource_label"] = featured.get("label")
            # Outcome-map grouping (Travel & Hospitality). NULL/missing for
            # Sample, legacy rows, and any database that hasn't run the
            # 09_add_category_columns.sql migration yet.
            category = row.get("category")
            if category:
                entry["category"] = category
                entry["category_order"] = row.get("category_order")
                entry["display_order"] = row.get("display_order")
            if row.get("contribution"):
                entry["provenance"] = row["provenance"]
                entry["contribution"] = row["contribution"]
            use_cases_map[industry].append(entry)
    return use_cases_map

def get_skills_map() -> Dict[str, List[Dict]]:
    """Get skills map (entries with path_type='skill') grouped by industry."""
    all_use_cases = get_use_cases_map()
    skills_map = {}
    for industry, uc_list in all_use_cases.items():
        skills = [uc for uc in uc_list if uc.get("path_type") == "skill"]
        if skills:
            skills_map[industry] = skills
    return skills_map

def get_prompt_templates_map() -> Dict[str, Dict[str, str]]:
    """Get prompt templates - from Lakebase database only (no YAML fallback).

    Contributed use cases are included even when hidden or withdrawn so sessions
    that already picked one keep resolving their brief.
    """
    db_rows = get_usecase_descriptions_from_lakebase()
    contrib = _contrib_rows(db_rows or [], include_unlisted=True)
    lakebase_data = (db_rows or []) + contrib
    if lakebase_data:
        # Group prompt templates by industry -> use_case
        templates_map = {}
        for row in lakebase_data:
            industry = row.get("industry")
            use_case = row.get("use_case")
            template = row.get("prompt_template")
            if industry and use_case and template:
                if industry not in templates_map:
                    templates_map[industry] = {}
                templates_map[industry][use_case] = template
        # Cross-listed use cases resolve under the collection they are browsed in.
        for m in _members_with_contrib(contrib):
            template = templates_map.get(m.get("home_industry"), {}).get(m.get("use_case"))
            if template:
                templates_map.setdefault(m["collection_id"], {})[m["use_case"]] = template
        return templates_map
    
    # No YAML fallback - database is required
    logger.warning("[Database Required] No usecase_descriptions found in Lakebase. Run setup-lakebase.sh --recreate to seed data.")
    return {}

def get_workflow_steps_list() -> List[Dict]:
    """Get workflow steps from YAML (UI config, not in Lakebase)."""
    return get_config().get('workflow_steps', [])

def get_prerequisites_list() -> List[Dict]:
    """Get prerequisites from YAML (UI config, not in Lakebase)."""
    return get_config().get('prerequisites', [])

def get_section_input_prompts_map() -> Dict[str, Dict[str, Any]]:
    """Get section input prompts keyed by section_tag - Default rows only.

    Fork rows (coding_assistant != '__default__') are excluded so this map's
    contract is preserved for all existing callers. Use
    get_section_input_template(section_tag, coding_assistant) for fork-aware
    resolution.
    """
    lakebase_data = get_section_input_prompts_from_lakebase()
    if lakebase_data:
        prompts_map: Dict[str, Dict[str, Any]] = {}
        for row in lakebase_data:
            section_tag = row.get("section_tag")
            if not section_tag:
                continue
            assistant = row.get("coding_assistant") or DEFAULT_CODING_ASSISTANT_KEY
            if assistant != DEFAULT_CODING_ASSISTANT_KEY:
                continue  # Skip fork rows - callers expect shared/default content.
            prompts_map[section_tag] = _section_row_to_template(row)
        return prompts_map

    # No YAML fallback - database is required
    logger.warning("[Database Required] No section_input_prompts found in Lakebase. Run setup-lakebase.sh --recreate to seed data.")
    return {}

# Backwards compatibility - load as module-level variables
# Note: Only "sample" is enabled for now. Other industries are hidden.
INDUSTRIES: List[Dict] = get_industries() or [
    {"value": "", "label": "Select an industry..."},
    {"value": "sample", "label": "Sample"},
]

USE_CASES: Dict[str, List[Dict]] = get_use_cases_map() or {}

PROMPT_TEMPLATES: Dict[str, Dict[str, str]] = get_prompt_templates_map() or {}

WORKFLOW_STEPS: List[Dict] = get_workflow_steps_list() or []

PREREQUISITES: List[Dict] = get_prerequisites_list() or []

# ============== Helper Functions ==============

def format_industry_name(industry: str) -> str:
    industry_map = {
        "sample": "Sample",
        "retail": "Retail",
        "cpg": "CPG",
        "travel": "Travel & Hospitality"
    }
    return industry_map.get(industry.lower(), industry)

def format_use_case_name(use_case: str) -> str:
    """Convert snake_case or kebab-case to Title Case"""
    return ' '.join(word.capitalize() for word in use_case.replace('_', ' ').replace('-', ' ').split())

# Default value for the coding_assistants_config parameter. Mirrors the
# frontend's DEFAULT_CODING_ASSISTANTS_CONFIG (src/constants/codingAssistants.ts)
# so backend bootstrap and frontend fallback stay in sync.
DEFAULT_CODING_ASSISTANTS_CONFIG_JSON = json.dumps([
    {"id": "cursor", "recommended": True, "defaultTrack": "end-to-end"},
    {"id": "genie-code", "recommended": True, "defaultTrack": "genie-accelerator"},
    {"id": "ai-gateway", "recommended": True, "defaultTrack": "end-to-end"},
    {"id": "coda", "recommended": True, "defaultTrack": "end-to-end"},
    {"id": "omnigent", "recommended": False, "defaultTrack": "end-to-end"},
    {"id": "copilot", "recommended": False, "defaultTrack": "end-to-end"},
    {"id": "vscode", "recommended": False, "defaultTrack": "end-to-end"},
])


# Default value for the databricks_cli_profile parameter. Used by both the
# empty-DB fallback path and the self-healing bootstrap so that prompt
# substitution always has a usable value, even on existing deployments that
# were seeded before this parameter existed.
DEFAULT_DATABRICKS_CLI_PROFILE = 'DEFAULT'

# Certified Unity Catalog schemas offered on the Insights data step.
DEFAULT_APPROVED_DATA_SOURCES_JSON = json.dumps([
    {"catalog": "samples", "schema": "wanderbricks", "label": "Wanderbricks (sample)"},
])

# Idea Studio flow version ("v1" classic default vs "v2" decision-guided).
DEFAULT_IDEA_STUDIO_VERSION = "v1"
_runtime_param_overrides: Dict[str, str] = {}


def _bootstrap_idea_studio_version_if_missing() -> None:
    """Self-healing insert of the idea_studio_version row; idempotent via ON CONFLICT."""
    schema = get_schema()
    sql = f"""
        INSERT INTO {schema}.workshop_parameters
            (param_key, param_label, param_value, param_description, param_type,
             display_order, is_required, is_active, allow_session_override,
             inserted_at, updated_at, created_by)
        VALUES
            ('idea_studio_version',
             'Idea Studio',
             %s,
             'Controls the Idea Studio flow version across the workshop. Version 1 (Classic) is the default; Version 2 (Decision-Guided) adds operational decision triggers, action-linked Genie questions, and measurable Key Results.',
             'idea_studio_version',
             30, FALSE, TRUE, FALSE,
             CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'system-bootstrap')
        ON CONFLICT (param_key) DO NOTHING
    """
    try:
        execute_insert(sql, (DEFAULT_IDEA_STUDIO_VERSION,))
    except Exception as e:
        logger.warning(f"[Config API] idea_studio_version bootstrap skipped: {e}")


def _bootstrap_approved_data_sources_if_missing() -> None:
    """Self-healing insert of the approved_data_sources row; idempotent via ON CONFLICT."""
    schema = get_schema()
    sql = f"""
        INSERT INTO {schema}.workshop_parameters
            (param_key, param_label, param_value, param_description, param_type,
             display_order, is_required, is_active, allow_session_override,
             inserted_at, updated_at, created_by)
        VALUES
            ('approved_data_sources',
             'Approved Data Sources',
             %s,
             'Certified Unity Catalog schemas offered on the Insights data step. Users can pick one, explore its tables, and see how their questions would be answered.',
             'data_sources',
             29, FALSE, TRUE, FALSE,
             CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'system-bootstrap')
        ON CONFLICT (param_key) DO NOTHING
    """
    try:
        execute_insert(sql, (DEFAULT_APPROVED_DATA_SOURCES_JSON,))
    except Exception as e:
        logger.warning(f"[Config API] approved_data_sources bootstrap skipped: {e}")


def _bootstrap_databricks_cli_profile_if_missing() -> None:
    """
    Self-healing: on existing deployments that were seeded before this param
    existed, insert the default row so admins see it without rerunning
    `vibe2value configure`. Idempotent via ON CONFLICT on param_key.
    """
    schema = get_schema()
    sql = f"""
        INSERT INTO {schema}.workshop_parameters
            (param_key, param_label, param_value, param_description, param_type,
             display_order, is_required, is_active, allow_session_override,
             inserted_at, updated_at, created_by)
        VALUES
            ('databricks_cli_profile',
             'Profile',
             %s,
             'Databricks CLI profile name (from ~/.databrickscfg) used for `--profile` flags in generated workflow prompts. Defaults to DEFAULT. Override per-session if you authenticated under a different profile name.',
             'text',
             28, FALSE, TRUE, TRUE,
             CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'system-bootstrap')
        ON CONFLICT (param_key) DO NOTHING
    """
    try:
        execute_insert(sql, (DEFAULT_DATABRICKS_CLI_PROFILE,))
    except Exception as e:
        # Never fail the parent request if bootstrap hits a transient error.
        logger.warning(f"[Config API] databricks_cli_profile bootstrap skipped: {e}")


def _bootstrap_coding_assistants_config_if_missing() -> None:
    """
    Self-healing: on existing deployments that were seeded before this param
    existed, insert the default row so admins see it without rerunning
    `vibe2value configure`. Idempotent via ON CONFLICT on param_key.
    """
    schema = get_schema()
    sql = f"""
        INSERT INTO {schema}.workshop_parameters
            (param_key, param_label, param_value, param_description, param_type,
             display_order, is_required, is_active, allow_session_override,
             inserted_at, updated_at, created_by)
        VALUES
            ('coding_assistants_config',
             'Coding Assistants (visibility, order, recommended)',
             %s,
             'Ordered array of coding assistants to show on the workflow page. Controls which assistants are visible, their order, and which are flagged as recommended.',
             'assistant_config',
             13, FALSE, TRUE, FALSE,
             CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 'system-bootstrap')
        ON CONFLICT (param_key) DO NOTHING
    """
    try:
        execute_insert(sql, (DEFAULT_CODING_ASSISTANTS_CONFIG_JSON,))
    except Exception as e:
        # Never fail the parent request if bootstrap hits a transient error.
        logger.warning(f"[Config API] coding_assistants_config bootstrap skipped: {e}")


def get_workshop_parameters_sync() -> Dict[str, str]:
    """
    Get all workshop parameters as a dictionary (sync version for template substitution).
    Returns key-value pairs like {'workspace_url': 'https://...', 'lakebase_instance_name': '...', 'lakebase_host_name': '...'}
    """
    schema = get_schema()
    sql = f"""
        SELECT param_key, param_value
        FROM {schema}.workshop_parameters
        WHERE is_active = TRUE
    """
    results = execute_query(sql)
    
    if not results:
        # Return defaults from env vars (set in app.yaml) when DB has no data
        return {
            'workspace_url': os.getenv('WORKSPACE_URL', ''),
            'workspace_org_id': os.getenv('WORKSPACE_ORG_ID', ''),
            'default_warehouse': os.getenv('DEFAULT_WAREHOUSE', ''),
            'lakebase_instance_name': os.getenv('LAKEBASE_INSTANCE_NAME', ''),
            'lakebase_host_name': os.getenv('LAKEBASE_HOST', ''),
            'lakehouse_default_catalog': os.getenv('LAKEBASE_CATALOG', ''),
            'model_serving_endpoint': os.getenv('SERVING_ENDPOINT', ''),
            'chapter_3_lakehouse_catalog': 'samples',
            'chapter_3_lakehouse_schema': 'wanderbricks',
            'company_brand_url': '',
            'lakebase_uc_catalog_name': os.getenv('LAKEBASE_UC_CATALOG', ''),
            'app_name': os.getenv('APP_NAME', ''),
            'lakebase_mode': os.getenv('LAKEBASE_MODE', 'autoscaling'),
            'coding_assistants_config': DEFAULT_CODING_ASSISTANTS_CONFIG_JSON,
            # Agent Tool Inputs (Step 39 Agent Tool Selection / agent_tool_selection)
            'agent_tool_sql_mcp_enabled': 'true',
            'agent_sql_catalog': 'samples',
            'agent_sql_schema': 'wanderbricks',
            'agent_sql_warehouse_id': os.getenv('DEFAULT_WAREHOUSE', ''),
            'agent_sql_table_scope': 'all',
            'agent_tool_genie_enabled': 'false',
            'genie_space_id': '',
            'agent_tool_vector_search_enabled': 'false',
            'vs_endpoint': '',
            'vs_index': '',
            'agent_tool_uc_functions_enabled': 'false',
            'uc_function_targets': '',
            'agent_tool_external_mcp_enabled': 'false',
            'external_mcp_connection': '',
            'databricks_cli_profile': DEFAULT_DATABRICKS_CLI_PROFILE,
            'approved_data_sources': DEFAULT_APPROVED_DATA_SOURCES_JSON,
            'idea_studio_version': _runtime_param_overrides.get('idea_studio_version') or os.getenv('IDEA_STUDIO_VERSION', DEFAULT_IDEA_STUDIO_VERSION),
        }
    
    out = {row['param_key']: row['param_value'] for row in results}
    # Backfill for template substitution so callers can safely read this key
    # even before the GET endpoint has had a chance to bootstrap.
    out.setdefault('coding_assistants_config', DEFAULT_CODING_ASSISTANTS_CONFIG_JSON)
    out.setdefault('databricks_cli_profile', DEFAULT_DATABRICKS_CLI_PROFILE)
    out.setdefault('approved_data_sources', DEFAULT_APPROVED_DATA_SOURCES_JSON)
    out.setdefault('idea_studio_version', _runtime_param_overrides.get('idea_studio_version') or os.getenv('IDEA_STUDIO_VERSION', DEFAULT_IDEA_STUDIO_VERSION))
    return out


def get_effective_workshop_parameters(session_id: Optional[str] = None) -> Dict[str, str]:
    """
    Get effective workshop parameters, with session overrides applied if session_id is provided.
    
    This is the single source of truth for parameter resolution:
    1. Start with global parameters from workshop_parameters table
    2. If session_id is provided, overlay any session-specific overrides
    
    Args:
        session_id: Optional session ID. If provided, session overrides are applied.
        
    Returns:
        Dict of param_key -> param_value with effective values for the session
    """
    # Get global parameters as base
    params = get_workshop_parameters_sync()
    
    # If no session_id, return global parameters
    if not session_id:
        return params
    
    # Get session-specific overrides + fields needed for user_schema_prefix derivation
    schema = get_schema()
    sql = f"""
        SELECT COALESCE(session_parameters, '{{}}') as session_parameters,
               created_by, use_case_label, use_case, workshop_level
        FROM {schema}.sessions
        WHERE session_id = %s
    """
    results = execute_query(sql, (session_id,))
    
    if results and results[0].get('session_parameters'):
        session_overrides = results[0]['session_parameters']
        if isinstance(session_overrides, str):
            import json
            try:
                session_overrides = json.loads(session_overrides)
            except json.JSONDecodeError:
                session_overrides = {}
        
        # Overlay session overrides on top of global parameters
        if session_overrides:
            params.update(session_overrides)
            logger.debug(f"[Session Params] Applied {len(session_overrides)} session overrides for session {session_id}")
    
    # A saved app name over 30 characters can't be deployed: treat it as missing and re-derive.
    if len(str(params.get('user_app_name') or '')) > APP_NAME_STORED_MAX:
        params.pop('user_app_name', None)

    # Derive user_schema_prefix, user_app_name, use_case_slug, and use_case_file_prefix on-the-fly if any is missing
    _needs_schema = results and 'user_schema_prefix' not in params
    _needs_app_name = results and 'user_app_name' not in params
    _needs_slug = results and 'use_case_slug' not in params
    _needs_file_prefix = results and 'use_case_file_prefix' not in params
    if _needs_schema or _needs_app_name or _needs_slug or _needs_file_prefix:
        import re as _re
        _created_by = results[0].get('created_by', '') or ''
        _uc_name = (
            params.get('custom_use_case_label', '').strip()
            or (results[0].get('use_case') or '')
            or (results[0].get('use_case_label') or '')
        )
        _user_part = user_part(_created_by, '_')
        
        _is_accelerator = results[0].get('workshop_level') in ('accelerator', 'genie-accelerator')
        if _is_accelerator:
            _suffix = params.get('chapter_3_lakehouse_schema', 'vibe_coding')
        elif _uc_name.strip():
            _suffix = _re.sub(r'[^a-z0-9]+', '_', _uc_name.strip().lower()).strip('_')
        else:
            _suffix = None
        
        _patch = {}
        if _needs_app_name:
            # Without a use case the vibe-coding fallback is for this read only: the learner
            # picks a use case later, and a persisted fallback would never re-derive. This is
            # gated on the use case itself, not _suffix (on accelerator tracks _suffix is the
            # lakehouse schema and is always set).
            params['user_app_name'] = derive_user_app_name(_created_by, _uc_name)
            if _uc_name.strip():
                _patch['user_app_name'] = params['user_app_name']
            logger.info(f"[Session Params] Derived user_app_name: {params['user_app_name']} for session {session_id}")
        
        if _suffix:
            _uc_slug_hyphen = _re.sub(r'[^a-z0-9]+', '-', (_uc_name.strip().lower() if _uc_name.strip() else 'vibe-coding')).strip('-')
            
            if _needs_schema:
                params['user_schema_prefix'] = f"{_user_part}_{_suffix}"
                _patch['user_schema_prefix'] = params['user_schema_prefix']
                logger.info(f"[Session Params] Derived user_schema_prefix: {params['user_schema_prefix']} (accelerator={_is_accelerator}) for session {session_id}")
            
            if _needs_slug:
                params['use_case_slug'] = _uc_slug_hyphen
                _patch['use_case_slug'] = params['use_case_slug']
                logger.info(f"[Session Params] Derived use_case_slug: {params['use_case_slug']} for session {session_id}")
            
            if _needs_file_prefix:
                _uc_file_prefix = _re.sub(r'[^a-z0-9]+', '_', (_uc_name.strip().lower() if _uc_name.strip() else 'vibe_coding')).strip('_') or 'vibe_coding'
                params['use_case_file_prefix'] = _uc_file_prefix
                _patch['use_case_file_prefix'] = params['use_case_file_prefix']
                logger.info(f"[Session Params] Derived use_case_file_prefix: {params['use_case_file_prefix']} (from use_case_name, accelerator={_is_accelerator}) for session {session_id}")
            
        if _patch:
            try:
                import json as _json
                _merge_sql = f"""
                    UPDATE {schema}.sessions
                    SET session_parameters = COALESCE(session_parameters, '{{}}'::jsonb) || %s::jsonb,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE session_id = %s
                """
                execute_insert(_merge_sql, (_json.dumps(_patch), session_id))
                logger.info(f"[Session Params] Persisted {list(_patch.keys())} for session {session_id}")
            except Exception as e:
                logger.warning(f"[Session Params] Failed to persist derived params: {e}")

    return params


# get_section_input_content is defined in src/backend/workshop/assembler.py
# (D3 §7). It is re-exported here so callers keep using
# routes.get_section_input_content unchanged, while there remains exactly ONE
# implementation of the assembler (D3 invariant I2 — "no second assembler").
from src.backend.workshop.assembler import get_section_input_content


async def generate_prompt_content_with_llm(
    industry: str, 
    use_case: str, 
    section_tag: str,
    use_llm: bool = True,
    previous_outputs: Optional[Dict[str, str]] = None,
    session_id: Optional[str] = None
) -> Dict[str, str]:
    """
    Generate prompt content by calling the LLM with the section input.
    
    Args:
        industry: The selected industry
        use_case: The selected use case
        section_tag: The workflow section identifier
        use_llm: If True, calls LLM to generate prompt. If False, returns input as prompt.
        previous_outputs: Dict of outputs from previous steps (e.g., {"prd_document": "..."})
        session_id: If provided, uses session-specific parameter overrides
    
    Returns:
        Dict with 'prompt' (LLM-generated), 'input' (context sent to LLM), 
        'how_to_apply', and 'expected_output'
    """
    logger.info(f"  industry: {industry}")
    logger.info(f"  use_case: {use_case}")
    logger.info(f"  section_tag: {section_tag}")
    logger.info(f"  use_llm: {use_llm} (default is True)")
    logger.info(f"  previous_outputs keys: {list(previous_outputs.keys()) if previous_outputs else 'None'}")
    logger.info(f"  session_id: {session_id}")
    
    # Get the input content for this section (uses session parameters if session_id provided)
    section_content = get_section_input_content(industry, use_case, section_tag, previous_outputs, session_id)
    input_text = section_content["input"]
    input_template = section_content.get("input_template", input_text)  # Raw template with variables
    system_prompt = section_content.get("system_prompt", "You are a helpful assistant. Generate a detailed, actionable prompt based on the given requirements.")
    how_to_apply = section_content.get("how_to_apply", "")
    expected_output = section_content.get("expected_output", "")
    how_to_apply_images = section_content.get("how_to_apply_images", [])
    expected_output_images = section_content.get("expected_output_images", [])
    bypass_llm = section_content.get("bypass_llm", False)
    
    logger.info(f"  Input text length: {len(input_text)} characters")
    logger.info(f"  bypass_llm: {bypass_llm}")
    
    if bypass_llm:
        logger.info(f"[Bypass LLM] Section {section_tag} has bypass_llm=True, returning template as-is (non-streaming)")
        combined_output = f"## Context\n\n{system_prompt}\n\n---\n\n{input_text}" if system_prompt else input_text
        return {
            "prompt": combined_output,
            "input": input_text,
            "input_template": input_template,
            "how_to_apply": how_to_apply,
            "expected_output": expected_output,
            "how_to_apply_images": how_to_apply_images,
            "expected_output_images": expected_output_images,
            "source": "bypass_llm"
        }
    
    if not use_llm:
        return {
            "prompt": input_text,
            "input": input_text,
            "input_template": input_template,
            "how_to_apply": how_to_apply,
            "expected_output": expected_output,
            "how_to_apply_images": how_to_apply_images,
            "expected_output_images": expected_output_images,
            "source": "input_only_no_llm"
        }
    
    
    try:
        # Call the LLM to generate the actual prompt
        llm_response = await call_databricks_serving_endpoint(
            prompt=f"Based on the following requirements, generate a detailed, actionable prompt that can be used with an AI assistant or developer:\n\n{input_text}",
            system_prompt=system_prompt,
            max_tokens=4000,  # Full response length
            temperature=0.7
        )
        
        generated_prompt = llm_response.get("response", input_text)
        model_used = llm_response.get("model", "unknown")
        usage = llm_response.get("usage", {})
        
        logger.info(f"     Response length: {len(generated_prompt)} characters")
        logger.info(f"     Token usage: {usage}")
        
        # Check if response looks like a mock
        is_mock = "[Mock Response" in generated_prompt
        if is_mock:
            logger.warning("Response appears to be a MOCK response")
        
        return {
            "prompt": generated_prompt,
            "input": input_text,
            "input_template": input_template,
            "how_to_apply": how_to_apply,
            "expected_output": expected_output,
            "how_to_apply_images": how_to_apply_images,
            "expected_output_images": expected_output_images,
            "source": "mock_llm" if is_mock else "llm_generated",
            "model": model_used,
            "usage": usage
        }
        
    except Exception as e:
        logger.error(f"  ❌ ERROR generating prompt with LLM: {type(e).__name__} (status={getattr(e, 'status_code', None)}, error_code={getattr(e, 'error_code', None)}, message length={len(str(e))})")
        logger.error(f"     Exception type: {type(e).__name__}")
        logger.debug("     LLM prompt generation traceback", exc_info=True)
        logger.info("  Falling back to returning input as prompt")
        # Fallback to returning input as prompt
        return {
            "prompt": input_text,
            "input": input_text,
            "input_template": input_template,
            "how_to_apply": how_to_apply,
            "expected_output": expected_output,
            "how_to_apply_images": how_to_apply_images,
            "expected_output_images": expected_output_images,
            "source": "fallback_due_to_error",
            "error": str(e)
        }


def generate_prompt_content(industry: str, use_case: str, section_tag: str, previous_outputs: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    """
    Synchronous version - returns input content without LLM call.
    Used for backwards compatibility and non-async contexts.
    """
    section_content = get_section_input_content(industry, use_case, section_tag, previous_outputs)
    input_text = section_content["input"]
    input_template = section_content.get("input_template", input_text)
    how_to_apply = section_content.get("how_to_apply", "")
    expected_output = section_content.get("expected_output", "")
    how_to_apply_images = section_content.get("how_to_apply_images", [])
    expected_output_images = section_content.get("expected_output_images", [])
    
    return {
        "prompt": input_text,  # Without LLM, prompt = input
        "input": input_text,
        "input_template": input_template,
        "how_to_apply": how_to_apply,
        "expected_output": expected_output,
        "how_to_apply_images": how_to_apply_images,
        "expected_output_images": expected_output_images
    }


# ============== Databricks Serving Endpoint Functions ==============

async def enhance_prompt_with_llm(
    base_prompt: str,
    industry: str,
    use_case: str,
    custom_instructions: str = None
) -> str:
    """
    Enhance a prompt using an LLM to make it more detailed and context-specific.
    
    Args:
        base_prompt: The original prompt to enhance
        industry: The selected industry
        use_case: The selected use case
        custom_instructions: Optional additional instructions for enhancement
    
    Returns:
        Enhanced prompt string
    """
    system_prompt = """You are an expert Databricks solutions architect and prompt engineer. 
Your task is to enhance and improve prompts for building Databricks applications.
Make the prompts more specific, actionable, and tailored to the given industry and use case.
Include best practices, specific technical recommendations, and implementation details.
Keep the enhanced prompt focused and practical."""

    enhancement_prompt = f"""Please enhance the following prompt for a {industry} {use_case} application:

Original Prompt:
{base_prompt}

{f'Additional Instructions: {custom_instructions}' if custom_instructions else ''}

Please provide an enhanced, more detailed version of this prompt that includes:
1. Specific technical recommendations
2. Best practices for the {industry} industry
3. Detailed implementation steps
4. Security and governance considerations
5. Performance optimization tips

Enhanced Prompt:"""

    result = await call_databricks_serving_endpoint(
        prompt=enhancement_prompt,
        system_prompt=system_prompt,
        max_tokens=3000,
        temperature=0.7
    )
    
    return result["response"]


# ============== API Endpoints ==============

@router.get("/industries", response_model=List[Dict], summary="Get list of industries")
async def api_get_industries(response: Response):
    """Returns the list of available industries for the prompt generator.
    Fetches fresh data from database (with cache TTL) to reflect is_active changes.
    """
    # Prevent browser caching
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    
    # Force cache refresh to get latest is_active status
    clear_lakebase_cache()
    return get_industries()

@router.get("/use-cases/{industry_id}", response_model=List[Dict], summary="Get use cases for an industry")
async def api_get_use_cases(industry_id: str, response: Response):
    """Returns the list of use cases for a specific industry.
    Fetches fresh data from database (with cache TTL) to reflect is_active changes.
    """
    # Prevent browser caching
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    
    # Force cache refresh to get latest is_active status
    clear_lakebase_cache()
    use_cases = get_use_cases_map()
    if industry_id not in use_cases:
        return [{"value": "", "label": "Select a use case..."}]
    return use_cases[industry_id]

@router.get("/prompt-template/{industry_id}/{use_case_id}", summary="Get prompt template")
async def get_prompt_template(industry_id: str, use_case_id: str):
    """Returns the main prompt template for a specific industry and use case."""
    templates = get_prompt_templates_map() or PROMPT_TEMPLATES
    if industry_id not in templates:
        raise HTTPException(status_code=404, detail=f"Industry '{industry_id}' not found")
    
    industry_templates = templates[industry_id]
    if use_case_id not in industry_templates:
        raise HTTPException(status_code=404, detail=f"Use case '{use_case_id}' not found for industry '{industry_id}'")
    
    return {
        "industry": industry_id,
        "use_case": use_case_id,
        "prompt": industry_templates[use_case_id]
    }

@router.get("/section-metadata/{section_tag}", summary="Get section metadata (how_to_apply, expected_output)")
async def get_section_metadata_endpoint(
    section_tag: str,
    industry: str = "",
    use_case: str = "",
    session_id: Optional[str] = None,
):
    """
    Lightweight endpoint that returns only how_to_apply, expected_output, and images
    for a given section_tag.  Reads from the Lakebase cache (30-s TTL) without
    clearing it, so it is much faster than /generate-prompt.
    """
    section_content = get_section_input_content(
        industry, use_case, section_tag, None, session_id
    )
    return {
        "how_to_apply": section_content.get("how_to_apply", ""),
        "expected_output": section_content.get("expected_output", ""),
        "how_to_apply_images": section_content.get("how_to_apply_images", []),
        "expected_output_images": section_content.get("expected_output_images", []),
        "coding_assistant_variant": section_content.get(
            "coding_assistant_variant", DEFAULT_CODING_ASSISTANT_KEY
        ),
    }


@router.post("/generate-prompt", response_model=GeneratedContent, summary="Generate prompt for a workflow section")
async def generate_prompt(request: PromptRequest):
    """
    Generates the prompt and input content for a specific workflow section
    based on the selected industry and use case.
    
    The 'input' field contains the context/requirements that describe what needs to be built.
    The 'prompt' field contains the LLM-generated actionable prompt based on that input.
    
    Set use_llm=False to skip LLM generation and return the input as the prompt.
    
    For sections that depend on previous steps (e.g., UI Design depends on PRD),
    pass the previous_outputs dict with keys like 'prd_document'.
    """
    content = await generate_prompt_content_with_llm(
        industry=request.industry,
        use_case=request.use_case,
        section_tag=request.section_tag,
        use_llm=request.use_llm,
        previous_outputs=request.previous_outputs,
        session_id=request.session_id
    )
    return GeneratedContent(**content)


# ============== LLM Streaming with Exponential Backoff ==============

_MAX_RETRIES = 3
_BASE_DELAY = 2.0  # seconds — delays: 2s, 4s
_RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


def _is_retryable_exception(exc: Exception) -> bool:
    """Return True for transient network / timeout errors worth retrying."""
    import httpx
    return isinstance(exc, (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError, ConnectionError, OSError))


def _friendly_reason(status_code: Optional[int] = None, exc: Optional[Exception] = None) -> str:
    if status_code == 429:
        return "rate limited"
    if status_code in (502, 503, 504):
        return "endpoint temporarily unavailable"
    if status_code == 500:
        return "server error"
    if exc is not None:
        name = type(exc).__name__
        if "Timeout" in name:
            return "request timed out"
        if "Connect" in name:
            return "connection failed"
        return "network error"
    return "transient error"


def _sse_event(obj: Dict[str, Any]) -> str:
    """Format a dict as an SSE data line."""
    return f"data: {json.dumps(obj)}\n\n"


# Shared output token budget for all LLM streaming generation paths.
# Kept as a single constant so the ceiling can be tuned in one place.
LLM_MAX_OUTPUT_TOKENS = 8000

# Per-section output budgets that differ from LLM_MAX_OUTPUT_TOKENS, keyed by
# section_tag. Empty on purpose: the seed rows' output length contracts keep
# every section within the default; add an entry only with evidence a tag needs more.
SECTION_MAX_OUTPUT_TOKENS: Dict[str, int] = {}


def _max_tokens_for_section(section_tag: Optional[str]) -> int:
    """Output token budget for a workflow section (the default unless overridden)."""
    return SECTION_MAX_OUTPUT_TOKENS.get(section_tag or "", LLM_MAX_OUTPUT_TOKENS)


def _length_warning_event() -> str:
    return _sse_event({
        "type": "warning",
        "code": "max_tokens",
        "message": (
            "Generation stopped at the token limit. The output may be incomplete — "
            "try regenerating or shortening the input."
        ),
    })


async def _stream_with_retry(
    messages: list,
    max_tokens: int = LLM_MAX_OUTPUT_TOKENS,
    temperature: float = 0.5,
    timeout: float = 120.0,
    flush_chars: int = 100,
    flush_interval: float = 0.05,
    section_tag: Optional[str] = None,
    industry: Optional[str] = None,
    use_case: Optional[str] = None,
    feature: Optional[str] = None,
    action: Optional[str] = None,
    detail: Optional[str] = None,
) -> AsyncGenerator[str, None]:
    """
    Stream LLM response as SSE events with automatic retry on transient errors.

    Yields SSE-formatted strings:
    - {"type": "start", "model": "..."}
    - {"type": "retry", "attempt": N, "max_attempts": 3, "delay": X, "reason": "..."}
    - {"type": "content", "content": "..."}
    - {"type": "warning", "code": "max_tokens", "message": "..."}
    - {"type": "done"}
    - {"type": "error", "error": "..."}

    Retries only cover the connection + HTTP status phase. Once content chunks
    start flowing, any failure is final (retrying would produce duplicates).
    """
    import httpx
    from src.backend.identity import build_user_agent

    client = get_workspace_client()
    endpoint = get_best_available_endpoint()

    if not client or not endpoint:
        yield _sse_event({"type": "error", "error": "LLM not available"})
        return

    # Minimal Chat Completions body accepted by every Databricks-served chat model;
    # do NOT send extra_params (strict FM chat schemas reject it with a 400).
    request_body: Dict[str, Any] = {
        "messages": messages,
        "max_tokens": max_tokens,
        "stream": True,
    }
    if _supports_temperature(endpoint):
        request_body["temperature"] = temperature

    workspace_host = client.config.host.rstrip("/")
    url = f"{workspace_host}/serving-endpoints/{endpoint}/invocations"

    ua = build_user_agent(
        section_tag=section_tag,
        industry=industry,
        use_case=use_case,
        feature=feature,
        action=action,
        detail=detail,
    )

    yield _sse_event({"type": "start", "model": endpoint})

    last_error_msg = ""

    async with httpx.AsyncClient(timeout=timeout) as http_client:
        for attempt in range(1, _MAX_RETRIES + 1):
            headers: Dict[str, str] = {"Content-Type": "application/json", "User-Agent": ua}
            try:
                auth_header = client.config.authenticate()
                if auth_header:
                    headers.update(auth_header)
            except Exception as auth_err:
                logger.warning(f"Could not get auth headers for {endpoint} (attempt {attempt}): {type(auth_err).__name__} (error_code={getattr(auth_err, 'error_code', None)}, message length={len(str(auth_err))})")

            try:
                async with http_client.stream("POST", url, json=request_body, headers=headers) as response:
                    if response.status_code != 200:
                        error_body = await response.aread()
                        err_msg = error_body.decode()[:500] if error_body else "Unknown error"
                        last_error_msg = f"HTTP {response.status_code}: {err_msg}"
                        logger.error(f"[LLM Stream] {endpoint} returned {response.status_code} on attempt {attempt} (error body length {len(error_body or b'')})")

                        if response.status_code in _RETRYABLE_STATUS_CODES and attempt < _MAX_RETRIES:
                            delay = _BASE_DELAY * (2 ** (attempt - 1))
                            reason = _friendly_reason(status_code=response.status_code)
                            logger.warning(f"Retryable HTTP {response.status_code} on attempt {attempt}, retrying in {delay}s")
                            yield _sse_event({
                                "type": "retry",
                                "attempt": attempt,
                                "max_attempts": _MAX_RETRIES,
                                "delay": delay,
                                "reason": reason,
                            })
                            await asyncio.sleep(delay)
                            continue

                        yield _sse_event({"type": "error", "error": last_error_msg})
                        return

                    content_buffer = ""
                    last_flush = time.monotonic()
                    finish_reason: Optional[str] = None

                    async for line in response.aiter_lines():
                        if not line.startswith("data: "):
                            continue
                        data = line[6:]
                        if data == "[DONE]":
                            if content_buffer:
                                yield _sse_event({"type": "content", "content": content_buffer})
                            if finish_reason == "length":
                                yield _length_warning_event()
                            yield _sse_event({"type": "done"})
                            return
                        try:
                            chunk = json.loads(data)
                            if "choices" in chunk and chunk["choices"]:
                                choice = chunk["choices"][0]
                                if choice.get("finish_reason"):
                                    finish_reason = choice.get("finish_reason")
                                delta = choice.get("delta", {})
                                content = _extract_text(delta.get("content", ""))
                                if content:
                                    content_buffer += content
                                    now = time.monotonic()
                                    if len(content_buffer) >= flush_chars or (now - last_flush) >= flush_interval:
                                        yield _sse_event({"type": "content", "content": content_buffer})
                                        content_buffer = ""
                                        last_flush = now
                        except json.JSONDecodeError:
                            pass

                    if content_buffer:
                        yield _sse_event({"type": "content", "content": content_buffer})
                    if finish_reason == "length":
                        yield _length_warning_event()
                    yield _sse_event({"type": "done"})
                    return

            except Exception as e:
                last_error_msg = str(e)

                if _is_retryable_exception(e) and attempt < _MAX_RETRIES:
                    delay = _BASE_DELAY * (2 ** (attempt - 1))
                    reason = _friendly_reason(exc=e)
                    logger.warning(f"Retryable error from {endpoint} on attempt {attempt}: {type(e).__name__} (status={getattr(e, 'status_code', None)}, message length={len(str(e))}), retrying in {delay}s")
                    yield _sse_event({
                        "type": "retry",
                        "attempt": attempt,
                        "max_attempts": _MAX_RETRIES,
                        "delay": delay,
                        "reason": reason,
                    })
                    await asyncio.sleep(delay)
                    continue

                logger.error(f"Non-retryable streaming error from {endpoint} on attempt {attempt}: {type(e).__name__} (status={getattr(e, 'status_code', None)}, error_code={getattr(e, 'error_code', None)}, message length={len(str(e))})")
                yield _sse_event({"type": "error", "error": last_error_msg})
                return

    logger.error(f"All {_MAX_RETRIES} attempts failed for {endpoint} (last error length {len(last_error_msg)})")
    yield _sse_event({
        "type": "error",
        "error": f"Generation failed after {_MAX_RETRIES} attempts. Last error: {last_error_msg}",
    })


async def stream_llm_response(
    industry: str,
    use_case: str, 
    section_tag: str,
    previous_outputs: Optional[Dict[str, str]] = None,
    session_id: Optional[str] = None,
    coding_assistant_override: Optional[str] = None,
) -> AsyncGenerator[str, None]:
    """
    Stream LLM response using Server-Sent Events format.
    This provides much better perceived performance as users see content immediately.
    
    If bypass_llm is True for this section, returns the input_template as-is without LLM processing.
    
    Args:
        session_id: If provided, uses session-specific parameter overrides
        coding_assistant_override: If provided, bypass the session lookup and use this
            assistant key for fork resolution (Test Scenario tab path).
    """
    # Get the input content for this section (uses session parameters if session_id provided)
    section_content = get_section_input_content(
        industry, use_case, section_tag, previous_outputs, session_id, coding_assistant_override
    )
    input_text = section_content["input"]
    system_prompt = section_content.get("system_prompt", "You are a helpful assistant.")
    bypass_llm = section_content.get("bypass_llm", False)
    
    # If bypass_llm is True, return system prompt + input text combined (no LLM call)
    if bypass_llm:
        logger.info(f"[Bypass LLM] Section {section_tag} has bypass_llm=True, returning combined output")
        yield f"data: {json.dumps({'type': 'start', 'model': 'bypass_llm'})}\n\n"
        # Combine system prompt (context) and input text (task) with separator
        # System prompt provides context, input text provides the actual instructions
        combined_output = f"""## Context

{system_prompt}

---

{input_text}"""
        yield f"data: {json.dumps({'type': 'content', 'content': combined_output})}\n\n"
        yield f"data: {json.dumps({'type': 'done'})}\n\n"
        return
    
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"Generate a detailed prompt based on: {input_text}"}
    ]

    _brand_url = (section_content.get("_brand_url") or "").strip()
    _needs_brand_appendix = bool(_brand_url) and section_tag == 'prd_generation'

    if _needs_brand_appendix:
        from urllib.parse import urlparse as _urlparse
        _cd = ''
        try:
            _pp = _urlparse(_brand_url)
            _seg = _pp.netloc.split('.')[0] if _pp.netloc else _pp.path.strip('/').split('/')[-1]
            if _seg and any(c.isalpha() for c in _seg) and len(_seg) > 2:
                _cd = _seg.replace('-', ' ').replace('_', ' ').title()
        except Exception:
            pass
        _brand_label = f"**{_cd}**" if _cd else f"the company at {_brand_url}"
        _brand_appendix = f"\n\n---\n\n## Company Branding Reference\n\nThe PRD above should be contextualized for {_brand_label}. Reference {_brand_url} for official brand colors, logo, and visual identity. Ensure personas, workflows, and terminology align with this company's business domain."
        _done_sse = _sse_event({"type": "done"})
        _prd_max_tokens = _max_tokens_for_section(section_tag)

        async for event in _stream_with_retry(
            messages, max_tokens=_prd_max_tokens, temperature=0.5,
            section_tag=section_tag, industry=industry, use_case=use_case,
        ):
            if event == _done_sse:
                yield _sse_event({"type": "content", "content": _brand_appendix})
            yield event
    else:
        async for event in _stream_with_retry(
            messages, max_tokens=_max_tokens_for_section(section_tag), temperature=0.5,
            section_tag=section_tag, industry=industry, use_case=use_case,
        ):
            yield event


async def collect_step_prompt_via_stream(
    industry: str,
    use_case: str,
    section_tag: str,
    previous_outputs: Optional[Dict[str, str]] = None,
    session_id: Optional[str] = None,
    coding_assistant: str = "genie-code",
) -> Optional[Dict[str, Any]]:
    """Drain the WEB streaming generator and collect a complete, UNTRUNCATED prompt.

    The MCP step-prompt read path must serve the SAME copy-paste prompt the web UI
    renders. Rather than rebuild messages (which would duplicate the system prompt,
    request text, brand appendix and bypass handling and silently drift), this drains
    ``stream_llm_response`` itself — the one web generator — with the MCP coding-assistant
    fork (``genie-code``). It never touches ``clear_lakebase_cache`` (a web-path concern)
    and leaves the generator byte-identical.

    SUCCESS (and the ONLY case that returns a prompt) is a clean terminal stream:
    a ``done`` event AND non-empty content AND NO ``max_tokens`` (truncation) warning
    AND NO ``error`` event AND a model that is not ``bypass_llm``. On success it returns
    the ``llm_generated`` dict shape (``{"source": "llm_generated", "prompt": ...}``) so
    the caller's existing ``_extract_llm_generated`` gate is unchanged.

    ANYTHING ELSE is a FAILURE and returns ``None`` (caller degrades to the assembled
    template). A truncated prompt is a failure — it must never be served or cached. The
    distinct failure cause is named in a WARNING here (the only site that observes the
    stream events); the MCP caller records the negative-cache entry and the template
    degrade.
    """
    chunks: List[str] = []
    saw_done = False
    saw_error = False
    saw_truncation = False
    model: Optional[str] = None

    try:
        async for raw in stream_llm_response(
            industry,
            use_case,
            section_tag,
            previous_outputs=previous_outputs,
            session_id=session_id,
            coding_assistant_override=coding_assistant,
        ):
            # Each item is an SSE "data: {json}\n\n" line emitted by the generator.
            payload = raw[len("data: "):] if raw.startswith("data: ") else raw
            payload = payload.strip()
            if not payload:
                continue
            try:
                event = json.loads(payload)
            except json.JSONDecodeError:
                continue
            etype = event.get("type")
            if etype == "start":
                model = event.get("model")
            elif etype == "content":
                chunks.append(event.get("content", ""))
            elif etype == "warning" and event.get("code") == "max_tokens":
                saw_truncation = True
            elif etype == "error":
                saw_error = True
            elif etype == "done":
                saw_done = True
    except Exception:
        logger.warning(
            "[MCP collector] stream drain raised for section %s (cause=exception); degrading to template",
            section_tag,
        )
        logger.debug("[MCP collector] stream drain traceback for section %s", section_tag, exc_info=True)
        return None

    content = "".join(chunks)
    if saw_done and content and not saw_truncation and not saw_error and model != "bypass_llm":
        return {"source": "llm_generated", "prompt": content}

    # Name the distinct failure cause (no PII) so operators can tell a truncation
    # (content/prompt-body issue) from an endpoint error or a bypass section.
    if saw_error:
        cause = "error"
    elif saw_truncation:
        cause = "truncation"
    elif model == "bypass_llm":
        cause = "bypass"
    elif not content:
        cause = "empty"
    elif not saw_done:
        cause = "no-done"
    else:
        cause = "unknown"
    logger.warning(
        "[MCP collector] step-prompt generation failed for section %s (cause=%s); degrading to template",
        section_tag,
        cause,
    )
    return None


@router.post("/generate-prompt-stream", summary="Stream prompt generation (SSE)")
async def generate_prompt_stream(request: PromptRequest):
    """
    Streaming version of generate-prompt using Server-Sent Events.
    Provides much better perceived performance as content appears immediately.
    
    For sections that depend on previous steps (e.g., UI Design depends on PRD),
    pass the previous_outputs dict with keys like 'prd_document'.
    
    Returns SSE stream with events:
    - {type: 'start', model: '...'} - Initial metadata
    - {type: 'content', content: '...'} - Content chunks
    - {type: 'done'} - Stream complete
    - {type: 'error', error: '...'} - Error occurred
    """
    # Clear cache to ensure fresh data from database
    clear_lakebase_cache()
    
    return StreamingResponse(
        stream_llm_response(
            request.industry, 
            request.use_case, 
            request.section_tag, 
            request.previous_outputs,
            request.session_id,  # Use session-specific parameters if provided
            request.coding_assistant,  # Explicit override (Test Scenario tab); None elsewhere
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",  # Disable nginx buffering
            "Transfer-Encoding": "chunked",
        }
    )


async def stream_metadata_csv_response(
    csv_content: str,
    session_id: Optional[str] = None,
    industry: str = "sample",
    use_case: str = "booking_app",
    section_tag: str = "bronze_table_metadata_upload"
) -> AsyncGenerator[str, None]:
    """
    Stream LLM response for processing an uploaded metadata CSV.
    Uses the given section_tag config from DB for system prompt and bypass_llm flag.
    If bypass_llm is True, returns the substituted template directly without LLM.
    """
    import csv
    import io

    REQUIRED_COLUMNS = {'table_name', 'column_name', 'data_type', 'ordinal_position', 'is_nullable', 'comment'}

    # Server-side CSV validation
    try:
        reader = csv.reader(io.StringIO(csv_content))
        header = [col.strip().lower() for col in next(reader)]
        missing = REQUIRED_COLUMNS - set(header)
        if missing:
            missing_str = ', '.join(sorted(missing))
            error_msg = f'Missing required columns: {missing_str}'
            yield f"data: {json.dumps({'type': 'error', 'error': error_msg})}\n\n"
            return
        rows = list(reader)
        if len(rows) == 0:
            yield f"data: {json.dumps({'type': 'error', 'error': 'CSV has no data rows (only header)'})}\n\n"
            return
        table_names = sorted(set(row[header.index('table_name')] for row in rows if row[header.index('table_name')].strip()))
        table_count = len(table_names)
        row_count = len(rows)
    except Exception as e:
        csv_error = f'Invalid CSV: {str(e)}'
        yield f"data: {json.dumps({'type': 'error', 'error': csv_error})}\n\n"
        return

    # Get the section content from DB
    section_content = get_section_input_content(industry, use_case, section_tag, None, session_id)
    input_template = section_content["input"]
    system_prompt_text = section_content.get("system_prompt", "You are a senior data engineer.")
    bypass_llm = section_content.get("bypass_llm", False)

    # Substitute {csv_content} placeholder in the input template
    input_text = input_template.replace('{csv_content}', csv_content)

    # If bypass_llm is True, return combined output directly (no LLM call)
    if bypass_llm:
        logger.info(f"[Bypass LLM] Section {section_tag} has bypass_llm=True, returning combined output")
        yield f"data: {json.dumps({'type': 'start', 'model': 'bypass_llm'})}\n\n"
        combined_output = f"""## Context

{system_prompt_text}

---

{input_text}"""
        yield f"data: {json.dumps({'type': 'content', 'content': combined_output})}\n\n"
        yield f"data: {json.dumps({'type': 'done'})}\n\n"
        return

    messages = [
        {"role": "system", "content": system_prompt_text},
        {"role": "user", "content": f"Process this uploaded schema CSV ({table_count} tables, {row_count} column definitions) and generate the coding assistant prompt:\n\n{input_text}"}
    ]

    async for event in _stream_with_retry(messages, max_tokens=LLM_MAX_OUTPUT_TOKENS, temperature=0.3, timeout=180.0):
        yield event


@router.post("/process-metadata-csv", summary="Process uploaded metadata CSV (SSE)")
async def process_metadata_csv(request: MetadataCsvRequest):
    """
    Process an uploaded schema metadata CSV through the LLM to generate a
    coding-assistant-ready prompt. Streams the response via Server-Sent Events.
    """
    return StreamingResponse(
        stream_metadata_csv_response(
            request.csv_content,
            request.session_id,
            request.industry,
            request.use_case,
            request.section_tag
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
            "Transfer-Encoding": "chunked",
        }
    )


async def stream_test_prompt_response(
    industry: str,
    use_case: str,
    section_tag: str,
    system_prompt: str,
    input_template: str,
    bypass_llm: bool = False
) -> AsyncGenerator[str, None]:
    """
    Stream test prompt response for Configuration page testing.
    Uses custom system_prompt and input_template values (instead of database values).
    """
    # Format industry and use case names
    industry_name = format_industry_name(industry)
    use_case_title = format_use_case_name(use_case)
    
    # Get the use case description for variable substitution
    prompt_templates = get_prompt_templates_map()
    use_case_description = ""
    if industry.lower() in prompt_templates:
        industry_templates = prompt_templates[industry.lower()]
        if use_case.lower() in industry_templates:
            use_case_description = industry_templates[use_case.lower()]
    
    if not use_case_description:
        use_case_description = f"Build a {use_case_title} solution for the {industry_name} industry."
    
    # Substitute variables in the input template
    params = {
        '{industry_name}': industry_name,
        '{use_case_title}': use_case_title,
        '{use_case_description}': use_case_description,
        '{section_tag}': section_tag,
        '{prd_document}': "[Test mode - PRD placeholder]",
        '{table_metadata}': "[Test mode - Table metadata placeholder]",
        '{silver_layer_output}': "[Test mode - Silver layer output placeholder]",
        '{gold_layer_output}': "[Test mode - Gold layer output placeholder]",
    }
    
    # Add workshop parameters (workspace_url, lakebase_instance_name, lakebase_host_name, etc.)
    workshop_params = get_workshop_parameters_sync()
    for key, value in workshop_params.items():
        params['{' + key + '}'] = value
    
    processed_input = input_template
    processed_system = system_prompt
    for key, value in params.items():
        processed_input = processed_input.replace(key, str(value))
        processed_system = processed_system.replace(key, str(value))
    
    # If bypass_llm is True, return system prompt + processed input combined
    if bypass_llm:
        logger.info(f"[Test] Bypass LLM mode - returning combined output")
        yield f"data: {json.dumps({'type': 'start', 'model': 'bypass_llm'})}\n\n"
        # Combine system prompt (context) and input text (task) with separator
        combined_output = f"""## Context

{processed_system}

---

{processed_input}"""
        yield f"data: {json.dumps({'type': 'content', 'content': combined_output})}\n\n"
        yield f"data: {json.dumps({'type': 'done'})}\n\n"
        return
    
    logger.info(f"[Test] Generating with LLM for section {section_tag}")

    # Check for LLM availability before delegating (preserve test-mode fallback)
    client = get_workspace_client()
    endpoint = get_best_available_endpoint()
    if not client or not endpoint:
        no_llm_prefix = "**Test Mode (No LLM configured)**\n\n---\n\n"
        test_content = no_llm_prefix + processed_input
        yield _sse_event({"type": "start", "model": "test_mode_no_llm"})
        yield _sse_event({"type": "content", "content": test_content})
        yield _sse_event({"type": "done"})
        return

    messages = [
        {"role": "system", "content": processed_system},
        {"role": "user", "content": f"Generate a detailed prompt based on: {processed_input}"}
    ]

    async for event in _stream_with_retry(messages, max_tokens=LLM_MAX_OUTPUT_TOKENS, temperature=0.5):
        yield event


@router.post("/test-prompt-stream", summary="Test prompt generation with custom values (SSE)")
async def test_prompt_stream(request: TestPromptRequest):
    """
    Test prompt generation with custom system_prompt and input_template values.
    Used by the Configuration page to preview how prompts will be generated.
    
    This endpoint allows testing changes before saving them to the database.
    
    Returns SSE stream with events:
    - {type: 'start', model: '...'} - Initial metadata
    - {type: 'content', content: '...'} - Content chunks
    - {type: 'done'} - Stream complete
    - {type: 'error', error: '...'} - Error occurred
    """
    # Diagnostic log: confirm which variant/content the Config page actually sent.
    # This is purely informational — the endpoint uses the request body verbatim.
    _it_preview = (request.input_template or "")[:120].replace("\n", "\\n")
    _sp_preview = (request.system_prompt or "")[:120].replace("\n", "\\n")
    logger.info(
        f"[Test-Prompt] section_tag={request.section_tag} "
        f"coding_assistant={request.coding_assistant or '__default__'} "
        f"bypass_llm={request.bypass_llm} "
        f"input_len={len(request.input_template or '')} "
        f"system_len={len(request.system_prompt or '')} "
        f"input_preview={_it_preview!r} "
        f"system_preview={_sp_preview!r}"
    )
    return StreamingResponse(
        stream_test_prompt_response(
            request.industry,
            request.use_case,
            request.section_tag,
            request.system_prompt,
            request.input_template,
            request.bypass_llm
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
            "Transfer-Encoding": "chunked",
        }
    )


@router.get("/workflow-steps", response_model=List[Dict], summary="Get workflow steps configuration")
async def get_workflow_steps():
    """Returns the configuration for all workflow steps."""
    return WORKFLOW_STEPS

@router.get("/prerequisites", response_model=List[Dict], summary="Get prerequisites list")
async def get_prerequisites():
    """Returns the list of prerequisites for the workflow."""
    return PREREQUISITES

@router.get("/all-data", summary="Get all configuration data")
async def get_all_data(response: Response):
    """
    Returns all configuration data in a single request.
    Useful for initial page load to minimize API calls.
    
    NOTE: Always fetches fresh data from database to reflect is_active changes.
    """
    # Prevent browser caching
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    
    # Clear cache and fetch fresh data (not stale global variables!)
    clear_lakebase_cache()
    
    return {
        "industries": get_industries(),
        "use_cases": get_use_cases_map(),
        "skills": get_skills_map(),
        "prompt_templates": get_prompt_templates_map(),
        "workflow_steps": get_workflow_steps_list() or WORKFLOW_STEPS,
        "prerequisites": PREREQUISITES,
        "disabled_steps": get_disabled_step_tags()
    }


# ============== LLM / Databricks Serving Endpoints ==============

@router.post("/llm/chat", response_model=LLMResponse, summary="Call Databricks serving endpoint")
async def call_llm(request: LLMRequest):
    """
    Call a Databricks Model Serving endpoint (GPT-4, GPT-5.2, or custom models).
    
    This endpoint allows you to send prompts to Databricks-hosted LLMs
    and receive AI-generated responses.
    
    Supported endpoints (configure via DATABRICKS_SERVING_ENDPOINT env var):
    - gpt-4o-mini (default)
    - gpt-4o
    - gpt-5.2
    - Custom foundation model endpoints
    """
    result = await call_databricks_serving_endpoint(
        prompt=request.prompt,
        endpoint_name=request.endpoint_name,
        max_tokens=request.max_tokens,
        temperature=request.temperature
    )
    return LLMResponse(**result)


@router.post("/llm/enhance-prompt", summary="Enhance a prompt using LLM")
async def enhance_prompt_endpoint(request: EnhancedPromptRequest):
    """
    Generate a prompt and optionally enhance it using an LLM.
    
    If enhance_with_llm is True, the base prompt will be sent to the
    Databricks serving endpoint to be enhanced with more specific details,
    best practices, and implementation guidance.
    """
    # First generate the base prompt
    base_content = generate_prompt_content(
        request.industry,
        request.use_case,
        request.section_tag
    )
    
    if not request.enhance_with_llm:
        return {
            "original_prompt": base_content["prompt"],
            "enhanced_prompt": None,
            "input": base_content["input"],
            "enhanced": False
        }
    
    # Enhance the prompt using LLM
    enhanced = await enhance_prompt_with_llm(
        base_prompt=base_content["prompt"],
        industry=request.industry,
        use_case=request.use_case,
        custom_instructions=request.custom_instructions
    )
    
    return {
        "original_prompt": base_content["prompt"],
        "enhanced_prompt": enhanced,
        "input": base_content["input"],
        "enhanced": True
    }


@router.get("/llm/endpoints", summary="List available serving endpoints")
async def list_serving_endpoints():
    """
    Returns information about available Databricks serving endpoints.
    
    When running as a Databricks App, authentication is automatic via OAuth.
    No token configuration is needed.
    
    This endpoint dynamically discovers available serving endpoints in your workspace.
    """
    # Check SDK and client availability
    client = get_workspace_client()
    
    # Determine connection status
    connection_status = "unknown"
    auth_method = "unknown"
    current_user_name = None
    
    if client:
        try:
            # Test the connection by getting current user
            current_user = client.current_user.me()
            current_user_name = current_user.user_name
            connection_status = f"connected_as_{current_user_name}"
            auth_method = "oauth_automatic"
        except Exception as e:
            connection_status = f"sdk_available_but_error: {str(e)[:50]}"
            auth_method = "error"
    elif DATABRICKS_SDK_AVAILABLE:
        connection_status = "sdk_available_client_not_initialized"
        auth_method = "not_configured"
    else:
        connection_status = "sdk_not_installed"
        auth_method = "none"
    
    # Get actual available endpoints from the workspace
    available_endpoint_names = get_available_serving_endpoints()
    
    # Get the best available endpoint
    best_endpoint = get_best_available_endpoint()
    
    # Build response with actual endpoints
    actual_endpoints = [
        {"name": name, "available": True}
        for name in available_endpoint_names
    ]
    
    return {
        "configured_endpoint": SERVING_ENDPOINT_NAME or "(auto-discover)",
        "selected_endpoint": best_endpoint,
        "authentication": {
            "method": auth_method,
            "description": "OAuth automatic authentication when running as Databricks App - no token needed!",
            "sdk_available": DATABRICKS_SDK_AVAILABLE,
            "current_user": current_user_name
        },
        "workspace_endpoints": actual_endpoints,
        "workspace_endpoint_count": len(actual_endpoints),
        "fallback_endpoints": FALLBACK_ENDPOINTS,
        "connection_status": connection_status,
        "instructions": {
            "to_use_specific_endpoint": "Set DATABRICKS_SERVING_ENDPOINT environment variable in app.yaml",
            "example": "DATABRICKS_SERVING_ENDPOINT=your-endpoint-name"
        }
    }


# =============================================================================
# CONFIGURATION MANAGEMENT API ENDPOINTS (Admin UI)
# =============================================================================


def _get_current_user() -> str:
    """Get current user for audit fields."""
    try:
        client = get_workspace_client()
        if client:
            return client.current_user.me().user_name
    except:
        pass
    return "system"


def _invalidate_cache():
    """Invalidate the Lakebase cache to force refresh on next read."""
    clear_lakebase_cache()  # Use the complete cache clear function


# ---------- Prompt Config Endpoints ----------

@router.get("/config/prompts/latest")
async def get_latest_prompt_configs(response: Response) -> List[PromptConfigResponse]:
    """
    Get the latest version of all prompt configurations.
    Returns one row per (industry, use_case) with the highest version.
    NOTE: Returns ALL configs (active and inactive) for configuration management.
    """
    logger.info("[Config API] Fetching latest prompt configs")
    
    # Prevent browser caching and clear backend cache for fresh data
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    clear_lakebase_cache()
    
    schema = get_schema()
    sql = f"""
        SELECT DISTINCT ON (industry, use_case)
            config_id, industry, industry_label, use_case, use_case_label, 
            prompt_template, version, is_active, is_certified,
            TO_CHAR(inserted_at, 'YYYY-MM-DD HH24:MI:SS') as inserted_at, 
            TO_CHAR(updated_at, 'YYYY-MM-DD HH24:MI:SS') as updated_at, 
            created_by
        FROM {schema}.usecase_descriptions
        ORDER BY industry, use_case, version DESC
    """
    
    results = execute_query(sql)
    
    if not results:
        # Fallback to YAML
        yaml_config = get_yaml_config()
        yaml_templates = yaml_config.get('prompt_templates', {})
        yaml_industries = yaml_config.get('industries', [])
        yaml_use_cases = yaml_config.get('use_cases', {})
        
        configs = []
        for industry_opt in yaml_industries:
            if not industry_opt.get('value'):
                continue
            industry = industry_opt['value']
            industry_label = industry_opt['label']
            
            for uc in yaml_use_cases.get(industry, []):
                if not uc.get('value'):
                    continue
                use_case = uc['value']
                use_case_label = uc['label']
                template = yaml_templates.get(industry, {}).get(use_case, '')
                
                configs.append(PromptConfigResponse(
                    industry=industry,
                    industry_label=industry_label,
                    use_case=use_case,
                    use_case_label=use_case_label,
                    prompt_template=template,
                    version=1,
                    is_active=True,
                    path_type="skill" if use_case in SKILL_USE_CASES else "use_case"
                ))
        return configs
    
    # Derive path_type for rows that may not have the column yet (pre-migration)
    for row in results:
        row["path_type"] = _derive_path_type(row)
    return [PromptConfigResponse(**row) for row in results]


@router.get("/config/prompts/versions")
async def get_prompt_config_versions(industry: str, use_case: str) -> List[ConfigVersionInfo]:
    """
    Get versions of a specific prompt configuration.
    Returns only the 5 most recent versions (sorted by version descending).
    """
    logger.info(f"[Config API] Fetching versions for {industry}/{use_case}")
    
    schema = get_schema()
    sql = f"""
        SELECT version, 
               TO_CHAR(inserted_at, 'YYYY-MM-DD HH24:MI:SS') as inserted_at, 
               TO_CHAR(updated_at, 'YYYY-MM-DD HH24:MI:SS') as updated_at, 
               created_by, is_active
        FROM {schema}.usecase_descriptions
        WHERE industry = %s AND use_case = %s
        ORDER BY version DESC
        LIMIT 5
    """
    
    results = execute_query(sql, (industry, use_case))
    
    if not results:
        return [ConfigVersionInfo(version=1, is_active=True)]
    
    return [ConfigVersionInfo(**row) for row in results]


@router.get("/config/prompts/version/{industry}/{use_case}/{version}")
async def get_prompt_config_by_version(industry: str, use_case: str, version: int) -> PromptConfigResponse:
    """
    Get a specific version of a prompt configuration.
    """
    logger.info(f"[Config API] Fetching {industry}/{use_case} version {version}")
    
    schema = get_schema()
    sql = f"""
        SELECT config_id, industry, industry_label, use_case, use_case_label, 
               prompt_template, version, is_active, 
               TO_CHAR(inserted_at, 'YYYY-MM-DD HH24:MI:SS') as inserted_at, 
               TO_CHAR(updated_at, 'YYYY-MM-DD HH24:MI:SS') as updated_at, 
               created_by
        FROM {schema}.usecase_descriptions
        WHERE industry = %s AND use_case = %s AND version = %s
    """
    
    results = execute_query(sql, (industry, use_case, version))
    
    if not results:
        raise HTTPException(status_code=404, detail=f"Version {version} not found for {industry}/{use_case}")
    
    return PromptConfigResponse(**results[0])


@router.post("/config/cache/refresh")
async def refresh_config_cache() -> Dict[str, Any]:
    """
    Force refresh the Lakebase configuration cache.
    Use this after making direct database updates to see changes immediately.
    """
    logger.info("[Config API] Manual cache refresh requested")
    clear_lakebase_cache()
    # Force immediate refresh
    _refresh_lakebase_cache()
    return {
        "status": "success",
        "message": "Cache refreshed successfully",
        "cache_entries": {
            "usecase_descriptions": len(_lakebase_cache.get("usecase_descriptions") or []),
            "section_input_prompts": len(_lakebase_cache.get("section_input_prompts") or [])
        }
    }


@router.post("/config/prompts")
async def create_prompt_config(request: PromptConfigCreate) -> PromptConfigResponse:
    """
    Create a new version of a prompt configuration.
    Computes next version automatically (max + 1).
    Never updates existing rows - always appends.
    """
    reject_repository_managed_home(request.industry, request.use_case)
    reject_contributed_write(request.use_case)
    logger.info(f"[Config API] Creating new prompt config version for {request.industry}/{request.use_case}")
    
    schema = get_schema()
    current_user = _get_current_user()
    
    # Get current max version for this industry/use_case
    version_sql = f"""
        SELECT COALESCE(MAX(version), 0) as max_version
        FROM {schema}.usecase_descriptions
        WHERE industry = %s AND use_case = %s
    """
    version_result = execute_query(version_sql, (request.industry, request.use_case))
    next_version = int(version_result[0].get('max_version', 0)) + 1 if version_result else 1
    
    # Resolve is_certified: if the request omits it (None), carry forward the
    # flag from the latest existing version so editing a prompt's text doesn't
    # silently un-certify it. The dedicated toggle-certified endpoint is what
    # flips the flag.
    # Visibility, placement and path type carry forward too, so publishing a
    # new description never un-hides a use case or drops its category.
    has_resources = library_capabilities(schema).get("resources", False)
    resource_select = ", resource_url, resource_label" if has_resources else ""
    prev_sql = f"""
        SELECT is_certified, is_active, path_type, category, category_order, display_order{resource_select}
        FROM {schema}.usecase_descriptions
        WHERE industry = %s AND use_case = %s
        ORDER BY version DESC
        LIMIT 1
    """
    prev_result = execute_query(prev_sql, (request.industry, request.use_case))
    prev = prev_result[0] if prev_result else None
    if request.is_certified is None:
        resolved_certified = bool(prev.get('is_certified')) if prev else False
    else:
        resolved_certified = bool(request.is_certified)
    resolved_active = bool(prev.get('is_active')) if prev else True
    
    # Insert new row with computed version
    resource_columns = ", resource_url, resource_label" if has_resources else ""
    resource_values = ", %s, %s" if has_resources else ""
    insert_sql = f"""
        INSERT INTO {schema}.usecase_descriptions 
        (industry, industry_label, use_case, use_case_label, prompt_template, 
         version, is_active, inserted_at, updated_at, created_by, is_certified,
         path_type, category, category_order, display_order{resource_columns})
        VALUES (%s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, %s, %s, %s, %s, %s, %s{resource_values})
    """
    
    insert_params = (
        request.industry,
        request.industry_label,
        request.use_case,
        request.use_case_label,
        request.prompt_template,
        next_version,
        resolved_active,
        current_user,
        resolved_certified,
        (prev or {}).get('path_type') or ('skill' if request.use_case in SKILL_USE_CASES else 'use_case'),
        (prev or {}).get('category'),
        (prev or {}).get('category_order'),
        (prev or {}).get('display_order'),
    ) + (((prev or {}).get('resource_url'), (prev or {}).get('resource_label')) if has_resources else ())
    success = execute_insert(insert_sql, insert_params)
    if not success:
        legacy_sql = f"""
            INSERT INTO {schema}.usecase_descriptions 
            (industry, industry_label, use_case, use_case_label, prompt_template, 
             version, is_active, inserted_at, updated_at, created_by, is_certified)
            VALUES (%s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, %s, %s)
        """
        success = execute_insert(legacy_sql, (
            request.industry, request.industry_label, request.use_case, request.use_case_label,
            request.prompt_template, next_version, resolved_active, current_user, resolved_certified,
        ))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to create prompt configuration")
    
    # Invalidate cache so next read gets fresh data
    _invalidate_cache()
    
    logger.info(f"[Config API] Created prompt config version {next_version} for {request.industry}/{request.use_case}")
    
    return PromptConfigResponse(
        industry=request.industry,
        industry_label=request.industry_label,
        use_case=request.use_case,
        use_case_label=request.use_case_label,
        prompt_template=request.prompt_template,
        version=next_version,
        is_active=resolved_active,
        created_by=current_user,
        is_certified=resolved_certified
    )


@router.post("/config/industries")
async def add_industry(request: IndustryCreate) -> Dict[str, Any]:
    """
    Add a new industry by creating a placeholder prompt config.
    """
    logger.info(f"[Config API] Adding new industry: {request.industry}")
    
    schema = get_schema()
    # Check if industry already exists
    check_sql = f"""
        SELECT 1 FROM {schema}.usecase_descriptions
        WHERE industry = %s
        LIMIT 1
    """
    existing = execute_query(check_sql, (request.industry,))
    
    if existing:
        raise HTTPException(status_code=400, detail=f"Industry '{request.industry}' already exists")

    if ensure_library_schema(schema)["tables"]:
        inserted = execute_insert(
            f"""INSERT INTO {schema}.usecase_collections (collection_id, kind, label, updated_by)
                VALUES (%s, 'industry', %s, %s) ON CONFLICT (collection_id) DO NOTHING""",
            (request.industry, request.industry_label, _get_current_user()),
        )
        if inserted:
            _invalidate_cache()
            return {
                "success": True,
                "industry": request.industry,
                "industry_label": request.industry_label,
                "message": f"Industry '{request.industry_label}' created successfully"
            }
    
    # Create a placeholder prompt config for this industry
    config = PromptConfigCreate(
        industry=request.industry,
        industry_label=request.industry_label,
        use_case="_placeholder",
        use_case_label="(No use cases yet)",
        prompt_template=""
    )
    
    await create_prompt_config(config)
    
    return {
        "success": True,
        "industry": request.industry,
        "industry_label": request.industry_label,
        "message": f"Industry '{request.industry_label}' created successfully"
    }


@router.post("/config/use-cases")
async def add_use_case(request: UseCaseCreate) -> Dict[str, Any]:
    """
    Add a new use case under an existing industry.
    """
    reject_repository_managed_home(request.industry, request.use_case)
    reject_contributed_write(request.use_case)
    logger.info(f"[Config API] Adding new use case: {request.industry}/{request.use_case}")
    
    schema = get_schema()
    # Check if industry exists
    check_sql = f"""
        SELECT industry_label FROM {schema}.usecase_descriptions
        WHERE industry = %s
        LIMIT 1
    """
    existing = execute_query(check_sql, (request.industry,))
    if not existing and ensure_library_schema(schema)["tables"]:
        existing = execute_query(
            f"SELECT label AS industry_label FROM {schema}.usecase_collections WHERE collection_id = %s",
            (request.industry,),
        )
    
    if not existing:
        raise HTTPException(status_code=404, detail=f"Industry '{request.industry}' not found")
    
    industry_label = existing[0].get('industry_label', request.industry.title())
    
    # Create prompt config for this use case
    config = PromptConfigCreate(
        industry=request.industry,
        industry_label=industry_label,
        use_case=request.use_case,
        use_case_label=request.use_case_label,
        prompt_template=request.prompt_template or ""
    )
    
    await create_prompt_config(config)
    
    return {
        "success": True,
        "industry": request.industry,
        "use_case": request.use_case,
        "use_case_label": request.use_case_label,
        "message": f"Use case '{request.use_case_label}' created successfully"
    }


@router.patch("/config/prompts/{industry}/{use_case}/toggle-active")
async def toggle_usecase_active(industry: str, use_case: str) -> Dict[str, Any]:
    """
    Toggle the is_active flag for a use case.
    This controls whether the use case appears in the workflow dropdown.
    """
    reject_repository_managed_home(industry, use_case)
    reject_contributed_write(use_case)
    logger.info(f"[Config API] Toggling active status for {industry}/{use_case}")
    
    schema = get_schema()
    
    # Get current is_active status
    check_sql = f"""
        SELECT is_active FROM {schema}.usecase_descriptions
        WHERE industry = %s AND use_case = %s
        LIMIT 1
    """
    existing = execute_query(check_sql, (industry, use_case))
    
    if not existing:
        raise HTTPException(status_code=404, detail=f"Use case '{industry}/{use_case}' not found")
    
    current_status = existing[0].get('is_active', False)
    new_status = not current_status
    
    # Update all versions of this use case
    update_sql = f"""
        UPDATE {schema}.usecase_descriptions
        SET is_active = %s, updated_at = CURRENT_TIMESTAMP
        WHERE industry = %s AND use_case = %s
    """
    
    success = execute_insert(update_sql, (new_status, industry, use_case))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to toggle active status")
    
    # Invalidate cache
    _invalidate_cache()
    
    logger.info(f"[Config API] Toggled {industry}/{use_case} to is_active={new_status}")
    
    return {
        "success": True,
        "industry": industry,
        "use_case": use_case,
        "is_active": new_status,
        "message": f"Use case is now {'active' if new_status else 'inactive'}"
    }


@router.patch("/config/prompts/{industry}/{use_case}/toggle-certified")
async def toggle_usecase_certified(industry: str, use_case: str) -> Dict[str, Any]:
    """
    Toggle the is_certified flag for a use case.
    Certified use cases sort to the top of each section in the workshop flow
    and render a "Certified" badge on the card and workflow steps.
    """
    reject_repository_managed_home(industry, use_case)
    reject_contributed_write(use_case)
    logger.info(f"[Config API] Toggling certified status for {industry}/{use_case}")
    
    schema = get_schema()
    
    # Get current is_certified status (latest version)
    check_sql = f"""
        SELECT is_certified FROM {schema}.usecase_descriptions
        WHERE industry = %s AND use_case = %s
        ORDER BY version DESC
        LIMIT 1
    """
    existing = execute_query(check_sql, (industry, use_case))
    
    if not existing:
        raise HTTPException(status_code=404, detail=f"Use case '{industry}/{use_case}' not found")
    
    current_status = bool(existing[0].get('is_certified', False))
    new_status = not current_status
    
    # Update all versions of this use case so the flag is stable across edits
    update_sql = f"""
        UPDATE {schema}.usecase_descriptions
        SET is_certified = %s, updated_at = CURRENT_TIMESTAMP
        WHERE industry = %s AND use_case = %s
    """
    
    success = execute_insert(update_sql, (new_status, industry, use_case))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to toggle certified status")
    
    # Invalidate cache
    _invalidate_cache()
    
    logger.info(f"[Config API] Toggled {industry}/{use_case} to is_certified={new_status}")
    
    return {
        "success": True,
        "industry": industry,
        "use_case": use_case,
        "is_certified": new_status,
        "message": f"Use case is now {'certified' if new_status else 'not certified'}"
    }


@router.delete("/config/prompts/{industry}/{use_case}")
async def delete_usecase(industry: str, use_case: str) -> Dict[str, Any]:
    """
    Delete a use case and all its versions.
    This is a hard delete - use toggle-active for soft disable.
    """
    reject_repository_managed_home(industry, use_case)
    reject_contributed_write(use_case)
    logger.info(f"[Config API] Deleting use case: {industry}/{use_case}")
    
    schema = get_schema()
    
    # Check if use case exists
    check_sql = f"""
        SELECT COUNT(*) as count FROM {schema}.usecase_descriptions
        WHERE industry = %s AND use_case = %s
    """
    existing = execute_query(check_sql, (industry, use_case))
    
    if not existing or existing[0].get('count', 0) == 0:
        raise HTTPException(status_code=404, detail=f"Use case '{industry}/{use_case}' not found")
    
    # Delete all versions
    delete_sql = f"""
        DELETE FROM {schema}.usecase_descriptions
        WHERE industry = %s AND use_case = %s
    """
    
    success = execute_insert(delete_sql, (industry, use_case))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to delete use case")
    
    # Invalidate cache
    _invalidate_cache()
    
    logger.info(f"[Config API] Deleted use case: {industry}/{use_case}")
    
    return {
        "success": True,
        "message": f"Use case '{industry}/{use_case}' deleted successfully"
    }


@router.delete("/config/industries/{industry}")
async def delete_industry(industry: str) -> Dict[str, Any]:
    """
    Delete an industry and all its use cases.
    This is a hard delete.
    """
    logger.info(f"[Config API] Deleting industry: {industry}")
    
    schema = get_schema()
    
    # Check if industry exists
    check_sql = f"""
        SELECT COUNT(*) as count FROM {schema}.usecase_descriptions
        WHERE industry = %s
    """
    existing = execute_query(check_sql, (industry,))
    
    if not existing or existing[0].get('count', 0) == 0:
        raise HTTPException(status_code=404, detail=f"Industry '{industry}' not found")
    
    # Delete all use cases in this industry
    delete_sql = f"""
        DELETE FROM {schema}.usecase_descriptions
        WHERE industry = %s
    """
    
    success = execute_insert(delete_sql, (industry,))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to delete industry")
    
    # Invalidate cache
    _invalidate_cache()
    
    logger.info(f"[Config API] Deleted industry: {industry}")
    
    return {
        "success": True,
        "message": f"Industry '{industry}' and all its use cases deleted successfully"
    }


# ---------- Section Input Endpoints ----------

@router.get("/config/section-inputs/latest")
async def get_latest_section_inputs(
    response: Response,
    coding_assistant: Optional[str] = None,
) -> List[SectionInputResponse]:
    """
    Get the latest version of all section inputs for a coding assistant.

    Returns one row per section_tag with the highest version, scoped to the
    requested coding_assistant (defaults to the shared '__default__' row).
    Ordered by order_number ascending.
    """
    assistant_key = _validate_coding_assistant_key(coding_assistant)
    logger.info(f"[Config API] Fetching latest section inputs (assistant={assistant_key})")

    # Prevent browser caching and clear backend cache for fresh data
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    clear_lakebase_cache()

    schema = get_schema()
    sql = f"""
        SELECT DISTINCT ON (section_tag)
            input_id, section_tag, section_title, section_description,
            input_template, system_prompt, order_number, how_to_apply, expected_output,
            how_to_apply_images, expected_output_images,
            bypass_llm, coding_assistant, step_enabled,
            version, is_active,
            TO_CHAR(inserted_at, 'YYYY-MM-DD HH24:MI:SS') as inserted_at,
            TO_CHAR(updated_at, 'YYYY-MM-DD HH24:MI:SS') as updated_at,
            created_by
        FROM {schema}.section_input_prompts
        WHERE is_active = TRUE
          AND coding_assistant = %s
        ORDER BY section_tag, version DESC
    """

    results = execute_query(sql, (assistant_key,))
    # Sort by order_number after fetching (since DISTINCT ON doesn't allow different ORDER BY)
    if results:
        results = sorted(results, key=lambda x: (x.get('order_number') or 999, x.get('section_tag', '')))
    
    if not results:
        # No YAML fallback - return empty list with error info
        logger.warning("[Database Required] No section_input_prompts found in Lakebase. Run setup-lakebase.sh --recreate to seed data.")
        return []
    
    # Parse JSON image fields
    for row in results:
        for field in ('how_to_apply_images', 'expected_output_images'):
            if row.get(field):
                if isinstance(row[field], str):
                    try:
                        row[field] = json.loads(row[field])
                    except json.JSONDecodeError:
                        row[field] = []
            else:
                row[field] = []
    
    return [SectionInputResponse(**row) for row in results]


@router.get("/config/section-inputs/versions")
async def get_section_input_versions(
    section_tag: str,
    coding_assistant: Optional[str] = None,
) -> List[ConfigVersionInfo]:
    """
    Get versions of a specific section input for a coding assistant.
    Returns only the 5 most recent ACTIVE versions (sorted by version
    descending). Inactive rows are hidden so re-forking after a delete does
    not leave dangling entries in the history dropdown.
    """
    assistant_key = _validate_coding_assistant_key(coding_assistant)
    logger.info(
        f"[Config API] Fetching versions for section: {section_tag} (assistant={assistant_key})"
    )

    schema = get_schema()
    sql = f"""
        SELECT version,
               TO_CHAR(inserted_at, 'YYYY-MM-DD HH24:MI:SS') as inserted_at,
               TO_CHAR(updated_at, 'YYYY-MM-DD HH24:MI:SS') as updated_at,
               created_by, is_active
        FROM {schema}.section_input_prompts
        WHERE section_tag = %s
          AND coding_assistant = %s
          AND is_active = TRUE
        ORDER BY version DESC
        LIMIT 5
    """

    results = execute_query(sql, (section_tag, assistant_key))

    if not results:
        return [ConfigVersionInfo(version=1, is_active=True)]

    return [ConfigVersionInfo(**row) for row in results]


@router.get("/config/section-inputs/version/{section_tag}/{version}")
async def get_section_input_by_version(
    section_tag: str,
    version: int,
    coding_assistant: Optional[str] = None,
) -> SectionInputResponse:
    """
    Get a specific version of a section input for a coding assistant.
    """
    assistant_key = _validate_coding_assistant_key(coding_assistant)
    logger.info(
        f"[Config API] Fetching {section_tag} version {version} (assistant={assistant_key})"
    )

    schema = get_schema()
    sql = f"""
        SELECT input_id, section_tag, section_title, section_description,
               input_template, system_prompt, order_number, how_to_apply, expected_output,
               how_to_apply_images, expected_output_images,
               bypass_llm, coding_assistant,
               version, is_active,
               TO_CHAR(inserted_at, 'YYYY-MM-DD HH24:MI:SS') as inserted_at,
               TO_CHAR(updated_at, 'YYYY-MM-DD HH24:MI:SS') as updated_at,
               created_by
        FROM {schema}.section_input_prompts
        WHERE section_tag = %s
          AND version = %s
          AND coding_assistant = %s
    """

    results = execute_query(sql, (section_tag, version, assistant_key))
    
    if not results:
        raise HTTPException(status_code=404, detail=f"Version {version} not found for section {section_tag}")
    
    # Parse JSON image fields
    row = results[0]
    for field in ('how_to_apply_images', 'expected_output_images'):
        if row.get(field):
            if isinstance(row[field], str):
                try:
                    row[field] = json.loads(row[field])
                except json.JSONDecodeError:
                    row[field] = []
        else:
            row[field] = []
    
    return SectionInputResponse(**row)


@router.post("/config/section-inputs")
async def create_section_input(request: SectionInputCreate) -> SectionInputResponse:
    """
    Create a new version of a section input for a coding assistant.

    Computes next version automatically (max + 1) scoped to (section_tag,
    coding_assistant). Never updates existing rows - always appends. For fork
    assistants (genie-code, coda), an active Default row for the same
    section_tag must already exist.
    """
    assistant_key = _validate_coding_assistant_key(request.coding_assistant)
    logger.info(
        f"[Config API] Creating new section input version for {request.section_tag} "
        f"(assistant={assistant_key})"
    )

    schema = get_schema()
    order_number = request.order_number
    current_user = _get_current_user()

    # Forks require an existing active Default row (that's where shared fields live).
    if assistant_key != DEFAULT_CODING_ASSISTANT_KEY:
        default_exists = execute_query(
            f"""
                SELECT 1 FROM {schema}.section_input_prompts
                WHERE section_tag = %s AND coding_assistant = %s AND is_active = TRUE
                LIMIT 1
            """,
            (request.section_tag, DEFAULT_CODING_ASSISTANT_KEY),
        )
        if not default_exists:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Cannot save fork '{assistant_key}' for section_tag "
                    f"'{request.section_tag}' because no Default row exists. "
                    f"Create a Default prompt first."
                ),
            )

    # Get current max version + default order_number scoped to (section_tag, coding_assistant).
    # order_number falls back to the Default row if this fork has no rows yet.
    version_sql = f"""
        SELECT COALESCE(MAX(version), 0) as max_version,
               MAX(order_number) as existing_order
        FROM {schema}.section_input_prompts
        WHERE section_tag = %s AND coding_assistant = %s
    """
    version_result = execute_query(version_sql, (request.section_tag, assistant_key))
    next_version = int(version_result[0].get('max_version', 0)) + 1 if version_result else 1

    if order_number is None and version_result and version_result[0].get('existing_order'):
        order_number = int(version_result[0]['existing_order'])
    if order_number is None and assistant_key != DEFAULT_CODING_ASSISTANT_KEY:
        # New fork with no prior rows: inherit order_number from the Default row.
        default_order = execute_query(
            f"""
                SELECT MAX(order_number) as existing_order
                FROM {schema}.section_input_prompts
                WHERE section_tag = %s AND coding_assistant = %s
            """,
            (request.section_tag, DEFAULT_CODING_ASSISTANT_KEY),
        )
        if default_order and default_order[0].get('existing_order') is not None:
            order_number = int(default_order[0]['existing_order'])

    # Resolve bypass_llm: inherit from previous version of this (tag, assistant).
    resolved_bypass_llm = request.bypass_llm
    if resolved_bypass_llm is None:
        prev_bypass_sql = f"""
            SELECT bypass_llm FROM {schema}.section_input_prompts
            WHERE section_tag = %s AND coding_assistant = %s AND is_active = TRUE
            ORDER BY version DESC LIMIT 1
        """
        prev_result = execute_query(prev_bypass_sql, (request.section_tag, assistant_key))
        resolved_bypass_llm = prev_result[0].get('bypass_llm', False) if prev_result else False
        logger.info(
            f"[Config API] bypass_llm not provided for {request.section_tag} "
            f"(assistant={assistant_key}), inheriting previous value: {resolved_bypass_llm}"
        )
    else:
        prev_bypass_sql = f"""
            SELECT bypass_llm FROM {schema}.section_input_prompts
            WHERE section_tag = %s AND coding_assistant = %s AND is_active = TRUE
            ORDER BY version DESC LIMIT 1
        """
        prev_result = execute_query(prev_bypass_sql, (request.section_tag, assistant_key))
        if prev_result and prev_result[0].get('bypass_llm') is True and resolved_bypass_llm is False:
            logger.warning(
                f"[Config API] bypass_llm changing from TRUE to FALSE for "
                f"{request.section_tag} (assistant={assistant_key}) — was this intentional?"
            )

    # Insert new row with computed version
    insert_sql = f"""
        INSERT INTO {schema}.section_input_prompts
        (section_tag, section_title, section_description, input_template, system_prompt,
         order_number, how_to_apply, expected_output, bypass_llm, coding_assistant,
         version, is_active, inserted_at, updated_at, created_by)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, %s)
    """

    success = execute_insert(insert_sql, (
        request.section_tag,
        request.section_title or '',
        request.section_description or '',
        request.input_template,
        request.system_prompt,
        order_number,
        request.how_to_apply or '',
        request.expected_output or '',
        resolved_bypass_llm,
        assistant_key,
        next_version,
        current_user,
    ))

    if not success:
        # A concurrent save could have claimed the same (section_tag,
        # coding_assistant, version) slot. The partial unique index rejects
        # the duplicate; surface 409 so the admin knows to reload and retry.
        race_sql = f"""
            SELECT 1 FROM {schema}.section_input_prompts
            WHERE section_tag = %s AND coding_assistant = %s
              AND version = %s AND is_active = TRUE
            LIMIT 1
        """
        if execute_query(race_sql, (request.section_tag, assistant_key, next_version)):
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Version {next_version} for {request.section_tag} "
                    f"(assistant={assistant_key}) was created by a concurrent "
                    f"save. Reload to pick up the latest version and retry."
                ),
            )
        raise HTTPException(status_code=500, detail="Failed to create section input")

    _invalidate_cache()

    # Seed CoDA + Genie Code visibility rows the first time a brand-new
    # section_tag lands as a Default row. ON CONFLICT DO NOTHING keeps this a
    # no-op for every subsequent version bump and for sections that already
    # have per-assistant override rows.
    if assistant_key == DEFAULT_CODING_ASSISTANT_KEY and next_version == 1:
        _seed_visibility_overrides_for_new_section(request.section_tag)

    logger.info(
        f"[Config API] Created section input version {next_version} for "
        f"{request.section_tag} (assistant={assistant_key})"
    )

    return SectionInputResponse(
        section_tag=request.section_tag,
        section_title=request.section_title,
        section_description=request.section_description,
        input_template=request.input_template,
        system_prompt=request.system_prompt,
        order_number=order_number,
        how_to_apply=request.how_to_apply,
        expected_output=request.expected_output,
        bypass_llm=bool(resolved_bypass_llm),
        coding_assistant=assistant_key,
        version=next_version,
        is_active=True,
        created_by=current_user,
    )


class SectionInputForkRequest(BaseModel):
    """Request body for creating a prompt fork seeded from the current Default row."""
    section_tag: str = Field(..., min_length=1, description="Section identifier")
    coding_assistant: str = Field(
        ...,
        description="Target fork assistant. Must be one of: 'genie-code', 'coda'.",
    )


@router.post("/config/section-inputs/fork")
async def fork_section_input(request: SectionInputForkRequest) -> SectionInputResponse:
    """
    Create a brand-new fork for (section_tag, coding_assistant), seeded from the
    current active Default row. Version starts at 1 for the new fork.

    - 400 if coding_assistant is not one of the forkable ids.
    - 400 if no active Default row exists for the section_tag.
    - 409 if an active fork already exists for (section_tag, coding_assistant).
    """
    _validate_section_tag(request.section_tag)
    assistant_key = _validate_coding_assistant_key(request.coding_assistant)
    if assistant_key == DEFAULT_CODING_ASSISTANT_KEY:
        raise HTTPException(
            status_code=400,
            detail="coding_assistant must be a forkable id (e.g. 'genie-code' or 'coda')",
        )

    logger.info(
        f"[Config API] Forking {request.section_tag} for assistant={assistant_key}"
    )

    schema = get_schema()
    current_user = _get_current_user()

    # Reject duplicate forks (any existing active row for (tag, assistant)).
    existing_fork_sql = f"""
        SELECT 1 FROM {schema}.section_input_prompts
        WHERE section_tag = %s AND coding_assistant = %s AND is_active = TRUE
        LIMIT 1
    """
    if execute_query(existing_fork_sql, (request.section_tag, assistant_key)):
        raise HTTPException(
            status_code=409,
            detail=(
                f"A fork for '{assistant_key}' already exists on section_tag "
                f"'{request.section_tag}'. Delete it first or edit the existing fork."
            ),
        )

    # Read latest active Default row to seed the fork.
    default_sql = f"""
        SELECT section_title, section_description, input_template, system_prompt,
               order_number, how_to_apply, expected_output, bypass_llm, step_enabled
        FROM {schema}.section_input_prompts
        WHERE section_tag = %s AND coding_assistant = %s AND is_active = TRUE
        ORDER BY version DESC
        LIMIT 1
    """
    default_rows = execute_query(
        default_sql, (request.section_tag, DEFAULT_CODING_ASSISTANT_KEY)
    )
    if not default_rows:
        raise HTTPException(
            status_code=400,
            detail=(
                f"No active Default row for section_tag '{request.section_tag}'. "
                f"Create a Default prompt before forking."
            ),
        )

    seed = default_rows[0]

    insert_sql = f"""
        INSERT INTO {schema}.section_input_prompts
        (section_tag, section_title, section_description, input_template, system_prompt,
         order_number, how_to_apply, expected_output, bypass_llm, step_enabled,
         coding_assistant, version, is_active, inserted_at, updated_at, created_by)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 1, TRUE,
                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, %s)
    """
    success = execute_insert(insert_sql, (
        request.section_tag,
        seed.get('section_title') or '',
        seed.get('section_description') or '',
        seed.get('input_template') or '',
        seed.get('system_prompt') or '',
        seed.get('order_number'),
        seed.get('how_to_apply') or '',
        seed.get('expected_output') or '',
        bool(seed.get('bypass_llm', False)),
        bool(seed.get('step_enabled', True)),
        assistant_key,
        current_user,
    ))

    if not success:
        # The partial unique index (uq_section_assistant_version_active) may
        # have rejected a concurrent-fork race. Re-check for an existing active
        # row and surface 409 instead of 500 so the admin UI can explain it.
        race_check = execute_query(existing_fork_sql, (request.section_tag, assistant_key))
        if race_check:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"A fork for '{assistant_key}' on section_tag "
                    f"'{request.section_tag}' was created by a concurrent request. "
                    f"Reload the page to see it."
                ),
            )
        raise HTTPException(status_code=500, detail="Failed to create fork")

    _invalidate_cache()

    logger.info(
        f"[Config API] Fork created: section_tag={request.section_tag} "
        f"assistant={assistant_key} version=1"
    )

    return SectionInputResponse(
        section_tag=request.section_tag,
        section_title=seed.get('section_title'),
        section_description=seed.get('section_description'),
        input_template=seed.get('input_template') or '',
        system_prompt=seed.get('system_prompt') or '',
        order_number=seed.get('order_number'),
        how_to_apply=seed.get('how_to_apply'),
        expected_output=seed.get('expected_output'),
        bypass_llm=bool(seed.get('bypass_llm', False)),
        coding_assistant=assistant_key,
        step_enabled=bool(seed.get('step_enabled', True)),
        version=1,
        is_active=True,
        created_by=current_user,
    )


@router.delete("/config/section-inputs/fork")
async def delete_section_input_fork(
    section_tag: str,
    coding_assistant: str,
) -> Dict[str, Any]:
    """
    Soft-delete every version of a specific (section_tag, coding_assistant)
    fork by setting is_active=FALSE. Users on that assistant will fall back to
    the Default row immediately. The Default row itself cannot be deleted
    through this endpoint.
    """
    _validate_section_tag(section_tag)
    assistant_key = _validate_coding_assistant_key(coding_assistant)
    if assistant_key == DEFAULT_CODING_ASSISTANT_KEY:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete the Default prompt via the fork delete endpoint.",
        )

    logger.info(
        f"[Config API] Soft-deleting fork section_tag={section_tag} "
        f"assistant={assistant_key}"
    )

    schema = get_schema()
    check_sql = f"""
        SELECT COUNT(*) as count FROM {schema}.section_input_prompts
        WHERE section_tag = %s AND coding_assistant = %s AND is_active = TRUE
    """
    existing = execute_query(check_sql, (section_tag, assistant_key))
    if not existing or existing[0].get('count', 0) == 0:
        raise HTTPException(
            status_code=404,
            detail=(
                f"No active fork found for (section_tag='{section_tag}', "
                f"coding_assistant='{assistant_key}')."
            ),
        )

    update_sql = f"""
        UPDATE {schema}.section_input_prompts
        SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
        WHERE section_tag = %s AND coding_assistant = %s
    """
    success = execute_insert(update_sql, (section_tag, assistant_key))
    if not success:
        raise HTTPException(status_code=500, detail="Failed to delete fork")

    _invalidate_cache()

    return {
        "success": True,
        "message": (
            f"Fork '{assistant_key}' for section '{section_tag}' deactivated. "
            f"Users on {assistant_key} will now use the Default prompt."
        ),
        "section_tag": section_tag,
        "coding_assistant": assistant_key,
    }


INSIGHTS_ADD_ONS = ("ontology", "alerts", "app_view", "copilot")


@router.get("/config/insights-recipes")
async def get_insights_recipes() -> Dict[str, List[str]]:
    """Insights add-ons turned on for everyone, from INSIGHTS_BUILD_RECIPES (comma list or 'all'). Empty by default."""
    raw = os.environ.get("INSIGHTS_BUILD_RECIPES", "")
    parts = [p.strip().lower() for p in raw.split(",") if p.strip()]
    if "all" in parts:
        return {"enabled": list(INSIGHTS_ADD_ONS)}
    return {"enabled": [p for p in INSIGHTS_ADD_ONS if p in parts]}


_GENIE_ONTOLOGY_OFF_VALUES = {"0", "false", "off", "no"}


def default_genie_ontology() -> bool:
    """Facilitator switch, read per call: VIBE_DEFAULT_GENIE_ONTOLOGY=0/false/off/no turns
    Genie Ontology off for NEW genie-accelerator sessions; unset means on."""
    return os.getenv("VIBE_DEFAULT_GENIE_ONTOLOGY", "").strip().lower() not in _GENIE_ONTOLOGY_OFF_VALUES


def default_workshop_track() -> str:
    """Default workshop track for non-Genie-Code coding assistants.
    Configured via VIBE_DEFAULT_TRACK (defaults to 'end-to-end')."""
    val = os.getenv("VIBE_DEFAULT_TRACK", "").strip()
    return val if val else "end-to-end"


def default_genie_code_track() -> str:
    """Default workshop track when Genie Code is selected as the coding assistant.
    Configured via VIBE_GENIE_CODE_DEFAULT_TRACK (defaults to 'genie-accelerator')."""
    val = os.getenv("VIBE_GENIE_CODE_DEFAULT_TRACK", "").strip()
    return val if val else "genie-accelerator"


def default_recommended_track() -> str:
    """Workshop track highlighted with the Recommended badge in the UI.
    Configured via VIBE_RECOMMENDED_TRACK (defaults to 'genie-accelerator')."""
    val = os.getenv("VIBE_RECOMMENDED_TRACK", "").strip()
    return val if val else "genie-accelerator"


@router.get("/config/workshop-defaults")
async def get_workshop_defaults() -> Dict[str, Any]:
    """New-session defaults: defaultTrack ('end-to-end' for standard assistants),
    genieCodeDefaultTrack ('genie-accelerator' for Genie Code), recommendedTrack
    ('genie-accelerator' badge), and ontology from the facilitator switch."""
    return {
        "defaultTrack": default_workshop_track(),
        "genieCodeDefaultTrack": default_genie_code_track(),
        "recommendedTrack": default_recommended_track(),
        "includeGenieOntology": default_genie_ontology(),
    }


@router.get("/config/section-tags")
async def get_section_tags() -> List[Dict[str, str]]:
    """
    Get all unique section tags for the dropdown.
    """
    logger.info("[Config API] Fetching section tags")
    
    schema = get_schema()
    # Only Default rows contribute section titles - fork rows may carry stale
    # snapshots that would otherwise produce duplicate or mismatched entries.
    sql = f"""
        SELECT DISTINCT section_tag, section_title
        FROM {schema}.section_input_prompts
        WHERE is_active = TRUE
          AND coding_assistant = %s
        ORDER BY section_tag
    """

    results = execute_query(sql, (DEFAULT_CODING_ASSISTANT_KEY,))

    if not results:
        # No YAML fallback - return empty list
        logger.warning("[Database Required] No section tags found in Lakebase. Run setup-lakebase.sh --recreate to seed data.")
        return []
    

    return [{"section_tag": row.get('section_tag'), 
             "section_title": row.get('section_title') or row.get('section_tag', '').replace('_', ' ').title()} 
            for row in results]


@router.delete("/config/section-inputs/{section_tag}")
async def delete_section_input(section_tag: str) -> Dict[str, Any]:
    """
    Delete a section input and all its versions.
    This is a hard delete.
    """
    logger.info(f"[Config API] Deleting section input: {section_tag}")
    
    schema = get_schema()
    
    # Check if section input exists
    check_sql = f"""
        SELECT COUNT(*) as count FROM {schema}.section_input_prompts
        WHERE section_tag = %s
    """
    existing = execute_query(check_sql, (section_tag,))
    
    if not existing or existing[0].get('count', 0) == 0:
        raise HTTPException(status_code=404, detail=f"Section input '{section_tag}' not found")
    
    # Delete all versions
    delete_sql = f"""
        DELETE FROM {schema}.section_input_prompts
        WHERE section_tag = %s
    """
    
    success = execute_insert(delete_sql, (section_tag,))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to delete section input")
    
    # Invalidate cache
    _invalidate_cache()
    
    logger.info(f"[Config API] Deleted section input: {section_tag}")
    
    return {
        "success": True,
        "message": f"Section input '{section_tag}' deleted successfully"
    }


# =============================================================================
# STEP VISIBILITY API ENDPOINTS
# =============================================================================
# Visibility model (per-coding-assistant, three always-explicit values):
#   * Real steps:
#       - Default value lives on section_input_prompts.step_enabled (unchanged).
#       - CoDA / Genie Code rows live in step_visibility_overrides.
#   * Prerequisites (section_key = '__prerequisites__'):
#       - All three values live in step_visibility_overrides.
# Seeding (db/lakebase/dml_seed/08_*.sql) mirrors current Default into CoDA and
# Genie at install time. The admin matrix is then fully independent: flipping
# Default later does NOT cascade to CoDA/Genie.

PREREQUISITES_KEY = "__prerequisites__"

# Workshop-path visibility shares this table via a synthetic-key namespace
# (mirrors the __prerequisites__ precedent above). A row keyed
# '__path_<level>__' with enabled=FALSE means the corresponding LevelSelector
# button is disabled for that coding_assistant. The backend never enumerates
# the universe of valid levels; the frontend (which owns WORKSHOP_LEVELS) is
# the source of truth.
PATH_KEY_PREFIX = "__path_"
PATH_KEY_PATTERN = re.compile(r"^__path_[a-z][a-z0-9-]+__$")

# Virtual step keys: real workflow steps (kind='step') that have NO row in
# section_input_prompts because the UI renders them statically (no LLM
# template). All three visibility columns (Default, CoDA, Genie Code) live
# in step_visibility_overrides for these keys, just like __prerequisites__.
# The admin Visibility matrix exposes each as its own three-column toggle
# row under the step's owning chapter.
VIRTUAL_STEP_KEYS = frozenset({"project_setup"})


def is_path_key(key: str) -> bool:
    """True if `key` is a well-formed workshop-path key (`__path_<level>__`)."""
    return bool(PATH_KEY_PATTERN.match(key))


def level_from_path_key(key: str) -> str:
    """Strip the `__path_` prefix and trailing `__` from a path key. Caller must
    verify with `is_path_key` first."""
    return key[len(PATH_KEY_PREFIX):-2]


def _default_disabled_step_tags() -> List[str]:
    """Return section_tags where step_enabled=FALSE among active Default rows.

    Byte-for-byte equivalent to the pre-change get_disabled_step_tags body so
    the Default-only code path is untouched by the new resolver.
    """
    schema = get_schema()
    sql = f"""
        SELECT DISTINCT section_tag FROM {schema}.section_input_prompts
        WHERE step_enabled = FALSE
          AND is_active = TRUE
          AND coding_assistant = %s
    """
    rows = execute_query(sql, (DEFAULT_CODING_ASSISTANT_KEY,))
    return [r['section_tag'] for r in rows]


def _load_visibility_overrides() -> Dict[tuple, bool]:
    """Load the full step_visibility_overrides table as {(section_key, coding_assistant): enabled}."""
    schema = get_schema()
    try:
        rows = execute_query(
            f"SELECT section_key, coding_assistant, enabled FROM {schema}.step_visibility_overrides"
        )
    except Exception as e:
        # Defensive: if the overrides table hasn't been created yet (upgrade
        # partially applied), fall back to an empty override set so Default
        # behavior is preserved.
        logger.warning(f"[Visibility] Failed to load step_visibility_overrides (returning empty): {e}")
        return {}
    return {
        (r["section_key"], r["coding_assistant"]): bool(r["enabled"])
        for r in rows
    }


def get_disabled_step_tags(coding_assistant: str = DEFAULT_CODING_ASSISTANT_KEY) -> List[str]:
    """Resolve disabled section_tags for a given coding_assistant.

    Semantics:
      * Default: reads section_input_prompts step_enabled=FALSE set, then
        folds in any (vkey, '__default__')=FALSE rows for VIRTUAL_STEP_KEYS
        (which have no section_input_prompts row, so their Default-column
        visibility lives entirely in step_visibility_overrides).
      * CoDA / Genie Code: start from Default's disabled set, then apply the
        assistant's explicit override rows (an override can reveal a
        default-disabled step or hide a default-enabled step).
    """
    coding_assistant = _normalize_coding_assistant(coding_assistant)
    default_disabled = set(_default_disabled_step_tags())
    overrides = _load_visibility_overrides()

    # Virtual step keys (e.g. project_setup) have no section_input_prompts row.
    # The Default column for each lives in step_visibility_overrides; absence
    # of a row means visible (TRUE) by safe default.
    for vkey in VIRTUAL_STEP_KEYS:
        if overrides.get((vkey, DEFAULT_CODING_ASSISTANT_KEY), True) is False:
            default_disabled.add(vkey)

    if coding_assistant == DEFAULT_CODING_ASSISTANT_KEY:
        return sorted(default_disabled)

    disabled = set(default_disabled)
    for (key, asst), enabled in overrides.items():
        # Skip non-step keys (synthetic namespaces own their own resolvers):
        #   - PREREQUISITES_KEY -> get_prerequisites_visible
        #   - __path_<level>__  -> get_disabled_path_levels
        if asst != coding_assistant or key == PREREQUISITES_KEY or is_path_key(key):
            continue
        if enabled:
            disabled.discard(key)
        else:
            disabled.add(key)
    return sorted(disabled)


def get_disabled_path_levels(coding_assistant: str = DEFAULT_CODING_ASSISTANT_KEY) -> List[str]:
    """Resolve disabled workshop-path levels for a given coding_assistant.

    Reads only `__path_<level>__` rows from step_visibility_overrides. Absence
    of a row means the path is enabled (the safe default). The backend never
    enumerates the universe of valid levels — the frontend's WORKSHOP_LEVELS
    map is the canonical list and the admin matrix lookup is keyed off it.
    """
    coding_assistant = _normalize_coding_assistant(coding_assistant)
    overrides = _load_visibility_overrides()
    disabled: List[str] = []
    for (key, asst), enabled in overrides.items():
        if not is_path_key(key) or asst != coding_assistant:
            continue
        if not enabled:
            disabled.append(level_from_path_key(key))
    return sorted(disabled)


def get_prerequisites_visible(coding_assistant: str = DEFAULT_CODING_ASSISTANT_KEY) -> bool:
    """Resolve Prerequisites visibility for a given coding_assistant.

    Override row wins when present; else fall back to the Default row; else TRUE
    (visible) when nothing is stored at all.
    """
    coding_assistant = _normalize_coding_assistant(coding_assistant)
    overrides = _load_visibility_overrides()
    if coding_assistant != DEFAULT_CODING_ASSISTANT_KEY:
        v = overrides.get((PREREQUISITES_KEY, coding_assistant))
        if v is not None:
            return v
    return overrides.get((PREREQUISITES_KEY, DEFAULT_CODING_ASSISTANT_KEY), True)


def _default_step_enabled_map() -> Dict[str, bool]:
    """Map of section_tag -> step_enabled across ALL distinct Default rows
    (active or not). Used by the admin matrix so soft-deleted tags don't
    disappear mid-edit.
    """
    schema = get_schema()
    sql = f"""
        SELECT section_tag, BOOL_AND(step_enabled) AS step_enabled
        FROM {schema}.section_input_prompts
        WHERE coding_assistant = %s AND is_active = TRUE
        GROUP BY section_tag
    """
    rows = execute_query(sql, (DEFAULT_CODING_ASSISTANT_KEY,))
    return {r["section_tag"]: bool(r["step_enabled"]) for r in rows}


@router.get("/config/disabled-steps", summary="Get disabled step section tags")
async def get_disabled_steps(coding_assistant: Optional[str] = None):
    """Returns a list of section_tag values where visibility is FALSE for the
    given coding_assistant. Response shape is unchanged (List[str]); adding the
    optional query param is fully backward-compatible.
    """
    asst = _validate_coding_assistant_key(coding_assistant)
    return get_disabled_step_tags(asst)


@router.get("/config/visibility", summary="Get effective visibility for an assistant")
async def get_visibility(coding_assistant: Optional[str] = None):
    """Runtime combined fetch: returns disabled_steps + disabled_paths +
    prerequisites_visible for the given coding_assistant in one call.

    `disabled_paths` is the list of workshop-level identifiers (e.g. 'app-only',
    'lakehouse-di') the LevelSelector should grey out for this assistant.
    """
    asst = _validate_coding_assistant_key(coding_assistant)
    return {
        "coding_assistant": asst,
        "disabled_steps": get_disabled_step_tags(asst),
        "disabled_paths": get_disabled_path_levels(asst),
        "prerequisites_visible": get_prerequisites_visible(asst),
    }


@router.get("/config/step-visibility-matrix", summary="Admin: three-column visibility matrix")
async def get_step_visibility_matrix():
    """Returns one entry per known section_key with all three assistant values.

    Default values come from section_input_prompts for real steps and from
    step_visibility_overrides for '__prerequisites__'. CoDA and Genie values
    come from step_visibility_overrides; if any override row is missing (e.g.
    a fresh section created outside the seed hook), we fall back to the
    Default value so the admin sees a sensible cell.
    """
    default_map = _default_step_enabled_map()
    overrides = _load_visibility_overrides()

    items: List[Dict[str, Any]] = []

    # Prerequisites row first.
    prereq_default = overrides.get((PREREQUISITES_KEY, DEFAULT_CODING_ASSISTANT_KEY), True)
    items.append({
        "section_key": PREREQUISITES_KEY,
        "kind": "prerequisites",
        "default_enabled": bool(prereq_default),
        "coda_enabled": bool(overrides.get((PREREQUISITES_KEY, "coda"), prereq_default)),
        "genie_code_enabled": bool(overrides.get((PREREQUISITES_KEY, "genie-code"), prereq_default)),
    })

    # Virtual step rows. These are real workflow steps (kind='step') that have
    # no section_input_prompts row and therefore wouldn't be discovered by the
    # default_map loop below. All three columns come from the overrides table
    # with a safe TRUE default when no row exists yet.
    for vkey in sorted(VIRTUAL_STEP_KEYS):
        vdefault = overrides.get((vkey, DEFAULT_CODING_ASSISTANT_KEY), True)
        items.append({
            "section_key": vkey,
            "kind": "step",
            "default_enabled": bool(vdefault),
            "coda_enabled": bool(overrides.get((vkey, "coda"), vdefault)),
            "genie_code_enabled": bool(overrides.get((vkey, "genie-code"), vdefault)),
        })

    for section_tag in sorted(default_map.keys()):
        # Virtual step keys are emitted above; never double-emit if a
        # section_input_prompts row is later added for the same tag.
        if section_tag in VIRTUAL_STEP_KEYS:
            continue
        default_value = bool(default_map[section_tag])
        items.append({
            "section_key": section_tag,
            "kind": "step",
            "default_enabled": default_value,
            "coda_enabled": bool(overrides.get((section_tag, "coda"), default_value)),
            "genie_code_enabled": bool(overrides.get((section_tag, "genie-code"), default_value)),
        })

    # Workshop-path rows. Only keys actually present in the overrides table
    # show up here; the admin UI merges these with its own canonical level list
    # (WORKSHOP_LEVELS) so paths that have never been touched still render as
    # all-enabled cells. Default-when-missing for paths is TRUE (enabled), since
    # there is no section_input_prompts row that holds a path's "Default" value.
    path_keys = sorted({k for (k, _a) in overrides.keys() if is_path_key(k)})
    for k in path_keys:
        items.append({
            "section_key": k,
            "kind": "path",
            "default_enabled":    bool(overrides.get((k, DEFAULT_CODING_ASSISTANT_KEY), True)),
            "coda_enabled":       bool(overrides.get((k, "coda"), True)),
            "genie_code_enabled": bool(overrides.get((k, "genie-code"), True)),
        })

    return {"items": items}


def _upsert_override(section_key: str, coding_assistant: str, enabled: bool) -> None:
    """UPSERT a row into step_visibility_overrides."""
    schema = get_schema()
    sql = f"""
        INSERT INTO {schema}.step_visibility_overrides
            (section_key, coding_assistant, enabled, updated_at, updated_by)
        VALUES (%s, %s, %s, CURRENT_TIMESTAMP, %s)
        ON CONFLICT (section_key, coding_assistant) DO UPDATE
            SET enabled    = EXCLUDED.enabled,
                updated_at = EXCLUDED.updated_at,
                updated_by = EXCLUDED.updated_by
    """
    try:
        current_user = _get_current_user()
    except Exception:
        current_user = "api"
    execute_insert(sql, (section_key, coding_assistant, bool(enabled), current_user))


@router.put("/config/step-visibility/{section_key}", summary="Toggle step visibility (per-assistant)")
async def toggle_step_visibility(section_key: str, body: StepVisibilityUpdate):
    """Enable or disable a step for the given coding_assistant.

    Routing:
      * '__path_<level>__'              -> UPSERT step_visibility_overrides (all assistants).
      * Any key in VIRTUAL_STEP_KEYS    -> UPSERT step_visibility_overrides (all assistants).
      * '__prerequisites__'             -> UPSERT step_visibility_overrides (all assistants).
      * Default + real section_tag      -> UPDATE section_input_prompts (existing path, unchanged).
      * CoDA / Genie Code (any key)     -> UPSERT step_visibility_overrides.
    """
    assistant_key = _validate_coding_assistant_key(body.coding_assistant)
    logger.info(
        f"[Config API] Setting visibility enabled={body.enabled} for section_key={section_key} "
        f"(assistant={assistant_key})"
    )

    schema = get_schema()

    if is_path_key(section_key):
        # Workshop-path keys live entirely in step_visibility_overrides (there
        # is no section_input_prompts row for a path). Same shape as the
        # __prerequisites__ branch below.
        _upsert_override(section_key, assistant_key, body.enabled)
        return {
            "success": True,
            "section_key": section_key,
            "coding_assistant": assistant_key,
            "enabled": bool(body.enabled),
        }

    # Defense-in-depth: a key that starts with the path prefix but fails the
    # regex (e.g. uppercase, empty level, illegal chars) is almost certainly a
    # bug or an attack. Reject loudly rather than silently falling through to
    # the section_input_prompts 404 path.
    if section_key.startswith(PATH_KEY_PREFIX):
        raise HTTPException(
            status_code=400,
            detail=f"Malformed path key: {section_key!r}. Expected '__path_<level>__' with lowercase letters, digits, and dashes.",
        )

    if section_key == PREREQUISITES_KEY:
        # Prerequisites: all three keys stored in overrides table.
        _upsert_override(PREREQUISITES_KEY, assistant_key, body.enabled)
        return {
            "success": True,
            "section_key": PREREQUISITES_KEY,
            "coding_assistant": assistant_key,
            "enabled": bool(body.enabled),
        }

    if section_key in VIRTUAL_STEP_KEYS:
        # Virtual steps (no section_input_prompts row): all three keys stored
        # in the overrides table, identical shape to the __prerequisites__
        # branch above. Routing here BEFORE the Default-section_input_prompts
        # branch is required because the existence-check there would 404 for
        # virtual keys.
        _upsert_override(section_key, assistant_key, body.enabled)
        return {
            "success": True,
            "section_key": section_key,
            "coding_assistant": assistant_key,
            "enabled": bool(body.enabled),
        }

    if assistant_key == DEFAULT_CODING_ASSISTANT_KEY:
        # Real step, Default: existing path — update section_input_prompts. The
        # existence check is intentionally identical to the pre-change body so
        # this route stays byte-compatible for callers that omit coding_assistant.
        check_sql = (
            f"SELECT COUNT(*) as count FROM {schema}.section_input_prompts "
            f"WHERE section_tag = %s AND coding_assistant = %s"
        )
        existing = execute_query(check_sql, (section_key, DEFAULT_CODING_ASSISTANT_KEY))
        if not existing or existing[0].get('count', 0) == 0:
            raise HTTPException(status_code=404, detail=f"Section tag '{section_key}' not found")

        sql = (
            f"UPDATE {schema}.section_input_prompts SET step_enabled = %s "
            f"WHERE section_tag = %s AND coding_assistant = %s"
        )
        execute_insert(sql, (body.enabled, section_key, DEFAULT_CODING_ASSISTANT_KEY))
        _invalidate_cache()
        return {
            "success": True,
            "section_key": section_key,
            "section_tag": section_key,  # back-compat field for older SPA builds
            "coding_assistant": DEFAULT_CODING_ASSISTANT_KEY,
            "enabled": bool(body.enabled),
            "step_enabled": bool(body.enabled),  # back-compat field
        }

    # Real step, CoDA / Genie: UPSERT override.
    _upsert_override(section_key, assistant_key, body.enabled)
    return {
        "success": True,
        "section_key": section_key,
        "coding_assistant": assistant_key,
        "enabled": bool(body.enabled),
    }


def _seed_visibility_overrides_for_new_section(section_tag: str) -> None:
    """Seed CoDA + Genie Code visibility rows for a brand-new section_tag.

    Called from the POST /config/section-inputs success path when a new Default
    row at version 1 is created. ON CONFLICT DO NOTHING means existing override
    values are never clobbered.
    """
    schema = get_schema()
    sql = f"""
        INSERT INTO {schema}.step_visibility_overrides
            (section_key, coding_assistant, enabled, updated_at, updated_by)
        VALUES
            (%s, 'coda',       TRUE, CURRENT_TIMESTAMP, %s),
            (%s, 'genie-code', TRUE, CURRENT_TIMESTAMP, %s)
        ON CONFLICT (section_key, coding_assistant) DO NOTHING
    """
    try:
        current_user = _get_current_user()
    except Exception:
        current_user = "api"
    try:
        execute_insert(sql, (section_tag, current_user, section_tag, current_user))
    except Exception as e:
        # Non-fatal: the resolver falls back to Default when a row is missing,
        # so a failed seed doesn't break visibility for the new section.
        logger.warning(f"[Visibility] Failed to seed overrides for new section '{section_tag}': {e}")


# =============================================================================
# WORKSHOP PARAMETERS API ENDPOINTS
# =============================================================================
# Workshop parameters are key-value pairs that users can configure via the UI.
# These parameters are available to all section input prompts and are passed
# using {param_key} syntax for variable substitution (e.g., {workspace_url}).
# =============================================================================

class WorkshopParameter(BaseModel):
    """Workshop parameter model"""
    param_id: Optional[int] = Field(None, description="Parameter ID")
    param_key: str = Field(..., description="Unique parameter key used in templates")
    param_label: str = Field(..., description="Display label for the parameter")
    param_value: str = Field(..., description="Current parameter value")
    param_description: Optional[str] = Field(None, description="Description of what this parameter is for")
    param_type: str = Field("text", description="Type hint: text, url, select, number")
    display_order: int = Field(0, description="Display order in UI")
    is_required: bool = Field(False, description="Whether this parameter is required")
    is_active: bool = Field(True, description="Whether this parameter is active")
    allow_session_override: bool = Field(True, description="Whether users can override at session level")


class WorkshopParameterUpdate(BaseModel):
    """Request to update a workshop parameter"""
    param_value: str = Field(..., description="New value for the parameter")


@router.get("/config/workshop-parameters")
async def get_workshop_parameters(response: Response) -> List[WorkshopParameter]:
    """
    Get all workshop parameters.
    These parameters are available to all workflow steps and can be used in
    prompt templates using {param_key} syntax.
    """
    logger.info("[Config API] Fetching workshop parameters")
    
    # Prevent browser caching for fresh data
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    
    schema = get_schema()
    sql = f"""
        SELECT param_id, param_key, param_label, param_value, param_description,
               param_type, display_order, is_required, is_active,
               COALESCE(allow_session_override, TRUE) as allow_session_override
        FROM {schema}.workshop_parameters
        WHERE is_active = TRUE
        ORDER BY display_order, param_key
    """
    
    results = execute_query(sql)
    
    if not results:
        logger.warning("[Database Required] No workshop parameters found. Run setup-lakebase.sh --recreate to seed data.")
        # Return default parameters as fallback
        return [
            WorkshopParameter(
                param_key="workspace_url",
                param_label="Databricks Workspace URL",
                param_value=os.getenv('WORKSPACE_URL', ''),
                param_description="The URL of your Databricks workspace",
                param_type="url",
                display_order=1,
                is_required=True,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="workspace_org_id",
                param_label="Workspace Org ID",
                param_value=os.getenv('WORKSPACE_ORG_ID', ''),
                param_description="The numeric workspace/org ID used in the ?o= query parameter for Databricks workspace URLs",
                param_type="text",
                display_order=1,
                is_required=True,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="default_warehouse",
                param_label="Default SQL Warehouse",
                param_value=os.getenv('DEFAULT_WAREHOUSE', ''),
                param_description="The name of the SQL Warehouse to use for Lakehouse operations",
                param_type="text",
                display_order=2,
                is_required=True,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="lakebase_instance_name",
                param_label="Lakebase Project Name",
                param_value=os.getenv('LAKEBASE_INSTANCE_NAME', ''),
                param_description="The name of the Lakebase Autoscaling project",
                param_type="text",
                display_order=3,
                is_required=True,
                is_active=True,
                allow_session_override=False
            ),
            WorkshopParameter(
                param_key="lakebase_host_name",
                param_label="Lakebase Host Name",
                param_value=os.getenv('LAKEBASE_HOST', ''),
                param_description="The DNS hostname of the Lakebase endpoint",
                param_type="text",
                display_order=4,
                is_required=True,
                is_active=True,
                allow_session_override=False
            ),
            WorkshopParameter(
                param_key="lakehouse_default_catalog",
                param_label="Lakehouse Default Catalog",
                param_value=os.getenv('LAKEBASE_CATALOG', ''),
                param_description="The default Unity Catalog that will be used to create schemas, tables, and other lakehouse objects.",
                param_type="catalog",
                display_order=5,
                is_required=True,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="model_serving_endpoint",
                param_label="Model Serving Endpoint",
                param_value=os.getenv('SERVING_ENDPOINT', ''),
                param_description="The default model serving endpoint for calling LLMs.",
                param_type="endpoint",
                display_order=6,
                is_required=True,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="chapter_3_lakehouse_catalog",
                param_label="Lakehouse Source Catalog",
                param_value="samples",
                param_description="The catalog containing sample data tables used for table metadata extraction.",
                param_type="catalog",
                display_order=7,
                is_required=True,
                is_active=True,
                allow_session_override=False
            ),
            WorkshopParameter(
                param_key="chapter_3_lakehouse_schema",
                param_label="Lakehouse Source Schema",
                param_value="wanderbricks",
                param_description="The schema within the catalog containing sample data tables.",
                param_type="text",
                display_order=8,
                is_required=True,
                is_active=True,
                allow_session_override=False
            ),
            WorkshopParameter(
                param_key="company_brand_url",
                param_label="Company Brand URL",
                param_value="",
                param_description="Full URL to a page with brand colors and assets (e.g. https://www.brandcolorcode.com/ralph-lauren-corporation). When set, UI design prompts will include branding instructions. Leave blank to skip branding.",
                param_type="text",
                display_order=9,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="company_name",
                param_label="Company Display Name",
                param_value="",
                param_description="Company/brand display name extracted from the brand URL at install time. Injected into UI design prompts so the generated app is named and voiced for the brand. Leave blank to skip.",
                param_type="text",
                display_order=9,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="company_primary_color",
                param_label="Company Primary Brand Color",
                param_value="",
                param_description="Primary brand color as a hex string (e.g. #01426A) extracted from the brand URL at install time. Injected into UI design prompts as the app theme's primary color. Leave blank to skip.",
                param_type="text",
                display_order=9,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="company_secondary_color",
                param_label="Company Secondary Brand Color",
                param_value="",
                param_description="Secondary brand color as a hex string extracted from the brand URL at install time. Injected into UI design prompts as the app theme's secondary color. Leave blank to skip.",
                param_type="text",
                display_order=9,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="company_accent_color",
                param_label="Company Accent Brand Color",
                param_value="",
                param_description="Accent brand color as a hex string extracted from the brand URL at install time. Injected into UI design prompts as the app theme's accent color. Leave blank to skip.",
                param_type="text",
                display_order=9,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="company_logo_url",
                param_label="Company Logo URL",
                param_value="",
                param_description="Absolute URL to the company logo extracted from the brand URL at install time. Injected into UI design prompts so the generated app can place the logo in the header/navbar and favicon. Leave blank to skip.",
                param_type="text",
                display_order=9,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="lakebase_uc_catalog_name",
                param_label="Lakebase UC Catalog Name",
                param_value=os.getenv('LAKEBASE_UC_CATALOG', ''),
                param_description="The Unity Catalog catalog name used to register the Lakebase database for read-only access.",
                param_type="catalog",
                display_order=10,
                is_required=True,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="app_name",
                param_label="Databricks App Name",
                param_value=os.getenv('APP_NAME', ''),
                param_description="The name of the Databricks App deployed in the workspace.",
                param_type="text",
                display_order=11,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="lakebase_mode",
                param_label="Lakebase Mode",
                param_value=os.getenv('LAKEBASE_MODE', 'autoscaling'),
                param_description="The Lakebase operating mode: autoscaling (Provisioned Lakebase is retired).",
                param_type="text",
                display_order=12,
                is_required=True,
                is_active=True,
                allow_session_override=False
            ),
            WorkshopParameter(
                param_key="coding_assistants_config",
                param_label="Coding Assistants (visibility, order, recommended)",
                param_value=DEFAULT_CODING_ASSISTANTS_CONFIG_JSON,
                param_description="Ordered array of coding assistants shown on the workflow page. Controls visibility, order, and which are flagged recommended. First recommended becomes Most Recommended.",
                param_type="assistant_config",
                display_order=13,
                is_required=False,
                is_active=True,
                allow_session_override=False
            ),
            # Agent Tool Inputs (Step 39 Agent Tool Selection / agent_tool_selection Tool Plan)
            WorkshopParameter(
                param_key="agent_tool_sql_mcp_enabled",
                param_label="Agent Tool: SQL MCP Enabled",
                param_value="true",
                param_description="Whether to include the SQL MCP tool when generating the agent Tool Plan.",
                param_type="text",
                display_order=14,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="agent_sql_catalog",
                param_label="Agent SQL MCP Catalog",
                param_value="samples",
                param_description="Unity Catalog catalog the agent SQL MCP tool will read from.",
                param_type="catalog",
                display_order=15,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="agent_sql_schema",
                param_label="Agent SQL MCP Schema",
                param_value="wanderbricks",
                param_description="Unity Catalog schema (within agent_sql_catalog) the agent SQL MCP tool will read from.",
                param_type="text",
                display_order=16,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="agent_sql_warehouse_id",
                param_label="Agent SQL MCP Warehouse ID",
                param_value=os.getenv('DEFAULT_WAREHOUSE', ''),
                param_description="SQL warehouse the agent SQL MCP tool will issue read-only queries against.",
                param_type="text",
                display_order=17,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="agent_sql_table_scope",
                param_label="Agent SQL MCP Table Scope",
                param_value="all",
                param_description='Either "all" (the default — every table in the schema, governed by Unity Catalog permissions) or a comma-separated allowlist of fully qualified table names.',
                param_type="text",
                display_order=18,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="agent_tool_genie_enabled",
                param_label="Agent Tool: Genie Enabled",
                param_value="false",
                param_description="Whether to include a Genie tool in the agent Tool Plan.",
                param_type="text",
                display_order=19,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="genie_space_id",
                param_label="Genie Space ID",
                param_value="",
                param_description="ID of an existing Genie Space the agent should call.",
                param_type="text",
                display_order=20,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="agent_tool_vector_search_enabled",
                param_label="Agent Tool: Vector Search Enabled",
                param_value="false",
                param_description="Whether to include a Vector Search tool in the agent Tool Plan.",
                param_type="text",
                display_order=21,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="vs_endpoint",
                param_label="Vector Search Endpoint",
                param_value="",
                param_description="Name of an existing Vector Search endpoint.",
                param_type="text",
                display_order=22,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="vs_index",
                param_label="Vector Search Index",
                param_value="",
                param_description="Fully qualified Vector Search index name (catalog.schema.index).",
                param_type="text",
                display_order=23,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="agent_tool_uc_functions_enabled",
                param_label="Agent Tool: UC Functions Enabled",
                param_value="false",
                param_description="Whether to include UC Function tools in the agent Tool Plan.",
                param_type="text",
                display_order=24,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="uc_function_targets",
                param_label="UC Function Targets",
                param_value="",
                param_description="Comma- or newline-separated list of fully qualified UC function names (catalog.schema.function).",
                param_type="text",
                display_order=25,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="agent_tool_external_mcp_enabled",
                param_label="Agent Tool: External MCP Enabled",
                param_value="false",
                param_description="Whether to include an external MCP server in the agent Tool Plan.",
                param_type="text",
                display_order=26,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="external_mcp_connection",
                param_label="External MCP Connection",
                param_value="",
                param_description="Name of the Unity Catalog connection backing an external MCP server.",
                param_type="text",
                display_order=27,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="databricks_cli_profile",
                param_label="Profile",
                param_value=DEFAULT_DATABRICKS_CLI_PROFILE,
                param_description="Databricks CLI profile name (from ~/.databrickscfg) used for `--profile` flags in generated workflow prompts. Defaults to DEFAULT. Override per-session if you authenticated under a different profile name.",
                param_type="text",
                display_order=28,
                is_required=False,
                is_active=True,
                allow_session_override=True
            ),
            WorkshopParameter(
                param_key="approved_data_sources",
                param_label="Approved Data Sources",
                param_value=DEFAULT_APPROVED_DATA_SOURCES_JSON,
                param_description="Certified Unity Catalog schemas offered on the Insights data step. Users can pick one, explore its tables, and see how their questions would be answered.",
                param_type="data_sources",
                display_order=29,
                is_required=False,
                is_active=True,
                allow_session_override=False
            ),
            WorkshopParameter(
                param_key="idea_studio_version",
                param_label="Idea Studio",
                param_value=_runtime_param_overrides.get("idea_studio_version") or os.getenv("IDEA_STUDIO_VERSION", DEFAULT_IDEA_STUDIO_VERSION),
                param_description="Controls the Idea Studio flow version across the workshop. Version 1 (Classic) is the default; Version 2 (Decision-Guided) adds operational decision triggers, action-linked Genie questions, and measurable Key Results.",
                param_type="idea_studio_version",
                display_order=30,
                is_required=False,
                is_active=True,
                allow_session_override=False
            ),
        ]
    
    # Self-heal: existing deployments that were seeded before these params
    # existed won't have the rows yet. Insert defaults and re-read so the
    # admin UI immediately sees them. Idempotent (ON CONFLICT DO NOTHING).
    needs_reread = False
    if not any(row.get('param_key') == 'coding_assistants_config' for row in results):
        _bootstrap_coding_assistants_config_if_missing()
        needs_reread = True
    if not any(row.get('param_key') == 'databricks_cli_profile' for row in results):
        _bootstrap_databricks_cli_profile_if_missing()
        needs_reread = True
    if not any(row.get('param_key') == 'approved_data_sources' for row in results):
        _bootstrap_approved_data_sources_if_missing()
        needs_reread = True
    if not any(row.get('param_key') == 'idea_studio_version' for row in results):
        _bootstrap_idea_studio_version_if_missing()
        needs_reread = True
    if needs_reread:
        results = execute_query(sql)
    
    return [WorkshopParameter(**row) for row in results]


@router.get("/config/workshop-parameters/{param_key}")
async def get_workshop_parameter(param_key: str) -> WorkshopParameter:
    """
    Get a specific workshop parameter by key.
    """
    logger.info(f"[Config API] Fetching workshop parameter: {param_key}")
    
    schema = get_schema()
    sql = f"""
        SELECT param_id, param_key, param_label, param_value, param_description,
               param_type, display_order, is_required, is_active,
               COALESCE(allow_session_override, TRUE) as allow_session_override
        FROM {schema}.workshop_parameters
        WHERE param_key = %s AND is_active = TRUE
    """
    
    results = execute_query(sql, (param_key,))
    
    if not results:
        raise HTTPException(status_code=404, detail=f"Parameter '{param_key}' not found")
    
    return WorkshopParameter(**results[0])


@router.put("/config/workshop-parameters/{param_key}")
async def update_workshop_parameter(param_key: str, update: WorkshopParameterUpdate) -> Dict[str, Any]:
    """
    Update a workshop parameter value.
    """
    logger.info(f"[Config API] Updating workshop parameter: {param_key} = {update.param_value[:50]}...")
    
    # Shape validation for structured params. Catalog membership is intentionally
    # NOT validated here so the frontend catalog can evolve without backend
    # changes. Unknown ids are filtered out silently by the frontend.
    if param_key == 'coding_assistants_config':
        try:
            parsed = json.loads(update.param_value)
        except (ValueError, TypeError):
            raise HTTPException(status_code=400, detail="coding_assistants_config must be valid JSON")
        if not isinstance(parsed, list):
            raise HTTPException(status_code=400, detail="coding_assistants_config must be a JSON array")
        seen_ids: set = set()
        for i, entry in enumerate(parsed):
            if not isinstance(entry, dict):
                raise HTTPException(status_code=400, detail=f"coding_assistants_config[{i}] must be an object")
            if not isinstance(entry.get('id'), str):
                raise HTTPException(status_code=400, detail=f"coding_assistants_config[{i}].id must be a string")
            if 'recommended' in entry and not isinstance(entry.get('recommended'), bool):
                raise HTTPException(status_code=400, detail=f"coding_assistants_config[{i}].recommended must be a boolean")
            if 'defaultTrack' in entry and entry['defaultTrack'] is not None and not isinstance(entry.get('defaultTrack'), str):
                raise HTTPException(status_code=400, detail=f"coding_assistants_config[{i}].defaultTrack must be a string")
            if entry['id'] in seen_ids:
                raise HTTPException(status_code=400, detail=f"coding_assistants_config has duplicate id '{entry['id']}'")
            seen_ids.add(entry['id'])
    elif param_key == 'idea_studio_version':
        cleaned = (update.param_value or '').strip().lower()
        if cleaned not in ('v1', 'v2'):
            raise HTTPException(status_code=400, detail="idea_studio_version must be 'v1' or 'v2'")
        update.param_value = cleaned
        _runtime_param_overrides['idea_studio_version'] = cleaned

    if not is_lakebase_configured() and param_key == 'idea_studio_version':
        return {
            "success": True,
            "message": f"Parameter '{param_key}' updated successfully",
            "param_key": param_key,
            "param_value": update.param_value,
        }

    schema = get_schema()

    if param_key == 'idea_studio_version':
        _bootstrap_idea_studio_version_if_missing()

    # Check if parameter exists
    check_sql = f"""
        SELECT param_id FROM {schema}.workshop_parameters
        WHERE param_key = %s AND is_active = TRUE
    """
    existing = execute_query(check_sql, (param_key,))
    
    if not existing:
        raise HTTPException(status_code=404, detail=f"Parameter '{param_key}' not found")
    
    # Update the parameter
    update_sql = f"""
        UPDATE {schema}.workshop_parameters
        SET param_value = %s, updated_at = CURRENT_TIMESTAMP
        WHERE param_key = %s AND is_active = TRUE
    """
    
    success = execute_insert(update_sql, (update.param_value, param_key))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to update parameter")
    
    logger.info(f"[Config API] Successfully updated workshop parameter: {param_key}")
    
    return {
        "success": True,
        "message": f"Parameter '{param_key}' updated successfully",
        "param_key": param_key,
        "param_value": update.param_value
    }


@router.delete("/config/workshop-parameters/{param_key}")
async def delete_workshop_parameter(param_key: str) -> Dict[str, Any]:
    """
    Delete a workshop parameter.
    This is a hard delete.
    """
    logger.info(f"[Config API] Deleting workshop parameter: {param_key}")
    
    schema = get_schema()
    
    # Check if parameter exists
    check_sql = f"""
        SELECT param_id FROM {schema}.workshop_parameters
        WHERE param_key = %s
    """
    existing = execute_query(check_sql, (param_key,))
    
    if not existing:
        raise HTTPException(status_code=404, detail=f"Parameter '{param_key}' not found")
    
    # Delete the parameter
    delete_sql = f"""
        DELETE FROM {schema}.workshop_parameters
        WHERE param_key = %s
    """
    
    success = execute_insert(delete_sql, (param_key,))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to delete parameter")
    
    logger.info(f"[Config API] Deleted workshop parameter: {param_key}")
    
    return {
        "success": True,
        "message": f"Parameter '{param_key}' deleted successfully"
    }


@router.get("/config/workshop-parameters-dict")
async def get_workshop_parameters_dict() -> Dict[str, str]:
    """
    Get all workshop parameters as a simple key-value dictionary.
    Useful for template variable substitution.
    """
    params = await get_workshop_parameters(Response())
    return {p.param_key: p.param_value for p in params}


class WorkshopParameterOverrideUpdate(BaseModel):
    """Request to update allow_session_override flag"""
    allow_session_override: bool = Field(..., description="Whether to allow session-level override")


@router.put("/config/workshop-parameters/{param_key}/override")
async def update_workshop_parameter_override(param_key: str, update: WorkshopParameterOverrideUpdate) -> Dict[str, Any]:
    """
    Update whether a workshop parameter can be overridden at session level.
    """
    logger.info(f"[Config API] Updating allow_session_override for {param_key} to {update.allow_session_override}")
    
    schema = get_schema()
    
    # Check parameter exists
    check_sql = f"""
        SELECT param_key FROM {schema}.workshop_parameters WHERE param_key = %s
    """
    existing = execute_query(check_sql, (param_key,))
    
    if not existing:
        raise HTTPException(status_code=404, detail=f"Parameter '{param_key}' not found")
    
    # Update the override flag
    update_sql = f"""
        UPDATE {schema}.workshop_parameters
        SET allow_session_override = %s, updated_at = CURRENT_TIMESTAMP
        WHERE param_key = %s
    """
    
    success = execute_insert(update_sql, (update.allow_session_override, param_key))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to update parameter override setting")
    
    return {
        "success": True,
        "param_key": param_key,
        "allow_session_override": update.allow_session_override
    }


# =============================================================================
# SESSION PARAMETERS API ENDPOINTS
# =============================================================================
# Endpoints for managing session-level parameter overrides.
# Users can override global workshop parameters for their session.
# =============================================================================

class SessionParameterUpdate(BaseModel):
    """Request to update session parameters"""
    parameters: Dict[str, str] = Field(..., description="Key-value map of parameter overrides")


class SessionParameterResponse(BaseModel):
    """Response with effective session parameters"""
    param_key: str
    param_label: str
    param_value: str  # Effective value (session override or global default)
    global_value: str  # Global default value
    is_overridden: bool  # Whether this is a session override
    allow_session_override: bool  # Whether override is allowed
    param_type: str
    param_description: Optional[str] = None


@router.get("/session/{session_id}/parameters")
async def get_session_parameters(session_id: str, response: Response) -> List[SessionParameterResponse]:
    """
    Get effective parameters for a session.
    Returns merged view of global parameters with any session overrides.
    """
    logger.info(f"[Session API] Fetching parameters for session: {session_id}")
    
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    
    schema = get_schema()
    
    # Get global parameters
    global_params = await get_workshop_parameters(response)
    
    # Get session overrides
    session_sql = f"""
        SELECT COALESCE(session_parameters, '{{}}') as session_parameters
        FROM {schema}.sessions
        WHERE session_id = %s
    """
    session_result = execute_query(session_sql, (session_id,))
    
    session_overrides = {}
    if session_result and session_result[0].get('session_parameters'):
        session_overrides = session_result[0]['session_parameters']
        if isinstance(session_overrides, str):
            import json
            session_overrides = json.loads(session_overrides)
    
    # Merge global params with session overrides
    result = []
    for param in global_params:
        is_overridden = param.param_key in session_overrides
        effective_value = session_overrides.get(param.param_key, param.param_value) if is_overridden else param.param_value
        
        result.append(SessionParameterResponse(
            param_key=param.param_key,
            param_label=param.param_label,
            param_value=effective_value,
            global_value=param.param_value,
            is_overridden=is_overridden,
            allow_session_override=param.allow_session_override,
            param_type=param.param_type,
            param_description=param.param_description
        ))
    
    # Append virtual read-only parameters for frontend verification links
    try:
        effective_params = get_effective_workshop_parameters(session_id)
        user_schema_prefix = effective_params.get('user_schema_prefix', '')
        
        session_meta_sql = f"SELECT created_by, use_case, use_case_label FROM {schema}.sessions WHERE session_id = %s"
        session_meta = execute_query(session_meta_sql, (session_id,))
        created_by = (session_meta[0].get('created_by', '') if session_meta else '') or ''
        
        user_app_name = effective_params.get('user_app_name', '')
        if not user_app_name and created_by and '@' in created_by:
            use_case = (
                (effective_params.get('custom_use_case_label') or '').strip()
                or (session_meta[0].get('use_case') or session_meta[0].get('use_case_label') or '')
            )
            user_app_name = derive_user_app_name(created_by, use_case)
        
        for vkey, vlabel, vval in [
            ('created_by', 'Session Owner Email', created_by),
            ('user_schema_prefix', 'User Schema Prefix', user_schema_prefix),
            ('user_app_name', 'User App Name', user_app_name),
        ]:
            if vval:
                result.append(SessionParameterResponse(
                    param_key=vkey,
                    param_label=vlabel,
                    param_value=vval,
                    global_value='',
                    is_overridden=False,
                    allow_session_override=False,
                    param_type='text',
                    param_description=f'Auto-derived: {vlabel}'
                ))
    except Exception as e:
        logger.warning(f"[Session API] Failed to append virtual parameters: {e}")
    
    return result


@router.put("/session/{session_id}/parameters")
async def update_session_parameters(session_id: str, update: SessionParameterUpdate) -> Dict[str, Any]:
    """
    Update session parameter overrides.
    Only parameters with allow_session_override=true can be updated.
    """
    logger.info(f"[Session API] Updating parameters for session: {session_id}")
    
    schema = get_schema()
    
    # Get allowed override keys
    global_params = await get_workshop_parameters(Response())
    allowed_keys = {p.param_key for p in global_params if p.allow_session_override}
    
    # Validate all keys are allowed
    for key in update.parameters.keys():
        if key not in allowed_keys:
            raise HTTPException(
                status_code=400, 
                detail=f"Parameter '{key}' cannot be overridden at session level"
            )
    
    # Get current session parameters
    get_sql = f"""
        SELECT COALESCE(session_parameters, '{{}}') as session_parameters
        FROM {schema}.sessions
        WHERE session_id = %s
    """
    current = execute_query(get_sql, (session_id,))
    
    if not current:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
    
    # Merge with existing overrides
    import json
    current_overrides = current[0].get('session_parameters', {})
    if isinstance(current_overrides, str):
        current_overrides = json.loads(current_overrides) if current_overrides else {}
    
    # Update with new values (or remove if empty string)
    for key, value in update.parameters.items():
        if value.strip():
            current_overrides[key] = value
        elif key in current_overrides:
            del current_overrides[key]
    
    # Save updated parameters
    update_sql = f"""
        UPDATE {schema}.sessions
        SET session_parameters = %s::jsonb, updated_at = CURRENT_TIMESTAMP
        WHERE session_id = %s
    """
    
    success = execute_insert(update_sql, (json.dumps(current_overrides), session_id))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to update session parameters")
    
    return {
        "success": True,
        "session_id": session_id,
        "parameters": current_overrides
    }


@router.delete("/session/{session_id}/parameters/{param_key}")
async def reset_session_parameter(session_id: str, param_key: str) -> Dict[str, Any]:
    """
    Reset a session parameter to global default (remove override).
    """
    logger.info(f"[Session API] Resetting parameter {param_key} for session: {session_id}")
    
    schema = get_schema()
    
    # Get current session parameters
    get_sql = f"""
        SELECT COALESCE(session_parameters, '{{}}') as session_parameters
        FROM {schema}.sessions
        WHERE session_id = %s
    """
    current = execute_query(get_sql, (session_id,))
    
    if not current:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
    
    import json
    current_overrides = current[0].get('session_parameters', {})
    if isinstance(current_overrides, str):
        current_overrides = json.loads(current_overrides) if current_overrides else {}
    
    # Remove the override
    if param_key in current_overrides:
        del current_overrides[param_key]
    
    # Save updated parameters
    update_sql = f"""
        UPDATE {schema}.sessions
        SET session_parameters = %s::jsonb, updated_at = CURRENT_TIMESTAMP
        WHERE session_id = %s
    """
    
    success = execute_insert(update_sql, (json.dumps(current_overrides), session_id))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to reset session parameter")
    
    return {
        "success": True,
        "session_id": session_id,
        "param_key": param_key,
        "message": f"Parameter '{param_key}' reset to global default"
    }


# =============================================================================
# LAKEHOUSE PARAMS API (Chapter 3 - Custom inline override for Step 10)
# =============================================================================

class LakehouseParamsResponse(BaseModel):
    """Response model for lakehouse parameters."""
    catalog: str
    schema_name: str  # Using schema_name to avoid conflict with Pydantic's schema
    is_overridden: bool = False

class LakehouseParamsUpdate(BaseModel):
    """Request model for updating lakehouse parameters."""
    catalog: str
    schema_name: str


@router.get("/session/{session_id}/lakehouse-params")
async def get_lakehouse_params(session_id: str) -> LakehouseParamsResponse:
    """
    Get the effective lakehouse catalog/schema for a session.
    Returns session override if set, otherwise global defaults.
    """
    schema = get_schema()
    
    # Get session parameters
    get_sql = f"""
        SELECT COALESCE(session_parameters, '{{}}') as session_parameters
        FROM {schema}.sessions
        WHERE session_id = %s
    """
    result = execute_query(get_sql, (session_id,))
    
    session_params = {}
    if result:
        import json
        raw = result[0].get('session_parameters', {})
        if isinstance(raw, str):
            session_params = json.loads(raw) if raw else {}
        else:
            session_params = raw or {}
    
    # Get global defaults
    global_params = {}
    params_sql = f"""
        SELECT param_key, param_value
        FROM {schema}.workshop_parameters
        WHERE param_key IN ('chapter_3_lakehouse_catalog', 'chapter_3_lakehouse_schema')
        AND is_active = TRUE
    """
    params_result = execute_query(params_sql, ())
    if params_result:
        for row in params_result:
            global_params[row['param_key']] = row['param_value']
    
    # Determine effective values (session override > global default)
    catalog = session_params.get('chapter_3_lakehouse_catalog', global_params.get('chapter_3_lakehouse_catalog', 'samples'))
    schema_name = session_params.get('chapter_3_lakehouse_schema', global_params.get('chapter_3_lakehouse_schema', 'wanderbricks'))
    is_overridden = 'chapter_3_lakehouse_catalog' in session_params or 'chapter_3_lakehouse_schema' in session_params
    
    return LakehouseParamsResponse(
        catalog=catalog,
        schema_name=schema_name,
        is_overridden=is_overridden
    )


@router.put("/session/{session_id}/lakehouse-params")
async def update_lakehouse_params(session_id: str, update: LakehouseParamsUpdate) -> Dict[str, Any]:
    """
    Update the lakehouse catalog/schema for a session.
    This bypasses the allow_session_override check since it has custom UI.
    """
    logger.info(f"[Session API] Updating lakehouse params for session: {session_id}")
    
    schema = get_schema()
    
    # Get current session parameters
    get_sql = f"""
        SELECT COALESCE(session_parameters, '{{}}') as session_parameters
        FROM {schema}.sessions
        WHERE session_id = %s
    """
    current = execute_query(get_sql, (session_id,))
    
    if not current:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
    
    import json
    current_overrides = current[0].get('session_parameters', {})
    if isinstance(current_overrides, str):
        current_overrides = json.loads(current_overrides) if current_overrides else {}
    
    # Update lakehouse params
    current_overrides['chapter_3_lakehouse_catalog'] = update.catalog
    current_overrides['chapter_3_lakehouse_schema'] = update.schema_name
    
    # Save updated parameters
    update_sql = f"""
        UPDATE {schema}.sessions
        SET session_parameters = %s::jsonb, updated_at = CURRENT_TIMESTAMP
        WHERE session_id = %s
    """
    
    success = execute_insert(update_sql, (json.dumps(current_overrides), session_id))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to update lakehouse parameters")
    
    return {
        "success": True,
        "session_id": session_id,
        "catalog": update.catalog,
        "schema_name": update.schema_name
    }


@router.delete("/session/{session_id}/lakehouse-params")
async def reset_lakehouse_params(session_id: str) -> Dict[str, Any]:
    """
    Reset lakehouse params to global defaults (remove session override).
    """
    logger.info(f"[Session API] Resetting lakehouse params for session: {session_id}")
    
    schema = get_schema()
    
    # Get current session parameters
    get_sql = f"""
        SELECT COALESCE(session_parameters, '{{}}') as session_parameters
        FROM {schema}.sessions
        WHERE session_id = %s
    """
    current = execute_query(get_sql, (session_id,))
    
    if not current:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
    
    import json
    current_overrides = current[0].get('session_parameters', {})
    if isinstance(current_overrides, str):
        current_overrides = json.loads(current_overrides) if current_overrides else {}
    
    # Remove lakehouse param overrides
    current_overrides.pop('chapter_3_lakehouse_catalog', None)
    current_overrides.pop('chapter_3_lakehouse_schema', None)
    
    # Save updated parameters
    update_sql = f"""
        UPDATE {schema}.sessions
        SET session_parameters = %s::jsonb, updated_at = CURRENT_TIMESTAMP
        WHERE session_id = %s
    """
    
    success = execute_insert(update_sql, (json.dumps(current_overrides), session_id))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to reset lakehouse parameters")
    
    return {
        "success": True,
        "session_id": session_id,
        "message": "Lakehouse parameters reset to global defaults"
    }


@router.post("/session/{session_id}/lakehouse-params/auto-from-lakebase")
async def auto_set_lakehouse_params_from_lakebase(session_id: str) -> LakehouseParamsResponse:
    """
    Auto-set lakehouse params from the Lakebase UC catalog registration (Step 9).
    Derives the user's schema name from their email and reads the lakebase_uc_catalog_name
    workshop parameter. Sets both as session-level overrides so Step 10 uses them.
    """
    logger.info(f"[Session API] Auto-setting lakehouse params from Lakebase for session: {session_id}")
    
    schema = get_schema()
    
    # 1. Read session's created_by email and use case info
    session_sql = f"""
        SELECT created_by, COALESCE(session_parameters, '{{}}') as session_parameters,
               use_case_label, use_case
        FROM {schema}.sessions
        WHERE session_id = %s
    """
    session_result = execute_query(session_sql, (session_id,))
    
    if not session_result:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
    
    created_by = session_result[0].get('created_by', '')
    
    # 2. Derive schema name from email + use case
    import re as _re
    _uc_label = session_result[0].get('use_case') or session_result[0].get('use_case_label') or ''
    _uc_slug = _re.sub(r'[^a-z0-9]+', '_', _uc_label.strip().lower()).strip('_') if _uc_label.strip() else 'vibe_coding'
    if created_by and '@' in created_by:
        local_part = created_by.split('@')[0]
        parts = local_part.split('.')
        firstname = parts[0].lower()
        lastinitial = parts[1][0].lower() if len(parts) > 1 and parts[1] else ''
        derived_schema = f"{firstname}_{lastinitial}_{_uc_slug}" if lastinitial else f"{firstname}_{_uc_slug}"
    else:
        derived_schema = f"user_{_uc_slug}"
    
    # 3. Read lakebase_uc_catalog_name from workshop parameters
    param_sql = f"""
        SELECT param_value FROM {schema}.workshop_parameters
        WHERE param_key = 'lakebase_uc_catalog_name' AND is_active = TRUE
    """
    param_result = execute_query(param_sql, ())
    catalog_name = param_result[0]['param_value'] if param_result else 'vibe_coding_workshop_lakebase'
    
    # 4. Update session parameters with lakehouse overrides
    import json
    current_overrides = session_result[0].get('session_parameters', {})
    if isinstance(current_overrides, str):
        current_overrides = json.loads(current_overrides) if current_overrides else {}
    
    current_overrides['chapter_3_lakehouse_catalog'] = catalog_name
    current_overrides['chapter_3_lakehouse_schema'] = derived_schema
    
    update_sql = f"""
        UPDATE {schema}.sessions
        SET session_parameters = %s::jsonb, updated_at = CURRENT_TIMESTAMP
        WHERE session_id = %s
    """
    success = execute_insert(update_sql, (json.dumps(current_overrides), session_id))
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to auto-set lakehouse parameters")
    
    logger.info(f"[Session API] Auto-set lakehouse params: catalog={catalog_name}, schema={derived_schema}")
    
    return LakehouseParamsResponse(
        catalog=catalog_name,
        schema_name=derived_schema,
        is_overridden=True
    )


# =============================================================================
# SESSION MANAGEMENT API ENDPOINTS
# =============================================================================

# Import session functions from lakebase service
try:
    from src.backend.services.lakebase import (
        save_session,
        save_session_merging_gates,
        save_chapter_feedback,
        load_session,
        session_exists,
        delete_session,
        get_user_sessions,
        get_user_default_session,
        delete_user_unsaved_sessions,
        update_step_prompt,
        get_leaderboard,
        get_analytics,
    )
    SESSION_FUNCTIONS_AVAILABLE = True
except ImportError:
    SESSION_FUNCTIONS_AVAILABLE = False
    logger.warning("Session functions not available")
    
    def save_session(*args, **kwargs):
        return False
    def save_session_merging_gates(*args, **kwargs):
        return False
    def load_session(*args, **kwargs):
        return None
    def session_exists(*args, **kwargs):
        return None
    def delete_session(*args, **kwargs):
        return False
    def get_user_sessions(*args, **kwargs):
        return []
    def get_user_default_session(*args, **kwargs):
        return None
    def get_leaderboard(*args, **kwargs):
        return []
    def delete_user_unsaved_sessions(*args, **kwargs):
        return 0
    def update_step_prompt(*args, **kwargs):
        return False


from src.backend.workshop.naming import APP_NAME_STORED_MAX, derive_user_app_name, user_part  # noqa: E402
from src.backend.workshop.gate_merge import _merge_app_gates  # noqa: E402,F401 — one implementation (moved)


# Session Pydantic Models
# Levels whose schema prefix comes from the workshop's lakehouse schema, not the use case.
ACCELERATOR_SCHEMA_LEVELS = ('accelerator', 'genie-accelerator')


def derive_user_schema_prefix(current_user: Optional[str], uc_name: Optional[str], is_accelerator: bool) -> Optional[str]:
    """``<first>_<last initial>_<suffix>``: the suffix is the workshop's lakehouse schema
    on an accelerator level, else the use-case name as a slug; None without either.
    Shared by /session/update-metadata and the MCP track switch."""
    import re as _re
    _user_part = user_part(current_user, '_')
    if is_accelerator:
        _wp = get_workshop_parameters_sync()
        _suffix = _wp.get('chapter_3_lakehouse_schema', 'vibe_coding')
    elif uc_name and uc_name.strip():
        _suffix = _re.sub(r'[^a-z0-9]+', '_', uc_name.strip().lower()).strip('_')
    else:
        _suffix = None
    return f"{_user_part}_{_suffix}" if _suffix else None


def _genie_ontology_mirror(
    include_genie_ontology: Optional[bool], flags: Optional[Dict[str, bool]]
) -> tuple[Dict[str, Any], Optional[Dict[str, bool]]]:
    """Mirror an ontology write over all three keys (D-149).

    The UI hydrates from ``include_genie_ontology``; the engine reads top-level
    ``includeGenieOntology`` over ``flags.includeGenieOntology``. When a request sets
    the snake key or the nested flag, all three get the same value; the snake key
    wins a disagreement. Returns the top-level patch and, when the request carries
    no ``flags`` object, the nested patch to merge into the stored ``flags``.
    """
    nested = flags.get("includeGenieOntology") if flags else None
    if include_genie_ontology is None and nested is None:
        return {}, None
    value = include_genie_ontology if include_genie_ontology is not None else nested
    if include_genie_ontology is not None and nested is not None and nested != include_genie_ontology:
        logger.info(
            "[Session API] Genie Ontology keys disagree: include_genie_ontology=%s flags.includeGenieOntology=%s",
            include_genie_ontology,
            nested,
        )
    patch: Dict[str, Any] = {"include_genie_ontology": value, "includeGenieOntology": value}
    if flags is not None:
        patch["flags"] = {**flags, "includeGenieOntology": value}
        return patch, None
    return patch, {"includeGenieOntology": value}


def _session_param_update_sql(schema: str, merge_flags: bool) -> str:
    """The session_parameters patch; ``merge_flags`` also merges a nested patch into
    the stored ``flags`` object (the second parameter) instead of replacing it."""
    flags_merge = (
        " || jsonb_build_object('flags', CASE WHEN jsonb_typeof(session_parameters->'flags') = 'object'"
        " THEN session_parameters->'flags' ELSE '{}'::jsonb END || %s::jsonb)"
        if merge_flags
        else ""
    )
    return f"""
                    UPDATE {schema}.sessions
                    SET session_parameters = COALESCE(session_parameters, '{{}}'::jsonb) || %s::jsonb{flags_merge},
                        updated_at = CURRENT_TIMESTAMP
                    WHERE session_id = %s
                """


class SessionSaveRequest(BaseModel):
    """Request to save a session"""
    session_id: str = Field(..., description="Session ID")
    industry: Optional[str] = Field(None, description="Selected industry")
    industry_label: Optional[str] = Field(None, description="Industry display label")
    use_case: Optional[str] = Field(None, description="Selected use case")
    use_case_label: Optional[str] = Field(None, description="Use case display label")
    session_name: Optional[str] = Field(None, max_length=100, description="Session name")
    session_description: Optional[str] = Field(None, max_length=500, description="Session description")
    feedback_rating: Optional[str] = Field(None, description="Feedback rating: thumbs_up or thumbs_down")
    feedback_comment: Optional[str] = Field(None, description="Feedback comment")
    workshop_level: Optional[str] = Field(None, description="Workshop level: app-only, app-database, lakehouse, lakehouse-di, end-to-end, accelerator, or genie-accelerator")
    direction: Optional[str] = Field(None, description="Workflow direction: forward or reverse")
    include_lakehouse: Optional[bool] = Field(None, description="Genie Accelerator: include the optional Lakehouse (Bronze -> Gold) block")
    include_genie_ontology: Optional[bool] = Field(None, description="Genie Accelerator: include the optional Genie Ontology block")
    # Engine composition inputs (Phase 3 T3b-2a). Persisted into session_parameters
    # under the exact keys engine._inputs_for / _flags_for read, so GET
    # /api/track/{track}/outline composes the same variant/sub-toggle outline the
    # UI shows. `chain_context` -> top-level `chainContext` (read by _inputs_for);
    # `flags` -> a nested `flags` object (read by _flags_for). Additive: the
    # existing snake_case direction/include_* keys stay for other consumers.
    chain_context: Optional[str] = Field(None, description="Additive-chain context: app | lakehouse | reverse (persisted as session_parameters.chainContext)")
    flags: Optional[Dict[str, bool]] = Field(None, description="Engine composition flags (e.g. includeLakehouse, ai.genie, medallion.bronze) persisted under session_parameters.flags")
    # Workflow view marker (D-143): None leaves the stored value untouched, like the
    # gate fields; anything but technical/insights is a 422.
    view: Optional[Literal["technical", "insights"]] = Field(None, description="Workflow view marker: technical or insights (persisted as session_parameters.view)")
    # Gate write (Phase 3 T5). The SPA writes the COMPLETE App-derived gate set
    # (sectionTags for ALL completed/skipped steps). The legacy numeric progress
    # fields were retired in R4a (writes stopped); a legacy tab may still POST
    # them, but Pydantic's default extra='ignore' drops them.
    # Optional/None (NOT []-default) so an omitting save — composition-only or an
    # older client — leaves the persisted gates untouched (present => server-side
    # MERGE, absent/None => preserve). See `_merge_app_gates`: App-representable
    # gates are authoritative from the App; non-representable stored gates (e.g.
    # MCP-only `use_case_selection`) are add-only preserved so an App write can't
    # re-lock a step whose gate they satisfy.
    completed_gates: Optional[List[str]] = Field(None, description="Complete set of App-completed step sectionTags (server-side merged with non-representable stored gates)")
    skipped_gates: Optional[List[str]] = Field(None, description="Complete set of App-skipped step sectionTags (dual-write; persisted under session_parameters.skipped_gates, same merge)")
    # The gate sets the SPA last received from or wrote to the server (D-12). When
    # present, the merge removes only gates the App saw and dropped; gates added
    # elsewhere (MCP) since then survive. Absent => App-authoritative (old clients).
    base_completed_gates: Optional[List[str]] = Field(None, description="completed_gates as the SPA last saw them (merge base; absent => App-authoritative)")
    base_skipped_gates: Optional[List[str]] = Field(None, description="skipped_gates as the SPA last saw them (merge base; absent => App-authoritative)")
    step_prompts: Dict[int, str] = Field(default_factory=dict, description="Map of step number to generated prompt")


class SessionSaveResponse(BaseModel):
    """Response after saving a session"""
    success: bool = Field(..., description="Whether save succeeded")
    session_id: str = Field(..., description="Session ID that was saved")
    message: str = Field(..., description="Status message")
    share_url: Optional[str] = Field(None, description="Shareable URL for this session")


class SessionLoadResponse(BaseModel):
    """Response when loading a session"""
    success: bool = Field(..., description="Whether load succeeded")
    session_id: str = Field(..., description="Session ID")
    industry: Optional[str] = Field(None)
    industry_label: Optional[str] = Field(None)
    use_case: Optional[str] = Field(None)
    use_case_label: Optional[str] = Field(None)
    session_name: Optional[str] = Field(None)
    session_description: Optional[str] = Field(None)
    feedback_rating: Optional[str] = Field(None)
    feedback_comment: Optional[str] = Field(None)
    prerequisites_completed: bool = Field(False)
    workshop_level: Optional[str] = Field(None, description="Workshop level: app-only, app-database, lakehouse, lakehouse-di, end-to-end, accelerator, or genie-accelerator")
    completed_gates: List[str] = Field(default_factory=list, description="Completed step sectionTags (engine/MCP source of truth for cross-surface numbering)")
    skipped_gates: List[str] = Field(default_factory=list, description="Skipped step sectionTags (surfaced from session_parameters['skipped_gates']; skipped-side mirror of completed_gates for gate-first hydration)")
    step_prompts: Dict[int, str] = Field(default_factory=dict)
    session_parameters: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Session parameter overrides (JSONB)")
    created_by: Optional[str] = Field(None)
    created_at: Optional[str] = Field(None)
    updated_at: Optional[str] = Field(None)
    is_saved: bool = Field(False)
    missing: bool = Field(False, description="The store answered and has no such session (not set when it could not be reached)")
    persisted: bool = Field(True, description="False when this session was not written to the store (e.g. Lakebase unavailable), so progress would not be saved")
    message: str = Field(..., description="Status message")

    @field_validator("prerequisites_completed", "is_saved", mode="before")
    @classmethod
    def _coerce_none_bool_to_false(cls, v: object) -> object:
        # MCP-created sessions can persist NULL for these BOOLEAN columns.
        # Pydantic v2's strict bool rejects None, which 500s the load endpoint
        # and silently drops the SPA back to the default (end-to-end) session —
        # the true cause of the "0/28" resume defect. Coerce None -> False.
        return False if v is None else v


class NewSessionResponse(BaseModel):
    """Response when creating a new session"""
    session_id: str = Field(..., description="New unique session ID")


class FeedbackRequest(BaseModel):
    """Request to submit feedback (works with or without an active Build Studio session)."""
    session_id: Optional[str] = Field(default=None, description="Optional session ID")
    feedback_rating: str = Field(..., description="Rating: thumbs_up or thumbs_down")
    feedback_comment: str = Field(..., description="Comment is required")
    feedback_request_followup: bool = Field(False, description="Whether user requests follow-up support")
    source_area: Optional[str] = Field(default=None, description="App area where feedback was submitted")


_FEEDBACK_RATING_ENUM = {
    "thumbs_up": "thumbs-up",
    "thumbs_down": "thumbs-down",
}
_FEEDBACK_AREA_ENUM = {
    "build-studio",
    "idea-studio",
    "hackathons",
    "leaderboard",
    "learning-academy",
    "library",
    "analytics",
    "config",
    "release-notes",
}


def _feedback_telemetry_ua(rating: str, source_area: Optional[str], followup: bool) -> str:
    from src.backend.identity import build_user_agent

    action = _FEEDBACK_RATING_ENUM.get((rating or "").strip().lower(), "rated")
    area = (source_area or "").strip().lower()
    if area not in _FEEDBACK_AREA_ENUM:
        area = "app"
    detail = f"{area}-followup" if followup else area
    return build_user_agent(feature="feedback", action=action, detail=detail)


async def _emit_feedback_telemetry(rating: str, source_area: Optional[str], followup: bool) -> None:
    """Best-effort, fail-open SDK ping carrying bounded feature/feedback User-Agent into system.access.audit."""
    try:
        client = get_workspace_client()
        if not client:
            return
        ua = _feedback_telemetry_ua(rating, source_area, followup)
        await asyncio.to_thread(
            lambda: client.api_client.do(
                method="GET",
                path="/api/2.0/preview/scim/v2/Me",
                headers={"User-Agent": ua},
            )
        )
    except Exception as e:
        logger.debug(f"[Feedback] Telemetry ping skipped: {type(e).__name__}")


class UpdateStepPromptRequest(BaseModel):
    """Request to update a step's generated prompt"""
    session_id: str = Field(..., description="Session ID")
    step_number: int = Field(..., ge=1, le=30, description="Step number (1-30)")
    prompt_text: str = Field(..., description="Generated prompt text")
    workshop_level: Optional[str] = Field(None, description="Workshop level to save with this update")
    truncated: Optional[bool] = Field(None, description="Whether this output was cut off at the token limit (recorded for the steps in TRUNCATION_FLAG_STEPS; absent leaves the stored flag untouched)")


# Steps whose "output was cut off at the token limit" flag is persisted with the
# prompt, as session_parameters[<key>]. Step 20 (Iterate & Enhance) feeds step 21.
TRUNCATION_FLAG_STEPS: Dict[int, str] = {20: "truncated_step_20"}


class SessionListItem(BaseModel):
    """Summary of a session for list display"""
    session_id: str
    session_name: Optional[str]
    session_description: Optional[str]
    industry: Optional[str]
    industry_label: Optional[str]
    use_case: Optional[str]
    use_case_label: Optional[str]
    # Gate-derived count of canonical GLOBAL completed steps (T5 R3/R4b). Surfaced
    # server-side (the leaderboard's completed_step_count way) so the session list
    # can show progress from the gate set alone. Optional so a cached/older-shape
    # dict that omits it still constructs (Pydantic v2 extra='ignore' otherwise
    # strips an undeclared field before the client ever sees it).
    completed_step_count: Optional[int] = None
    feedback_rating: Optional[str]
    created_at: Optional[str]
    updated_at: Optional[str]
    is_saved: bool


def _get_session_user(request: Request) -> str:
    """
    Get the current user email from Databricks OAuth context.
    """
    # Try various header names that Databricks Apps might use
    header_names = [
        "x-forwarded-email",
        "x-forwarded-user",
        "x-databricks-user-email",
        "x-databricks-user",
        "x-user-email",
        "x-user-id",
    ]
    
    for header in header_names:
        user = request.headers.get(header, "")
        if user and "@" in user:
            logger.info(f"Found user email from header '{header}': {user}")
            return user
    
    # Fallback to PGUSER (auto-injected by Lakebase resource link)
    pg_user = os.getenv("PGUSER", "")
    if pg_user and "@" in pg_user:
        return pg_user
    
    logger.warning("Could not determine user email from headers or PGUSER, using 'unknown'")
    return "unknown"


@router.get("/session/new")
async def create_new_session(request: Request) -> NewSessionResponse:
    """
    Create a new unique session ID and persist it to Lakebase with default values.
    Called when user explicitly wants a fresh new session.
    
    IMPORTANT: This ensures only ONE unsaved "New Session" per user exists at any time.
    Any existing "New Session" for this user will be deleted first.
    """
    session_id = str(uuid.uuid4())
    logger.info(f"[Session API] Creating new session: {session_id}")
    
    # Get the current user
    created_by = _get_session_user(request)
    
    # CLEANUP: Delete any existing unsaved "New Session" for this user
    # This ensures only ONE unsaved session per user at any time
    try:
        deleted_count = delete_user_unsaved_sessions(created_by)
        if deleted_count > 0:
            logger.info(f"[Session API] Cleaned up {deleted_count} old unsaved session(s) for user: {created_by}")
    except Exception as e:
        logger.warning(f"[Session API] Error cleaning up old sessions: {e}")
    
    # Persist the new session with default values
    try:
        success = save_session(
            session_id=session_id,
            session_name="New Session",
            created_by=created_by,
        )
        if success:
            logger.info(f"[Session API] Session {session_id} persisted (user: {created_by})")
        else:
            logger.warning(f"[Session API] Failed to persist session {session_id}")
    except Exception as e:
        logger.error(f"[Session API] Error persisting new session {session_id}: {e}")
    
    return NewSessionResponse(session_id=session_id)


@router.get("/session/default")
async def get_or_create_default_session(request: Request) -> SessionLoadResponse:
    """
    Get the user's default unsaved session, or create one if none exists.
    This allows users to continue where they left off without explicitly saving.
    
    Also cleans up orphan unsaved sessions so only ONE unsaved session per user exists.
    """
    created_by = _get_session_user(request)
    logger.info(f"[Session API] Getting default session for user: {created_by}")
    
    try:
        session_data = get_user_default_session(created_by)
        
        if session_data:
            session_id = session_data['session_id']
            completed_gates = session_data.get("completed_gates") or []
            prereqs = session_data.get("prerequisites_completed")
            prerequisites_completed = prereqs if prereqs is not None else False

            logger.info(f"[Session API] Found existing default session: {session_id}, completed_gates={len(completed_gates)}")
            
            # Clean up orphan unsaved sessions, keeping only this one
            try:
                deleted_count = delete_user_unsaved_sessions(created_by, keep_session_id=session_id)
                if deleted_count > 0:
                    logger.info(f"[Session API] Cleaned up {deleted_count} orphan unsaved session(s) for user: {created_by}")
            except Exception as cleanup_err:
                logger.warning(f"[Session API] Error cleaning up orphan sessions: {cleanup_err}")
            
            return SessionLoadResponse(
                success=True,
                session_id=session_id,
                industry=session_data.get("industry"),
                industry_label=session_data.get("industry_label"),
                use_case=session_data.get("use_case"),
                use_case_label=session_data.get("use_case_label"),
                session_name=session_data.get("session_name"),
                session_description=session_data.get("session_description"),
                feedback_rating=session_data.get("feedback_rating"),
                feedback_comment=session_data.get("feedback_comment"),
                prerequisites_completed=prerequisites_completed,
                workshop_level=session_data.get("workshop_level", "300"),
                completed_gates=completed_gates,
                # skipped_gates lives in session_parameters (the write path patches
                # it there); surface it top-level, symmetric to completed_gates, so
                # the App can hydrate skipped steps gate-first (PR3b′).
                skipped_gates=(session_data.get("session_parameters") or {}).get("skipped_gates") or [],
                step_prompts=session_data.get("step_prompts") or {},
                session_parameters=session_data.get("session_parameters") or {},
                created_by=session_data.get("created_by"),
                created_at=session_data.get("created_at"),
                updated_at=session_data.get("updated_at"),
                is_saved=False,  # Default session is never "saved"
                message="Session loaded successfully",
            )
    except Exception as e:
        logger.error(f"[Session API] Error getting default session: {e}")
    
    # No existing session found - create a new one (first time user)
    session_id = str(uuid.uuid4())
    logger.info(f"[Session API] No existing session found. Creating new default session: {session_id}")
    
    persisted = False
    try:
        success = save_session(
            session_id=session_id,
            session_name="New Session",
            created_by=created_by,
        )
        persisted = bool(success)
        if success:
            logger.info(f"[Session API] New default session {session_id} created for user: {created_by}")
        else:
            logger.warning(f"[Session API] Failed to create default session {session_id}")
    except Exception as e:
        logger.error(f"[Session API] Error creating default session: {e}")
    
    # Return new empty session
    return SessionLoadResponse(
        success=True,
        session_id=session_id,
        session_name="New Session",
        prerequisites_completed=False,
        workshop_level="300",
        step_prompts={},
        created_by=created_by,
        is_saved=False,
        persisted=persisted,
        message="New session created",
    )


@router.post("/session/save")
async def save_session_endpoint(request_body: SessionSaveRequest, request: Request) -> SessionSaveResponse:
    """
    Save session to Lakebase.
    Returns a shareable URL with the session ID.
    """
    try:
        current_user = _get_session_user(request)
        logger.info(f"[Session API] Saving session {request_body.session_id} by {current_user}")
        
        # Get base URL for share link
        forwarded_host = request.headers.get("x-forwarded-host")
        host_header = request.headers.get("host")
        
        if forwarded_host:
            protocol = request.headers.get("x-forwarded-proto", "https")
            base_url = f"{protocol}://{forwarded_host}"
        elif host_header and "localhost" not in host_header:
            protocol = "https" if request.url.scheme == "https" else "http"
            base_url = f"{protocol}://{host_header}"
        else:
            base_url = str(request.base_url).rstrip("/")
        
        # Gate dual-write (T5 PR3a): MERGE-on-present / PRESERVE-on-absent for both
        # completed_gates (column) and skipped_gates (session_parameters). When the
        # request carries either, the stored gates are read under FOR UPDATE, merged
        # (`_merge_app_gates` add-only preserves non-representable stored gates, e.g.
        # MCP `use_case_selection`) and written in ONE transaction, so a concurrent
        # MCP gate write cannot be lost between read and write. Runs off the event
        # loop; to_thread copies contextvars (OBO/user context unchanged).
        if request_body.completed_gates is not None or request_body.skipped_gates is not None:
            success = await asyncio.to_thread(
                save_session_merging_gates,
                request_body.session_id,
                app_completed_gates=request_body.completed_gates,
                app_skipped_gates=request_body.skipped_gates,
                base_completed_gates=request_body.base_completed_gates,
                base_skipped_gates=request_body.base_skipped_gates,
                industry=request_body.industry,
                industry_label=request_body.industry_label,
                use_case=request_body.use_case,
                use_case_label=request_body.use_case_label,
                session_name=request_body.session_name or "Saved Session",
                session_description=request_body.session_description,
                feedback_rating=request_body.feedback_rating,
                feedback_comment=request_body.feedback_comment,
                workshop_level=request_body.workshop_level,
                step_prompts=request_body.step_prompts,
                created_by=current_user,
            )
        else:
            # Save to Lakebase
            success = save_session(
                session_id=request_body.session_id,
                industry=request_body.industry,
                industry_label=request_body.industry_label,
                use_case=request_body.use_case,
                use_case_label=request_body.use_case_label,
                session_name=request_body.session_name or "Saved Session",
                session_description=request_body.session_description,
                feedback_rating=request_body.feedback_rating,
                feedback_comment=request_body.feedback_comment,
                workshop_level=request_body.workshop_level,
                completed_gates=None,  # None => COALESCE preserves
                step_prompts=request_body.step_prompts,
                created_by=current_user,
            )

        # Persist direction / include_lakehouse / include_genie_ontology in session_parameters if provided
        # (skipped_gates is written inside the locked gate transaction above).
        _save_param_patch = {}
        if request_body.direction:
            _save_param_patch["direction"] = request_body.direction
        if request_body.include_lakehouse is not None:
            _save_param_patch["include_lakehouse"] = request_body.include_lakehouse
        if request_body.include_genie_ontology is not None:
            _save_param_patch["include_genie_ontology"] = request_body.include_genie_ontology
        # Engine composition inputs (Phase 3 T3b-2a) — mirror the update-metadata
        # path so a full save also persists chainContext + flags for GET /outline.
        if request_body.chain_context is not None:
            _save_param_patch["chainContext"] = request_body.chain_context
        if request_body.flags is not None:
            _save_param_patch["flags"] = request_body.flags
        if request_body.view is not None:
            _save_param_patch["view"] = request_body.view
        _ontology_patch, _flags_patch = _genie_ontology_mirror(
            request_body.include_genie_ontology, request_body.flags
        )
        _save_param_patch.update(_ontology_patch)
        if success and _save_param_patch:
            try:
                _sql_params = [json.dumps(_save_param_patch)]
                if _flags_patch is not None:
                    _sql_params.append(json.dumps(_flags_patch))
                execute_insert(
                    _session_param_update_sql(get_schema(), _flags_patch is not None),
                    (*_sql_params, request_body.session_id),
                )
            except Exception as e:
                logger.warning(f"[Session API] Failed to persist session params: {e}")
        
        if success:
            share_url = f"{base_url}?sessionId={request_body.session_id}"
            logger.info(f"[Session API] Session {request_body.session_id} saved successfully")
            
            return SessionSaveResponse(
                success=True,
                session_id=request_body.session_id,
                message="Session saved successfully",
                share_url=share_url,
            )
        else:
            raise HTTPException(status_code=500, detail="Failed to save session")
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[Session API] Error saving session: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error saving session: {str(e)}")


@router.get("/session/{session_id}")
async def load_session_endpoint(session_id: str) -> SessionLoadResponse:
    """
    Load session from Lakebase by session ID.
    Used when opening a shared URL with ?sessionId=xxx
    """
    try:
        session_data = load_session(session_id)
        
        if session_data:
            logger.info(f"[Session API] Session {session_id} loaded successfully")
            
            return SessionLoadResponse(
                success=True,
                session_id=session_id,
                industry=session_data.get("industry"),
                industry_label=session_data.get("industry_label"),
                use_case=session_data.get("use_case"),
                use_case_label=session_data.get("use_case_label"),
                session_name=session_data.get("session_name"),
                session_description=session_data.get("session_description"),
                feedback_rating=session_data.get("feedback_rating"),
                feedback_comment=session_data.get("feedback_comment"),
                # Columns can hold NULL for sessions that were created but never set up.
                prerequisites_completed=bool(session_data.get("prerequisites_completed")),
                workshop_level=session_data.get("workshop_level", "300"),
                completed_gates=session_data.get("completed_gates") or [],
                # skipped_gates lives in session_parameters (the write path patches
                # it there); surface it top-level, symmetric to completed_gates, so
                # the App can hydrate skipped steps gate-first (PR3b′).
                skipped_gates=(session_data.get("session_parameters") or {}).get("skipped_gates") or [],
                step_prompts=session_data.get("step_prompts") or {},
                session_parameters=session_data.get("session_parameters") or {},
                created_by=session_data.get("created_by"),
                created_at=session_data.get("created_at"),
                updated_at=session_data.get("updated_at"),
                is_saved=bool(session_data.get("is_saved")),
                message="Session loaded successfully",
            )
        else:
            logger.warning(f"[Session API] Session {session_id} not found")
            return SessionLoadResponse(
                success=False,
                session_id=session_id,
                is_saved=False,
                missing=session_exists(session_id) is False,
                message="Session not found. It may have been deleted or never saved.",
            )
            
    except Exception as e:
        logger.error(f"[Session API] Error loading session {session_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Error loading session: {str(e)}")


# =============================================================================
# TRACK OUTLINE (Phase 3 T1) — thin transport over engine.outline
# =============================================================================
# A pure adapter: it resolves a track, rebuilds the engine SessionState through
# the SAME shared builder the MCP server uses (number->gate backfill included),
# and returns engine.outline verbatim. Zero workshop logic lives here, and it
# imports the workshop package (never mcp_server) so the FastMCP app stays out
# of the REST layer. Flat MCP parity: no section grouping/metadata (DECISION-T1-2).

class TrackOutlineItem(BaseModel):
    """Mirror of mcp_server.OutlineItem — the exact flat wire shape (extra=forbid)."""
    model_config = ConfigDict(extra="forbid")

    sectionTag: str
    title: str
    status: Literal["done", "current", "locked", "skipped"]
    execution: str
    required: bool


class TrackOutlineResponse(BaseModel):
    """Flat MCP-parity payload: resolved track, echoed session id, ordered outline."""
    track: str = Field(..., description="Resolved track id (a manifest track key)")
    session_id: Optional[str] = Field(None, description="Echo of the requested session id")
    outline: List[TrackOutlineItem] = Field(default_factory=list)


@router.get("/track/{track}/outline")
async def get_track_outline(
    track: str, session_id: Optional[str] = None
) -> TrackOutlineResponse:
    """Return the ordered step outline for a track, as engine.outline computes it.

    Track resolution (DECISION-T1-1): an explicit ``{track}`` that is a valid
    manifest track key is used directly (the client asked for it). The documented
    sentinel ``auto`` — and any other non-track value — resolves the track from the
    loaded session via ``resolve_track`` (which tolerates legacy workshop_level
    None/'300'). With no session to resolve against, a non-track path is a 404.

    A ``session_id`` that is PROVIDED but cannot be loaded is a 404 for BOTH the
    explicit and auto paths (symmetric) — the route never serves a fresh outline
    while echoing a session id that failed to load. The fresh-outline 200 applies
    only when ``session_id`` was omitted entirely.
    """
    from src.backend.workshop import engine
    from src.backend.workshop.state import build_session_state
    from src.backend.workshop.track_resolution import is_track, resolve_track

    record = None
    if session_id:
        try:
            record = load_session(session_id)
        except Exception as e:  # never surface a load error as a 500 for a read
            logger.warning(f"[Track Outline] load_session failed for {session_id}: {e}")
            record = None
        if record is None:
            # A session_id was PROVIDED but could not be loaded. Symmetric with the
            # auto path: never serve a misleading fresh/all-locked outline while
            # echoing a session id that failed to load. (The T1-B8 no-session 200
            # path only applies when session_id was not provided at all.)
            raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")

    if is_track(track):
        resolved = track  # explicit client request wins
    elif record is not None:
        resolved = resolve_track(record)  # 'auto' / any non-track value
    else:
        # Nothing to resolve against — an unknown track with no session.
        raise HTTPException(status_code=404, detail=f"Unknown track '{track}'")

    # resolved is guaranteed a valid manifest key here (explicit or resolve_track),
    # but guard defensively so a future resolver change can never 500 the route.
    if not is_track(resolved):
        raise HTTPException(status_code=404, detail=f"Unknown track '{track}'")

    state = build_session_state(record, resolved) if record is not None else engine.SessionState()
    outline = [asdict(item) for item in engine.outline(resolved, state)]
    return TrackOutlineResponse(track=resolved, session_id=session_id, outline=outline)


# --- Additive preview sibling (Phase 3 T4a) ----------------------------------
# The /config/test-scenario dev sandbox needs the engine's ordered outline for a
# track composed from the params the user is *previewing* (direction + AI/medallion
# + genie sub-toggle flags) WITHOUT creating or touching a session. This POST is a
# strict SIBLING to GET /track/{track}/outline above: it does NOT overload or change
# that session-only route. It never loads or persists a session, never touches the
# database, and never resolves 'auto' — the caller always passes an explicit track.
# It builds a fresh, EPHEMERAL engine.SessionState from the inline composition
# inputs (mirroring the exact session_parameters shape the persisted save path
# writes — top-level `direction` read by engine._inputs_for; nested `flags` read by
# engine._flags_for) and returns engine.outline verbatim. The arbitrary client-side
# disabled-tag filtering (per-assistant hides, cleanup/iterate tail sections) stays
# CLIENT-SIDE in the sandbox exactly as it does in the production read path
# (orderedSectionsForRead) — it is not an engine concern and is not sent here.

class TrackOutlinePreviewRequest(BaseModel):
    """Inline composition inputs for the ephemeral (session-less) outline preview.

    ``direction`` selects the reverse variant on variant-having tracks (end-to-end
    + the four reverse-* tracks bake reverse as their default); it is read by
    engine._inputs_for. ``flags`` are the AI-module / medallion / genie sub-toggles
    (ai.*/medallion.* + includeLakehouse/includeGenieOntology) read by
    engine._flags_for. Both are optional — an absent input yields the track's baked
    default composition, identical to a fresh session."""
    model_config = ConfigDict(extra="forbid")

    direction: Optional[Literal["forward", "reverse"]] = Field(
        None, description="Workflow direction; selects the reverse variant where a track has one"
    )
    flags: Optional[Dict[str, bool]] = Field(
        None, description="Engine composition flags (ai.*/medallion.* + includeLakehouse/includeGenieOntology)"
    )


@router.post("/track/{track}/outline/preview")
async def preview_track_outline(
    track: str, request_body: TrackOutlinePreviewRequest
) -> TrackOutlineResponse:
    """Return engine.outline for an EPHEMERAL, UNPERSISTED composition (Phase 3 T4a).

    Sibling to GET /track/{track}/outline. Unlike that route this one takes NO
    session id, loads NO session, and writes NOTHING: it builds a bare
    engine.SessionState carrying only the inline direction + flags, then returns the
    same flat engine.outline payload. ``track`` must be an explicit, valid manifest
    track key (no 'auto' resolution — there is no session to resolve against); any
    other value is a 404.
    """
    from src.backend.workshop import engine
    from src.backend.workshop.track_resolution import is_track

    if not is_track(track):
        raise HTTPException(status_code=404, detail=f"Unknown track '{track}'")

    # Mirror the persisted session_parameters shape (routes.py save path): top-level
    # `direction` (engine._inputs_for) + nested `flags` (engine._flags_for). No DB,
    # no session-id, no persist — this SessionState lives only for this call.
    session_parameters: Dict[str, Any] = {}
    if request_body.direction is not None:
        session_parameters["direction"] = request_body.direction
    if request_body.flags is not None:
        session_parameters["flags"] = request_body.flags

    state = engine.SessionState(session_parameters=session_parameters)
    outline = [asdict(item) for item in engine.outline(track, state)]
    return TrackOutlineResponse(track=track, session_id=None, outline=outline)


@router.delete("/session/{session_id}")
async def delete_session_endpoint(session_id: str):
    """Delete a session from Lakebase"""
    try:
        success = delete_session(session_id)
        
        if success:
            logger.info(f"[Session API] Session {session_id} deleted")
            return {"success": True, "message": "Session deleted"}
        else:
            raise HTTPException(status_code=500, detail="Failed to delete session")
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[Session API] Error deleting session: {e}")
        raise HTTPException(status_code=500, detail=f"Error deleting session: {str(e)}")


@router.post("/session/update-step")
async def update_step_prompt_endpoint(request_body: UpdateStepPromptRequest) -> Dict[str, Any]:
    """
    Update a specific step's generated prompt for a session.
    Called after each prompt generation.
    Also saves workshop_level if provided (piggybacks on progress saves).
    """
    try:
        success = update_step_prompt(
            session_id=request_body.session_id,
            step_number=request_body.step_number,
            prompt_text=request_body.prompt_text,
            workshop_level=request_body.workshop_level,
        )
        
        flag_key = TRUNCATION_FLAG_STEPS.get(request_body.step_number)
        # An emptied prompt (e.g. cleared by an idea update) is no longer truncated.
        truncated = False if not request_body.prompt_text else request_body.truncated
        if success and flag_key and truncated is not None:
            if not execute_insert(
                _session_param_update_sql(get_schema(), False),
                (json.dumps({flag_key: truncated}), request_body.session_id),
            ):
                logger.warning(
                    f"[Session API] Saved step {request_body.step_number} for session {request_body.session_id} "
                    f"but not its truncation flag"
                )
                return {"success": False, "message": f"Step {request_body.step_number} prompt saved, but its truncation flag could not be saved"}

        if success:
            logger.info(f"[Session API] Updated step {request_body.step_number} for session {request_body.session_id}")
            return {"success": True, "message": f"Step {request_body.step_number} prompt saved"}
        else:
            return {"success": False, "message": "Failed to update step prompt (Lakebase may not be configured)"}
            
    except Exception as e:
        logger.error(f"[Session API] Error updating step prompt: {e}")
        return {"success": False, "message": str(e)}


class SessionUpdateMetadataRequest(BaseModel):
    """Request to update session metadata (industry/use case selection)"""
    session_id: str = Field(..., description="Session ID")
    industry: Optional[str] = Field(None, description="Selected industry")
    industry_label: Optional[str] = Field(None, description="Industry display label")
    use_case: Optional[str] = Field(None, description="Selected use case")
    use_case_label: Optional[str] = Field(None, description="Use case display label")
    prerequisites_completed: Optional[bool] = Field(None, description="Whether prerequisites are completed")
    workshop_level: Optional[str] = Field(None, description="Workshop level: app-only, app-database, lakehouse, lakehouse-di, end-to-end, accelerator, or genie-accelerator")
    # Gate write (Phase 3 T5) — see SessionSaveRequest for the contract. The legacy
    # numeric progress fields were retired in R4a (writes stopped); a legacy tab
    # may still POST them, but Pydantic's default extra='ignore' drops them.
    # Optional/None on this partial-update path so an
    # update that carries no gates (e.g. an industry-only save) leaves the persisted
    # gates untouched (COALESCE for the column, no patch key for skipped_gates).
    # When present they MUST be the complete set.
    completed_gates: Optional[List[str]] = Field(None, description="Complete set of completed step sectionTags")
    skipped_gates: Optional[List[str]] = Field(None, description="Complete set of skipped step sectionTags (persisted under session_parameters.skipped_gates)")
    # Merge bases (D-12) — see SessionSaveRequest.
    base_completed_gates: Optional[List[str]] = Field(None, description="completed_gates as the SPA last saw them (merge base; absent => App-authoritative)")
    base_skipped_gates: Optional[List[str]] = Field(None, description="skipped_gates as the SPA last saw them (merge base; absent => App-authoritative)")
    custom_use_case_label: Optional[str] = Field(None, max_length=30, description="User-edited use case name override")
    custom_use_case_description: Optional[str] = Field(None, description="User-edited use case description override")
    level_explicitly_selected: Optional[bool] = Field(None, description="Whether the user explicitly clicked a level button")
    company_brand_url: Optional[str] = Field(None, description="URL to company brand colors/assets page")
    direction: Optional[str] = Field(None, description="Workflow direction: forward or reverse")
    coding_assistant: Optional[str] = Field(None, description="Selected coding assistant: cursor, copilot, or vscode")
    include_lakehouse: Optional[bool] = Field(None, description="Genie Accelerator: include the optional Lakehouse (Bronze -> Gold) block")
    include_genie_ontology: Optional[bool] = Field(None, description="Genie Accelerator: include the optional Genie Ontology block")
    # Engine composition inputs (Phase 3 T3b-2a) — see SessionSaveRequest for the
    # rationale. Persisted alongside the snake_case keys so GET /outline reflects
    # the UI's climb / reverse / AI+medallion / genie-opt-in state.
    chain_context: Optional[str] = Field(None, description="Additive-chain context: app | lakehouse | reverse (persisted as session_parameters.chainContext)")
    flags: Optional[Dict[str, bool]] = Field(None, description="Engine composition flags (e.g. includeLakehouse, ai.genie, medallion.bronze) persisted under session_parameters.flags")
    # Workflow view marker (D-143): None leaves the stored value untouched, like the
    # gate fields; anything but technical/insights is a 422.
    view: Optional[Literal["technical", "insights"]] = Field(None, description="Workflow view marker: technical or insights (persisted as session_parameters.view)")


@router.post("/session/update-metadata")
async def update_session_metadata_endpoint(request_body: SessionUpdateMetadataRequest, request: Request) -> Dict[str, Any]:
    """
    Update session metadata (industry/use case selection, completed steps) without full save.
    This is called when user selects industry/use case or completes steps to track their progress.
    Also handles custom use case overrides stored in session_parameters JSONB.
    """
    try:
        current_user = _get_session_user(request)
        
        # Defensive: log exactly which fields are being sent
        _updating = [k for k, v in {
            'industry': request_body.industry, 'use_case': request_body.use_case,
            'workshop_level': request_body.workshop_level,
            'prerequisites_completed': request_body.prerequisites_completed,
            'completed_gates': request_body.completed_gates,
            'skipped_gates': request_body.skipped_gates,
        }.items() if v is not None]
        logger.info(f"[Session API] Updating metadata for session {request_body.session_id}: fields={_updating}")

        # Gate write (T5): MERGE-on-present / PRESERVE-on-absent, symmetric
        # for completed_gates (column) and skipped_gates (session_parameters). When
        # the request carries either, the stored gates are read under FOR UPDATE,
        # merged (`_merge_app_gates` add-only preserves non-representable stored
        # gates, e.g. MCP `use_case_selection`, which the App can't represent as
        # numbers and would otherwise destroy — re-locking any step whose
        # requiresGate they satisfy) and written in ONE transaction, so a concurrent
        # MCP gate write cannot be lost between read and write. Runs off the event
        # loop; to_thread copies contextvars (OBO/user context unchanged).
        if request_body.completed_gates is not None or request_body.skipped_gates is not None:
            success = await asyncio.to_thread(
                save_session_merging_gates,
                request_body.session_id,
                app_completed_gates=request_body.completed_gates,
                app_skipped_gates=request_body.skipped_gates,
                base_completed_gates=request_body.base_completed_gates,
                base_skipped_gates=request_body.base_skipped_gates,
                industry=request_body.industry,
                industry_label=request_body.industry_label,
                use_case=request_body.use_case,
                use_case_label=request_body.use_case_label,
                created_by=current_user,
                prerequisites_completed=request_body.prerequisites_completed,
                workshop_level=request_body.workshop_level,
            )
        else:
            success = save_session(
                session_id=request_body.session_id,
                industry=request_body.industry,
                industry_label=request_body.industry_label,
                use_case=request_body.use_case,
                use_case_label=request_body.use_case_label,
                created_by=current_user,
                prerequisites_completed=request_body.prerequisites_completed,
                workshop_level=request_body.workshop_level,
                completed_gates=None,  # None => COALESCE preserves
            )

        # Store custom use case overrides and derive user_schema_prefix
        # (skipped_gates is written inside the locked gate transaction above).
        _session_param_patch = {}

        if request_body.custom_use_case_label is not None:
            _session_param_patch['custom_use_case_label'] = request_body.custom_use_case_label
        if request_body.custom_use_case_description is not None:
            _session_param_patch['custom_use_case_description'] = request_body.custom_use_case_description
        if request_body.level_explicitly_selected is not None:
            _session_param_patch['level_explicitly_selected'] = request_body.level_explicitly_selected
        if request_body.company_brand_url is not None:
            _session_param_patch['company_brand_url'] = request_body.company_brand_url
        if request_body.direction is not None:
            _session_param_patch['direction'] = request_body.direction
        if request_body.coding_assistant is not None:
            _session_param_patch['coding_assistant'] = request_body.coding_assistant
        if request_body.include_lakehouse is not None:
            _session_param_patch['include_lakehouse'] = request_body.include_lakehouse
        if request_body.include_genie_ontology is not None:
            _session_param_patch['include_genie_ontology'] = request_body.include_genie_ontology
        # Engine composition inputs (Phase 3 T3b-2a): persist under the exact keys
        # engine._inputs_for (top-level chainContext) and _flags_for (nested flags)
        # read, so GET /outline mirrors the UI. The JSONB `||` merge replaces the
        # `flags` object wholesale — the SPA sends the complete flag set each save.
        if request_body.chain_context is not None:
            _session_param_patch['chainContext'] = request_body.chain_context
        if request_body.flags is not None:
            _session_param_patch['flags'] = request_body.flags
        if request_body.view is not None:
            _session_param_patch['view'] = request_body.view
        _ontology_patch, _flags_patch = _genie_ontology_mirror(
            request_body.include_genie_ontology, request_body.flags
        )
        _session_param_patch.update(_ontology_patch)

        # Derive user_schema_prefix from email + use case name (or source schema for accelerator)
        # Triggered when use case is selected, custom label is edited, or workshop_level changes
        _uc_name = (
            request_body.custom_use_case_label
            or request_body.use_case
            or request_body.use_case_label
        )
        _should_derive = bool(_uc_name and _uc_name.strip()) or request_body.workshop_level is not None
        if _should_derive:
            # Check if accelerator mode (from request or stored session)
            _is_accelerator = request_body.workshop_level in ACCELERATOR_SCHEMA_LEVELS
            if not _is_accelerator and request_body.workshop_level is None:
                _lvl_sql = f"SELECT workshop_level FROM {get_schema()}.sessions WHERE session_id = %s"
                _lvl_row = execute_query(_lvl_sql, (request_body.session_id,))
                _is_accelerator = bool(_lvl_row and _lvl_row[0].get('workshop_level') in ACCELERATOR_SCHEMA_LEVELS)

            _prefix = derive_user_schema_prefix(current_user, _uc_name, _is_accelerator)
            if _prefix:
                _session_param_patch['user_schema_prefix'] = _prefix
                logger.info(f"[Session API] Derived user_schema_prefix: {_prefix} (accelerator={_is_accelerator})")
        
        if _session_param_patch:
            try:
                import json as _json
                _sql_params = [_json.dumps(_session_param_patch)]
                if _flags_patch is not None:
                    _sql_params.append(_json.dumps(_flags_patch))
                merge_sql = _session_param_update_sql(get_schema(), _flags_patch is not None)
                execute_insert(merge_sql, (*_sql_params, request_body.session_id))
                logger.info(f"[Session API] Session parameters updated for {request_body.session_id}: {list(_session_param_patch.keys())}")
            except Exception as e:
                logger.error(f"[Session API] Error saving session parameters: {e}")
        
        if success:
            return {"success": True, "message": "Session metadata updated"}
        else:
            return {"success": False, "message": "Failed to update session metadata"}
            
    except Exception as e:
        logger.error(f"[Session API] Error updating session metadata: {e}")
        return {"success": False, "message": str(e)}


@router.post("/session/feedback")
async def submit_feedback_endpoint(request_body: FeedbackRequest, request: Request) -> Dict[str, Any]:
    """
    Submit feedback for a session or from any page in the workshop app.
    Also emits bounded User-Agent telemetry (feature/feedback) for Databricks system.access.audit.
    """
    try:
        current_user = _get_session_user(request)
        area = (request_body.source_area or "").strip().lower()
        if area not in _FEEDBACK_AREA_ENUM:
            area = "app"
        sid = (request_body.session_id or "").strip() or f"fb-{uuid.uuid4()}"
        has_existing_session = bool((request_body.session_id or "").strip())
        area_label = area.replace("-", " ").title()

        logger.info(f"[Session API] Submitting feedback for session {sid} (area={area})")

        if is_lakebase_configured():
            success = save_session(
                session_id=sid,
                feedback_rating=request_body.feedback_rating,
                feedback_comment=request_body.feedback_comment,
                feedback_request_followup=request_body.feedback_request_followup,
                created_by=current_user,
                **({} if has_existing_session else {
                    "session_name": f"Feedback ({area_label})",
                    "industry_label": area_label,
                    "use_case_label": "App Feedback",
                }),
            )
        else:
            success = True

        # Emit bounded User-Agent telemetry without blocking the response.
        try:
            asyncio.create_task(
                _emit_feedback_telemetry(
                    request_body.feedback_rating,
                    area,
                    request_body.feedback_request_followup,
                )
            )
        except RuntimeError:
            pass

        if success:
            return {"success": True, "message": "Feedback submitted"}
        else:
            return {"success": False, "message": "Failed to submit feedback"}

    except Exception as e:
        logger.error(f"[Session API] Error submitting feedback: {e}")
        return {"success": False, "message": str(e)}


class ChapterFeedbackRequest(BaseModel):
    """Request to submit thumbs up/down feedback for a completed chapter."""
    session_id: str = Field(..., description="Session ID")
    chapter_name: str = Field(..., description="Chapter name, e.g. 'Chapter 1', 'Foundation'")
    rating: str = Field(..., description="Feedback rating: 'up' or 'down'")


@router.post("/session/chapter-feedback")
async def submit_chapter_feedback_endpoint(request_body: ChapterFeedbackRequest, request: Request) -> Dict[str, Any]:
    """
    Submit thumbs up/down feedback for a completed chapter.
    Uses JSONB merge to store per-chapter feedback without affecting other chapters.
    """
    try:
        if request_body.rating not in ('up', 'down'):
            return {"success": False, "message": "Rating must be 'up' or 'down'"}
        
        logger.info(f"[Session API] Chapter feedback: session={request_body.session_id}, chapter={request_body.chapter_name}, rating={request_body.rating}")
        
        success = save_chapter_feedback(
            session_id=request_body.session_id,
            chapter_name=request_body.chapter_name,
            rating=request_body.rating,
        )
        
        if success:
            return {"success": True, "message": "Chapter feedback submitted"}
        else:
            return {"success": False, "message": "Failed to submit chapter feedback"}
            
    except Exception as e:
        logger.error(f"[Session API] Error submitting chapter feedback: {e}")
        return {"success": False, "message": str(e)}


@router.get("/session/user/list")
async def get_user_sessions_endpoint(request: Request) -> List[SessionListItem]:
    """
    Get list of SAVED sessions for the current user.
    Only returns sessions that have been explicitly saved with a name.
    Auto-tracked sessions without a name are not included.
    """
    try:
        current_user = _get_session_user(request)
        logger.info(f"[Session API] Fetching saved sessions for user {current_user}")
        
        # Only get saved sessions (sessions with a name)
        sessions = get_user_sessions(current_user, saved_only=True)
        
        return [SessionListItem(**session) for session in sessions]
            
    except Exception as e:
        logger.error(f"[Session API] Error getting user sessions: {e}")
        return []


_LAKEBASE_PROBE_TIMEOUT_SECONDS = 3.0


async def _probe_lakebase_reachable() -> Optional[bool]:
    """Run a cheap ``SELECT 1`` against Lakebase. Never raises: True on success,
    False on any exception, None (unknown) when it outlasts the probe timeout."""
    def _select_one() -> None:
        from src.backend.services import lakebase
        with lakebase.get_connection() as conn:
            cur = conn.cursor()
            try:
                cur.execute("SELECT 1")
            finally:
                cur.close()

    try:
        await asyncio.wait_for(asyncio.to_thread(_select_one), timeout=_LAKEBASE_PROBE_TIMEOUT_SECONDS)
        return True
    except asyncio.TimeoutError:
        # Unknown, not down: a scaled-to-zero Lakebase can take longer than the
        # timeout to wake (get_connection retries cold starts). The worker thread
        # may outlive the timeout; that is bounded to one call per page load.
        logger.info(f"[Session API] Lakebase probe still pending after {_LAKEBASE_PROBE_TIMEOUT_SECONDS}s; reachability unknown")
        return None
    except Exception as e:
        logger.warning(f"[Session API] Lakebase probe failed: {type(e).__name__}: {e}")
    return False


@router.get("/session/status/lakebase")
async def session_lakebase_status():
    """Check if Lakebase is configured for session storage with detailed debug info"""
    import os
    configured = is_lakebase_configured()
    
    # Get environment variable info (masked for security)
    env_info = {
        "PGHOST": bool(os.getenv("PGHOST")),
        "PGDATABASE": bool(os.getenv("PGDATABASE")),
        "PGUSER": bool(os.getenv("PGUSER")),
        "PGPORT": os.getenv("PGPORT", "not set"),
        "PGSSLMODE": os.getenv("PGSSLMODE", "not set"),
        "LAKEBASE_HOST": bool(os.getenv("LAKEBASE_HOST")),
        "LAKEBASE_DATABASE": bool(os.getenv("LAKEBASE_DATABASE")),
        "LAKEBASE_SCHEMA": os.getenv("LAKEBASE_SCHEMA", "not set"),
        "DATABRICKS_TOKEN": bool(os.getenv("DATABRICKS_TOKEN")),
    }
    
    # Try to get connection info
    connection_test = None
    try:
        from src.backend.services.lakebase import get_connection, _get_config
        config = _get_config()
        connection_test = {
            "config_source": config.get("source", "unknown"),
            "host_set": bool(config.get("host")),
            "database_set": bool(config.get("database")),
            "schema": config.get("schema", "unknown"),
        }
    except Exception as e:
        connection_test = {"error": str(e)}
    
    return {
        "configured": configured,
        "reachable": await _probe_lakebase_reachable() if configured else None,
        "mode": "lakebase" if configured else "disabled",
        "session_functions_available": SESSION_FUNCTIONS_AVAILABLE,
        "environment": env_info,
        "connection_test": connection_test,
    }


# ============================================================
# Leaderboard Endpoints
# ============================================================

class LeaderboardEntry(BaseModel):
    """Leaderboard entry with user score and progress details"""
    rank: int = Field(..., description="Position in leaderboard (1-10)")
    user_id: str = Field(..., description="User identifier for tracking changes")
    session_id: Optional[str] = Field(None, description="Session ID of the user's best session")
    display_name: str = Field(..., description="Formatted display name (e.g., 'John D.')")
    avatar: str = Field(..., description="Emoji avatar for the user")
    score: int = Field(..., description="Total score based on completed steps")
    completed_globals: List[int] = Field(default_factory=list, description="Completed GLOBAL step numbers (gate-derived)")
    skipped_globals: List[int] = Field(default_factory=list, description="Skipped GLOBAL step numbers (gate-derived)")
    # Gate-derived canonical GLOBAL-step counts (T5 PR3c/R4b). Optional/None so
    # cached or older-shape entries still construct; the FE reads these counts
    # directly rather than measuring an array length.
    completed_step_count: Optional[int] = Field(None, description="Gate-derived count of completed GLOBAL steps")
    skipped_step_count: Optional[int] = Field(None, description="Gate-derived count of skipped GLOBAL steps")
    completed_chapters: List[str] = Field(default_factory=list, description="Fully completed chapters")
    in_progress_chapters: List[str] = Field(default_factory=list, description="Chapters with some progress")
    updated_at: Optional[str] = Field(None, description="Last update timestamp")
    workshop_level: Optional[str] = Field(None, description="Workshop path selected by the user")


_leaderboard_cache: Dict[str, Any] = {"data": None, "timestamp": 0}

@router.get("/leaderboard", response_model=List[LeaderboardEntry])
async def get_leaderboard_endpoint(limit: int = 10) -> List[LeaderboardEntry]:
    """
    Get top performers leaderboard.
    
    Returns top 10 users ranked by workshop progress score.
    Uses a 30-second server-side cache to avoid repeated DB connections.
    
    Scoring system (points per step):
    - Foundation (steps 1-3): 10 points each
    - Chapter 1 (steps 4-5): 20 points each
    - Chapter 2 (steps 6-8): 30 points each
    - Chapter 3 (steps 9-14): 40 points each
    - Chapter 4 (steps 15-18): 50 points each
    - Refinement (steps 19-20): 60 points each
    
    Maximum possible score: 720 points
    
    Ties are broken by earliest completion time (first to reach score ranks higher).
    """
    import time as _time
    try:
        limit = min(limit, 100)
        
        now = _time.time()
        if _leaderboard_cache["data"] is not None and (now - _leaderboard_cache["timestamp"]) < 30:
            logger.info(f"[Leaderboard API] Returning cached result ({len(_leaderboard_cache['data'])} entries)")
            return _leaderboard_cache["data"]
        
        try:
            from src.backend.api.leaderboard_seasons import season_start
            since = season_start("technical")
        except Exception:
            since = None
        leaderboard = get_leaderboard(limit=limit, since=since)
        entries = [LeaderboardEntry(**entry) for entry in leaderboard]
        _leaderboard_cache["data"] = entries
        _leaderboard_cache["timestamp"] = now
        logger.info(f"[Leaderboard API] Fetched fresh data, returning {len(entries)} entries")
        
        return entries
        
    except Exception as e:
        logger.error(f"[Leaderboard API] Error: {e}", exc_info=True)
        return []


_workshop_users_cache: Dict[str, Any] = {"data": None, "timestamp": 0}


@router.get("/workshop-users")
async def get_workshop_users_endpoint() -> Dict[str, Any]:
    """Get all distinct workshop users with display names and emails."""
    import time as _time
    try:
        now = _time.time()
        if _workshop_users_cache["data"] is not None and (now - _workshop_users_cache["timestamp"]) < 60:
            return _workshop_users_cache["data"]

        from ..services.lakebase import get_workshop_users
        result = get_workshop_users()
        _workshop_users_cache["data"] = result
        _workshop_users_cache["timestamp"] = now
        return result

    except Exception as e:
        logger.error(f"[Workshop Users API] Error: {e}", exc_info=True)
        return {"total": 0, "users": []}


@router.get("/workshop-users/sessions")
async def get_user_sessions_by_email(email: str) -> List[SessionListItem]:
    """Get all sessions (saved and unsaved) for a specific user by email."""
    try:
        sessions = get_user_sessions(email, saved_only=False)
        return [SessionListItem(**s) for s in sessions]
    except Exception as e:
        logger.error(f"[Workshop Users API] Error fetching sessions for {email}: {e}", exc_info=True)
        return []


# ============================================================
# Analytics Endpoint
# ============================================================

@router.get("/admin/analytics")
async def get_analytics_endpoint():
    """
    Read-only analytics aggregation across all sessions.
    Returns summary stats, breakdowns by industry/use-case/level,
    step completion counts, chapter feedback, user activity, and
    recent session activity. No data is modified or deleted.
    """
    try:
        data = get_analytics()
        return data
    except Exception as e:
        logger.error(f"[Admin API] Analytics error: {e}", exc_info=True)
        return {
            "summary": {"total_sessions": 0, "total_users": 0, "total_feedback": 0, "positive_count": 0, "negative_count": 0},
            "usage": {"avg_steps_per_session": 0, "prereqs_completed": 0, "total_prompts_generated": 0, "saved_sessions": 0, "avg_score": 0},
            "by_industry": [], "by_use_case": [], "by_level": [],
            "step_completion_counts": [], "chapter_feedback": [],
            "recent_sessions": [], "user_activity": [], "feedback_details": [],
        }


# ============================================================
# User Endpoints
# ============================================================

@router.get("/user/current")
async def get_current_user_endpoint(request: Request):
    """
    Get the current logged in user from the request headers or environment.
    Returns user email and display name.
    
    This uses Databricks App OAuth headers to determine the logged-in user.
    """
    # Use _get_session_user which properly extracts user from Databricks OAuth headers
    user = _get_session_user(request)
    
    # Convert email to display name (e.g., varunrao.bhamidimarri@databricks.com -> Varunrao Bhamidimarri)
    if user and "@" in user:
        display_name = user.split('@')[0].replace('.', ' ').title()
    else:
        display_name = user.title() if user else "Unknown User"
    
    logger.info(f"[User API] Current user: {user}, Display: {display_name}")
    
    return {
        "user": user,
        "display_name": display_name
    }


# ============================================================
# Section Image Upload Endpoints
# ============================================================

# Directory for storing uploaded images
UPLOADS_DIR = Path(__file__).resolve().parent.parent.parent.parent / "uploads" / "section-images"

# Allowed image extensions
ALLOWED_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'}
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB


def ensure_uploads_dir():
    """Ensure the uploads directory exists."""
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def get_section_images(section_tag: str, field_type: str) -> List[Dict]:
    """Get images for a section from the database."""
    if not is_lakebase_configured():
        return []
    
    schema = get_schema()
    column = f"{field_type}_images"
    
    sql = f"""
        SELECT {column}
        FROM {schema}.section_input_prompts
        WHERE section_tag = %s
          AND is_active = TRUE
          AND coding_assistant = %s
        ORDER BY version DESC
        LIMIT 1
    """

    result = execute_query(sql, (section_tag, DEFAULT_CODING_ASSISTANT_KEY))
    if result and result[0].get(column):
        images = result[0][column]
        # Handle both string (JSON) and already-parsed dict/list
        if isinstance(images, str):
            try:
                return json.loads(images)
            except json.JSONDecodeError:
                return []
        return images if isinstance(images, list) else []
    return []


def update_section_images(section_tag: str, field_type: str, images: List[Dict]) -> bool:
    """Update images for a section in the database."""
    if not is_lakebase_configured():
        return False
    
    schema = get_schema()
    column = f"{field_type}_images"
    
    # Update all active Default versions (they share the same images).
    # Fork rows are excluded so shared fields stay authoritative on the Default row.
    sql = f"""
        UPDATE {schema}.section_input_prompts
        SET {column} = %s::jsonb, updated_at = CURRENT_TIMESTAMP
        WHERE section_tag = %s
          AND is_active = TRUE
          AND coding_assistant = %s
    """

    return execute_insert(sql, (json.dumps(images), section_tag, DEFAULT_CODING_ASSISTANT_KEY))


@router.post("/uploads/section-image", summary="Upload image for section")
async def upload_section_image(
    request: Request,
    file: UploadFile = File(...),
    section_tag: str = Form(...),
    field_type: str = Form(...)  # 'how_to_apply' or 'expected_output'
):
    """
    Upload an image for a section's How to Apply or Expected Output field.
    
    - Validates file type and size
    - Stores in workspace uploads directory
    - Updates database JSON array with image metadata
    - Returns the uploaded image metadata
    """
    _validate_section_tag(section_tag)
    if field_type not in ('how_to_apply', 'expected_output'):
        raise HTTPException(status_code=400, detail="field_type must be 'how_to_apply' or 'expected_output'")
    
    # Validate file extension
    filename = file.filename or "upload"
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400, 
            detail=f"File type not allowed. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"
        )
    
    # Check file size
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail=f"File too large. Max size: {MAX_FILE_SIZE // (1024*1024)}MB")
    
    # Get current images count
    current_images = get_section_images(section_tag, field_type)
    if len(current_images) >= 5:
        raise HTTPException(status_code=400, detail="Maximum 5 images per section field")
    
    # Create unique filename (use only the basename to block embedded path separators)
    image_id = str(uuid.uuid4())[:8]
    safe_filename = f"{image_id}_{Path(filename).name.replace(' ', '_')}"
    
    # Ensure directory exists
    ensure_uploads_dir()
    section_dir = (UPLOADS_DIR / section_tag).resolve()
    # Defence in depth: confirm the resolved directory is inside UPLOADS_DIR.
    if not str(section_dir).startswith(str(UPLOADS_DIR.resolve())):
        raise HTTPException(status_code=400, detail="invalid section_tag")
    section_dir.mkdir(parents=True, exist_ok=True)
    
    # Save file
    file_path = section_dir / safe_filename
    with open(file_path, "wb") as f:
        f.write(contents)
    
    # Create metadata
    user = _get_session_user(request) if 'request' in dir() else None
    image_metadata = {
        "id": image_id,
        "filename": filename,
        "path": f"uploads/section-images/{section_tag}/{safe_filename}",
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
        "uploaded_by": user
    }
    
    # Update database
    current_images.append(image_metadata)
    success = update_section_images(section_tag, field_type, current_images)
    
    if not success:
        # Clean up file if database update failed
        file_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Failed to save image metadata")
    
    # Invalidate cache so workflow page sees new images immediately
    _invalidate_lakebase_cache()
    
    logger.info(f"[Upload] Image uploaded for {section_tag}/{field_type}: {safe_filename}")
    
    return {
        "success": True,
        "image": image_metadata,
        "total_images": len(current_images)
    }


@router.delete("/uploads/section-image/{image_id}", summary="Delete section image")
async def delete_section_image(
    image_id: str,
    section_tag: str,
    field_type: str
):
    """
    Delete an uploaded image from a section.
    
    - Removes file from workspace
    - Updates database JSON array
    """
    _validate_section_tag(section_tag)
    if field_type not in ('how_to_apply', 'expected_output'):
        raise HTTPException(status_code=400, detail="field_type must be 'how_to_apply' or 'expected_output'")
    
    # Get current images
    current_images = get_section_images(section_tag, field_type)
    
    # Find the image to delete
    image_to_delete = None
    for img in current_images:
        if img.get('id') == image_id:
            image_to_delete = img
            break
    
    if not image_to_delete:
        raise HTTPException(status_code=404, detail="Image not found")
    
    # Remove from list
    current_images = [img for img in current_images if img.get('id') != image_id]
    
    # Update database
    success = update_section_images(section_tag, field_type, current_images)
    if not success:
        raise HTTPException(status_code=500, detail="Failed to update image metadata")
    
    # Delete file
    file_path = Path(__file__).resolve().parent.parent.parent.parent / image_to_delete['path']
    if file_path.exists():
        file_path.unlink()
        logger.info(f"[Upload] Deleted image file: {file_path}")
    
    # Invalidate cache so workflow page sees the change immediately
    _invalidate_lakebase_cache()
    
    logger.info(f"[Upload] Image deleted from {section_tag}/{field_type}: {image_id}")
    
    return {
        "success": True,
        "deleted_id": image_id,
        "remaining_images": len(current_images)
    }


@router.get("/uploads/section-images/{section_tag}/{field_type}", summary="List section images")
async def list_section_images(section_tag: str, field_type: str):
    """
    Get all images for a section field.
    """
    _validate_section_tag(section_tag)
    if field_type not in ('how_to_apply', 'expected_output'):
        raise HTTPException(status_code=400, detail="field_type must be 'how_to_apply' or 'expected_output'")
    
    images = get_section_images(section_tag, field_type)
    return {
        "section_tag": section_tag,
        "field_type": field_type,
        "images": images,
        "count": len(images)
    }


# =============================================================================
# BUILD YOUR USE CASE [BETA] ENDPOINTS
# =============================================================================
# All new endpoints are prefixed with /usecase-builder/ -- completely isolated
# from existing routes. No existing code is modified.
# =============================================================================

# Import CRUD functions for the new table
try:
    from src.backend.services.lakebase import (
        save_usecase_builder_description,
        get_all_saved_usecases,
        update_saved_usecase,
        delete_saved_usecase,
        _format_display_name as format_display_name,
    )
except ImportError:
    logger.warning("Use case builder CRUD functions not available")
    def save_usecase_builder_description(*args, **kwargs):
        return None
    def get_all_saved_usecases():
        return []
    def update_saved_usecase(*args, **kwargs):
        return False
    def delete_saved_usecase(*args, **kwargs):
        return False
    def format_display_name(email):
        return email


# Booking App structural template for guiding LLM output
BOOKING_APP_TEMPLATE = """Create a simple **consumer marketplace/booking application** similar to Airbnb.

## Application Type
Consumer-facing marketplace that connects **Guests/Customers** with **Hosts/Providers** to discover, search, and book accommodations.

## Key Personas
- **Guest/Customer**: End users who search, compare, book, and pay
- **Host/Provider**: Businesses or individuals who list offerings, manage availability, and fulfill bookings

## Core Features Required

### Discovery & Search (3 Search Types)

The application must support **three distinct search experiences**:

#### 1. Standard Search (Structured Filters)
Traditional filter-based search where users explicitly select:
- Location/destination
- Check-in and check-out dates
- Number of guests
- Price range, amenities, property type
- Results page with ranking, listing cards, map sync, filters, and pagination

#### 2. Natural Language Search (Text-to-Filters)
Free-text search that parses user queries into structured filters:
- Example: *"quiet 2-bedroom near downtown this weekend under $200/night with parking"*
- System translates natural language into filter parameters
- Combines with availability checking
- Returns same structured results as standard search

#### 3. Agent-Based Search (Intent & Context-Aware)
AI-powered search that interprets higher-level user intent:
- Example: *"I want to stay near the concert venue for the Taylor Swift show next month"*
- Agent understands context (event dates, venue location, typical needs)
- Proactively suggests options based on inferred preferences
- Uses additional contextual information to refine and rank results
- Can ask clarifying questions and iterate on search criteria

### Search Results & Details
- Results page with ranking, listing cards, map sync, filters, and pagination
- Detail page with content sections, media galleries, amenities, reviews summary

### Booking & Transactions
- All-in pricing display with taxes, fees, discounts, and coupons
- Booking confirmation and modification workflows

## Data Entities
Core entities: Users, Listings, Units/Rooms, Availability, Pricing, Fees/Taxes, Bookings, Payments, Refunds, Reviews, Wishlists, Messages

## Technical Considerations
- Web-first with mobile considerations
- Map integration for location-based search
- Payment gateway integration (Stripe, etc.)
- AI/LLM integration for natural language and agent-based search

## Scope Constraints
**Keep it simple** and focus only on the bare minimum required to support the core search and booking features for **US listings with USD currency**. We do not need user registration, login, user management, host management, property management, or any additional functionality. This will be an **open, public site** where anyone can search for a listing and make a booking."""


USE_CASE_BUILDER_SYSTEM_PROMPT = f"""You are an expert product architect who creates detailed, well-structured use case descriptions for software applications. Your output must be professional, clear Markdown that follows a specific structural template.

Here is an EXAMPLE of a well-structured use case description (Booking App):

---
{BOOKING_APP_TEMPLATE}
---

Use the SAME structural sections (Application Type, Key Personas, Core Features Required, Data Entities, Technical Considerations, Scope Constraints) but adapt the content to the user's specific industry and use case.

IMPORTANT GUIDELINES:
1. Output MUST be valid Markdown with proper headers (##), bold (**), lists (-), and formatting
2. Be specific and detailed -- not generic boilerplate
3. Include realistic examples where appropriate
4. Scope Constraints should keep things simple and focused
5. Adapt the feature sections to match the use case (don't force search types if not applicable)
6. If images are provided, incorporate their context into the description
7. If hints are provided, use them to guide specific details
"""

USE_CASE_REFINE_SYSTEM_PROMPT = f"""You are an expert editor who refines and polishes use case descriptions into a professional, consistent format. You will receive a draft use case description and must improve it while preserving the user's intent.

Your output must follow this structural template (same sections as the example below):

---
{BOOKING_APP_TEMPLATE}
---

REFINEMENT GUIDELINES:
1. Preserve the user's core ideas and intent -- do NOT change the use case concept
2. Ensure all structural sections are present: Application Type, Key Personas, Core Features Required, Data Entities, Technical Considerations, Scope Constraints
3. Improve clarity, specificity, and professional tone
4. Fix any formatting issues (proper Markdown headers, lists, bold)
5. Add missing details where obvious
6. Keep Scope Constraints simple and focused
7. Output ONLY the refined use case description in Markdown -- no preamble or explanation
8. If the user provides specific refinement instructions, prioritize those changes above all else
9. When given feedback, make targeted improvements rather than rewriting the entire document -- preserve what already works
"""


class UseCaseGenerateRequest(BaseModel):
    """Request body for use case generation."""
    industry: Optional[str] = None
    use_case_name: Optional[str] = None
    hints: Optional[str] = None
    images: Optional[List[str]] = None  # base64 data-URL strings (images only)
    text_attachments: Optional[List[Dict[str, str]]] = None  # [{"name": str, "content": str}]
    pdf_attachments: Optional[List[Dict[str, str]]] = None  # [{"name": str, "data": str (base64 data-URL)}]
    current_draft: Optional[str] = None
    refinement_feedback: Optional[str] = None  # user's natural-language refinement instructions
    mode: str = "generate"  # "generate" or "refine"


class UseCaseSaveRequest(BaseModel):
    """Request body for saving a use case."""
    industry: str = ""
    use_case_name: str = ""
    description: str


class UseCaseUpdateRequest(BaseModel):
    """Request body for updating a saved use case."""
    industry: Optional[str] = None
    use_case_name: Optional[str] = None
    description: Optional[str] = None


SPARSE_TEXT_THRESHOLD = 50

def _process_pdf(data_url: str, max_pages: int = 5) -> dict:
    """Process a PDF with a text-first strategy to stay within the 4MB serving endpoint limit.

    Text is always extracted. Page images are only rendered for pages with sparse
    text (< SPARSE_TEXT_THRESHOLD chars), indicating scanned or image-heavy content.
    Images use 72 DPI / JPEG quality 60 to minimise base64 payload size.

    Returns {"images": [...], "text": str, "has_rich_text": bool}.
    """
    import base64 as b64_mod
    try:
        import pymupdf
    except ImportError:
        logger.warning("[UseCase Builder] PyMuPDF not installed -- cannot process PDF")
        return {"images": [], "text": "(PDF processing unavailable — PyMuPDF not installed)", "has_rich_text": False}

    try:
        raw = data_url
        if raw.startswith("data:"):
            raw = raw.split(",", 1)[1] if "," in raw else raw
        pdf_bytes = b64_mod.b64decode(raw)
        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")

        page_images: list[str] = []
        text_parts: list[str] = []
        page_count = min(len(doc), max_pages)
        rich_text_pages = 0

        for i in range(page_count):
            page = doc[i]
            page_text = page.get_text() or ""
            if page_text.strip():
                text_parts.append(page_text.strip())

            if len(page_text.strip()) >= SPARSE_TEXT_THRESHOLD:
                rich_text_pages += 1
            else:
                pix = page.get_pixmap(dpi=72)
                img_bytes = pix.tobytes("jpeg", jpg_quality=60)
                b64_str = b64_mod.b64encode(img_bytes).decode("utf-8")
                page_images.append(f"data:image/jpeg;base64,{b64_str}")

        total_pages = len(doc)
        doc.close()

        combined_text = "\n\n".join(text_parts) if text_parts else ""
        if total_pages > max_pages:
            combined_text += f"\n\n(PDF truncated: processed {max_pages} of {total_pages} pages)"

        has_rich_text = rich_text_pages > 0
        logger.info(f"[UseCase Builder] PDF processed: {page_count} pages, {rich_text_pages} text-rich, {len(page_images)} rendered as images")
        return {"images": page_images, "text": combined_text, "has_rich_text": has_rich_text}
    except Exception as exc:
        logger.error(f"[UseCase Builder] PDF processing error: {exc}")
        return {"images": [], "text": f"(PDF processing failed: {exc})", "has_rich_text": False}


async def _stream_usecase_generation(
    request_body: UseCaseGenerateRequest,
) -> AsyncGenerator[str, None]:
    """Stream LLM response for use case generation/refinement."""
    # Choose system prompt based on mode
    if request_body.mode == "refine" and request_body.current_draft:
        system_prompt = USE_CASE_REFINE_SYSTEM_PROMPT
        # User message is the draft + optional refinement feedback
        user_text_parts = [
            "Here is the current use case description draft:\n\n" + request_body.current_draft
        ]
        if request_body.refinement_feedback:
            user_text_parts.append(
                "\n\n---\n**User's refinement instructions:**\n" + request_body.refinement_feedback
            )
        else:
            user_text_parts.append("\n\nPlease polish and improve this description.")
    else:
        system_prompt = USE_CASE_BUILDER_SYSTEM_PROMPT
        user_text_parts = []
        if request_body.industry:
            user_text_parts.append(f"**Industry**: {request_body.industry}")
        if request_body.use_case_name:
            user_text_parts.append(f"**Use Case**: {request_body.use_case_name}")
        if request_body.hints:
            user_text_parts.append(f"**Additional Details/Hints**: {request_body.hints}")
        if not user_text_parts:
            user_text_parts.append("Generate a general-purpose application use case description.")
        user_text_parts.insert(0, "Generate a detailed use case description for the following:\n")
    
    # Append text from text-file attachments
    MAX_ATTACHMENT_TEXT = 500_000  # ~500KB per attachment
    if request_body.text_attachments:
        for att in request_body.text_attachments[:5]:
            name = att.get("name", "file.txt")
            content = att.get("content", "")
            if len(content) > MAX_ATTACHMENT_TEXT:
                logger.warning(f"[UseCase Builder] Skipping oversized text attachment: {name} ({len(content)} chars)")
                continue
            user_text_parts.append(f"\n\n--- Attached File: {name} ---\n{content}")
    
    # Process PDF attachments: render pages as images + extract supplementary text
    pdf_page_images: List[str] = []
    if request_body.pdf_attachments:
        for att in request_body.pdf_attachments[:5]:
            name = att.get("name", "document.pdf")
            data = att.get("data", "")
            if not data:
                continue
            result = _process_pdf(data)
            pdf_page_images.extend(result["images"])
            if result["text"] and len(result["text"]) <= MAX_ATTACHMENT_TEXT:
                user_text_parts.append(f"\n\n--- Extracted text from PDF: {name} ---\n{result['text']}")
            elif result["text"]:
                logger.warning(f"[UseCase Builder] Skipping oversized PDF text: {name} ({len(result['text'])} chars)")
    
    user_text = "\n".join(user_text_parts)
    
    # Collect all images: user-uploaded images + rendered PDF pages
    all_images = list(request_body.images or [])[:5]
    all_images.extend(pdf_page_images[:10])
    
    # Enforce image payload budget (Databricks Foundation Model API has a 4MB hard limit)
    MAX_IMAGE_PAYLOAD_BYTES = 2_500_000
    total_img_size = sum(len(img.encode('utf-8')) for img in all_images)
    while all_images and total_img_size > MAX_IMAGE_PAYLOAD_BYTES:
        removed = all_images.pop()
        total_img_size -= len(removed.encode('utf-8'))
        logger.warning(f"[UseCase Builder] Dropped an image to stay within {MAX_IMAGE_PAYLOAD_BYTES} byte budget ({total_img_size} remaining)")
    
    # Build messages -- use multimodal when any images are present
    messages = [{"role": "system", "content": system_prompt}]
    
    if all_images:
        content_blocks: List[Dict[str, Any]] = [{"type": "text", "text": user_text}]
        for img_b64 in all_images:
            if img_b64.startswith("data:"):
                image_url = img_b64
            else:
                image_url = f"data:image/png;base64,{img_b64}"
            content_blocks.append({
                "type": "image_url",
                "image_url": {"url": image_url}
            })
        messages.append({"role": "user", "content": content_blocks})
    else:
        messages.append({"role": "user", "content": user_text})
    
    # Pre-flight size check: fall back to text-only if payload still exceeds safety margin
    import json as _json
    payload_estimate = len(_json.dumps(messages).encode('utf-8'))
    if payload_estimate > 3_800_000:
        logger.warning(f"[UseCase Builder] Payload {payload_estimate} bytes exceeds 3.8MB safety limit, falling back to text-only")
        messages = [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_text}]

    mode = "refine" if request_body.mode == "refine" and request_body.current_draft else "generate"
    detail = "multimodal" if all_images else "text"
    async for event in _stream_with_retry(
        messages,
        max_tokens=LLM_MAX_OUTPUT_TOKENS,
        temperature=0.5,
        feature="use-case-builder",
        action=mode,
        detail=detail,
    ):
        yield event


async def generate_usecase_description(request_body: UseCaseGenerateRequest) -> str:
    """Non-streaming wrapper: aggregate the builder's SSE content into one string.

    Reuses the exact PRD-grade message-building of ``_stream_usecase_generation``
    (system prompt, industry/use_case/hints) and only collapses the SSE transport
    so a non-streaming caller (e.g. the MCP ``draft_custom`` path) gets the full
    Markdown draft. Concatenates every ``content`` delta in order; an ``error``
    event is fatal.
    """
    import json as _json

    parts: list[str] = []
    async for event in _stream_usecase_generation(request_body):
        if not event.startswith("data: "):
            continue
        payload = _json.loads(event[6:].strip())
        etype = payload.get("type")
        if etype == "content":
            parts.append(payload.get("content", ""))
        elif etype == "error":
            raise RuntimeError(payload.get("error", "use case generation failed"))
    text = "".join(parts).strip()
    if not text:
        raise RuntimeError("use case generation returned no content")
    return text


@router.post("/usecase-builder/generate", summary="Generate use case description (streaming SSE)")
async def usecase_builder_generate(request_body: UseCaseGenerateRequest):
    """
    Stream a use case description from the LLM.
    Supports multimodal input (images) and refine mode.
    """
    # Validate at least one input is provided
    has_input = any([
        request_body.industry,
        request_body.use_case_name,
        request_body.hints,
        request_body.images,
        request_body.text_attachments,
        request_body.pdf_attachments,
        request_body.current_draft,
    ])
    if not has_input:
        raise HTTPException(status_code=400, detail="At least one input (industry, use_case_name, hints, images, or attachments) is required")
    
    logger.info(f"[UseCase Builder] Generate request: mode={request_body.mode}, industry={request_body.industry}, use_case={request_body.use_case_name}, images={len(request_body.images or [])}, text_attachments={len(request_body.text_attachments or [])}, pdf_attachments={len(request_body.pdf_attachments or [])}")
    
    return StreamingResponse(
        _stream_usecase_generation(request_body),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        }
    )


@router.post("/usecase-builder/save", summary="Save a use case description")
async def usecase_builder_save(request_body: UseCaseSaveRequest, request: Request):
    """Save a generated/edited use case description to the community library."""
    if not request_body.description.strip():
        raise HTTPException(status_code=400, detail="Description cannot be empty")
    
    user_email = _get_session_user(request)
    display_name = format_display_name(user_email)
    
    new_id = save_usecase_builder_description(
        created_by=user_email,
        display_name=display_name,
        industry=request_body.industry,
        use_case_name=request_body.use_case_name,
        description=request_body.description.strip(),
    )
    
    if new_id is None:
        raise HTTPException(status_code=500, detail="Failed to save use case description")
    
    logger.info(f"[UseCase Builder] Saved use case id={new_id} by {user_email}")
    return {"success": True, "id": new_id, "message": "Use case saved successfully"}


@router.get("/usecase-builder/list", summary="List all saved use cases (community library)")
async def usecase_builder_list():
    """Get all saved use case descriptions from all users (public community library)."""
    use_cases = get_all_saved_usecases()
    return {"use_cases": use_cases}


@router.put("/usecase-builder/{uc_id}", summary="Update a saved use case")
async def usecase_builder_update(uc_id: int, request_body: UseCaseUpdateRequest, request: Request):
    """Update a saved use case description. Any user can edit (collaborative)."""
    user_email = _get_session_user(request)
    
    success = update_saved_usecase(
        uc_id=uc_id,
        updated_by=user_email,
        industry=request_body.industry,
        use_case_name=request_body.use_case_name,
        description=request_body.description,
    )
    
    if not success:
        raise HTTPException(status_code=404, detail="Use case not found or update failed")
    
    logger.info(f"[UseCase Builder] Updated use case id={uc_id} by {user_email}")
    return {"success": True, "message": "Use case updated successfully"}


@router.delete("/usecase-builder/{uc_id}", summary="Delete a saved use case")
async def usecase_builder_delete(uc_id: int, request: Request):
    """Soft-delete a saved use case description."""
    user_email = _get_session_user(request)
    
    success = delete_saved_usecase(uc_id=uc_id)
    
    if not success:
        raise HTTPException(status_code=404, detail="Use case not found or delete failed")
    
    logger.info(f"[UseCase Builder] Deleted use case id={uc_id} by {user_email}")
    return {"success": True, "message": "Use case deleted successfully"}


# ============== Build Studio Step Guide (Focus Canvas) ==============

class BuildGuideRequest(BaseModel):
    tag: str = ""
    title: str = ""
    description: str = ""
    prompt: str = ""
    expected: str = ""
    assistant: str = ""
    project: str = ""
    names: str = ""


@router.post("/build/guide", summary="Distill a certified Build Studio prompt into a plain-language step guide")
async def build_step_guide_endpoint(request_body: BuildGuideRequest) -> Dict[str, Any]:
    """Return goal, why, minutes, cover checklist, hard stops, and observable checks for Focus mode."""
    from src.backend.services.build_guide import build_step_guide

    guide = await build_step_guide(
        tag=request_body.tag,
        title=request_body.title,
        description=request_body.description,
        prompt=request_body.prompt,
        expected=request_body.expected,
        assistant=request_body.assistant,
        project=request_body.project,
        names=request_body.names,
    )
    return {"ok": True, "guide": guide}

