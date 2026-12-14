"""
Lakebase (Databricks PostgreSQL) Service for Vibe Coding Workshop

Dual-mode connection layer supporting both Lakebase Provisioned and Autoscaling.

Mode detection via ENDPOINT_NAME environment variable:
  - Set   -> Autoscaling: uses psycopg3 ConnectionPool with OAuth token rotation
             via generate_database_credential(). Supports scale-to-zero.
  - Unset -> Provisioned: uses PGPASSWORD from app resource link or SDK OAuth.

Environment Variables (both modes):
  PGHOST, PGDATABASE, PGUSER, PGPORT, PGSSLMODE  (auto-injected by Databricks)
  LAKEBASE_HOST, LAKEBASE_DATABASE, LAKEBASE_SCHEMA, LAKEBASE_PORT  (manual fallback)

Autoscaling-only:
  ENDPOINT_NAME  - format: projects/{id}/branches/{id}/endpoints/{id}
"""
import os
import logging
import sys
import time as _time
from typing import Optional, List, Dict, Any
from contextlib import contextmanager

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger("lakebase")
logger.setLevel(logging.INFO)

# ---------------------------------------------------------------------------
# Driver detection: prefer psycopg3, fall back to psycopg2
# ---------------------------------------------------------------------------
PSYCOPG3_AVAILABLE = False
PSYCOPG2_AVAILABLE = False
_DRIVER = None  # "psycopg3" | "psycopg2" | None

try:
    import psycopg
    from psycopg.rows import dict_row
    PSYCOPG3_AVAILABLE = True
    _DRIVER = "psycopg3"
    logger.info("Using psycopg3 (psycopg) driver")
except ImportError:
    pass

if not PSYCOPG3_AVAILABLE:
    try:
        import psycopg2
        from psycopg2.extras import RealDictCursor
        PSYCOPG2_AVAILABLE = True
        _DRIVER = "psycopg2"
        logger.info("psycopg3 not available, falling back to psycopg2 driver")
    except ImportError:
        logger.warning("No PostgreSQL driver available (psycopg3 or psycopg2). Using YAML fallback.")

# Optional: psycopg3 connection pool (for Autoscaling token rotation)
PSYCOPG3_POOL_AVAILABLE = False
try:
    from psycopg_pool import ConnectionPool
    PSYCOPG3_POOL_AVAILABLE = True
except ImportError:
    pass

try:
    from databricks.sdk import WorkspaceClient
    DATABRICKS_SDK_AVAILABLE = True
except ImportError:
    DATABRICKS_SDK_AVAILABLE = False
    logger.warning("databricks-sdk not available for OAuth.")

# ---------------------------------------------------------------------------
# Autoscaling mode: singleton pool with OAuth token rotation
# ---------------------------------------------------------------------------
_autoscaling_pool = None
_workspace_client = None

COLD_START_MAX_RETRIES = 5
COLD_START_RETRY_DELAY = 3  # seconds


def _is_autoscaling_mode() -> bool:
    return bool(os.getenv("ENDPOINT_NAME", ""))


def _get_workspace_client() -> "WorkspaceClient":
    global _workspace_client
    if _workspace_client is None:
        from src.backend.identity import get_tagged_workspace_client
        _workspace_client = get_tagged_workspace_client()
    return _workspace_client


def _generate_autoscaling_credential() -> str:
    """Generate a fresh database credential for Lakebase Autoscaling."""
    endpoint_name = os.environ["ENDPOINT_NAME"]
    client = _get_workspace_client()
    credential = client.postgres.generate_database_credential(endpoint=endpoint_name)
    return credential.token


# =============================================================================
# Configuration
# =============================================================================


def _get_config() -> Dict[str, Any]:
    """
    Get Lakebase configuration from environment variables (read at runtime).

    Priority:
    1. Databricks-provided PG* variables (resource link or Autoscaling)
    2. Custom LAKEBASE_* variables (manual config via app.yaml)
    """
    pg_host = os.getenv("PGHOST", "")
    pg_database = os.getenv("PGDATABASE", "")
    pg_user = os.getenv("PGUSER", "")
    pg_port = os.getenv("PGPORT", "")
    pg_sslmode = os.getenv("PGSSLMODE", "")

    if pg_host and pg_database:
        logger.info("Using Databricks-provided PG* environment variables")
        return {
            "host": pg_host,
            "database": pg_database,
            "schema": os.getenv("LAKEBASE_SCHEMA", ""),
            "port": int(pg_port) if pg_port else 5432,
            "user": pg_user,
            "sslmode": pg_sslmode or "require",
            "source": "databricks_resource",
            "mode": "autoscaling" if _is_autoscaling_mode() else "provisioned",
        }

    logger.info("Using custom LAKEBASE_* environment variables")

    user = os.getenv("LAKEBASE_USER", "")
    if not user:
        # DATABRICKS_CLIENT_ID is auto-injected by the Databricks Apps platform
        # and is the correct username for OAuth authentication to Lakebase
        user = os.getenv("DATABRICKS_CLIENT_ID", "")
        if user:
            logger.info(f"Using DATABRICKS_CLIENT_ID as Lakebase user: {user[:20]}...")
    if not user:
        logger.warning(
            "PGUSER, LAKEBASE_USER, and DATABRICKS_CLIENT_ID all unset. "
            "Attempting to get identity from Databricks SDK..."
        )
        try:
            if DATABRICKS_SDK_AVAILABLE:
                w = _get_workspace_client()
                if hasattr(w.config, 'client_id') and w.config.client_id:
                    user = w.config.client_id
                    logger.info(f"Got service principal client_id from SDK: {user[:20]}...")
        except Exception as e:
            logger.warning(f"Could not get identity from SDK: {e}")

    return {
        "host": os.getenv("LAKEBASE_HOST", ""),
        "database": os.getenv("LAKEBASE_DATABASE", ""),
        "schema": os.getenv("LAKEBASE_SCHEMA", ""),
        "port": int(os.getenv("LAKEBASE_PORT", "5432")),
        "user": user,
        "sslmode": "require",
        "source": "manual_config",
        "mode": "autoscaling" if _is_autoscaling_mode() else "provisioned",
    }


def get_schema() -> str:
    """Get the schema name for Lakebase tables"""
    config = _get_config()
    return config["schema"]


def is_lakebase_configured() -> bool:
    """Check if Lakebase is properly configured (reads env vars at runtime)"""
    has_driver = PSYCOPG3_AVAILABLE or PSYCOPG2_AVAILABLE
    config = _get_config()
    configured = bool(has_driver and config["host"] and config["database"])
    if not configured:
        logger.info(f"Lakebase config check: driver={_DRIVER}, host={bool(config['host'])}, db={bool(config['database'])}")
    else:
        logger.info(f"Lakebase configured via {config.get('source', 'unknown')} [{config.get('mode')}]: host={config['host'][:30]}...")
    return configured


def _get_oauth_token() -> Optional[str]:
    """
    Get OAuth token for Lakebase Provisioned authentication.

    For Autoscaling mode, use _generate_autoscaling_credential() instead.
    """
    databricks_token = os.getenv("DATABRICKS_TOKEN", "")
    lakebase_token = os.getenv("LAKEBASE_TOKEN", "")

    if databricks_token:
        return databricks_token
    if lakebase_token:
        return lakebase_token

    if not DATABRICKS_SDK_AVAILABLE:
        return None

    try:
        w = _get_workspace_client()

        if hasattr(w.config, 'token') and w.config.token:
            return w.config.token

        try:
            headers = w.config.authenticate()
            if headers and 'Authorization' in headers:
                auth_header = headers['Authorization']
                if auth_header.startswith('Bearer '):
                    return auth_header[7:]
        except Exception:
            pass

        try:
            if hasattr(w.config, 'oauth_token') and callable(w.config.oauth_token):
                token_resp = w.config.oauth_token()
                if token_resp and hasattr(token_resp, 'access_token'):
                    return token_resp.access_token
        except Exception:
            pass

        return None
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Autoscaling connection pool (psycopg3 with token rotation)
# ---------------------------------------------------------------------------

def _get_autoscaling_pool():
    """Lazily initialise and return the Autoscaling connection pool."""
    global _autoscaling_pool
    if _autoscaling_pool is not None:
        return _autoscaling_pool

    if not (PSYCOPG3_AVAILABLE and PSYCOPG3_POOL_AVAILABLE and DATABRICKS_SDK_AVAILABLE):
        raise RuntimeError(
            "Autoscaling mode requires psycopg[binary,pool]>=3.1.0 and "
            "databricks-sdk>=0.81.0.  Install them and restart the app."
        )

    config = _get_config()
    user = config.get("user", "")
    host = config["host"]
    port = config["port"]
    database = config["database"]
    sslmode = config.get("sslmode", "require")

    conninfo = (
        f"dbname={database} user={user} host={host} "
        f"port={port} sslmode={sslmode}"
    )

    class _OAuthConnection(psycopg.Connection):
        """Generates a fresh Autoscaling credential per connection."""
        @classmethod
        def connect(cls, conninfo='', **kwargs):
            kwargs['password'] = _generate_autoscaling_credential()
            return super().connect(conninfo, **kwargs)

    _autoscaling_pool = ConnectionPool(
        conninfo=conninfo,
        connection_class=_OAuthConnection,
        min_size=1,
        max_size=10,
        check=ConnectionPool.check_connection,
        max_idle=300,
        open=True,
    )
    logger.info("Autoscaling ConnectionPool initialised (1-10 connections, OAuth token rotation, health-check enabled)")
    return _autoscaling_pool


# ---------------------------------------------------------------------------
# Unified get_connection() -- works for both modes and both drivers
# ---------------------------------------------------------------------------

def _connect_psycopg3(config: Dict, password: str):
    """Create a psycopg3 connection for Provisioned mode."""
    return psycopg.connect(
        host=config["host"],
        port=config["port"],
        dbname=config["database"],
        user=config["user"],
        password=password,
        sslmode=config.get("sslmode", "require"),
    )


def _connect_psycopg2(config: Dict, password: str):
    """Create a psycopg2 connection (legacy fallback)."""
    return psycopg2.connect(
        host=config["host"],
        port=config["port"],
        database=config["database"],
        user=config["user"],
        password=password,
        sslmode=config.get("sslmode", "require"),
    )


@contextmanager
def get_connection():
    """
    Get a connection to Lakebase PostgreSQL database.

    Autoscaling mode: borrows from the ConnectionPool (token rotation automatic).
    Provisioned mode: creates a fresh connection per call.
    Includes retry logic for scale-to-zero cold starts.
    """
    if not is_lakebase_configured():
        raise RuntimeError("Lakebase not configured. Check environment variables.")

    # --- Autoscaling path (psycopg3 pool) ---
    if _is_autoscaling_mode():
        pool = _get_autoscaling_pool()
        conn = None
        try:
            for attempt in range(1, COLD_START_MAX_RETRIES + 1):
                try:
                    conn = pool.getconn()
                    conn.autocommit = True
                    break
                except Exception as e:
                    if attempt == COLD_START_MAX_RETRIES:
                        logger.error(f"Autoscaling connection failed after {COLD_START_MAX_RETRIES} attempts: {e}")
                        raise
                    wait = COLD_START_RETRY_DELAY * attempt
                    logger.warning(f"Connection attempt {attempt}/{COLD_START_MAX_RETRIES} failed (scale-to-zero wake?), retrying in {wait}s...")
                    _time.sleep(wait)
            yield conn
        except Exception as e:
            logger.error(f"Autoscaling connection error: {type(e).__name__}: {e}")
            raise
        finally:
            if conn:
                pool.putconn(conn)
        return

    # --- Provisioned path ---
    config = _get_config()
    user = config.get("user", "")
    password = None
    auth_method = None

    pg_password = os.getenv("PGPASSWORD", "")
    if pg_password:
        password = pg_password
        auth_method = "PGPASSWORD"
    if not password:
        # In Autoscaling fallback (psycopg2 only), generate credential manually
        if _is_autoscaling_mode() and DATABRICKS_SDK_AVAILABLE:
            try:
                password = _generate_autoscaling_credential()
                auth_method = "autoscaling_credential"
            except Exception:
                pass
    if not password:
        token = _get_oauth_token()
        if token:
            password = token
            auth_method = "OAuth"
    if not password:
        lakebase_password = os.getenv("LAKEBASE_PASSWORD", "")
        if lakebase_password:
            password = lakebase_password
            auth_method = "LAKEBASE_PASSWORD"

    if not user:
        raise RuntimeError(
            "No user configured for Lakebase connection. "
            "PGUSER should be auto-injected by the Lakebase resource link."
        )
    if not password:
        raise RuntimeError(
            "No password or OAuth token available. "
            "Ensure PGPASSWORD is set by Databricks, or set DATABRICKS_TOKEN/LAKEBASE_PASSWORD."
        )

    logger.info(f"Connecting to Lakebase via {auth_method} [{_DRIVER}]")
    conn = None
    try:
        for attempt in range(1, COLD_START_MAX_RETRIES + 1):
            try:
                if PSYCOPG3_AVAILABLE:
                    conn = _connect_psycopg3(config, password)
                else:
                    conn = _connect_psycopg2(config, password)
                break
            except Exception as e:
                if attempt == COLD_START_MAX_RETRIES:
                    raise
                wait = COLD_START_RETRY_DELAY * attempt
                logger.warning(f"Connection attempt {attempt}/{COLD_START_MAX_RETRIES} failed, retrying in {wait}s... ({e})")
                _time.sleep(wait)
        logger.info("Connected to Lakebase")
        yield conn
    except Exception as e:
        logger.error(f"CONNECTION FAILED: {type(e).__name__}: {e}")
        raise
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# Helper: create a dict-returning cursor for whichever driver is active
# ---------------------------------------------------------------------------

