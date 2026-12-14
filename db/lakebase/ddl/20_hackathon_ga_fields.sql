-- =============================================================================
-- HACKATHONS GA FIELDS (PostgreSQL/Lakebase)
-- =============================================================================
-- Additive, idempotent migration for Hackathons GA:
--   - Adds hide_results_until_completed so organizers can keep the leaderboard
--     hidden from participants until the hackathon transitions to 'completed'.
-- Fresh installs already receive this column via 10_hackathons.sql; existing
-- installs upgrading from Beta receive it here (and at runtime via
-- hackathon._ensure_tables()).
-- Variable: ${schema} - replaced at runtime
-- =============================================================================

ALTER TABLE ${schema}.hackathons ADD COLUMN IF NOT EXISTS hide_results_until_completed BOOLEAN DEFAULT FALSE;