def _dict_cursor(conn):
    if PSYCOPG3_AVAILABLE and isinstance(conn, psycopg.Connection):
        return conn.cursor(row_factory=dict_row)
    return conn.cursor(cursor_factory=RealDictCursor)


def _is_retriable_connection_error(exc: Exception) -> bool:
    """Return True if the error indicates a stale/terminated connection worth retrying."""
    msg = str(exc).lower()
    return any(phrase in msg for phrase in (
        "terminating connection",
        "connection reset",
        "server closed the connection",
        "broken pipe",
        "connection timed out",
    ))


def _sql_fingerprint(sql: str, limit: int = 120) -> str:
    """A whitespace-normalized, truncated fingerprint of a SQL string for logs.

    NEVER includes params — those carry emails and session content. Collapses
    runs of whitespace to single spaces and truncates to ``limit`` chars so an
    ERROR log points at the offending query (which query silently returned [],
    e.g. the PR3c B2 JSONB-vs-'' parse failure) without leaking data or spamming
    the log with a multi-line statement.
    """
    normalized = " ".join((sql or "").split())
    return normalized[:limit] + ("…" if len(normalized) > limit else "")


def execute_query(sql: str, params: tuple = None) -> List[Dict]:
    """Execute a SELECT query and return results as list of dicts.

    Retries once on transient connection errors (e.g. Lakebase scale-to-zero
    killing a pooled connection between the pool health-check and query execution).

    On failure the [] return contract is unchanged (callers depend on it), but the
    ERROR log now carries the exception class + a normalized SQL fingerprint so a
    query that silently swallows to [] (the class of bug behind PR3c B2) is
    diagnosable from logs alone. Params are deliberately never logged.
    """
    if not is_lakebase_configured():
        logger.info("Lakebase not configured - returning empty results")
        return []

    last_err = None
    for attempt in range(2):
        try:
            with get_connection() as conn:
                cursor = _dict_cursor(conn)
                cursor.execute(sql, params)
                results = cursor.fetchall()
                cursor.close()
                return [dict(row) for row in results]
        except Exception as e:
            last_err = e
            if attempt == 0 and _is_retriable_connection_error(e):
                logger.warning(f"Retriable connection error in execute_query, retrying once: {e}")
                continue
            logger.error(
                f"Error executing query [{type(e).__name__}]: {e} "
                f"| sql: {_sql_fingerprint(sql)}"
            )
            return []
    logger.error(
        f"Error executing query after retry [{type(last_err).__name__}]: {last_err} "
        f"| sql: {_sql_fingerprint(sql)}"
    )
    return []


def execute_insert(sql: str, params: tuple = None) -> bool:
    """Execute an INSERT/UPDATE/DELETE statement. Returns True on success.

    Retries once on transient connection errors (same rationale as execute_query).
    """
    if not is_lakebase_configured():
        logger.error("Lakebase not configured - cannot execute insert")
        return False

    last_err = None
    for attempt in range(2):
        try:
            with get_connection() as conn:
                cursor = conn.cursor()
                cursor.execute(sql, params)
                conn.commit()
                cursor.close()
                return True
        except Exception as e:
            last_err = e
            if attempt == 0 and _is_retriable_connection_error(e):
                logger.warning(f"Retriable connection error in execute_insert, retrying once: {e}")
                continue
            logger.error(f"Error executing insert: {e}")
            return False
    logger.error(f"Error executing insert after retry: {last_err}")
    return False


# =============================================================================
# DDL for table creation (run via Lakebase UI or psql)
# =============================================================================

def get_create_tables_ddl() -> str:
    """Return the DDL to create tables in Lakebase (PostgreSQL)"""
    schema = get_schema()
    
    return f"""
-- =============================================================================
-- Vibe Coding Workshop - Lakebase Tables DDL
-- =============================================================================

-- Create schema if not exists
CREATE SCHEMA IF NOT EXISTS {schema};

-- =============================================================================
-- Table: usecase_descriptions
-- Stores industry/use-case prompt templates with versioning
-- =============================================================================
CREATE TABLE IF NOT EXISTS {schema}.usecase_descriptions (
    config_id SERIAL PRIMARY KEY,
    industry VARCHAR(100) NOT NULL,
    industry_label VARCHAR(255) NOT NULL,
    use_case VARCHAR(100) NOT NULL,
    use_case_label VARCHAR(255) NOT NULL,
    prompt_template TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    inserted_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(255),
    path_type VARCHAR(50) NOT NULL DEFAULT 'use_case'
);

-- Indexes for usecase_descriptions
CREATE INDEX IF NOT EXISTS idx_usecase_industry_usecase 
ON {schema}.usecase_descriptions(industry, use_case);

CREATE INDEX IF NOT EXISTS idx_usecase_active_version 
ON {schema}.usecase_descriptions(is_active, version DESC);

-- =============================================================================
-- Table: section_input_prompts
-- Stores section-specific input templates and system prompts with versioning
-- =============================================================================
CREATE TABLE IF NOT EXISTS {schema}.section_input_prompts (
    input_id SERIAL PRIMARY KEY,
    section_tag VARCHAR(100) NOT NULL,
    section_title VARCHAR(255),
    section_description TEXT,
    input_template TEXT NOT NULL,
    system_prompt TEXT NOT NULL,
    order_number INTEGER,
    how_to_apply TEXT,
    expected_output TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    inserted_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(255)
);

-- Indexes for section_input_prompts
CREATE INDEX IF NOT EXISTS idx_section_tag 
ON {schema}.section_input_prompts(section_tag);

CREATE INDEX IF NOT EXISTS idx_section_active_version 
ON {schema}.section_input_prompts(is_active, version DESC);

CREATE INDEX IF NOT EXISTS idx_section_order 
ON {schema}.section_input_prompts(order_number);

-- Add comments
COMMENT ON TABLE {schema}.usecase_descriptions IS 
'Industry and use case prompt templates with versioning for Vibe Coding Workshop';

COMMENT ON TABLE {schema}.section_input_prompts IS 
'Section-specific input templates and system prompts with versioning';
"""


# =============================================================================
# Session Management Functions
# =============================================================================

import json
from datetime import datetime

SESSIONS_TABLE = "sessions"


def _get_sessions_table_name() -> str:
    """Get fully qualified sessions table name"""
    return f"{get_schema()}.{SESSIONS_TABLE}"


def _session_upsert(
    table_name: str,
    session_id: str,
    industry: str = None,
    industry_label: str = None,
    use_case: str = None,
    use_case_label: str = None,
    session_name: str = None,
    session_description: str = None,
    feedback_rating: str = None,
    feedback_comment: str = None,
    feedback_request_followup: bool = None,
    prerequisites_completed: bool = None,
    workshop_level: str = None,
    step_prompts: Dict[int, str] = None,
    created_by: str = None,
    captured_outputs: Dict[str, str] = None,
    completed_gates: List[str] = None,
    session_parameters: Dict[str, Any] = None,
) -> tuple:
    """Build the sessions UPSERT ``(sql, params)``.

    Shared by ``save_session`` and ``save_session_merging_gates`` so both run the
    exact same COALESCE-preserving statement."""
    # Step 1 stored in dedicated column, steps 2-20 stored in JSONB
    step_1_prompt_value = step_prompts.get(1) if step_prompts else None
    
    # Build step_prompts JSONB for steps 2-20 (exclude step 1)
    step_prompts_jsonb = {}
    if step_prompts:
        for step_num, prompt_text in step_prompts.items():
            if step_num != 1 and prompt_text:  # Skip step 1, include steps 2-20
                step_prompts_jsonb[str(step_num)] = prompt_text
    step_prompts_json = json.dumps(step_prompts_jsonb)

    # Serialize JSONB payloads. None => SQL NULL so COALESCE preserves the
    # existing DB value (never clobbers on a partial save).
    captured_outputs_json = json.dumps(captured_outputs) if captured_outputs is not None else None
    completed_gates_json = json.dumps(completed_gates) if completed_gates is not None else None
    session_parameters_json = json.dumps(session_parameters) if session_parameters is not None else None
    
    # Current timestamp
    now = datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')
    
    # Build the UPSERT SQL
    upsert_sql = f"""
    INSERT INTO {table_name} (
        session_id, created_by,
        session_name, session_description,
        industry, industry_label, use_case, use_case_label,
        feedback_rating, feedback_comment, feedback_request_followup,
        step_1_prompt, step_prompts,
        prerequisites_completed, workshop_level,
        captured_outputs, completed_gates, session_parameters,
        created_at, updated_at
    ) VALUES (
        %s, %s,
        %s, %s,
        %s, %s, %s, %s,
        %s, %s, %s,
        %s, %s,
        %s, %s,
        %s, %s, %s,
        %s, %s
    )
    ON CONFLICT (session_id) DO UPDATE SET
        industry = COALESCE(EXCLUDED.industry, {table_name}.industry),
        industry_label = COALESCE(EXCLUDED.industry_label, {table_name}.industry_label),
        use_case = COALESCE(EXCLUDED.use_case, {table_name}.use_case),
        use_case_label = COALESCE(EXCLUDED.use_case_label, {table_name}.use_case_label),
        session_name = COALESCE(EXCLUDED.session_name, {table_name}.session_name),
        session_description = COALESCE(EXCLUDED.session_description, {table_name}.session_description),
        feedback_rating = COALESCE(EXCLUDED.feedback_rating, {table_name}.feedback_rating),
        feedback_comment = COALESCE(EXCLUDED.feedback_comment, {table_name}.feedback_comment),
        feedback_request_followup = COALESCE(EXCLUDED.feedback_request_followup, {table_name}.feedback_request_followup),
        prerequisites_completed = COALESCE(EXCLUDED.prerequisites_completed, {table_name}.prerequisites_completed),
        workshop_level = COALESCE(EXCLUDED.workshop_level, {table_name}.workshop_level),
        captured_outputs = COALESCE(EXCLUDED.captured_outputs, {table_name}.captured_outputs),
        completed_gates = COALESCE(EXCLUDED.completed_gates, {table_name}.completed_gates),
        session_parameters = COALESCE(EXCLUDED.session_parameters, {table_name}.session_parameters),
        step_1_prompt = COALESCE(EXCLUDED.step_1_prompt, {table_name}.step_1_prompt),
        step_prompts = COALESCE({table_name}.step_prompts, '{{}}'::jsonb) || COALESCE(EXCLUDED.step_prompts, '{{}}'::jsonb),
        updated_at = EXCLUDED.updated_at
    """
    
    params = (
        session_id, created_by or "",
        session_name, session_description,
        industry, industry_label, use_case, use_case_label,
        feedback_rating, feedback_comment, feedback_request_followup,
        step_1_prompt_value, step_prompts_json,
        prerequisites_completed, workshop_level,
        captured_outputs_json, completed_gates_json, session_parameters_json,
        now,
        now,
    )
    return upsert_sql, params


def save_session(
    session_id: str,
    industry: str = None,
    industry_label: str = None,
    use_case: str = None,
    use_case_label: str = None,
    session_name: str = None,
    session_description: str = None,
    feedback_rating: str = None,
    feedback_comment: str = None,
    feedback_request_followup: bool = None,
    prerequisites_completed: bool = None,
    workshop_level: str = None,
    step_prompts: Dict[int, str] = None,
    created_by: str = None,
    captured_outputs: Dict[str, str] = None,
    completed_gates: List[str] = None,
    session_parameters: Dict[str, Any] = None,
) -> bool:
    """
    Save or update a session in Lakebase.
    Uses UPSERT (INSERT ON CONFLICT) for PostgreSQL.
    
    IMPORTANT: All optional fields use None as default. When None, the UPSERT
    preserves the existing database value via COALESCE. Only explicitly provided
    values will overwrite. This prevents partial updates from wiping data.
    
    Args:
        session_id: Unique session identifier
        industry: Selected industry key
        industry_label: Display label for industry
        use_case: Selected use case key
        use_case_label: Display label for use case
        session_name: User-provided session name
        session_description: User-provided description
        feedback_rating: 'thumbs_up', 'thumbs_down', or None
        feedback_comment: User feedback text
        feedback_request_followup: Whether user requests follow-up support
        step_prompts: Dict mapping step number to generated prompt text
        created_by: User email
        captured_outputs: Dict mapping produces keys to captured output text
        completed_gates: List of completed section tags
        session_parameters: Per-session parameter overrides
    
    Returns:
        True if successful, False otherwise
    """
    if not is_lakebase_configured():
        logger.warning(f"Lakebase not configured, cannot save session {session_id}")
        return False
    
    table_name = _get_sessions_table_name()
    
    # Defensive logging: track exactly which fields are being written
    _fields_being_set = []
    if workshop_level is not None: _fields_being_set.append(f"workshop_level={workshop_level}")
    if industry is not None: _fields_being_set.append("industry")
    if use_case is not None: _fields_being_set.append("use_case")
    if prerequisites_completed is not None: _fields_being_set.append(f"prerequisites_completed={prerequisites_completed}")
    if step_prompts is not None: _fields_being_set.append(f"step_prompts({len(step_prompts)} keys)")
    if captured_outputs is not None: _fields_being_set.append(f"captured_outputs({len(captured_outputs)} keys)")
    if completed_gates is not None: _fields_being_set.append(f"completed_gates({len(completed_gates)} items)")
    if session_parameters is not None: _fields_being_set.append(f"session_parameters({len(session_parameters)} keys)")
    if session_name is not None: _fields_being_set.append(f"session_name={session_name}")
    if feedback_rating is not None: _fields_being_set.append("feedback")
    logger.info(f"Saving session {session_id}: fields=[{', '.join(_fields_being_set) or 'none'}]")
    
    try:
        upsert_sql, params = _session_upsert(
            table_name,
            session_id,
            industry=industry,
            industry_label=industry_label,
            use_case=use_case,
            use_case_label=use_case_label,
            session_name=session_name,
            session_description=session_description,
            feedback_rating=feedback_rating,
            feedback_comment=feedback_comment,
            feedback_request_followup=feedback_request_followup,
            prerequisites_completed=prerequisites_completed,
            workshop_level=workshop_level,
            step_prompts=step_prompts,
            created_by=created_by,
            captured_outputs=captured_outputs,
            completed_gates=completed_gates,
            session_parameters=session_parameters,
        )

        with get_connection() as conn:
            cursor = conn.cursor()

            cursor.execute(upsert_sql, params)
            conn.commit()
            cursor.close()
            logger.info(f"Session {session_id} saved successfully to Lakebase")
            return True

    except Exception as e:
        logger.error(f"Error saving session to Lakebase: {e}", exc_info=True)
        return False


def save_session_merging_gates(
    session_id: str,
    *,
    app_completed_gates: Optional[List[str]],
    app_skipped_gates: Optional[List[str]],
    base_completed_gates: Optional[List[str]] = None,
    base_skipped_gates: Optional[List[str]] = None,
    **save_kwargs: Any,
) -> bool:
    """App gate write: locked read -> ``_merge_app_gates`` -> upsert, atomically.

    Closes the read-modify-write race on the App path: a separate
    ``load_session`` followed by ``save_session`` let an MCP write that landed in
    between (e.g. resolving the non-representable ``use_case_selection`` gate) be
    overwritten by the App's merged list. Here the stored gates are read with
    ``SELECT ... FOR UPDATE`` and the merged result is written by the same
    ``_session_upsert`` statement ``save_session`` uses, on ONE connection in ONE
    transaction, so no concurrent writer can commit in between.

    ``app_completed_gates`` / ``app_skipped_gates`` follow ``_merge_app_gates``:
    None = preserve-on-absent. ``base_completed_gates`` / ``base_skipped_gates``
    are the gate sets the SPA last saw, passed to the merge as ``base`` (None =
    App-authoritative, today's behavior). ``completed_gates`` lands in its column (the
    upsert COALESCE-preserves None); ``skipped_gates`` is patched into
    ``session_parameters`` with the same JSONB ``||`` merge the routes use, inside
    the same transaction. No stored row => nothing to preserve; the upsert
    inserts. ``save_kwargs`` are the remaining ``save_session`` fields.

    Returns False when Lakebase is not configured (same as ``save_session``) or
    on any DB error (the transaction is rolled back)."""
    if not is_lakebase_configured():
        logger.warning(f"Lakebase not configured, cannot save session {session_id}")
        return False

    from src.backend.workshop.gate_merge import _merge_app_gates

    table_name = _get_sessions_table_name()
    logger.info(
        f"Saving session {session_id} with locked gate merge: "
        f"completed_gates={'set' if app_completed_gates is not None else 'absent'}, "
        f"skipped_gates={'set' if app_skipped_gates is not None else 'absent'}"
    )

    try:
        with get_connection() as conn:
            # The autoscaling pool hands out autocommit connections; the lock
            # must be held from the read through the upsert, so run an explicit
            # transaction and restore the connection's mode afterwards.
            prior_autocommit = conn.autocommit
            conn.autocommit = False
            try:
                cursor = conn.cursor()
                cursor.execute(
                    f"SELECT completed_gates, session_parameters FROM {table_name} "
                    f"WHERE session_id = %s FOR UPDATE",
                    (session_id,),
                )
                row = cursor.fetchone()
                stored_completed = _parse_json_list(row[0]) if row else []
                stored_skipped = (
                    _parse_json_list(_parse_json_obj(row[1]).get("skipped_gates")) if row else []
                )
                if row and not stored_completed and not stored_skipped:
                    from src.backend.services.legacy_session_compat import hydrate_locked_legacy_gates
                    stored_completed, stored_skipped = hydrate_locked_legacy_gates(
                        cursor, table_name, session_id, stored_completed, stored_skipped
                    )
                merged_completed = _merge_app_gates(
                    app_completed_gates, stored_completed, base_completed_gates
                )
                merged_skipped = _merge_app_gates(app_skipped_gates, stored_skipped, base_skipped_gates)

                upsert_sql, params = _session_upsert(
                    table_name, session_id, completed_gates=merged_completed, **save_kwargs
                )
                cursor.execute(upsert_sql, params)
                if merged_skipped is not None:
                    cursor.execute(
                        f"""
                        UPDATE {table_name}
                        SET session_parameters = COALESCE(session_parameters, '{{}}'::jsonb) || %s::jsonb,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE session_id = %s
                        """,
                        (json.dumps({"skipped_gates": merged_skipped}), session_id),
                    )
                conn.commit()
                cursor.close()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.autocommit = prior_autocommit
            logger.info(f"Session {session_id} saved successfully to Lakebase (locked gate merge)")
            return True

    except Exception as e:
        logger.error(f"Error saving session with gate merge to Lakebase: {e}", exc_info=True)
        return False


def _apply_mcp_delta(
    stored_gates: List[str],
    stored_outputs: Dict[str, str],
    stored_params: Dict[str, Any],
    *,
    add_gates: List[str],
    set_outputs: Dict[str, str],
    set_params: Dict[str, Any],
) -> tuple:
    """Apply an MCP delta to the stored JSONB values -> ``(gates, outputs, params)``.

    Gates: stored, then each added gate not already stored (order kept).
    Outputs / params: stored, with the delta keys overlaid."""
    merged_gates = list(stored_gates) + [
        gate for gate in dict.fromkeys(add_gates) if gate not in stored_gates
    ]
    merged_outputs = {**stored_outputs, **set_outputs}
    merged_params = {**stored_params, **set_params}
    return merged_gates, merged_outputs, merged_params


def save_session_applying_mcp_delta(
    session_id: str,
    *,
    add_gates: List[str],
    set_outputs: Dict[str, str],
    set_params: Dict[str, Any],
    **save_kwargs: Any,
) -> bool:
    """MCP write: locked read -> apply the MCP delta -> upsert, atomically.

    The mirror of ``save_session_merging_gates`` for the MCP path. An MCP tool
    used to persist the FULL ``completed_gates`` / ``captured_outputs`` /
    ``session_parameters`` it had loaded and mutated, so an App write that
    committed between the MCP read and the MCP write was overwritten. Here only
    the MCP's own delta is applied, onto the stored row read with
    ``SELECT ... FOR UPDATE``, on ONE connection in ONE transaction:

    - gates: stored + each ``add_gates`` entry not already stored (order kept);
    - outputs / params: stored, with the ``set_outputs`` / ``set_params`` keys
      overlaid.

    A key or gate the App removed is not in the delta, so it is not resurrected;
    a key or gate the App added is in the stored row, so it survives. The MCP
    path only adds (D-9). ``save_kwargs`` are the remaining ``save_session``
    fields, with their COALESCE semantics. No stored row => the upsert inserts
    the delta.

    An empty delta with no non-None ``save_kwargs`` is a no-op returning True,
    without touching the DB. Returns False when Lakebase is not configured (same
    as ``save_session``) or on any DB error (the transaction is rolled back)."""
    if not is_lakebase_configured():
        logger.warning(f"Lakebase not configured, cannot save session {session_id}")
        return False

    save_kwargs = {key: value for key, value in save_kwargs.items() if value is not None}
    if not (add_gates or set_outputs or set_params or save_kwargs):
        return True

    table_name = _get_sessions_table_name()
    logger.info(
        f"Saving session {session_id} with locked MCP delta: "
        f"add_gates={list(add_gates)}, set_outputs={sorted(set_outputs)}, "
        f"set_params={sorted(set_params)}, fields={sorted(save_kwargs)}"
    )

    try:
        with get_connection() as conn:
            # Same transaction discipline as save_session_merging_gates: the lock
            # is held from the read through the upsert.
            prior_autocommit = conn.autocommit
            conn.autocommit = False
            try:
                cursor = conn.cursor()
                cursor.execute(
                    f"SELECT completed_gates, captured_outputs, session_parameters FROM {table_name} "
                    f"WHERE session_id = %s FOR UPDATE",
                    (session_id,),
                )
                row = cursor.fetchone()
                stored_gates = _parse_json_list(row[0]) if row else []
                stored_outputs = _parse_json_obj(row[1]) if row else {}
                stored_params = _parse_json_obj(row[2]) if row else {}
                if row and not stored_gates and not _parse_json_list(stored_params.get("skipped_gates")):
                    from src.backend.services.legacy_session_compat import hydrate_locked_legacy_gates
                    stored_gates, synth_skipped = hydrate_locked_legacy_gates(
                        cursor, table_name, session_id, stored_gates, []
                    )
                    if synth_skipped:
                        stored_params = {**stored_params, "skipped_gates": synth_skipped}
                merged_gates, merged_outputs, merged_params = _apply_mcp_delta(
                    stored_gates,
                    stored_outputs,
                    stored_params,
                    add_gates=add_gates,
                    set_outputs=set_outputs,
                    set_params=set_params,
                )

                upsert_sql, params = _session_upsert(
                    table_name,
                    session_id,
                    completed_gates=merged_gates,
                    captured_outputs=merged_outputs,
                    session_parameters=merged_params,
                    **save_kwargs,
                )
                cursor.execute(upsert_sql, params)
                conn.commit()
                cursor.close()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.autocommit = prior_autocommit
            logger.info(f"Session {session_id} saved successfully to Lakebase (locked MCP delta)")
            return True

    except Exception as e:
        logger.error(f"Error saving session MCP delta to Lakebase: {e}", exc_info=True)
        return False


def save_chapter_feedback(session_id: str, chapter_name: str, rating: str) -> bool:
    """
    Save thumbs up/down feedback for a specific chapter.
    Uses JSONB merge to add/update feedback for one chapter without affecting others.
    
    The chapter_feedback column stores:
    {
        "Chapter 1": {"rating": "up", "timestamp": "2026-02-09T22:00:00Z"},
        "Chapter 2": {"rating": "down", "timestamp": "2026-02-09T22:30:00Z"}
    }
    
    Args:
        session_id: Session identifier
        chapter_name: Chapter name (e.g. "Chapter 1", "Foundation")
        rating: "up" or "down"
    
    Returns:
        True if successful, False otherwise
    """
    if not is_lakebase_configured():
        logger.warning(f"Lakebase not configured, cannot save chapter feedback")
        return False
    
    table_name = _get_sessions_table_name()
    
    try:
        now = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
        feedback_patch = json.dumps({
            chapter_name: {
                "rating": rating,
                "timestamp": now
            }
        })
        
        with get_connection() as conn:
            cursor = conn.cursor()
            
            # Use JSONB merge (||) to add/update this chapter's feedback
            # without overwriting other chapters' feedback
            update_sql = f"""
            UPDATE {table_name}
            SET chapter_feedback = COALESCE(chapter_feedback, '{{}}'::jsonb) || %s::jsonb,
                updated_at = CURRENT_TIMESTAMP
            WHERE session_id = %s
            """
            
            cursor.execute(update_sql, (feedback_patch, session_id))
            conn.commit()
            
            rows_affected = cursor.rowcount
            cursor.close()
            
            if rows_affected > 0:
                logger.info(f"Chapter feedback saved: session={session_id}, chapter={chapter_name}, rating={rating}")
                return True
            else:
                logger.warning(f"No session found for chapter feedback: {session_id}")
                return False
            
    except Exception as e:
        logger.error(f"Error saving chapter feedback: {e}", exc_info=True)
        return False


def session_exists(session_id: str) -> Optional[bool]:
    """True or False when Lakebase answered; None when it is not configured or could not be reached."""
    if not is_lakebase_configured():
        return None
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(f"SELECT 1 FROM {_get_sessions_table_name()} WHERE session_id = %s", (session_id,))
            found = cursor.fetchone() is not None
            cursor.close()
            return found
    except Exception as e:
        logger.warning(f"Could not check whether session {session_id} exists: {e}")
        return None


def load_session(session_id: str) -> Optional[Dict]:
    """
    Load a session from Lakebase by session_id.
    Returns None if not found.
    """
    if not is_lakebase_configured():
        logger.info(f"Lakebase not configured, cannot load session {session_id}")
        return None
    
    table_name = _get_sessions_table_name()
    logger.info(f"Loading session {session_id} from Lakebase table {table_name}")
    
    try:
        with get_connection() as conn:
            cursor = _dict_cursor(conn)
            
            query = f"""
            SELECT
                session_id, industry, industry_label, use_case, use_case_label,
                session_name, session_description, feedback_rating, feedback_comment,
                prerequisites_completed, workshop_level,
                step_1_prompt, step_prompts,
                COALESCE(captured_outputs, '{{}}') as captured_outputs,
                COALESCE(completed_gates, '[]') as completed_gates,
                COALESCE(session_parameters, '{{}}') as session_parameters,
                created_by, created_at, updated_at
            FROM {table_name}
            WHERE session_id = %s
            """

            cursor.execute(query, (session_id,))
            row = cursor.fetchone()

            if row:
                logger.info(f"Session {session_id} found in Lakebase")

                # Build step_prompts dict: step_1 from column + steps 2-20 from JSONB
                step_prompts = {}
                if row.get("step_1_prompt"):
                    step_prompts[1] = row["step_1_prompt"]
                
                # Merge in steps 2-20 from JSONB column
                step_prompts_jsonb = row.get("step_prompts")
                if step_prompts_jsonb:
                    # Handle both dict and string formats
                    if isinstance(step_prompts_jsonb, str):
                        try:
                            step_prompts_jsonb = json.loads(step_prompts_jsonb)
                        except:
                            step_prompts_jsonb = {}
                    
                    for step_str, prompt_text in step_prompts_jsonb.items():
                        try:
                            step_num = int(step_str)
                            if prompt_text:
                                step_prompts[step_num] = prompt_text
                        except ValueError:
                            pass  # Skip invalid keys
                
                # Format timestamps
                created_at = row.get("created_at")
                updated_at = row.get("updated_at")
                if hasattr(created_at, 'strftime'):
                    created_at = created_at.strftime('%Y-%m-%d %H:%M:%S')
                if hasattr(updated_at, 'strftime'):
                    updated_at = updated_at.strftime('%Y-%m-%d %H:%M:%S')
                
                # Determine if session was explicitly saved
                is_saved = bool(row.get("session_name") and row["session_name"] != "New Session")
                
                # Parse session_parameters from JSONB
                session_params = row.get("session_parameters", {})
                if isinstance(session_params, str):
                    try:
                        session_params = json.loads(session_params) if session_params else {}
                    except:
                        session_params = {}

                captured_outputs = row.get("captured_outputs", {})
                if isinstance(captured_outputs, str):
                    try:
                        captured_outputs = json.loads(captured_outputs) if captured_outputs else {}
                    except:
                        captured_outputs = {}
                if not isinstance(captured_outputs, dict):
                    captured_outputs = {}

                completed_gates = row.get("completed_gates", [])
                if isinstance(completed_gates, str):
                    try:
                        completed_gates = json.loads(completed_gates) if completed_gates else []
                    except:
                        completed_gates = []
                if not isinstance(completed_gates, list):
                    completed_gates = []

                if not completed_gates:
                    from src.backend.services.legacy_session_compat import hydrate_legacy_session_row
                    completed_gates, session_params = hydrate_legacy_session_row(
                        cursor,
                        table_name,
                        row["session_id"],
                        completed_gates,
                        session_params,
                        workshop_level=row.get("workshop_level"),
                        row_dict=row,
                    )
                cursor.close()
                
                return {
                    "session_id": row["session_id"],
                    "industry": row.get("industry"),
                    "industry_label": row.get("industry_label"),
                    "use_case": row.get("use_case"),
                    "use_case_label": row.get("use_case_label"),
                    "session_name": row.get("session_name"),
                    "session_description": row.get("session_description"),
                    "feedback_rating": row.get("feedback_rating"),
                    "feedback_comment": row.get("feedback_comment"),
                    "prerequisites_completed": row.get("prerequisites_completed", False),
                    "workshop_level": row.get("workshop_level", "300"),
                    "step_prompts": step_prompts,
                    "captured_outputs": captured_outputs,
                    "completed_gates": completed_gates,
                    "session_parameters": session_params,
                    "created_by": row.get("created_by"),
                    "created_at": created_at,
                    "updated_at": updated_at,
                    "is_saved": is_saved,
                }
            
            cursor.close()
            logger.info(f"Session {session_id} not found in Lakebase")
            return None


    except Exception as e:
        logger.error(f"Error loading session from Lakebase: {e}", exc_info=True)
        return None


def append_session_interaction(
    session_id: str,
    section_tag: str,
    interaction_id: str,
    kind: str,
    answer: str = None,
    recommended: str = None,
    was_default: bool = False,
    coaching_shown: str = None,
    surface: str = "mcp",
    is_fallback: bool | None = None,
    focus: str | None = None,
) -> bool:
    """Append one MCP/UI interaction provenance row to Lakebase.

    ``is_fallback`` / ``focus`` (coaching telemetry, DDL 13) are written only when
    either is given; with both None the INSERT is the pre-DDL-13 statement.
    """
    if not is_lakebase_configured():
        logger.info(f"Lakebase not configured, cannot append interaction for {session_id}")
        return False

    table_name = f"{get_schema()}.session_interactions"
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            params = (
                session_id,
                section_tag,
                interaction_id,
                kind,
                answer,
                recommended,
                was_default,
                coaching_shown,
                surface,
            )
            if is_fallback is None and focus is None:
                query = f"""
            INSERT INTO {table_name} (
                session_id, section_tag, interaction_id, kind,
                answer, recommended, was_default, coaching_shown, surface, created_at
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
            """
            else:
                query = f"""
            INSERT INTO {table_name} (
                session_id, section_tag, interaction_id, kind,
                answer, recommended, was_default, coaching_shown, surface,
                is_fallback, focus, created_at
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
            """
                params = params + (bool(is_fallback), focus)
            cursor.execute(query, params)
            conn.commit()
            cursor.close()
            return True
    except Exception as e:
        logger.error(f"Error appending session interaction to Lakebase: {e}", exc_info=True)
        return False


def list_session_interactions(session_id: str, limit: int = 10) -> list[dict]:
    """Read a session's interaction rows, newest first. Never raises; [] on any miss."""
    if not is_lakebase_configured():
        return []

    table_name = f"{get_schema()}.session_interactions"
    try:
        with get_connection() as conn:
            cursor = _dict_cursor(conn)
            cursor.execute(
                f"""
                SELECT section_tag, interaction_id, kind, answer, recommended, was_default
                FROM {table_name}
                WHERE session_id = %s
                ORDER BY created_at DESC, id DESC
                LIMIT %s
                """,
                (session_id, int(limit)),
            )
            rows = cursor.fetchall()
            cursor.close()
            return [dict(row) for row in rows]
    except Exception as e:
        logger.error(f"Error listing session interactions from Lakebase: {e}", exc_info=True)
        return []


def delete_session(session_id: str) -> bool:
    """Delete a session from Lakebase"""
    if not is_lakebase_configured():
        return False
    
    table_name = _get_sessions_table_name()
    
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                f"DELETE FROM {table_name} WHERE session_id = %s",
                (session_id,)
            )
            conn.commit()
            cursor.close()
            logger.info(f"Session {session_id} deleted from Lakebase")
            return True
    except Exception as e:
        logger.error(f"Error deleting session from Lakebase: {e}", exc_info=True)
        return False


def get_user_sessions(created_by: str, limit: int = 50, saved_only: bool = True) -> List[Dict]:
    """
    Get list of sessions for a user, ordered by updated_at desc.
    
    Args:
        created_by: The user's email
        limit: Maximum number of sessions to return
        saved_only: If True, only return sessions that have been explicitly saved (have a session_name)
    """
    if not is_lakebase_configured():
        return []
    
    table_name = _get_sessions_table_name()
    
    try:
        with get_connection() as conn:
            cursor = _dict_cursor(conn)
            
            # Build query - if saved_only, filter to sessions with a name.
            # completed_gates/session_parameters are pulled so the
            # completed_step_count is gate-derived (T5 R3/R4b): the same per-row
            # resolution the leaderboard/analytics use. Widening them is
            # load-bearing — the count comes from completed_gates, and step-1
            # credit needs industry/use_case (already selected).
            if saved_only:
                query = f"""
                SELECT
                    session_id, session_name, session_description,
                    industry, industry_label, use_case, use_case_label,
                    feedback_rating, workshop_level,
                    completed_gates, session_parameters,
                    created_by, created_at, updated_at
                FROM {table_name}
                WHERE created_by = %s
                  AND session_name IS NOT NULL
                  AND session_name != ''
                  AND session_name != 'New Session'
                ORDER BY updated_at DESC
                LIMIT %s
                """
            else:
                query = f"""
                SELECT
                    session_id, session_name, session_description,
                    industry, industry_label, use_case, use_case_label,
                    feedback_rating, workshop_level,
                    completed_gates, session_parameters,
                    created_by, created_at, updated_at
                FROM {table_name}
                WHERE created_by = %s
                ORDER BY updated_at DESC
                LIMIT %s
                """
            
            cursor.execute(query, (created_by, limit))
            rows = [dict(r) for r in (cursor.fetchall() or [])]
            if rows:
                from src.backend.services.legacy_session_compat import hydrate_legacy_session_rows
                hydrate_legacy_session_rows(cursor, table_name, rows)
            cursor.close()

            # Build PR1's tag->GLOBAL-number inverse map ONCE (reused per row, the
            # get_leaderboard way) so the gate-derived completed_step_count never
            # rebuilds the map per row.
            from src.backend.workshop.completion_keying import tag_to_global_number
            inverse_map = tag_to_global_number()

            sessions = []
            for row in rows:
                created_at = row.get("created_at")
                updated_at = row.get("updated_at")
                if hasattr(created_at, 'strftime'):
                    created_at = created_at.strftime('%Y-%m-%d %H:%M:%S')
                if hasattr(updated_at, 'strftime'):
                    updated_at = updated_at.strftime('%Y-%m-%d %H:%M:%S')

                # Gate-derived completed count (T5 R3/R4b) for the list display.
                # _row_completion_globals maps completed_gates to GLOBAL numbers
                # and unions step-1 credit when the row has defined intent,
                # reusing the SAME rule the aggregations do.
                completed_global, _skipped_global = _row_completion_globals(row, inverse_map)

                sessions.append({
                    "session_id": row["session_id"],
                    "session_name": row.get("session_name"),
                    "session_description": row.get("session_description"),
                    "industry": row.get("industry"),
                    "industry_label": row.get("industry_label"),
                    "use_case": row.get("use_case"),
                    "use_case_label": row.get("use_case_label"),
                    "completed_step_count": len(completed_global),
                    "feedback_rating": row.get("feedback_rating"),
                    "created_by": row.get("created_by"),
                    "created_at": created_at,
                    "updated_at": updated_at,
                    "is_saved": bool(row.get("session_name") and row["session_name"] != "New Session"),
                    # The track inputs (resolve_track) for MCP vibe_list_sessions;
                    # the web list model ignores them.
                    "workshop_level": row.get("workshop_level"),
                    "session_parameters": _parse_json_obj(row.get("session_parameters")),
                })

            return sessions
            
    except Exception as e:
        logger.error(f"Error getting user sessions: {e}", exc_info=True)
        return []


def get_user_default_session(created_by: str) -> Optional[Dict]:
    """
    Get the user's default "New Session" - the most recently updated one.
    This ensures users don't lose their work if multiple sessions exist.

    Orphan cleanup normally keeps a single unsaved session per user, so the
    "most recently touched" one (R4-D2) is the right resume target.

    Returns:
        Session data dict if found, None otherwise
    """
    if not is_lakebase_configured():
        logger.info(f"Lakebase not configured, cannot get default session for {created_by}")
        return None
    
    table_name = _get_sessions_table_name()
    logger.info(f"Looking for default session for user {created_by}")
    
    try:
        with get_connection() as conn:
            cursor = _dict_cursor(conn)
            
            # Pick the most recently updated "New Session" for this user (R4-D2).
            # Avoid complex JSON operations in SQL that might fail.
            query = f"""
            SELECT
                session_id, industry, industry_label, use_case, use_case_label,
                session_name, session_description, feedback_rating, feedback_comment,
                prerequisites_completed, workshop_level,
                step_1_prompt, step_prompts,
                COALESCE(completed_gates, '[]') as completed_gates,
                COALESCE(session_parameters, '{{}}') as session_parameters,
                created_by, created_at, updated_at
            FROM {table_name}
            WHERE created_by = %s
              AND session_name = 'New Session'
            ORDER BY
                updated_at DESC
            LIMIT 1
            """

            cursor.execute(query, (created_by,))
            row = cursor.fetchone()

            if row:
                logger.info(f"Found default session {row['session_id']} for user {created_by}")

                # Build step_prompts dict: step_1 from column + steps 2-20 from JSONB
                step_prompts = {}
                if row.get("step_1_prompt"):
                    step_prompts[1] = row["step_1_prompt"]
                
                # Merge in steps 2-20 from JSONB column
                step_prompts_jsonb = row.get("step_prompts")
                if step_prompts_jsonb:
                    # Handle both dict and string formats
                    if isinstance(step_prompts_jsonb, str):
                        try:
                            step_prompts_jsonb = json.loads(step_prompts_jsonb)
                        except:
                            step_prompts_jsonb = {}
                    
                    for step_str, prompt_text in step_prompts_jsonb.items():
                        try:
                            step_num = int(step_str)
                            if prompt_text:
                                step_prompts[step_num] = prompt_text
                        except ValueError:
                            pass  # Skip invalid keys
                
                # Format dates
                created_at = row.get("created_at")
                updated_at = row.get("updated_at")
                if hasattr(created_at, 'strftime'):
                    created_at = created_at.strftime('%Y-%m-%d %H:%M:%S')
                if hasattr(updated_at, 'strftime'):
                    updated_at = updated_at.strftime('%Y-%m-%d %H:%M:%S')
                
                # Parse session_parameters from JSONB
                session_params = row.get("session_parameters", {})
                if isinstance(session_params, str):
                    try:
                        session_params = json.loads(session_params) if session_params else {}
                    except:
                        session_params = {}

                # completed_gates is the hydration source (T5 R4b): the SPA resumes
                # progress from the gate set, so surface it (the write path keeps it
                # current). skipped_gates rides along in session_parameters.
                completed_gates = row.get("completed_gates", [])
                if isinstance(completed_gates, str):
                    try:
                        completed_gates = json.loads(completed_gates) if completed_gates else []
                    except:
                        completed_gates = []
                if not isinstance(completed_gates, list):
                    completed_gates = []

                if not completed_gates:
                    from src.backend.services.legacy_session_compat import hydrate_legacy_session_row
                    completed_gates, session_params = hydrate_legacy_session_row(
                        cursor,
                        table_name,
                        row["session_id"],
                        completed_gates,
                        session_params,
                        workshop_level=row.get("workshop_level"),
                        row_dict=row,
                    )
                cursor.close()

                return {
                    "session_id": row["session_id"],
                    "industry": row.get("industry"),
                    "industry_label": row.get("industry_label"),
                    "use_case": row.get("use_case"),
                    "use_case_label": row.get("use_case_label"),
                    "session_name": row.get("session_name"),
                    "session_description": row.get("session_description"),
                    "feedback_rating": row.get("feedback_rating"),
                    "feedback_comment": row.get("feedback_comment"),
                    "prerequisites_completed": row.get("prerequisites_completed", False),
                    "workshop_level": row.get("workshop_level", "300"),
                    "completed_gates": completed_gates,
                    "step_prompts": step_prompts,
                    "session_parameters": session_params,
                    "created_by": row.get("created_by"),
                    "created_at": created_at,
                    "updated_at": updated_at,
                    "is_saved": False,  # New Session is never "saved"
                }
            else:
                cursor.close()
                logger.info(f"No default session found for user {created_by}")
                return None
                
    except Exception as e:
        logger.error(f"Error getting default session: {e}", exc_info=True)
        return None


def delete_user_unsaved_sessions(created_by: str, keep_session_id: str = None) -> int:
    """
    Delete all unsaved "New Session" entries for a user.
    Optionally keep one specific session.
    
    This ensures only ONE unsaved session per user exists at any time.
    
    Args:
        created_by: User email
        keep_session_id: Optional session ID to keep (don't delete this one)
    
    Returns:
        Number of sessions deleted
    """
    if not is_lakebase_configured():
        return 0
    
    table_name = _get_sessions_table_name()
    logger.info(f"Cleaning up unsaved sessions for user {created_by}")
    
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            
            if keep_session_id:
                # Delete all "New Session" except the one to keep
                sql = f"""
                DELETE FROM {table_name}
                WHERE created_by = %s
                  AND session_name = 'New Session'
                  AND session_id != %s
                """
                cursor.execute(sql, (created_by, keep_session_id))
            else:
                # Delete all "New Session" for this user
                sql = f"""
                DELETE FROM {table_name}
                WHERE created_by = %s
                  AND session_name = 'New Session'
                """
                cursor.execute(sql, (created_by,))
            
            deleted_count = cursor.rowcount
            conn.commit()
            cursor.close()
            
            if deleted_count > 0:
                logger.info(f"Deleted {deleted_count} unsaved session(s) for user {created_by}")
            return deleted_count
            
    except Exception as e:
        logger.error(f"Error deleting unsaved sessions: {e}", exc_info=True)
        return 0


def update_step_prompt(session_id: str, step_number: int, prompt_text: str, workshop_level: str = None) -> bool:
    """
    Update a specific step's generated prompt for a session.
    Step 1 is stored in step_1_prompt column, steps 2-30 are stored in step_prompts JSONB.
    Optionally updates workshop_level if provided (to piggyback on progress saves).
    """
    if not is_lakebase_configured():
        return False
    
    if not 1 <= step_number <= 30:
        logger.error(f"Invalid step number: {step_number}")
        return False
    
    table_name = _get_sessions_table_name()
    now = datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')
    
    try:
        with get_connection() as conn:
            cursor = conn.cursor()
            
            if step_number == 1:
                # Step 1: Use dedicated column
                if workshop_level:
                    sql = f"""
                    UPDATE {table_name}
                    SET step_1_prompt = %s, workshop_level = %s, updated_at = %s
                    WHERE session_id = %s
                    """
                    cursor.execute(sql, (prompt_text, workshop_level, now, session_id))
                else:
                    sql = f"""
                    UPDATE {table_name}
                    SET step_1_prompt = %s, updated_at = %s
                    WHERE session_id = %s
                    """
                    cursor.execute(sql, (prompt_text, now, session_id))
            else:
                # Steps 2-20: Use JSONB column with merge operator
                # This merges the new key into existing JSONB without overwriting other keys
                step_key = str(step_number)
                step_data_json = json.dumps({step_key: prompt_text})
                
                if workshop_level:
                    sql = f"""
                    UPDATE {table_name}
                    SET step_prompts = COALESCE(step_prompts, '{{}}'::jsonb) || %s::jsonb,
                        workshop_level = %s,
                        updated_at = %s
                    WHERE session_id = %s
                    """
                    cursor.execute(sql, (step_data_json, workshop_level, now, session_id))
                else:
                    sql = f"""
                    UPDATE {table_name}
                    SET step_prompts = COALESCE(step_prompts, '{{}}'::jsonb) || %s::jsonb,
                        updated_at = %s
                    WHERE session_id = %s
                    """
                    cursor.execute(sql, (step_data_json, now, session_id))
            
            conn.commit()
            cursor.close()
            logger.info(f"Updated step {step_number} prompt for session {session_id}")
            return True
            
    except Exception as e:
        logger.error(f"Error updating step prompt: {e}", exc_info=True)
        return False


# =============================================================================
# Leaderboard Scoring System
# =============================================================================

# Scoring configuration: Points per step based on chapter difficulty
# Later chapters = harder = more points
STEP_SCORES = {
    # Foundation (steps 1-3): 10 points each
    1: 10, 2: 10, 3: 10,
    # Chapter 1 - Databricks App (steps 4-5): 20 points each
    4: 20, 5: 20,
    # Chapter 2 - Lakebase (steps 6-8): 30 points each
    6: 30, 7: 30, 8: 30,
    # Chapter 3 - Lakehouse (steps 9-14, 22-23): 40 points each
    9: 40, 10: 40, 11: 40, 12: 40, 13: 40, 14: 40, 22: 40, 23: 40,
    # Chapter 4 - AI and Agents (steps 15-19, 24-25): 50 points each
    15: 50, 16: 50, 17: 50, 18: 50, 19: 50, 24: 50, 25: 50,
    # Refinement (steps 20-21): 60 points each
    20: 60, 21: 60,
    # Activation - Reverse ETL (steps 32-37): 40 points each
    32: 40, 33: 40, 34: 40, 35: 40, 36: 40, 37: 40,
    # Agent Skills (steps 26-30): 40 points each
    26: 40, 27: 40, 28: 40, 29: 40, 30: 40,
    # Clean Up (step 31): 10 points
    31: 10,
    # Agents Accelerator — Agents on Apps (steps 38-46): 50 points each
    38: 50, 39: 50, 40: 50, 41: 50, 42: 50, 43: 50, 44: 50, 45: 50, 46: 50,
    # Agents Accelerator — MLflow for Gen-AI (steps 47-54): 50 points each
    47: 50, 48: 50, 49: 50, 50: 50, 51: 50, 52: 50, 53: 50, 54: 50,
    # Agents Accelerator — MLflow tail (steps 55-56): 50 points each (T5 PR3c)
    55: 50, 56: 50,
    # Genie Accelerator — Semantic Layer (steps 57-61): 50 points each (T5 PR3c)
    57: 50, 58: 50, 59: 50, 60: 50, 61: 50,
    # Genie Accelerator — Genie Agent (steps 62-66, 71): 50 points each (T5 PR3c)
    62: 50, 63: 50, 64: 50, 65: 50, 66: 50, 71: 50,
    # Genie Accelerator — Genie Ontology (steps 67-69): 50 points each (T5 PR3c)
    67: 50, 68: 50, 69: 50,
    # Genie Accelerator — Genie Activation (steps 72-73): 40 points each (T5 PR3c)
    72: 40, 73: 40,
}

# Chapter definitions for progress tracking (must match src/constants/scoring.ts)
CHAPTERS = {
    'Foundation': {'steps': {1, 2, 3}, 'display': 'Foundation'},
    'Chapter 1': {'steps': {4, 5}, 'display': 'Databricks App'},
    'Chapter 2': {'steps': {6, 7, 8}, 'display': 'Lakebase'},
    'Chapter 3': {'steps': {9, 10, 11, 12, 13, 14, 22, 23}, 'display': 'Lakehouse'},
    'Chapter 4': {'steps': {15, 16, 17, 18, 19, 24, 25}, 'display': 'AI and Agents'},
    'Activation': {'steps': {32, 33, 34, 35, 36, 37}, 'display': 'Reverse ETL'},
    'Refinement': {'steps': {20, 21}, 'display': 'Refinement'},
    'Agent Skills': {'steps': {26, 27, 28, 29, 30}, 'display': 'Agent Skills'},
    'Agents Accelerator': {'steps': {38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56}, 'display': 'Agents Accelerator'},
    # Genie Accelerator chapters (T5 PR3c) — mirror the manifest's genie-accelerator
    # section groupings; kept as their own chapters (not merged into the shared
    # 'Chapter 4'/'Activation' sets) so cross-track chapter-completion is unaffected.
    'Semantic Layer': {'steps': {57, 58, 59, 60, 61}, 'display': 'Semantic Layer'},
    'Genie Agent': {'steps': {62, 63, 64, 65, 66, 71}, 'display': 'Genie Agent'},
    'Genie Ontology': {'steps': {67, 68, 69}, 'display': 'Genie Ontology'},
    'Genie Activation': {'steps': {72, 73}, 'display': 'Genie Activation'},
    'Clean Up': {'steps': {31}, 'display': 'Clean Up'},
}

# Emoji avatar pool for leaderboard display
AVATAR_EMOJIS = ['🦊', '🐙', '🦄', '🐼', '🦉', '🐬', '🦁', '🐸', '🦋', '🐯', '🦈', '🐨', '🦩', '🐻', '🦖']


def _calculate_score(completed_globals: List[int], skipped_globals: List[int] = None) -> int:
    """Calculate total score from completed GLOBAL step numbers. Skipped earn 0."""
    skipped = set(skipped_globals) if skipped_globals else set()
    unique_steps = set(completed_globals)
    return sum(STEP_SCORES.get(step, 0) for step in unique_steps if step not in skipped)


# --- T5 R4b: completion aggregations are gate-derived ------------------------
# GLOBAL step numbers. STEP_SCORES / CHAPTERS are keyed by GLOBAL ``ALL_STEPS``
# numbers. These helpers resolve each row to canonical GLOBAL numbers from the
# authoritative gate sets via the ``step_number_to_tag`` inverse map (reused,
# not re-derived) so gate-only + mixed cohorts score and count correctly. See
# workshop/completion_keying.py.


def _parse_json_list(value: Any) -> list:
    """Parse a JSON-array column (TEXT or already-decoded) into a list."""
    if isinstance(value, str):
        try:
            return json.loads(value) if value else []
        except Exception:
            return []
    return value or []


def _parse_json_obj(value: Any) -> dict:
    """Parse a JSONB column (TEXT or already-decoded) into a dict."""
    if isinstance(value, str):
        try:
            return json.loads(value) if value else {}
        except Exception:
            return {}
    return value if isinstance(value, dict) else {}


# Global step 1 ("Define Your Intent" / usecase_selection) is credited when the
# use case is defined. The MCP engine gate is "use_case_selection" (engine.py),
# which has NO global number (manifest global 1 is "usecase_selection"), so it
# never resolves through the tag->number map and step 1 is dropped for MCP
# sessions. Mirror the App's rule (App.tsx — industry AND use_case set
# => completedSteps.add(1)) at the aggregation layer, for App- AND MCP-origin
# rows alike, using the top-level industry/use_case TEXT columns (no JSONB-vs-''
# comparison; no string special-case for the gate literal).
_INTENT_STEP = 1


def _has_defined_intent(row: Dict[str, Any]) -> bool:
    # One rule, shared with build_session_state's use_case_selection credit (D-34).
    from src.backend.workshop.state import has_defined_intent

    return has_defined_intent(row)


def _row_completion_globals(row: Dict[str, Any], inverse_map: Dict[str, int]) -> tuple:
    """Canonical (completed, skipped) GLOBAL step-number sets for one sessions row.

    Reads the ``completed_gates`` column (JSON tag array) and ``skipped_gates``
    (nested in the ``session_parameters`` JSONB), then maps each tag to its GLOBAL
    number via the inverse map (T5 R4b — gates are the only source). Global step 1
    is unioned into completed when the row has defined intent (industry AND
    use_case), mirroring the App (GAP 2); idempotent when it is already present."""
    from src.backend.workshop.completion_keying import resolve_completion_globals

    session_params = _parse_json_obj(row.get("session_parameters"))
    completed, skipped = resolve_completion_globals(
        completed_gates=_parse_json_list(row.get("completed_gates")),
        skipped_gates=session_params.get("skipped_gates") or [],
        inverse_map=inverse_map,
    )
    if _has_defined_intent(row):
        completed = completed | {_INTENT_STEP}
    return completed, skipped


def _aggregate_step_completion(rows: List[Dict[str, Any]], inverse_map: Dict[str, int]) -> List[Dict[str, Any]]:
    """Per-GLOBAL-step completed/skipped counts across sessions rows, gate-derived.

    Replaces the old ``json_array_elements_text`` SQL unnest over the raw numeric
    column, which counted dense MCP positions and dropped gate-only rows."""
    completed_map: Dict[int, int] = {}
    skipped_map: Dict[int, int] = {}
    for row in rows:
        completed_global, skipped_global = _row_completion_globals(row, inverse_map)
        for step in completed_global:
            completed_map[step] = completed_map.get(step, 0) + 1
        for step in skipped_global:
            skipped_map[step] = skipped_map.get(step, 0) + 1
    all_step_nums = sorted(set(completed_map) | set(skipped_map))
    return [
        {"step_number": s, "completed": completed_map.get(s, 0), "skipped": skipped_map.get(s, 0)}
        for s in all_step_nums
    ]


def _get_chapter_status(completed_globals: List[int], skipped_globals: List[int] = None) -> tuple:
    """
    Determine which chapters are completed and which are in progress.
    Skipped steps count as "done" for chapter completion check.

    Returns:
        Tuple of (completed_chapters: list, in_progress_chapters: list)
    """
    completed_set = set(completed_globals)
    skipped_set = set(skipped_globals) if skipped_globals else set()
    done_set = completed_set | skipped_set
    completed_chapters = []
    in_progress_chapters = []
    
    for chapter_name, chapter_info in CHAPTERS.items():
        chapter_steps = chapter_info['steps']
        done_in_chapter = done_set & chapter_steps
        
        if done_in_chapter == chapter_steps:
            completed_chapters.append(chapter_info['display'])
        elif done_in_chapter:
            in_progress_chapters.append(chapter_info['display'])
    
    return completed_chapters, in_progress_chapters


def _format_display_name(email: str) -> str:
    """
    Convert email to display name format: "First L."
    Examples:
        john.doe@company.com -> "John D."
        jane_smith@email.com -> "Jane S."
        singlename@test.com -> "Singlename"
    """
    if not email or '@' not in email:
        return email or "Anonymous"
    
    # Get the part before @
    name_part = email.split('@')[0]
    
    # Split on common separators (., _, -)
    import re
    parts = re.split(r'[._\-]', name_part)
    parts = [p for p in parts if p]  # Remove empty strings
    
    if len(parts) >= 2:
        first_name = parts[0].capitalize()
        last_initial = parts[1][0].upper() if parts[1] else ""
        return f"{first_name} {last_initial}."
    elif parts:
        return parts[0].capitalize()
    
    return name_part.capitalize()


def _get_avatar_for_user(email: str) -> str:
    """
    Get a consistent emoji avatar for a user based on their email.
    Uses hash to ensure same user always gets same avatar.
    """
    if not email:
        return AVATAR_EMOJIS[0]
    
    # Use hash of email to get consistent avatar
    hash_value = hash(email.lower())
    index = abs(hash_value) % len(AVATAR_EMOJIS)
    return AVATAR_EMOJIS[index]


def get_leaderboard(limit: int = 10, since: Optional[datetime] = None) -> List[Dict]:
    """
    Get leaderboard data showing top users by score.

    `since` is the current season's start: only sessions started after it count.
    
    For users with multiple sessions, uses the session with the highest score.
    Ties are broken by earliest updated_at (completed first = higher rank).
    
    Args:
        limit: Maximum number of entries to return (default 10)
    
    Returns:
        List of leaderboard entries with rank, display_name, score, chapters, etc.
    """
    if not is_lakebase_configured():
        logger.info("Lakebase not configured - returning empty leaderboard")
        return []
    
    table_name = _get_sessions_table_name()
    logger.info(f"Fetching leaderboard from {table_name}")
    
    try:
        with get_connection() as conn:
            cursor = _dict_cursor(conn)
            
            # Get all sessions with any completion signal. Scoring runs in Python
            # (T5 R4b) off gate-derived GLOBAL numbers, so the row set is admitted
            # purely on authoritative completed_gates. completed_gates (column) +
            # skipped_gates (in session_parameters) are pulled for the per-row
            # resolution.
            query = f"""
            SELECT
                session_id,
                created_by,
                completed_gates,
                session_parameters,
                industry,
                use_case,
                updated_at,
                workshop_level
            FROM {table_name}
            WHERE created_by IS NOT NULL
              AND created_by != ''
              AND (completed_gates IS NOT NULL AND completed_gates != '[]')
              {"AND created_at >= %s" if since else ""}
            ORDER BY created_by, updated_at DESC
            """

            if since:
                cursor.execute(query, (since,))
            else:
                cursor.execute(query)
            rows = cursor.fetchall()
            from src.backend.services.legacy_session_compat import extend_with_legacy_leaderboard_rows
            rows = extend_with_legacy_leaderboard_rows(cursor, table_name, rows, since=since)
            cursor.close()

            # Aggregate by user - keep session with highest score
            user_scores = {}  # email -> {score, completed_globals, updated_at}

            # Build the tag->GLOBAL-number inverse map ONCE (reused per row).
            from src.backend.workshop.completion_keying import tag_to_global_number
            inverse_map = tag_to_global_number()

            for row in rows:
                email = row.get('created_by', '')
                if not email:
                    continue

                # Resolve canonical GLOBAL step numbers (T5 R4b): map the gate tags
                # to globals via the inverse map. Gates are the only source.
                completed_global, skipped_global = _row_completion_globals(row, inverse_map)
                completed_globals = sorted(completed_global)
                skipped_globals = sorted(skipped_global)

                if not completed_globals:
                    continue

                score = _calculate_score(completed_globals, skipped_globals)
                updated_at = row.get('updated_at')

                workshop_level = row.get('workshop_level')

                session_id = row.get('session_id')

                # Keep the best session for each user
                if email not in user_scores or score > user_scores[email]['score']:
                    user_scores[email] = {
                        'session_id': session_id,
                        'score': score,
                        'completed_globals': completed_globals,
                        'skipped_globals': skipped_globals,
                        'updated_at': updated_at,
                        'workshop_level': workshop_level,
                    }
                elif score == user_scores[email]['score']:
                    if updated_at and user_scores[email]['updated_at']:
                        if updated_at < user_scores[email]['updated_at']:
                            user_scores[email] = {
                                'session_id': session_id,
                                'score': score,
                                'completed_globals': completed_globals,
                                'skipped_globals': skipped_globals,
                                'updated_at': updated_at,
                                'workshop_level': workshop_level,
                            }
            
            # Sort by score DESC, then updated_at ASC (ties broken by earliest completion)
            sorted_users = sorted(
                user_scores.items(),
                key=lambda x: (-x[1]['score'], x[1]['updated_at'] or datetime.max)
            )
            
            # Build leaderboard entries
            leaderboard = []
            for rank, (email, data) in enumerate(sorted_users[:limit], start=1):
                completed_chapters, in_progress_chapters = _get_chapter_status(data['completed_globals'], data.get('skipped_globals', []))

                # Format updated_at
                updated_at = data['updated_at']
                if hasattr(updated_at, 'isoformat'):
                    updated_at = updated_at.isoformat()
                elif hasattr(updated_at, 'strftime'):
                    updated_at = updated_at.strftime('%Y-%m-%dT%H:%M:%S')

                leaderboard.append({
                    'rank': rank,
                    'user_id': email,  # Used for tracking movement
                    'session_id': data.get('session_id'),
                    'display_name': _format_display_name(email),
                    'avatar': _get_avatar_for_user(email),
                    'score': data['score'],
                    'completed_globals': sorted(set(data['completed_globals'])),
                    'skipped_globals': sorted(set(data.get('skipped_globals', []))),
                    # Gate-derived count the leaderboard UI displays (T5 R4b) — the
                    # number of canonical GLOBAL steps done, from completed_gates.
                    'completed_step_count': len(set(data['completed_globals'])),
                    'skipped_step_count': len(set(data.get('skipped_globals', []))),
                    'completed_chapters': completed_chapters,
                    'in_progress_chapters': in_progress_chapters,
                    'updated_at': updated_at,
                    'workshop_level': data.get('workshop_level'),
                })
            
            logger.info(f"Leaderboard: {len(leaderboard)} entries returned")
            return leaderboard
            
    except Exception as e:
        logger.error(f"Error fetching leaderboard: {e}", exc_info=True)
        return []


_WORKSHOP_LEVEL_LABELS: Dict[str, str] = {
    'app-only': 'Databricks Apps',
    'app-database': '+ Lakebase',
    'lakehouse': 'Lakehouse',
    'lakehouse-di': '+ AI and Agents',
    'end-to-end': 'Complete Workshop',
    'accelerator': 'Data Product Accelerator',
    'genie-accelerator': 'Genie Accelerator',
    'data-engineering-accelerator': 'Data Engineering Accelerator',
    'skills-accelerator': 'Skills Accelerator',
    'agents-accelerator': 'Agents Accelerator',
}


def get_workshop_users() -> Dict:
    """
    Get all distinct users with their most recent session details.
    
    Returns:
        Dict with total count and list of users, each including
        display_name, email, workshop_level, updated_at,
        last_session_id, and is_saved.
    """
    if not is_lakebase_configured():
        return {'total': 0, 'users': []}
    
    table_name = _get_sessions_table_name()
    
    try:
        with get_connection() as conn:
            cursor = _dict_cursor(conn)
            cursor.execute(f"""
                SELECT DISTINCT ON (created_by)
                    created_by,
                    workshop_level,
                    updated_at,
                    session_id,
                    session_name,
                    COUNT(*) OVER (PARTITION BY created_by) as session_count
                FROM {table_name}
                WHERE created_by IS NOT NULL AND created_by != ''
                ORDER BY created_by, updated_at DESC
            """)
            rows = cursor.fetchall()
            cursor.close()
            
            users = []
            for row in rows:
                email = row.get('created_by', '')
                if not email:
                    continue
                level = row.get('workshop_level') or ''
                updated_at = row.get('updated_at')
                if hasattr(updated_at, 'isoformat'):
                    updated_at = updated_at.isoformat()
                elif hasattr(updated_at, 'strftime'):
                    updated_at = updated_at.strftime('%Y-%m-%dT%H:%M:%S')
                session_name = row.get('session_name') or ''
                users.append({
                    'display_name': _format_display_name(email),
                    'email': email,
                    'workshop_level': level,
                    'workshop_level_label': _WORKSHOP_LEVEL_LABELS.get(level, level or 'Unknown'),
                    'updated_at': updated_at,
                    'last_session_id': row.get('session_id') or '',
                    'is_saved': bool(session_name and session_name != 'New Session'),
                    'session_count': row.get('session_count', 1),
                })
            
            return {'total': len(users), 'users': users}
    
    except Exception as e:
        logger.error(f"Error fetching workshop users: {e}", exc_info=True)
        return {'total': 0, 'users': []}


# =============================================================================
# ANALYTICS
# =============================================================================

def get_analytics() -> Dict[str, Any]:
    """
    Aggregate read-only analytics across all sessions.
    Returns a single dict with summary, usage, breakdowns, and detail lists.
    All queries are SELECT-only — no data is created, modified, or deleted.
    """
    _empty: Dict[str, Any] = {
        "summary": {"total_sessions": 0, "total_users": 0, "total_feedback": 0, "positive_count": 0, "negative_count": 0},
        "usage": {"avg_steps_per_session": 0, "prereqs_completed": 0, "total_prompts_generated": 0, "saved_sessions": 0, "avg_score": 0},
        "by_industry": [],
        "by_use_case": [],
        "by_level": [],
        "step_completion_counts": [],
        "chapter_feedback": [],
        "recent_sessions": [],
        "user_activity": [],
        "feedback_details": [],
    }

    if not is_lakebase_configured():
        return _empty

    table_name = _get_sessions_table_name()

    try:
        # -- Summary ----------------------------------------------------------
        summary_rows = execute_query(f"""
            SELECT
                (SELECT COUNT(*) FROM {table_name}) AS total_sessions,
                (SELECT COUNT(DISTINCT created_by) FROM {table_name}
                 WHERE created_by IS NOT NULL AND created_by != '') AS total_users,
                (SELECT COUNT(*) FROM {table_name}
                 WHERE feedback_rating IS NOT NULL AND feedback_rating != '') AS total_feedback,
                (SELECT COUNT(*) FROM {table_name}
                 WHERE feedback_rating = 'thumbs_up') AS positive_count,
                (SELECT COUNT(*) FROM {table_name}
                 WHERE feedback_rating = 'thumbs_down') AS negative_count
        """)
        summary = summary_rows[0] if summary_rows else _empty["summary"]

        # -- Usage metrics ----------------------------------------------------
        # avg_steps_per_session is computed in Python (below, off
        # _row_completion_globals) so the per-row numerator is the gate-derived
        # completed count. prereqs_completed / saved_sessions stay in SQL.
        usage_rows = execute_query(f"""
            SELECT
                (SELECT COUNT(*) FROM {table_name}
                 WHERE prerequisites_completed = TRUE) AS prereqs_completed,
                (SELECT COUNT(*) FROM {table_name}
                 WHERE session_name IS NOT NULL
                   AND session_name != ''
                   AND session_name != 'New Session') AS saved_sessions
        """)
        usage_base = usage_rows[0] if usage_rows else {}

        # Count total prompts generated (step_prompts JSONB keys + step_1_prompt presence)
        prompts_rows = execute_query(f"""
            SELECT
                COALESCE(SUM(
                    (SELECT COUNT(*) FROM jsonb_object_keys(
                        CASE WHEN step_prompts IS NOT NULL AND step_prompts != '{{}}'::jsonb
                             THEN step_prompts ELSE '{{}}'::jsonb END
                    ))
                ), 0)
                + (SELECT COUNT(*) FROM {table_name}
                   WHERE step_1_prompt IS NOT NULL AND step_1_prompt != '')
            AS total_prompts
            FROM {table_name}
        """)
        total_prompts = int(prompts_rows[0].get("total_prompts", 0)) if prompts_rows else 0

        # Average score — fetch all sessions and compute in Python (like leaderboard).
        # T5 R4b: score off gate-derived GLOBAL numbers, admitting rows purely on
        # authoritative completed_gates.
        from src.backend.workshop.completion_keying import tag_to_global_number
        _inverse_map = tag_to_global_number()
        score_rows = execute_query(f"""
            SELECT completed_gates, session_parameters, industry, use_case
            FROM {table_name}
            WHERE (completed_gates IS NOT NULL AND completed_gates != '[]')
        """)
        scores = []
        for sr in score_rows:
            try:
                cs_global, sk_global = _row_completion_globals(sr, _inverse_map)
                if not cs_global:
                    continue
                scores.append(_calculate_score(sorted(cs_global), sorted(sk_global)))
            except Exception:
                pass
        avg_score = round(sum(scores) / len(scores), 1) if scores else 0

        # avg_steps_per_session — same semantics as the retired SQL AVG: average
        # the per-row completed count over ALL rows (a row with no completion
        # counts as 0), rounded to 1 decimal, 0 on an empty table. The per-row
        # numerator is len(completed) via _row_completion_globals (gate-derived,
        # step-1 credit included). Pull ALL rows (no WHERE) so the denominator
        # stays every row.
        avg_rows = execute_query(f"""
            SELECT completed_gates, session_parameters, industry, use_case
            FROM {table_name}
        """)
        if avg_rows:
            _step_total = 0
            for ar in avg_rows:
                try:
                    _completed, _ = _row_completion_globals(ar, _inverse_map)
                    _step_total += len(_completed)
                except Exception:
                    pass
            avg_steps_per_session = round(_step_total / len(avg_rows), 1)
        else:
            avg_steps_per_session = 0

        usage = {
            "avg_steps_per_session": float(avg_steps_per_session),
            "prereqs_completed": int(usage_base.get("prereqs_completed", 0)),
            "total_prompts_generated": total_prompts,
            "saved_sessions": int(usage_base.get("saved_sessions", 0)),
            "avg_score": avg_score,
        }

        # -- By industry ------------------------------------------------------
        industry_rows = execute_query(f"""
            SELECT industry_label AS industry, COUNT(*) AS count
            FROM {table_name}
            WHERE industry_label IS NOT NULL AND industry_label != ''
            GROUP BY industry_label
            ORDER BY count DESC
            LIMIT 10
        """)

        # -- By use case ------------------------------------------------------
        usecase_rows = execute_query(f"""
            SELECT use_case_label AS use_case, COUNT(*) AS count
            FROM {table_name}
            WHERE use_case_label IS NOT NULL AND use_case_label != ''
            GROUP BY use_case_label
            ORDER BY count DESC
            LIMIT 10
        """)

        # -- By workshop level ------------------------------------------------
        level_rows = execute_query(f"""
            SELECT COALESCE(workshop_level, 'unknown') AS level, COUNT(*) AS count
            FROM {table_name}
            GROUP BY workshop_level
            ORDER BY count DESC
        """)
        by_level = []
        for lr in level_rows:
            lvl = lr.get("level", "unknown")
            by_level.append({
                "level": lvl,
                "label": _WORKSHOP_LEVEL_LABELS.get(lvl, lvl or "Unknown"),
                "count": int(lr["count"]),
            })

        # -- Step completion counts -------------------------------------------
        # T5 R4b: aggregate in Python over gate-derived GLOBAL numbers. Admit rows
        # on authoritative completed_gates OR a non-empty skipped_gates (nested in
        # the session_parameters JSONB) so a skipped-only session still contributes
        # its skips — _row_completion_globals sources skipped from skipped_gates.
        # JSONB-to-JSONB comparison only (never compare a JSONB column to '').
        step_rows = execute_query(f"""
            SELECT completed_gates, session_parameters, industry, use_case
            FROM {table_name}
            WHERE (completed_gates IS NOT NULL AND completed_gates != '[]')
               OR (session_parameters -> 'skipped_gates' IS NOT NULL
                   AND session_parameters -> 'skipped_gates' != '[]'::jsonb)
        """)
        step_completion_counts = _aggregate_step_completion(step_rows, _inverse_map)

        # -- Chapter feedback -------------------------------------------------
        cf_rows = execute_query(f"""
            SELECT chapter_feedback
            FROM {table_name}
            WHERE chapter_feedback IS NOT NULL
              AND chapter_feedback != '{{}}'::jsonb
        """)
        ch_tally: Dict[str, Dict[str, int]] = {}
        for cfr in cf_rows:
            cf = cfr.get("chapter_feedback")
            if not cf or not isinstance(cf, dict):
                continue
            for ch_name, ch_val in cf.items():
                if ch_name not in ch_tally:
                    ch_tally[ch_name] = {"up": 0, "down": 0}
                rating = ch_val.get("rating", "") if isinstance(ch_val, dict) else ""
                if rating in ("up", "thumbs_up"):
                    ch_tally[ch_name]["up"] += 1
                elif rating in ("down", "thumbs_down"):
                    ch_tally[ch_name]["down"] += 1
        chapter_feedback = [
            {"chapter": ch, "up": vals["up"], "down": vals["down"]}
            for ch, vals in ch_tally.items()
        ]

        # -- Recent sessions --------------------------------------------------
        # T5 R3/R4b: completed_count off gate-derived GLOBAL numbers via
        # _row_completion_globals. SELECT carries completed_gates/session_parameters
        # + industry/use_case (step-1 credit) the per-row resolver reads.
        recent_rows = execute_query(f"""
            SELECT session_id, created_by, industry_label, use_case_label,
                   workshop_level, created_at,
                   completed_gates, session_parameters,
                   industry, use_case
            FROM {table_name}
            ORDER BY created_at DESC
            LIMIT 500
        """)
        recent_sessions = []
        for rr in recent_rows:
            email = rr.get("created_by", "")
            completed, _skipped = _row_completion_globals(rr, _inverse_map)
            completed_count = len(completed)
            lvl = rr.get("workshop_level") or ""
            ca = rr.get("created_at")
            if hasattr(ca, "isoformat"):
                ca = ca.isoformat()
            elif hasattr(ca, "strftime"):
                ca = ca.strftime("%Y-%m-%dT%H:%M:%S")
            recent_sessions.append({
                "session_id": rr.get("session_id"),
                "display_name": _format_display_name(email),
                "industry_label": rr.get("industry_label") or "",
                "use_case_label": rr.get("use_case_label") or "",
                "workshop_level": lvl,
                "workshop_level_label": _WORKSHOP_LEVEL_LABELS.get(lvl, lvl or "Unknown"),
                "completed_count": completed_count,
                "created_at": str(ca or ""),
            })

        # -- User activity ----------------------------------------------------
        # T5 R4b: total_steps + best_score off gate-derived GLOBAL numbers
        # (completed_gates + skipped_gates pulled for the per-row resolution).
        user_rows = execute_query(f"""
            SELECT created_by, session_id,
                   completed_gates, session_parameters, industry, use_case, feedback_rating
            FROM {table_name}
            WHERE created_by IS NOT NULL AND created_by != ''
        """)
        from src.backend.services.legacy_session_compat import enrich_analytics_cohorts
        score_rows, avg_rows, step_rows, recent_rows, user_rows = enrich_analytics_cohorts(
            get_connection,
            _dict_cursor,
            table_name,
            score_rows,
            avg_rows,
            step_rows,
            recent_rows,
            user_rows,
        )
        if score_rows:
            scores = []
            for sr in score_rows:
                try:
                    cs_global, sk_global = _row_completion_globals(sr, _inverse_map)
                    if not cs_global:
                        continue
                    scores.append(_calculate_score(sorted(cs_global), sorted(sk_global)))
                except Exception:
                    pass
            avg_score = round(sum(scores) / len(scores), 1) if scores else 0
            usage["avg_score"] = avg_score
        if avg_rows:
            _step_total = 0
            for ar in avg_rows:
                try:
                    _completed, _ = _row_completion_globals(ar, _inverse_map)
                    _step_total += len(_completed)
                except Exception:
                    pass
            usage["avg_steps_per_session"] = float(round(_step_total / len(avg_rows), 1))
        if step_rows:
            step_completion_counts = _aggregate_step_completion(step_rows, _inverse_map)
        if recent_rows:
            recent_sessions = []
            for rr in recent_rows:
                email = rr.get("created_by", "")
                completed, _skipped = _row_completion_globals(rr, _inverse_map)
                completed_count = len(completed)
                lvl = rr.get("workshop_level") or ""
                ca = rr.get("created_at")
                if hasattr(ca, "isoformat"):
                    ca = ca.isoformat()
                elif hasattr(ca, "strftime"):
                    ca = ca.strftime("%Y-%m-%dT%H:%M:%S")
                recent_sessions.append({
                    "session_id": rr.get("session_id"),
                    "display_name": _format_display_name(email),
                    "industry_label": rr.get("industry_label") or "",
                    "use_case_label": rr.get("use_case_label") or "",
                    "workshop_level": lvl,
                    "workshop_level_label": _WORKSHOP_LEVEL_LABELS.get(lvl, lvl or "Unknown"),
                    "completed_count": completed_count,
                    "created_at": str(ca or ""),
                })
        user_agg: Dict[str, Dict[str, Any]] = {}
        for ur in user_rows:
            email = ur.get("created_by", "")
            if not email:
                continue
            if email not in user_agg:
                user_agg[email] = {"sessions": set(), "total_steps": 0, "best_score": 0, "feedback_given": 0}
            user_agg[email]["sessions"].add(ur.get("session_id"))
            cs_global, sk_global = _row_completion_globals(ur, _inverse_map)
            user_agg[email]["total_steps"] += len(cs_global)
            score = _calculate_score(sorted(cs_global), sorted(sk_global))
            if score > user_agg[email]["best_score"]:
                user_agg[email]["best_score"] = score
            if ur.get("feedback_rating"):
                user_agg[email]["feedback_given"] += 1

        user_activity = sorted(
            [
                {
                    "email": email,
                    "display_name": _format_display_name(email),
                    "session_count": len(data["sessions"]),
                    "total_steps": data["total_steps"],
                    "best_score": data["best_score"],
                    "feedback_given": data["feedback_given"],
                }
                for email, data in user_agg.items()
            ],
            key=lambda x: -x["best_score"],
        )

        # -- Feedback details -------------------------------------------------
        fb_rows = execute_query(f"""
            SELECT session_id, created_by, feedback_rating, feedback_comment,
                   industry_label, use_case_label, created_at
            FROM {table_name}
            WHERE feedback_rating IS NOT NULL AND feedback_rating != ''
            ORDER BY created_at DESC
            LIMIT 100
        """)
        feedback_details = []
        for fr in fb_rows:
            email = fr.get("created_by", "")
            ca = fr.get("created_at")
            if hasattr(ca, "isoformat"):
                ca = ca.isoformat()
            elif hasattr(ca, "strftime"):
                ca = ca.strftime("%Y-%m-%dT%H:%M:%S")
            feedback_details.append({
                "session_id": fr.get("session_id"),
                "display_name": _format_display_name(email),
                "feedback_rating": fr.get("feedback_rating") or "",
                "feedback_comment": fr.get("feedback_comment") or "",
                "industry_label": fr.get("industry_label") or "",
                "use_case_label": fr.get("use_case_label") or "",
                "created_at": str(ca or ""),
            })

        return {
            "summary": {k: int(v) for k, v in summary.items()},
            "usage": usage,
            "by_industry": [{"industry": r["industry"], "count": int(r["count"])} for r in industry_rows],
            "by_use_case": [{"use_case": r["use_case"], "count": int(r["count"])} for r in usecase_rows],
            "by_level": by_level,
            "step_completion_counts": step_completion_counts,
            "chapter_feedback": chapter_feedback,
            "recent_sessions": recent_sessions,
            "user_activity": user_activity,
            "feedback_details": feedback_details,
        }
    except Exception as e:
        logger.warning("Analytics query failed: %s", e)
        return _empty


# =============================================================================
# SAVED USE CASE DESCRIPTIONS (Build Your Use Case [Beta])
# =============================================================================

def save_usecase_builder_description(
    created_by: str,
    display_name: str,
    industry: str,
    use_case_name: str,
    description: str
) -> Optional[int]:
    """Save a new use case description to the community library. Returns the new row id."""
    try:
        config = _get_config()
        schema = config["schema"]
        table_name = f"{schema}.saved_usecase_descriptions"
        
        with get_connection() as conn:
            cursor = conn.cursor()
            insert_sql = f"""
            INSERT INTO {table_name} (created_by, display_name, updated_by, industry, use_case_name, description)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING id
            """
            cursor.execute(insert_sql, (created_by, display_name, created_by, industry, use_case_name, description))
            row = cursor.fetchone()
            conn.commit()
            cursor.close()
            new_id = row[0] if row else None
            logger.info(f"Saved use case description id={new_id} by {created_by}")
            return new_id
    except Exception as e:
        logger.error(f"Error saving use case description: {e}", exc_info=True)
        return None


def get_all_saved_usecases() -> List[Dict[str, Any]]:
    """Get all active saved use case descriptions (community library)."""
    try:
        config = _get_config()
        schema = config["schema"]
        table_name = f"{schema}.saved_usecase_descriptions"
        
        with get_connection() as conn:
            cursor = conn.cursor()
            select_sql = f"""
            SELECT id, created_by, display_name, updated_by, industry, use_case_name,
                   description, version, created_at, updated_at
            FROM {table_name}
            WHERE is_active = TRUE
            ORDER BY updated_at DESC
            """
            cursor.execute(select_sql)
            rows = cursor.fetchall()
            cursor.close()
            
            results = []
            for row in rows:
                results.append({
                    "id": row[0],
                    "created_by": row[1],
                    "display_name": row[2] or _format_display_name(row[1]),
                    "updated_by": row[3],
                    "industry": row[4],
                    "use_case_name": row[5],
                    "description": row[6],
                    "version": row[7],
                    "created_at": row[8].isoformat() if row[8] else None,
                    "updated_at": row[9].isoformat() if row[9] else None,
                })
            logger.info(f"Retrieved {len(results)} saved use case descriptions")
            return results
    except Exception as e:
        logger.error(f"Error getting saved use cases: {e}", exc_info=True)
        return []


def update_saved_usecase(
    uc_id: int,
    updated_by: str,
    industry: Optional[str] = None,
    use_case_name: Optional[str] = None,
    description: Optional[str] = None
) -> bool:
    """Update a saved use case description. Any user can edit (collaborative)."""
    try:
        config = _get_config()
        schema = config["schema"]
        table_name = f"{schema}.saved_usecase_descriptions"
        
        set_clauses = ["updated_by = %s", "updated_at = CURRENT_TIMESTAMP"]
        params: list = [updated_by]
        
        if industry is not None:
            set_clauses.append("industry = %s")
            params.append(industry)
        if use_case_name is not None:
            set_clauses.append("use_case_name = %s")
            params.append(use_case_name)
        if description is not None:
            set_clauses.append("description = %s")
            params.append(description)
        
        params.append(uc_id)
        
        with get_connection() as conn:
            cursor = conn.cursor()
            update_sql = f"""
            UPDATE {table_name}
            SET {', '.join(set_clauses)}
            WHERE id = %s AND is_active = TRUE
            """
            cursor.execute(update_sql, params)
            affected = cursor.rowcount
            conn.commit()
            cursor.close()
            logger.info(f"Updated use case id={uc_id} by {updated_by}, affected={affected}")
            return affected > 0
    except Exception as e:
        logger.error(f"Error updating use case id={uc_id}: {e}", exc_info=True)
        return False


def delete_saved_usecase(uc_id: int) -> bool:
    """Soft-delete a saved use case description (set is_active=FALSE)."""
    try:
        config = _get_config()
        schema = config["schema"]
        table_name = f"{schema}.saved_usecase_descriptions"
        
        with get_connection() as conn:
            cursor = conn.cursor()
            delete_sql = f"""
            UPDATE {table_name}
            SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
            WHERE id = %s AND is_active = TRUE
            """
            cursor.execute(delete_sql, (uc_id,))
            affected = cursor.rowcount
            conn.commit()
            cursor.close()
            logger.info(f"Soft-deleted use case id={uc_id}, affected={affected}")
            return affected > 0
    except Exception as e:
        logger.error(f"Error deleting use case id={uc_id}: {e}", exc_info=True)
        return False
