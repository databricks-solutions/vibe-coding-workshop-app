/**
 * API Client for Vibe Coding Workshop Application
 * Handles all communication with the FastAPI backend
 */

import type { Contribution, Provenance } from './contrib';

const API_BASE_URL = '/api';

// ============== Dev persona (local dev / Playwright only) ==============
// A dev-only mechanism to act as a different user without real auth. The chosen
// email is stored in localStorage and forwarded as `x-dev-persona`. The backend
// honors it ONLY when its dev gate is open (USE_LAKEBASE=false / DEV_PERSONA_SWITCH),
// so this is inert in production.

const DEV_PERSONA_KEY = 'v2v.devPersona';

export function getDevPersona(): string | null {
  try {
    return localStorage.getItem(DEV_PERSONA_KEY);
  } catch {
    return null;
  }
}

export function setDevPersona(email: string | null): void {
  try {
    if (email) localStorage.setItem(DEV_PERSONA_KEY, email);
    else localStorage.removeItem(DEV_PERSONA_KEY);
  } catch {
    /* ignore */
  }
}

/** Header map carrying the selected dev persona (empty when none). */
export function getDevPersonaHeader(): Record<string, string> {
  const p = getDevPersona();
  return p ? { 'x-dev-persona': p } : {};
}

export interface DevPersona {
  email: string;
  name: string;
  hint?: string;
}

export interface DevPersonaConfig {
  enabled: boolean;
  current: string;
  personas: DevPersona[];
}

// ============== Type Definitions ==============

export interface SelectOption {
  value: string;
  label: string;
  path_type?: 'use_case' | 'skill';
  /** Outcome-map column title (e.g. "Agentic AI Operations"). Set on Travel use cases; absent on Sample. */
  category?: string;
  /** Outcome-map column position within the industry (1, 2, 3). */
  category_order?: number;
  /** Card order within the column. */
  display_order?: number;
  /** Certified use cases sort to the top of each section and show a Certified badge. */
  is_certified?: boolean;
  /** Collection options only: industry (vertical), business function or technical solution (horizontal). */
  kind?: 'industry' | 'function' | 'solution';
  /** Collection options only: lucide icon name and palette color token chosen in the Library. */
  icon?: string | null;
  color?: string | null;
  description?: string | null;
  /** Use cases cross-listed into another collection: the collection that owns the content. */
  home_industry?: string;
  home_label?: string;
  /** Optional featured recording, document, presentation, or other supporting link. */
  resource_url?: string | null;
  resource_label?: string | null;
  /** Contributed use cases only; absent means native. */
  provenance?: Provenance;
  contribution?: Contribution;
}

export interface GeneratedContent {
  prompt: string;
  input: string;
  input_template?: string;  // Raw input template with variables (for reference)
  how_to_apply?: string;
  expected_output?: string;
  how_to_apply_images?: ImageMetadata[];
  expected_output_images?: ImageMetadata[];
  /** Which assistant variant supplied the prompt for this step ('__default__', 'genie-code', 'coda'). */
  coding_assistant_variant?: string;
  source?: 'llm_generated' | 'mock_llm' | 'input_only_no_llm' | 'fallback_due_to_error';
  model?: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  error?: string;
}

export interface WorkflowStep {
  id: number;
  icon: string;
  title: string;
  description: string;
  color: string;
  input?: string;
  section_tag: string;
  option_label?: string;
  branch?: string;
}

export interface PrerequisiteLink {
  label: string;
  url: string;
  color: string;
}

export interface PrerequisiteCommand {
  label: string;
  cmd: string;
  os?: string; // 'windows', 'macos', or undefined for all
}

export interface Prerequisite {
  id: number;
  icon: string;
  icon_color: string;
  title: string;
  description: string;
  links: PrerequisiteLink[];
  command?: string;
  commands?: PrerequisiteCommand[];
  is_optional: boolean;
}

export interface AllData {
  industries: SelectOption[];
  use_cases: Record<string, SelectOption[]>;
  skills?: Record<string, SelectOption[]>;
  prompt_templates: Record<string, Record<string, string>>;
  workflow_steps: WorkflowStep[];
  prerequisites: Prerequisite[];
  disabled_steps?: string[];
}

// ============== Configuration Management Types ==============

export interface PromptConfig {
  config_id?: number;
  industry: string;
  industry_label: string;
  use_case: string;
  use_case_label: string;
  prompt_template: string;
  version: number;
  is_active: boolean;
  is_certified?: boolean;
  inserted_at?: string;
  updated_at?: string;
  created_by?: string;
  path_type?: 'use_case' | 'skill';
}

export interface ImageMetadata {
  id: string;
  filename: string;
  path: string;
  uploaded_at: string;
  uploaded_by?: string;
}

export interface SectionMetadata {
  how_to_apply: string;
  expected_output: string;
  how_to_apply_images: ImageMetadata[];
  expected_output_images: ImageMetadata[];
  /** Which assistant variant supplied the prompt for this step ('__default__', 'genie-code', 'coda'). */
  coding_assistant_variant?: string;
}

export interface SectionInput {
  input_id?: number;
  section_tag: string;
  section_title?: string;
  section_description?: string;
  input_template: string;
  system_prompt: string;
  order_number?: number;
  how_to_apply?: string;
  expected_output?: string;
  how_to_apply_images?: ImageMetadata[];
  expected_output_images?: ImageMetadata[];
  bypass_llm: boolean;  // If true, return input_template as-is without LLM processing
  /** Which coding-assistant slot this row belongs to. Defaults to '__default__' (shared). */
  coding_assistant?: string;
  step_enabled: boolean;
  version: number;
  is_active: boolean;
  inserted_at?: string;
  updated_at?: string;
  created_by?: string;
}

export interface ConfigVersionInfo {
  version: number;
  inserted_at?: string;
  updated_at?: string;
  created_by?: string;
  is_active: boolean;
}

export interface IndustryCreateRequest {
  industry: string;
  industry_label: string;
}

export interface UseCaseCreateRequest {
  industry: string;
  use_case: string;
  use_case_label: string;
  prompt_template?: string;
  path_type?: 'use_case' | 'skill';
}

export interface PromptConfigCreateRequest {
  industry: string;
  industry_label: string;
  use_case: string;
  use_case_label: string;
  prompt_template: string;
  path_type?: 'use_case' | 'skill';
}

export interface SectionInputCreateRequest {
  section_tag: string;
  section_title?: string;
  section_description?: string;
  input_template: string;
  system_prompt: string;
  order_number?: number;
  how_to_apply?: string;
  expected_output?: string;
  bypass_llm?: boolean;  // If true, return input_template as-is without LLM processing
  /** Coding-assistant key this version belongs to. Defaults to '__default__' on the server. */
  coding_assistant?: string;
}

export interface SectionTagInfo {
  section_tag: string;
  section_title: string;
}

// ============== Workshop Parameters Types ==============

export interface WorkshopParameter {
  param_id?: number;
  param_key: string;
  param_label: string;
  param_value: string;
  param_description?: string;
  param_type: string;
  display_order: number;
  is_required: boolean;
  is_active: boolean;
  allow_session_override: boolean;
}

export interface WorkshopParameterUpdate {
  param_value: string;
}

// ============== Session Parameters Types ==============

export interface SessionParameter {
  param_key: string;
  param_label: string;
  param_value: string;      // Effective value (session override or global default)
  global_value: string;     // Global default value
  is_overridden: boolean;   // Whether this is a session override
  allow_session_override: boolean;  // Whether override is allowed
  param_type: string;
  param_description?: string;
}

export interface SessionParameterUpdate {
  parameters: Record<string, string>;
}

// ============== Lakehouse Params Types (Chapter 3 - Step 10) ==============

export interface LakehouseParams {
  catalog: string;
  schema_name: string;
  is_overridden: boolean;
}

// ============== Session Types ==============

export interface SessionSaveRequest {
  session_id: string;
  industry?: string;
  industry_label?: string;
  use_case?: string;
  use_case_label?: string;
  session_name?: string;
  session_description?: string;
  feedback_rating?: 'thumbs_up' | 'thumbs_down' | null;
  feedback_comment?: string;
  workshop_level?: string;
  direction?: string;
  include_lakehouse?: boolean;
  include_genie_ontology?: boolean;
  // Engine composition inputs (Phase 3 T3b-2a). Persisted into session_parameters
  // (chain_context -> chainContext; flags -> nested flags object) so the outline
  // endpoint composes the same variant/sub-toggle outline the UI shows. The SPA
  // wiring that populates these from UI state lands in T3b-2b.
  chain_context?: string;
  flags?: Record<string, boolean>;
  // Which view the session opens in (D-143). Omit to keep the stored value.
  view?: WorkflowView;
  // Gate write (Phase 3 T5). The COMPLETE gate set (sectionTags for ALL
  // completed/skipped steps, derived from the live step numbers via
  // stepNumbersToGates). Must be complete, never a delta — the backend read path
  // trusts non-empty gates verbatim. The legacy numeric progress fields were
  // retired in R4a (writes stopped).
  completed_gates?: string[];
  skipped_gates?: string[];
  // The gate sets the SPA last received from or wrote to the server (D-12,
  // src/utils/gateBase.ts). The server removes only gates in the base that the
  // write drops; absent => App-authoritative.
  base_completed_gates?: string[];
  base_skipped_gates?: string[];
  step_prompts: Record<number, string>;
}

export interface SessionSaveResponse {
  success: boolean;
  session_id: string;
  message: string;
  share_url?: string;
}

export interface SessionLoadResponse {
  success: boolean;
  session_id: string;
  industry?: string;
  industry_label?: string;
  use_case?: string;
  use_case_label?: string;
  session_name?: string;
  session_description?: string;
  feedback_rating?: string;
  feedback_comment?: string;
  prerequisites_completed?: boolean;
  workshop_level?: string;
  completed_gates?: string[];
  // Skipped-side gate mirror (Phase 3 T5 PR3b′). Surfaced from
  // session_parameters['skipped_gates'] by the load response, symmetric to
  // completed_gates, so the App can hydrate skipped steps gate-first.
  skipped_gates?: string[];
  step_prompts: Record<number, string>;
  session_parameters?: Record<string, string>;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
  is_saved: boolean;
  /** The store answered and has no such session; false when it could not be reached. */
  missing?: boolean;
  /** False when this session was not written to the store (Lakebase unavailable), so progress would not be saved. */
  persisted?: boolean;
  message: string;
}

export interface NewSessionResponse {
  session_id: string;
}

// Track outline (Phase 3). The flat, engine-composed step order for a track —
// the SAME sequence the MCP server's outline tool returns. `status` is the
// engine's per-step state; the SPA read path (T3b-2b) consumes `sectionTag` for
// ORDER and defers `status` projection to a later task.
export interface TrackOutlineItem {
  sectionTag: string;
  title: string;
  status: 'done' | 'current' | 'locked' | 'skipped';
  execution: string;
  // Display-only: false on steps in an optional section. Not used for gating.
  required: boolean;
}

export interface TrackOutlineResponse {
  track: string;
  session_id: string | null;
  outline: TrackOutlineItem[];
}

export interface FeedbackRequest {
  session_id?: string;
  feedback_rating: 'thumbs_up' | 'thumbs_down';
  feedback_comment?: string;
  feedback_request_followup?: boolean;
  source_area?: string;
}

export interface ChapterFeedbackRequest {
  session_id: string;
  chapter_name: string;
  rating: 'up' | 'down';
}

export interface UpdateStepPromptRequest {
  session_id: string;
  step_number: number;
  prompt_text: string;
  workshop_level?: string;
  /** The output was cut off at the token limit (persisted for step 20; omit to leave the stored flag) */
  truncated?: boolean;
}

export interface UpdateSessionMetadataRequest {
  session_id: string;
  industry?: string;
  industry_label?: string;
  use_case?: string;
  use_case_label?: string;
  prerequisites_completed?: boolean;
  workshop_level?: string;
  // Gate write (Phase 3 T5) — see SessionSaveRequest. Optional on this
  // partial-update path: omit to leave persisted gates untouched; when present
  // they are the complete set. The legacy numeric progress fields were retired
  // in R4a (writes stopped).
  completed_gates?: string[];
  skipped_gates?: string[];
  // Merge bases (D-12) — see SessionSaveRequest.
  base_completed_gates?: string[];
  base_skipped_gates?: string[];
  custom_use_case_label?: string;
  custom_use_case_description?: string;
  level_explicitly_selected?: boolean;
  company_brand_url?: string;
  direction?: 'forward' | 'reverse';
  coding_assistant?: string;
  include_lakehouse?: boolean;
  include_genie_ontology?: boolean;
  // Engine composition inputs (Phase 3 T3b-2a) — see SessionSaveRequest above.
  chain_context?: string;
  flags?: Record<string, boolean>;
  // Which view the session opens in (D-143) — see SessionSaveRequest above.
  view?: WorkflowView;
}

/** The view a session opens in, stored as session_parameters.view (D-143). */
export type WorkflowView = 'technical' | 'insights';

/** New-session defaults from GET /config/workshop-defaults (facilitator switch). */
export interface WorkshopDefaults {
  /** Unified default workshop track across all coding assistants (default: 'genie-accelerator'). */
  defaultTrack: string;
  /** Default workshop track when Genie Code is selected (default: 'genie-accelerator'). */
  genieCodeDefaultTrack?: string;
  /** Track badged as Recommended in the path selector (default: 'genie-accelerator'). */
  recommendedTrack?: string;
  /** Whether Genie Ontology is on by default when entering Genie Accelerator. */
  includeGenieOntology: boolean;
}

/** Used when the defaults can't be fetched: the app.yaml.template values. */
export const FALLBACK_WORKSHOP_DEFAULTS: WorkshopDefaults = {
  defaultTrack: 'genie-accelerator',
  genieCodeDefaultTrack: 'genie-accelerator',
  recommendedTrack: 'genie-accelerator',
  includeGenieOntology: true,
};

/**
 * The metadata a brand-new web session persists at creation: the default track,
 * the ontology default (snake key plus the complete engine `flags`, so a reload
 * and GET /outline both see it) and view "technical". It never sets
 * level_explicitly_selected, so path-lock semantics are unchanged; the server
 * mirrors the ontology value to its other keys.
 */
export function newSessionMetadata(
  sessionId: string,
  defaults: WorkshopDefaults,
  flags: Record<string, boolean>,
  view: WorkflowView = 'technical',
): UpdateSessionMetadataRequest {
  return {
    session_id: sessionId,
    workshop_level: defaults.defaultTrack,
    include_genie_ontology: defaults.includeGenieOntology,
    flags,
    view,
  };
}

/**
 * A default session the server just created for a first-time user: never saved,
 * nothing stored in session_parameters, no gates, use case or prompts. It gets
 * the new-session defaults; any session with stored state hydrates as before.
 */
export function isPristineSession(response: SessionLoadResponse): boolean {
  return !response.is_saved
    && Object.keys(response.session_parameters ?? {}).length === 0
    && (response.completed_gates ?? []).length === 0
    && (response.skipped_gates ?? []).length === 0
    && !response.use_case
    && Object.keys(response.step_prompts ?? {}).length === 0;
}

export interface SessionListItem {
  session_id: string;
  session_name?: string;
  session_description?: string;
  industry?: string;
  industry_label?: string;
  use_case?: string;
  use_case_label?: string;
  // Gate-derived count of canonical GLOBAL completed steps (T5 R3/R4b). The
  // backend surfaces this so the session list renders progress from the gate set
  // alone. Optional: a cached/older response may omit it, in which case the UI
  // shows "Not started".
  completed_step_count?: number;
  feedback_rating?: string;
  created_at?: string;
  updated_at?: string;
  is_saved: boolean;
}

// ============== Leaderboard Types ==============

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  session_id?: string;
  display_name: string;
  avatar: string;
  score: number;
  completed_globals: number[];
  skipped_globals: number[];
  // Gate-derived counts of canonical GLOBAL steps (T5 PR3c/R4b). The backend
  // re-keys completion off completed_gates; the UI reads these counts directly
  // rather than measuring an array length.
  completed_step_count?: number;
  skipped_step_count?: number;
  completed_chapters: string[];
  in_progress_chapters: string[];
  updated_at?: string;
  workshop_level?: string;
}

/** Same shape as `IdeaScore` in the journey kit. */
export interface IdeaScoreResponse {
  journey: number;
  quality: number | null;
  outcome: number;
  total: number;
  tier: string;
  breakdown: { key: string; label: string; score: number; why?: string; raise?: string; capped?: boolean }[] | null;
  headline?: string | null;
  revision?: number | null;
  scoredAt?: string | null;
  approvedInLibrary?: boolean;
}

export type IdeaReviewStatus = 'draft' | 'pending' | 'changes_requested' | 'rejected' | 'approved';
export type IdeaReviewDecision = 'approve' | 'changes_requested' | 'reject';

export interface SimilarIdeaMatch {
  id: string;
  title: string;
  industry: string;
  status: string;
  similarity: number;
  proximity: 'strong' | 'possible';
  sharedSignals: string[];
  owner: { email: string; displayName: string; avatar?: string; isCurrentUser?: boolean };
  valuePerYear?: number | null;
  updatedAt?: string | null;
  matcherVersion: string;
}

export interface SimilarIdeasResponse {
  matches: SimilarIdeaMatch[];
  matcherVersion: string;
  fingerprint: string;
}

export interface QuestionValidationResult {
  valid: boolean;
  duplicate: boolean;
  kind: 'look_back' | 'track_live' | 'look_ahead' | 'what_to_do';
  drivesAction: string;
  metrics: string[];
  dimensions: string[];
  clearerQuestion: string;
  message: string;
  aiAssisted: boolean;
}

export type IdeaNextBestAction = 'join_existing' | 'contact_owner' | 'differentiate_scope' | 'continue_separately';

export interface IdeaComparisonResult {
  recommendedMatchId: string;
  nextBestAction: IdeaNextBestAction;
  recommendation: string;
  rationale: string;
  missingEvidence: string[];
  comparisons: Array<{
    id: string;
    overlap: string[];
    differences: string[];
    summary: string;
  }>;
  aiAssisted: boolean;
  fallback: boolean;
  cached?: boolean;
}

export interface IdeaReviewMetadataResponse {
  status: IdeaReviewStatus;
  revision: number;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  reviewer?: string | null;
  note?: string | null;
  latestNote?: string | null;
  approvedRevision?: number | null;
  history: Array<{
    action: 'submitted' | 'approved' | 'changes_requested' | 'rejected' | 'reopened';
    at: string;
    by?: string | null;
    note?: string | null;
    revision: number;
  }>;
}

export interface IdeaReviewItem {
  id: string;
  title: string;
  industry: string;
  owner: { email: string; displayName: string; avatar?: string };
  review: IdeaReviewMetadataResponse;
  idea?: Record<string, unknown>;
  updatedAt?: string | null;
  businessContext?: {
    spark?: unknown;
    brief?: string | null;
    impact?: unknown;
    summary?: unknown;
    valuePerYear?: number | null;
  };
  overlappingIdeas?: SimilarIdeaMatch[];
  overlapDecision?: {
    action: 'continue_independently';
    reasonCode: string;
    reasonText?: string;
    similarIdeaIds: string[];
    matcherVersion: string;
    fingerprint: string;
    acknowledgedAt: string;
  } | null;
}

export interface IdeaReviewDetail extends IdeaReviewItem {
  idea: Record<string, unknown>;
  isOwner: boolean;
}

export interface BuildAuthorizationResponse {
  authorized: boolean;
  reason?: string | null;
  code?: string | null;
  review?: IdeaReviewMetadataResponse;
}

/** One idea on the Insights leaderboard. */
export interface InsightsLeaderboardEntry {
  rank: number;
  idea_id: string;
  title: string;
  mode: 'ideate' | 'insights';
  industry: string;
  user_id: string;
  display_name: string;
  avatar: string;
  total: number;
  journey: number;
  quality: number | null;
  outcome: number;
  tier: string;
  dimensions: { key: string; label: string; score: number }[];
  approved: string[];
  step: string;
  status: 'exploring' | 'committed' | 'parked' | 'submitted' | 'approved' | 'shaping' | 'building' | 'live';
  value_per_year: number | null;
  session_id?: string | null;
  updated_at?: string | null;
  is_mine: boolean;
}

export type LeaderboardBoard = 'technical' | 'insights';

export interface LeaderboardSeason {
  id: string;
  board: LeaderboardBoard;
  kind: 'season' | 'snapshot';
  name: string;
  /** null = all time */
  startedAt: string | null;
  /** null = the live season */
  endedAt: string | null;
  entryCount: number;
  createdBy: string;
  createdAt: string | null;
}

export interface LeaderboardSeasons {
  board: LeaderboardBoard;
  current: LeaderboardSeason | null;
  archive: LeaderboardSeason[];
  canManage: boolean;
}

export interface IdeasSummary {
  total: number;
  byMode: { ideate: number; insights: number };
  funnel: Record<'ideate' | 'insights', Record<string, number>>;
  scored: number;
  avgQuality: number | null;
  qualityMax: number;
}

export interface WorkshopUser {
  display_name: string;
  email: string;
  workshop_level?: string;
  workshop_level_label?: string;
  updated_at?: string;
  last_session_id?: string;
  is_saved?: boolean;
  session_count?: number;
}

export interface WorkshopUsersResponse {
  total: number;
  users: WorkshopUser[];
}

// Analytics types
export interface AnalyticsSummary {
  total_sessions: number;
  total_users: number;
  total_feedback: number;
  positive_count: number;
  negative_count: number;
}

export interface AnalyticsUsage {
  avg_steps_per_session: number;
  prereqs_completed: number;
  total_prompts_generated: number;
  saved_sessions: number;
  avg_score: number;
}

export interface AnalyticsStepCount {
  step_number: number;
  completed: number;
  skipped: number;
}

export interface AnalyticsChapterFeedback {
  chapter: string;
  up: number;
  down: number;
}

export interface AnalyticsRecentSession {
  session_id: string;
  display_name: string;
  industry_label: string;
  use_case_label: string;
  workshop_level: string;
  workshop_level_label: string;
  completed_count: number;
  created_at: string;
}

export interface AnalyticsUserActivity {
  email: string;
  display_name: string;
  session_count: number;
  total_steps: number;
  best_score: number;
  feedback_given: number;
}

export interface AnalyticsFeedbackDetail {
  session_id: string;
  display_name: string;
  feedback_rating: string;
  feedback_comment: string;
  industry_label: string;
  use_case_label: string;
  created_at: string;
}

export interface AnalyticsData {
  summary: AnalyticsSummary;
  usage: AnalyticsUsage;
  by_industry: { industry: string; count: number }[];
  by_use_case: { use_case: string; count: number }[];
  by_level: { level: string; label: string; count: number }[];
  step_completion_counts: AnalyticsStepCount[];
  chapter_feedback: AnalyticsChapterFeedback[];
  recent_sessions: AnalyticsRecentSession[];
  user_activity: AnalyticsUserActivity[];
  feedback_details: AnalyticsFeedbackDetail[];
}

// ============== Hackathon API types ==============

export type HackathonRole = 'organizer' | 'judge' | 'participant';
export type HackathonStatus =
  | 'draft'
  | 'registration_open'
  | 'in_progress'
  | 'judging'
  | 'completed';

export interface HackathonSummary {
  hackathon_id: string;
  title: string;
  short_description: string;
  description: string;
  status: HackathonStatus;
  hackathon_type: string;
  prize_description: string;
  has_voting: boolean;
  hide_results_until_completed: boolean;
  team_count: number;
  submission_count: number;
  your_role: HackathonRole;
  can_manage: boolean;
  is_admin: boolean;
  created_by: string;
  created_at: string | null;
}

export interface HackathonTeamMember {
  email: string;
  name: string;
  role: 'leader' | 'member';
}

export interface HackathonTeam {
  team_id: string;
  name: string;
  description: string;
  leader_email: string;
  leader_name: string;
  max_members: number;
  members: HackathonTeamMember[];
  member_count: number;
  has_submission: boolean;
  is_mine: boolean;
}

export interface JudgeScore {
  criteria: Record<string, number>;
  feedback: string;
  ai_assisted: boolean;
}

export interface HackathonSubmission {
  submission_id: string;
  team_id: string;
  team_name: string;
  title: string;
  description: string;
  repo_url: string;
  demo_url: string;
  video_url: string;
  slides_url: string;
  vote_count: number;
  voted_by_me: boolean;
  scored_by_me: boolean;
  /** The current judge's own prior score (null if not a judge / not yet scored). */
  my_score: JudgeScore | null;
  /** How many judges AI-drafted their feedback (transparency). */
  ai_assisted_count: number;
  judge_count: number;
}

export interface HackathonJudge {
  email: string;
  name: string;
}

export interface JudgeCandidate {
  email: string;
  name: string;
}

export interface HackathonDetail {
  hackathon_id: string;
  title: string;
  description: string;
  short_description: string;
  status: HackathonStatus;
  hackathon_type: string;
  location: string;
  venue: string;
  registration_start: string | null;
  registration_end: string | null;
  start_date: string | null;
  end_date: string | null;
  submission_deadline: string | null;
  max_participants: number;
  max_team_size: number;
  min_team_size: number;
  total_prize_pool: number;
  prize_description: string;
  rules: string;
  topics: string[];
  judging_criteria: string[];
  has_team_matching: boolean;
  has_chat: boolean;
  has_voting: boolean;
  hide_results_until_completed: boolean;
  created_by: string;
  organizer_name: string;
  your_role: HackathonRole;
  your_email: string;
  can_manage: boolean;
  is_admin: boolean;
  participant_count: number;
  my_team_ids: string[];
  teams: HackathonTeam[];
  submissions: HackathonSubmission[];
  judges: HackathonJudge[];
}

export interface HackathonCreateRequest {
  title: string;
  description?: string;
  short_description?: string;
  hackathon_type?: string;
  location?: string;
  venue?: string;
  registration_start?: string | null;
  registration_end?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  submission_deadline?: string | null;
  max_participants?: number;
  max_team_size?: number;
  min_team_size?: number;
  total_prize_pool?: number;
  prize_description?: string;
  rules?: string;
  topics?: string[];
  judging_criteria?: string[];
  has_team_matching?: boolean;
  has_chat?: boolean;
  has_voting?: boolean;
  hide_results_until_completed?: boolean;
}

export interface HackathonFeedbackItem {
  judge_name: string;
  overall: number;
  feedback: string;
  ai_assisted: boolean;
  criteria: Record<string, number>;
}

export interface HackathonResultRow {
  rank: number;
  submission_id: string;
  team_name: string;
  title: string;
  avg_score: number;
  judge_count: number;
  vote_count: number;
  repo_url: string;
  demo_url: string;
  ai_assisted_count: number;
  feedback_items: HackathonFeedbackItem[];
}

export interface HackathonResults {
  hackathon_id: string;
  title: string;
  status: HackathonStatus;
  your_role: HackathonRole;
  can_manage: boolean;
  has_voting: boolean;
  results_hidden: boolean;
  results: HackathonResultRow[];
}

// ============== API Client ==============

class ApiClient {
  private baseUrl: string;
  private workshopDefaults?: Promise<WorkshopDefaults>;
  // Session-row writes issued so far and still in flight, so the background
  // session refresh never applies a read a write could have overtaken
  // (utils/sessionSync canApplyRefresh).
  private sessionWrites = { seq: 0, inflight: 0 };

  constructor(baseUrl: string = API_BASE_URL) {
    this.baseUrl = baseUrl;
  }

  /** A snapshot of the session-write counters (see sessionWrites). */
  sessionWriteState(): { seq: number; inflight: number } {
    return { ...this.sessionWrites };
  }

  private trackSessionWrite<T>(write: () => Promise<T>): Promise<T> {
    this.sessionWrites.seq += 1;
    this.sessionWrites.inflight += 1;
    return write().finally(() => {
      this.sessionWrites.inflight -= 1;
    });
  }

  private async fetch<T>(endpoint: string, options?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    return response.json();
  }

  /** Get all configuration data in a single request */
  async getAllData(): Promise<AllData> {
    return this.fetch<AllData>('/all-data');
  }

  /** Get list of industries */
  async getIndustries(): Promise<SelectOption[]> {
    return this.fetch<SelectOption[]>('/industries');
  }

  /** Get use cases for a specific industry */
  async getUseCases(industryId: string): Promise<SelectOption[]> {
    return this.fetch<SelectOption[]>(`/use-cases/${industryId}`);
  }

  /** Get the main prompt template for an industry and use case */
  async getPromptTemplate(industryId: string, useCaseId: string): Promise<{ prompt: string }> {
    return this.fetch<{ prompt: string }>(`/prompt-template/${industryId}/${useCaseId}`);
  }

  /** Generate prompt content for a workflow section */
  async generatePrompt(
    industry: string,
    useCase: string,
    sectionTag: string,
    useLlm: boolean = true,
    previousOutputs?: Record<string, string>,
    sessionId?: string | null
  ): Promise<GeneratedContent> {
    return this.fetch<GeneratedContent>('/generate-prompt', {
      method: 'POST',
      body: JSON.stringify({
        industry,
        use_case: useCase,
        section_tag: sectionTag,
        use_llm: useLlm,
        previous_outputs: previousOutputs,
        session_id: sessionId || undefined,  // Use session-specific parameters if provided
      }),
    });
  }

  /** Get section metadata (how_to_apply, expected_output, images) from lightweight cache-backed endpoint */
  async getSectionMetadata(
    sectionTag: string,
    industry: string = '',
    useCase: string = '',
    sessionId?: string | null
  ): Promise<SectionMetadata> {
    const params = new URLSearchParams({ industry, use_case: useCase });
    if (sessionId) params.set('session_id', sessionId);
    return this.fetch<SectionMetadata>(`/section-metadata/${encodeURIComponent(sectionTag)}?${params}`);
  }

  /** Get workflow steps configuration */
  async getWorkflowSteps(): Promise<WorkflowStep[]> {
    return this.fetch<WorkflowStep[]>('/workflow-steps');
  }

  /** Get prerequisites list */
  async getPrerequisites(): Promise<Prerequisite[]> {
    return this.fetch<Prerequisite[]>('/prerequisites');
  }

  /**
   * Generate prompt with streaming (Server-Sent Events)
   * Content arrives in real-time chunks for better UX
   */
  generatePromptStream(
    industry: string,
    useCase: string,
    sectionTag: string,
    onContent: (content: string) => void,
    onComplete: (model?: string) => void,
    onError: (error: string) => void,
    previousOutputs?: Record<string, string>,
    sessionId?: string | null,
    onRetry?: (attempt: number, maxAttempts: number, reason: string) => void,
    // Optional explicit assistant override (used by the Test Scenario tab to pick a
    // fork without a session). When omitted, the backend reads the assistant from
    // the session — preserving every existing call site's behavior unchanged.
    codingAssistant?: string | null,
    onWarning?: (code: string, message: string) => void,
  ): AbortController {
    const controller = new AbortController();

    (async () => {
      try {
        const response = await fetch(`${this.baseUrl}/generate-prompt-stream`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            industry,
            use_case: useCase,
            section_tag: sectionTag,
            use_llm: true,
            previous_outputs: previousOutputs,
            session_id: sessionId || undefined,  // Use session-specific parameters if provided
            coding_assistant: codingAssistant || undefined,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`API error: ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('No response body');
        }

        const decoder = new TextDecoder();
        let model: string | undefined;
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            onComplete(model);
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const jsonStr = line.slice(6).trim();
              if (!jsonStr || jsonStr === '[DONE]') continue;

              try {
                const data = JSON.parse(jsonStr);
                if (data.type === 'start' && data.model) {
                  model = data.model;
                } else if (data.type === 'retry' && onRetry) {
                  onRetry(data.attempt, data.max_attempts, data.reason);
                } else if (data.type === 'content' && data.content) {
                  onContent(data.content);
                } else if (data.type === 'warning' && onWarning) {
                  onWarning(data.code || 'warning', data.message || '');
                } else if (data.type === 'done') {
                  onComplete(model);
                  return;
                } else if (data.type === 'error') {
                  onError(data.error || 'Unknown error');
                  return;
                }
              } catch {
                // Skip malformed JSON chunks
              }
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          onError((err as Error).message || 'Streaming failed');
        }
      }
    })();

    return controller;
  }

  /**
   * Process an uploaded metadata CSV through the LLM (Server-Sent Events)
   * Generates a coding-assistant-ready prompt from the CSV content
   */
  processMetadataCsvStream(
    csvContent: string,
    industry: string,
    useCase: string,
    sessionId: string | null,
    sectionTag: string = 'bronze_table_metadata_upload',
    onContent: (content: string) => void,
    onComplete: (model?: string) => void,
    onError: (error: string) => void,
    onRetry?: (attempt: number, maxAttempts: number, reason: string) => void,
    onWarning?: (code: string, message: string) => void
  ): AbortController {
    const controller = new AbortController();

    (async () => {
      try {
        const response = await fetch(`${this.baseUrl}/process-metadata-csv`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            csv_content: csvContent,
            session_id: sessionId || undefined,
            industry,
            use_case: useCase,
            section_tag: sectionTag,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`API error: ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('No response body');
        }

        const decoder = new TextDecoder();
        let model: string | undefined;
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            onComplete(model);
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const jsonStr = line.slice(6).trim();
              if (!jsonStr || jsonStr === '[DONE]') continue;

              try {
                const data = JSON.parse(jsonStr);
                if (data.type === 'start' && data.model) {
                  model = data.model;
                } else if (data.type === 'retry' && onRetry) {
                  onRetry(data.attempt, data.max_attempts, data.reason);
                } else if (data.type === 'content' && data.content) {
                  onContent(data.content);
                } else if (data.type === 'warning' && onWarning) {
                  onWarning(data.code || 'warning', data.message || '');
                } else if (data.type === 'done') {
                  onComplete(model);
                  return;
                } else if (data.type === 'error') {
                  onError(data.error || 'Unknown error');
                  return;
                }
              } catch {
                // Skip malformed JSON chunks
              }
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          onError((err as Error).message || 'Streaming failed');
        }
      }
    })();

    return controller;
  }

  /**
   * Test prompt generation with custom values (Server-Sent Events)
   * Used by Configuration page to preview prompt output before saving
   */
  testPromptStream(
    sectionTag: string,
    systemPrompt: string,
    inputTemplate: string,
    bypassLlm: boolean,
    onContent: (content: string) => void,
    onComplete: (model?: string) => void,
    onError: (error: string) => void,
    industry: string = 'sample',
    useCase: string = 'booking_app',
    onRetry?: (attempt: number, maxAttempts: number, reason: string) => void,
    codingAssistant?: string,
    onWarning?: (code: string, message: string) => void,
  ): AbortController {
    const controller = new AbortController();

    (async () => {
      try {
        const body: Record<string, unknown> = {
          industry,
          use_case: useCase,
          section_tag: sectionTag,
          system_prompt: systemPrompt,
          input_template: inputTemplate,
          bypass_llm: bypassLlm,
        };
        if (codingAssistant) body.coding_assistant = codingAssistant;

        const response = await fetch(`${this.baseUrl}/test-prompt-stream`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`API error: ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('No response body');
        }

        const decoder = new TextDecoder();
        let model: string | undefined;
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            onComplete(model);
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const jsonStr = line.slice(6).trim();
              if (!jsonStr || jsonStr === '[DONE]') continue;

              try {
                const data = JSON.parse(jsonStr);
                if (data.type === 'start' && data.model) {
                  model = data.model;
                } else if (data.type === 'retry' && onRetry) {
                  onRetry(data.attempt, data.max_attempts, data.reason);
                } else if (data.type === 'content' && data.content) {
                  onContent(data.content);
                } else if (data.type === 'warning' && onWarning) {
                  onWarning(data.code || 'warning', data.message || '');
                } else if (data.type === 'done') {
                  onComplete(model);
                  return;
                } else if (data.type === 'error') {
                  onError(data.error || 'Unknown error');
                  return;
                }
              } catch {
                // Skip malformed JSON chunks
              }
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          onError((err as Error).message || 'Test streaming failed');
        }
      }
    })();

    return controller;
  }

  // ============== Configuration Management API ==============

  /** Get latest prompt configurations */
  async getLatestPromptConfigs(): Promise<PromptConfig[]> {
    return this.fetch<PromptConfig[]>('/config/prompts/latest');
  }

  /** Get versions of a specific prompt configuration */
  async getPromptConfigVersions(industry: string, useCase: string): Promise<ConfigVersionInfo[]> {
    return this.fetch<ConfigVersionInfo[]>(
      `/config/prompts/versions?industry=${encodeURIComponent(industry)}&use_case=${encodeURIComponent(useCase)}`
    );
  }

  /** Get a specific version of a prompt configuration */
  async getPromptConfigByVersion(industry: string, useCase: string, version: number): Promise<PromptConfig> {
    return this.fetch<PromptConfig>(
      `/config/prompts/version/${encodeURIComponent(industry)}/${encodeURIComponent(useCase)}/${version}`
    );
  }

  /** Create a new prompt configuration version */
  async createPromptConfig(request: PromptConfigCreateRequest): Promise<PromptConfig> {
    return this.fetch<PromptConfig>('/config/prompts', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  /** Add a new industry */
  async addIndustry(request: IndustryCreateRequest): Promise<{ success: boolean; message: string }> {
    return this.fetch('/config/industries', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  /** Add a new use case */
  async addUseCase(request: UseCaseCreateRequest): Promise<{ success: boolean; message: string }> {
    return this.fetch('/config/use-cases', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  /** Toggle active status for a use case */
  async toggleUseCaseActive(industry: string, useCase: string): Promise<{ success: boolean; is_active: boolean; message: string }> {
    return this.fetch(`/config/prompts/${encodeURIComponent(industry)}/${encodeURIComponent(useCase)}/toggle-active`, {
      method: 'PATCH',
    });
  }

  /** Toggle certified status for a use case */
  async toggleUseCaseCertified(industry: string, useCase: string): Promise<{ success: boolean; is_certified: boolean; message: string }> {
    return this.fetch(`/config/prompts/${encodeURIComponent(industry)}/${encodeURIComponent(useCase)}/toggle-certified`, {
      method: 'PATCH',
    });
  }

  /** Delete a use case */
  async deleteUseCase(industry: string, useCase: string): Promise<{ success: boolean; message: string }> {
    return this.fetch(`/config/prompts/${encodeURIComponent(industry)}/${encodeURIComponent(useCase)}`, {
      method: 'DELETE',
    });
  }

  /** Delete an industry and all its use cases */
  async deleteIndustry(industry: string): Promise<{ success: boolean; message: string }> {
    return this.fetch(`/config/industries/${encodeURIComponent(industry)}`, {
      method: 'DELETE',
    });
  }

  /** Get latest section inputs for a given coding assistant (defaults to '__default__'). */
  async getLatestSectionInputs(codingAssistant?: string): Promise<SectionInput[]> {
    const qs = codingAssistant
      ? `?coding_assistant=${encodeURIComponent(codingAssistant)}`
      : '';
    return this.fetch<SectionInput[]>(`/config/section-inputs/latest${qs}`);
  }

  /** Get versions of a specific section input for a coding assistant. */
  async getSectionInputVersions(
    sectionTag: string,
    codingAssistant?: string,
  ): Promise<ConfigVersionInfo[]> {
    const params = new URLSearchParams({ section_tag: sectionTag });
    if (codingAssistant) params.set('coding_assistant', codingAssistant);
    return this.fetch<ConfigVersionInfo[]>(
      `/config/section-inputs/versions?${params.toString()}`,
    );
  }

  /** Get a specific version of a section input for a coding assistant. */
  async getSectionInputByVersion(
    sectionTag: string,
    version: number,
    codingAssistant?: string,
  ): Promise<SectionInput> {
    const qs = codingAssistant
      ? `?coding_assistant=${encodeURIComponent(codingAssistant)}`
      : '';
    return this.fetch<SectionInput>(
      `/config/section-inputs/version/${encodeURIComponent(sectionTag)}/${version}${qs}`,
    );
  }

  /** Create a new section input version */
  async createSectionInput(request: SectionInputCreateRequest): Promise<SectionInput> {
    return this.fetch<SectionInput>('/config/section-inputs', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  /**
   * Create a brand-new fork for (section_tag, coding_assistant), seeded from
   * the current active Default row. Version starts at 1 for the new fork.
   */
  async forkSectionInput(
    sectionTag: string,
    codingAssistant: 'genie-code' | 'coda',
  ): Promise<SectionInput> {
    return this.fetch<SectionInput>('/config/section-inputs/fork', {
      method: 'POST',
      body: JSON.stringify({ section_tag: sectionTag, coding_assistant: codingAssistant }),
    });
  }

  /**
   * Soft-delete every version of a specific (section_tag, coding_assistant)
   * fork. Users on that assistant fall back to the Default row immediately.
   */
  async deleteSectionInputFork(
    sectionTag: string,
    codingAssistant: 'genie-code' | 'coda',
  ): Promise<{ success: boolean; message: string }> {
    const params = new URLSearchParams({
      section_tag: sectionTag,
      coding_assistant: codingAssistant,
    });
    return this.fetch(`/config/section-inputs/fork?${params.toString()}`, {
      method: 'DELETE',
    });
  }

  /** Get all section tags */
  async getSectionTags(): Promise<SectionTagInfo[]> {
    return this.fetch<SectionTagInfo[]>('/config/section-tags');
  }

  /** Delete a section input */
  async deleteSectionInput(sectionTag: string): Promise<{ success: boolean; message: string }> {
    return this.fetch(`/config/section-inputs/${encodeURIComponent(sectionTag)}`, {
      method: 'DELETE',
    });
  }

  // ============== Step Visibility API ==============

  /** Get list of disabled step section_tags for the given coding assistant
   * (omit for Default). Response shape is a plain string[] — unchanged. */
  async getDisabledSteps(codingAssistant?: string): Promise<string[]> {
    const qs = codingAssistant
      ? `?coding_assistant=${encodeURIComponent(codingAssistant)}`
      : '';
    return this.fetch<string[]>(`/config/disabled-steps${qs}`);
  }

  /** Combined runtime visibility fetch: disabled steps + disabled paths +
   * prerequisites visible for the session's active coding assistant.
   *
   * `disabled_paths` is a list of workshop-level identifiers (e.g. 'app-only',
   * 'lakehouse-di') the LevelSelector should grey out. Older servers that
   * predate this field omit it; callers must default to `[]`. */
  async getVisibility(
    codingAssistant?: string,
  ): Promise<{
    coding_assistant: string;
    disabled_steps: string[];
    disabled_paths?: string[];
    prerequisites_visible: boolean;
  }> {
    const qs = codingAssistant
      ? `?coding_assistant=${encodeURIComponent(codingAssistant)}`
      : '';
    return this.fetch(`/config/visibility${qs}`);
  }

  /** Fetch the engine-composed step outline for a track (Phase 3 T3b-2b). The
   * response is FLAT and ordered — the same sequence the MCP outline tool
   * returns — reflecting the session's PERSISTED composition inputs
   * (chainContext / flags). Pass `sessionId` to compose the saved variant;
   * omit it for the fresh (all-locked-after-first) outline. Mirrors
   * `getVisibility`: a thin GET the caller wraps in a cancelled-flag effect. */
  async getTrackOutline(
    track: string,
    sessionId?: string,
  ): Promise<TrackOutlineResponse> {
    const qs = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : '';
    return this.fetch<TrackOutlineResponse>(
      `/track/${encodeURIComponent(track)}/outline${qs}`,
    );
  }

  /** Fetch the engine-composed step outline for an EPHEMERAL, UNPERSISTED
   * composition (Phase 3 T4a). Sibling to `getTrackOutline` — it does NOT overload
   * the session-only GET. It POSTs the composition inputs the /config/test-scenario
   * sandbox is previewing (direction + AI/medallion/genie `flags`) with NO session
   * id, so the backend builds a bare SessionState and returns engine.outline without
   * loading or persisting anything. The arbitrary client-side disabled-tag filter
   * (per-assistant hides, cleanup/iterate tail sections) is applied by the caller on
   * top of the returned order, exactly as `orderedSectionsForRead` does. */
  async previewTrackOutline(
    track: string,
    params: { direction?: 'forward' | 'reverse'; flags?: Record<string, boolean> } = {},
  ): Promise<TrackOutlineResponse> {
    return this.fetch<TrackOutlineResponse>(
      `/track/${encodeURIComponent(track)}/outline/preview`,
      {
        method: 'POST',
        body: JSON.stringify({
          ...(params.direction != null ? { direction: params.direction } : {}),
          ...(params.flags != null ? { flags: params.flags } : {}),
        }),
      },
    );
  }

  /** Admin: full three-column visibility matrix (Default / CoDA / Genie Code).
   * `kind: 'path'` rows are workshop-level visibility entries keyed by
   * `__path_<level>__`. */
  async getStepVisibilityMatrix(): Promise<{
    items: Array<{
      section_key: string;
      kind: 'step' | 'prerequisites' | 'path';
      default_enabled: boolean;
      coda_enabled: boolean;
      genie_code_enabled: boolean;
    }>;
  }> {
    return this.fetch('/config/step-visibility-matrix');
  }

  /** Set a step's visibility for a specific coding assistant.
   * Omit codingAssistant (or pass '__default__') to update the Default value. */
  async setStepVisibility(
    sectionKey: string,
    enabled: boolean,
    codingAssistant?: string,
  ): Promise<{
    success: boolean;
    section_key: string;
    coding_assistant: string;
    enabled: boolean;
  }> {
    const body: { enabled: boolean; coding_assistant?: string } = { enabled };
    if (codingAssistant) body.coding_assistant = codingAssistant;
    return this.fetch(`/config/step-visibility/${encodeURIComponent(sectionKey)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  /** Backward-compatible alias used by older call sites. Updates the Default
   * value (equivalent to setStepVisibility(tag, enabled) with no assistant). */
  async toggleStepVisibility(
    sectionTag: string,
    enabled: boolean,
  ): Promise<{ success: boolean; section_tag: string; step_enabled: boolean }> {
    return this.fetch(`/config/step-visibility/${encodeURIComponent(sectionTag)}`, {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    });
  }

  // ============== Workshop Parameters API ==============

  /** Get all workshop parameters */
  async getWorkshopParameters(): Promise<WorkshopParameter[]> {
    return this.fetch<WorkshopParameter[]>('/config/workshop-parameters');
  }

  /** Get a specific workshop parameter by key */
  async getWorkshopParameter(paramKey: string): Promise<WorkshopParameter> {
    return this.fetch<WorkshopParameter>(`/config/workshop-parameters/${paramKey}`);
  }

  /** Update a workshop parameter value */
  async updateWorkshopParameter(paramKey: string, paramValue: string): Promise<{ success: boolean; message: string }> {
    return this.fetch(`/config/workshop-parameters/${paramKey}`, {
      method: 'PUT',
      body: JSON.stringify({ param_value: paramValue }),
    });
  }

  /** Get all workshop parameters as a key-value dictionary */
  async getWorkshopParametersDict(): Promise<Record<string, string>> {
    return this.fetch<Record<string, string>>('/config/workshop-parameters-dict');
  }

  /**
   * New-session defaults (VIBE_DEFAULT_TRACK, VIBE_GENIE_CODE_DEFAULT_TRACK,
   * VIBE_RECOMMENDED_TRACK, VIBE_DEFAULT_GENIE_ONTOLOGY). Fetched once per page;
   * on any failure it logs once and resolves to FALLBACK_WORKSHOP_DEFAULTS.
   */
  getWorkshopDefaults(): Promise<WorkshopDefaults> {
    this.workshopDefaults ??= this.fetch<Partial<WorkshopDefaults>>('/config/workshop-defaults')
      .then(d => ({
        defaultTrack: typeof d.defaultTrack === 'string' && d.defaultTrack ? d.defaultTrack : FALLBACK_WORKSHOP_DEFAULTS.defaultTrack,
        genieCodeDefaultTrack: typeof d.genieCodeDefaultTrack === 'string' && d.genieCodeDefaultTrack ? d.genieCodeDefaultTrack : FALLBACK_WORKSHOP_DEFAULTS.genieCodeDefaultTrack,
        recommendedTrack: typeof d.recommendedTrack === 'string' && d.recommendedTrack ? d.recommendedTrack : FALLBACK_WORKSHOP_DEFAULTS.recommendedTrack,
        includeGenieOntology: typeof d.includeGenieOntology === 'boolean' ? d.includeGenieOntology : FALLBACK_WORKSHOP_DEFAULTS.includeGenieOntology,
      }))
      .catch(err => {
        console.warn('Could not load workshop defaults; falling back to default workshop settings:', err);
        return FALLBACK_WORKSHOP_DEFAULTS;
      });
    return this.workshopDefaults;
  }

  /** Insights add-ons turned on for everyone (INSIGHTS_BUILD_RECIPES). */
  async getInsightsRecipes(): Promise<{ enabled: string[] }> {
    return this.fetch<{ enabled: string[] }>('/config/insights-recipes');
  }

  /** Delete a workshop parameter */
  async deleteWorkshopParameter(paramKey: string): Promise<{ success: boolean; message: string }> {
    return this.fetch(`/config/workshop-parameters/${encodeURIComponent(paramKey)}`, {
      method: 'DELETE',
    });
  }

  /** Update whether a parameter can be overridden at session level */
  async updateWorkshopParameterOverride(paramKey: string, allowOverride: boolean): Promise<{ success: boolean }> {
    return this.fetch(`/config/workshop-parameters/${encodeURIComponent(paramKey)}/override`, {
      method: 'PUT',
      body: JSON.stringify({ allow_session_override: allowOverride }),
    });
  }

  // ============== Session Parameters API ==============

  /** Get effective parameters for a session (merged global + overrides) */
  async getSessionParameters(sessionId: string): Promise<SessionParameter[]> {
    return this.fetch<SessionParameter[]>(`/session/${sessionId}/parameters`);
  }

  /** Update session parameter overrides */
  async updateSessionParameters(sessionId: string, parameters: Record<string, string>): Promise<{ success: boolean }> {
    return this.fetch(`/session/${sessionId}/parameters`, {
      method: 'PUT',
      body: JSON.stringify({ parameters }),
    });
  }

  /** Reset a session parameter to global default */
  async resetSessionParameter(sessionId: string, paramKey: string): Promise<{ success: boolean }> {
    return this.fetch(`/session/${sessionId}/parameters/${encodeURIComponent(paramKey)}`, {
      method: 'DELETE',
    });
  }

  // ============== Lakehouse Params API (Chapter 3 - Step 10) ==============

  /** Get effective lakehouse catalog/schema for a session */
  async getLakehouseParams(sessionId: string): Promise<LakehouseParams> {
    return this.fetch<LakehouseParams>(`/session/${sessionId}/lakehouse-params`);
  }

  /** Update lakehouse catalog/schema for a session */
  async updateLakehouseParams(sessionId: string, catalog: string, schemaName: string): Promise<{ success: boolean }> {
    return this.fetch(`/session/${sessionId}/lakehouse-params`, {
      method: 'PUT',
      body: JSON.stringify({ catalog, schema_name: schemaName }),
    });
  }

  /** Reset lakehouse params to global defaults */
  async resetLakehouseParams(sessionId: string): Promise<{ success: boolean }> {
    return this.fetch(`/session/${sessionId}/lakehouse-params`, {
      method: 'DELETE',
    });
  }

  /** Auto-set lakehouse params from Lakebase UC catalog (called when Step 9 completes) */
  async autoSetLakehouseParamsFromLakebase(sessionId: string): Promise<LakehouseParams> {
    return this.fetch<LakehouseParams>(`/session/${sessionId}/lakehouse-params/auto-from-lakebase`, {
      method: 'POST',
    });
  }

  // ============== Session Management API ==============

  /** Get or create the user's default session (continues where they left off) */
  async getDefaultSession(): Promise<SessionLoadResponse> {
    return this.fetch<SessionLoadResponse>('/session/default');
  }

  /** Create a brand new session (starts fresh, overwriting any existing default) */
  async createNewSession(): Promise<NewSessionResponse> {
    return this.fetch<NewSessionResponse>('/session/new');
  }

  /** Save session to database */
  async saveSession(request: SessionSaveRequest): Promise<SessionSaveResponse> {
    return this.trackSessionWrite(() => this.fetch<SessionSaveResponse>('/session/save', {
      method: 'POST',
      body: JSON.stringify(request),
    }));
  }

  /** Load session by ID */
  async loadSession(sessionId: string): Promise<SessionLoadResponse> {
    return this.fetch<SessionLoadResponse>(`/session/${sessionId}`);
  }

  /** Delete session */
  async deleteSession(sessionId: string): Promise<{ success: boolean; message: string }> {
    return this.fetch(`/session/${sessionId}`, {
      method: 'DELETE',
    });
  }

  /** Update a specific step's generated prompt */
  async updateStepPrompt(request: UpdateStepPromptRequest): Promise<{ success: boolean; message: string }> {
    return this.trackSessionWrite(() => this.fetch<{ success: boolean; message: string }>('/session/update-step', {
      method: 'POST',
      body: JSON.stringify(request),
    }));
  }

  /** Update session metadata (industry/use case selection) */
  async updateSessionMetadata(request: UpdateSessionMetadataRequest): Promise<{ success: boolean; message: string }> {
    return this.trackSessionWrite(() => this.fetch<{ success: boolean; message: string }>('/session/update-metadata', {
      method: 'POST',
      body: JSON.stringify(request),
    }));
  }

  /** Submit feedback for a session */
  async submitFeedback(request: FeedbackRequest): Promise<{ success: boolean; message: string }> {
    return this.fetch('/session/feedback', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  /** Submit thumbs up/down feedback for a completed chapter */
  async submitChapterFeedback(request: ChapterFeedbackRequest): Promise<{ success: boolean; message: string }> {
    return this.fetch('/session/chapter-feedback', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  /** Get list of user's sessions */
  async getUserSessions(): Promise<SessionListItem[]> {
    return this.fetch<SessionListItem[]>('/session/user/list');
  }

  /** Check Lakebase session status */
  async getSessionLakebaseStatus(): Promise<{ configured: boolean; mode: string; reachable?: boolean | null }> {
    return this.fetch('/session/status/lakebase');
  }

  /** Get current logged in user */
  async getCurrentUser(): Promise<{ user: string; display_name: string }> {
    return this.fetch('/user/current');
  }

  // ============== Leaderboard API ==============

  /** Get leaderboard with top performers */
  async getLeaderboard(): Promise<LeaderboardEntry[]> {
    return this.fetch<LeaderboardEntry[]>('/leaderboard?limit=100');
  }

  /** Get all distinct workshop users */
  async getWorkshopUsers(): Promise<WorkshopUsersResponse> {
    return this.fetch<WorkshopUsersResponse>('/workshop-users');
  }

  /** Get all sessions (saved + unsaved) for a specific user */
  async getUserSessionsByEmail(email: string): Promise<SessionListItem[]> {
    return this.fetch<SessionListItem[]>(`/workshop-users/sessions?email=${encodeURIComponent(email)}`);
  }

  // ============== Hackathon API ==============

  /**
   * Like `fetch`, but raises with the backend's `detail` message (e.g.
   * "You are already on a team") instead of the bare HTTP status, so the
   * hackathon UI can show actionable errors.
   */
  private async hkFetch<T>(endpoint: string, options?: RequestInit): Promise<T> {
    // Dev-only: if a persona is selected (local dev / Playwright), forward it so
    // the backend resolves the acting user. The backend ignores this header in
    // production (Lakebase on), so it's a no-op there.
    const devHeaders = getDevPersonaHeader();
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...devHeaders, ...options?.headers },
    });
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = await response.json();
        if (body?.detail) detail = typeof body.detail === 'string'
          ? body.detail
          : JSON.stringify(body.detail);
      } catch {
        // non-JSON error body; keep status text
      }
      throw new Error(detail);
    }
    return response.json();
  }

  /** List all hackathons (with your per-hackathon role + counts). */
  async listHackathons(): Promise<HackathonSummary[]> {
    return this.hkFetch<HackathonSummary[]>('/hackathons');
  }

  /** Create a hackathon (you become its organizer). */
  async createHackathon(body: HackathonCreateRequest): Promise<{ hackathon_id: string }> {
    return this.hkFetch('/hackathons', { method: 'POST', body: JSON.stringify(body) });
  }

  /** Full hackathon detail: teams, submissions, judges, your role. */
  async getHackathon(hid: string): Promise<HackathonDetail> {
    return this.hkFetch<HackathonDetail>(`/hackathons/${encodeURIComponent(hid)}`);
  }

  /** Organizer or admin: edit config / advance or roll back status. */
  async updateHackathon(
    hid: string,
    body: Partial<HackathonCreateRequest> & { status?: HackathonStatus },
  ): Promise<{ success: boolean }> {
    return this.hkFetch(`/hackathons/${encodeURIComponent(hid)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  }

  /** Organizer or admin: delete a hackathon and all its teams/submissions/scores/votes. */
  async deleteHackathon(hid: string): Promise<{ success: boolean }> {
    return this.hkFetch(`/hackathons/${encodeURIComponent(hid)}`, {
      method: 'DELETE',
    });
  }

  /** Organizer-only: add a judge by email. */
  async addJudge(hid: string, judgeEmail: string): Promise<{ success: boolean }> {
    return this.hkFetch(`/hackathons/${encodeURIComponent(hid)}/judges`, {
      method: 'POST',
      body: JSON.stringify({ judge_email: judgeEmail }),
    });
  }

  /** Organizer-only: bulk-assign judges by email. */
  async assignJudges(hid: string, judgeEmails: string[]): Promise<{ success: boolean; added: number }> {
    return this.hkFetch(`/hackathons/${encodeURIComponent(hid)}/judges`, {
      method: 'POST',
      body: JSON.stringify({ judge_emails: judgeEmails }),
    });
  }

  /** Organizer-only: remove a judge by email. */
  async removeJudge(hid: string, email: string): Promise<{ success: boolean }> {
    return this.hkFetch(`/hackathons/${encodeURIComponent(hid)}/judges/${encodeURIComponent(email)}`, { method: 'DELETE' });
  }

  /** Organizer-only: list candidate users eligible to be judges. */
  async getJudgeCandidates(hid: string): Promise<{ candidates: { email: string; name: string }[] }> {
    return this.hkFetch(`/hackathons/${encodeURIComponent(hid)}/judge-candidates`);
  }

  /** Participant: create a team (you become leader). */
  async createTeam(
    hid: string,
    body: { name: string; description?: string; max_members?: number; is_public?: boolean },
  ): Promise<{ team_id: string }> {
    return this.hkFetch(`/hackathons/${encodeURIComponent(hid)}/teams`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /** Participant: join an existing team. */
  async joinTeam(hid: string, teamId: string): Promise<{ success: boolean }> {
    return this.hkFetch(
      `/hackathons/${encodeURIComponent(hid)}/teams/${encodeURIComponent(teamId)}/join`,
      { method: 'POST' },
    );
  }

  /** Participant: leave a team (auto-promotes next member or deletes empty team). */
  async leaveTeam(
    hid: string,
    teamId: string,
  ): Promise<{ success: boolean; team_deleted?: boolean; new_leader?: string }> {
    return this.hkFetch(
      `/hackathons/${encodeURIComponent(hid)}/teams/${encodeURIComponent(teamId)}/leave`,
      { method: 'POST' },
    );
  }

  /** Team leader or organizer/admin: delete a team and its submission/scores/votes. */
  async deleteTeam(hid: string, teamId: string): Promise<{ success: boolean }> {
    return this.hkFetch(
      `/hackathons/${encodeURIComponent(hid)}/teams/${encodeURIComponent(teamId)}`,
      { method: 'DELETE' },
    );
  }

  /** Team leader or organizer/admin: remove a member from a team. */
  async removeTeamMember(
    hid: string,
    teamId: string,
    email: string,
  ): Promise<{ success: boolean }> {
    return this.hkFetch(
      `/hackathons/${encodeURIComponent(hid)}/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(email)}`,
      { method: 'DELETE' },
    );
  }

  /** Team leader: create or update the team's submission. */
  async submitProject(
    hid: string,
    teamId: string,
    body: {
      title: string;
      description?: string;
      repo_url?: string;
      demo_url?: string;
      video_url?: string;
      slides_url?: string;
    },
  ): Promise<{ success: boolean }> {
    return this.hkFetch(
      `/hackathons/${encodeURIComponent(hid)}/teams/${encodeURIComponent(teamId)}/submit`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  }

  /** Judge: submit/update a score for a submission. */
  async scoreSubmission(
    hid: string,
    submissionId: string,
    body: { criteria: Record<string, number>; feedback?: string; ai_assisted?: boolean },
  ): Promise<{ success: boolean; overall: number }> {
    return this.hkFetch(
      `/hackathons/${encodeURIComponent(hid)}/submissions/${encodeURIComponent(submissionId)}/score`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  }

  /** Any user: toggle a community vote on a submission. */
  async voteSubmission(
    hid: string,
    submissionId: string,
  ): Promise<{ voted: boolean; vote_count: number }> {
    return this.hkFetch(
      `/hackathons/${encodeURIComponent(hid)}/submissions/${encodeURIComponent(submissionId)}/vote`,
      { method: 'POST' },
    );
  }

  /** Computed results leaderboard for a hackathon. */
  async getHackathonResults(hid: string): Promise<HackathonResults> {
    return this.hkFetch<HackathonResults>(`/hackathons/${encodeURIComponent(hid)}/results`);
  }

  /**
   * AI-assist: draft text for a hackathon field with the LLM.
   * `available: false` means no serving endpoint is configured (local dev);
   * `notice` then carries the friendly message to show the user.
   */
  async hackathonAiGenerate(
    field:
      | 'hackathon_description'
      | 'hackathon_short'
      | 'team_description'
      | 'submission_description'
      | 'judge_feedback',
    context: Record<string, unknown>,
  ): Promise<{ text: string; model: string; available: boolean; notice: string }> {
    return this.hkFetch('/hackathons/ai/generate', {
      method: 'POST',
      body: JSON.stringify({ field, context }),
    });
  }

  /** Dev-only: whether the persona switcher is available + suggested personas. */
  async getDevPersonaConfig(): Promise<DevPersonaConfig> {
    return this.hkFetch<DevPersonaConfig>('/hackathons/dev/persona-config');
  }

  // ============== Analytics API ==============

  /** Get read-only analytics data for the dashboard */
  async getAnalytics(): Promise<AnalyticsData> {
    return this.fetch<AnalyticsData>('/admin/analytics');
  }

  // ============== Section Image Upload Methods ==============

  /** Upload an image for a section field (how_to_apply or expected_output) */
  async uploadSectionImage(
    file: File,
    sectionTag: string,
    fieldType: 'how_to_apply' | 'expected_output'
  ): Promise<{ success: boolean; image: ImageMetadata; total_images: number }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('section_tag', sectionTag);
    formData.append('field_type', fieldType);

    const response = await fetch(`${API_BASE_URL}/uploads/section-image`, {
      method: 'POST',
      body: formData,
      // Don't set Content-Type header - browser will set it with boundary for multipart
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Upload failed' }));
      throw new Error(error.detail || 'Upload failed');
    }

    return response.json();
  }

  /** Delete an image from a section field */
  async deleteSectionImage(
    imageId: string,
    sectionTag: string,
    fieldType: 'how_to_apply' | 'expected_output'
  ): Promise<{ success: boolean; deleted_id: string; remaining_images: number }> {
    const params = new URLSearchParams({
      section_tag: sectionTag,
      field_type: fieldType,
    });

    const response = await fetch(
      `${API_BASE_URL}/uploads/section-image/${imageId}?${params}`,
      { method: 'DELETE' }
    );

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Delete failed' }));
      throw new Error(error.detail || 'Delete failed');
    }

    return response.json();
  }

  /** Get list of images for a section field */
  async getSectionImages(
    sectionTag: string,
    fieldType: 'how_to_apply' | 'expected_output'
  ): Promise<{ section_tag: string; field_type: string; images: ImageMetadata[]; count: number }> {
    return this.fetch(`/uploads/section-images/${sectionTag}/${fieldType}`);
  }

  // ===========================================================================
  // BUILD YOUR USE CASE [BETA]
  // ===========================================================================

  /**
   * Stream use case generation from the LLM (Server-Sent Events).
   * Returns an AbortController to cancel the stream.
   */
  useCaseBuilderStream(
    params: {
      industry?: string;
      use_case_name?: string;
      hints?: string;
      images?: string[];
      text_attachments?: { name: string; content: string }[];
      pdf_attachments?: { name: string; data: string }[];
      current_draft?: string;
      refinement_feedback?: string;
      mode: 'generate' | 'refine';
    },
    onContent: (content: string) => void,
    onComplete: (model?: string) => void,
    onError: (error: string) => void,
    onRetry?: (attempt: number, maxAttempts: number, reason: string) => void,
    onWarning?: (code: string, message: string) => void,
  ): AbortController {
    const controller = new AbortController();

    (async () => {
      try {
        const response = await fetch(`${this.baseUrl}/usecase-builder/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`API error: ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('No response body');
        }

        const decoder = new TextDecoder();
        let model: string | undefined;
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            onComplete(model);
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const jsonStr = line.slice(6).trim();
              if (!jsonStr || jsonStr === '[DONE]') continue;

              try {
                const data = JSON.parse(jsonStr);
                if (data.type === 'start' && data.model) {
                  model = data.model;
                } else if (data.type === 'retry' && onRetry) {
                  onRetry(data.attempt, data.max_attempts, data.reason);
                } else if (data.type === 'content' && data.content) {
                  onContent(data.content);
                } else if (data.type === 'warning' && onWarning) {
                  onWarning(data.code || 'warning', data.message || '');
                } else if (data.type === 'done') {
                  onComplete(model);
                  return;
                } else if (data.type === 'error') {
                  onError(data.error || 'Unknown error');
                  return;
                }
              } catch {
                // Skip malformed JSON chunks
              }
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          onError((err as Error).message || 'Streaming failed');
        }
      }
    })();

    return controller;
  }

  // ===========================================================================
  // IDEATE
  // ===========================================================================

  /** Run one structured Ideate step. Throws with a friendly message on failure. */
  async ideateStep<T = unknown>(
    step: string,
    idea: Record<string, unknown>,
    feedback?: string,
  ): Promise<T> {
    return (await this.ideateStepWithModel<T>(step, idea, feedback)).data;
  }

  /** Same as `ideateStep`, plus which model answered and whether it was a fallback. */
  async ideateStepWithModel<T = unknown>(
    step: string,
    idea: Record<string, unknown>,
    feedback?: string,
    signal?: AbortSignal,
  ): Promise<{ data: T; model: string; fallback: boolean }> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 55_000);
    const onCallerAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onCallerAbort, { once: true });
    }
    try {
      const response = await fetch(`${this.baseUrl}/ideate/step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step, idea, feedback }),
        signal: controller.signal,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = (response.status === 504 || response.status === 408)
          ? (body.error || 'That step took too long. Click Try again.')
          : (body.error || `Request failed (${response.status})`);
        throw Object.assign(new Error(message), { status: response.status });
      }
      return { data: body.data as T, model: body.model ?? '', fallback: !!body.fallback };
    } catch (e) {
      if (timedOut) {
        throw Object.assign(new Error('That step took too long. Click Try again.'), { status: 504 });
      }
      throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onCallerAbort);
    }
  }

  async validateIdeaQuestion(
    question: string,
    existingQuestions: string[],
    idea: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<QuestionValidationResult> {
    const response = await fetch(`${this.baseUrl}/ideate/questions/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, existing_questions: existingQuestions, idea }),
      signal,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || `Request failed (${response.status})`), { status: response.status });
    return body as QuestionValidationResult;
  }

  /** Submit a committed idea to the use case catalog. It lands inactive until an admin turns it on. */
  async ideateSubmit(params: {
    idea_id?: string;
    idea: Record<string, unknown>;
    business_case?: Record<string, unknown> | null;
    value_profile?: Record<string, unknown> | null;
    brief?: string;
    industry?: string;
    industry_label: string;
    use_case_label: string;
    category?: string;
    use_case?: string;
  }): Promise<{ industry: string; industryLabel: string; useCase: string; useCaseLabel: string; version: number; review?: IdeaReviewMetadataResponse }> {
    const response = await fetch(`${this.baseUrl}/ideate/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
    return body;
  }

  /** My saved ideas, each with its server-computed `score`. */
  async ideasList(): Promise<Record<string, unknown>[]> {
    const response = await fetch(`${this.baseUrl}/ideate/ideas`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || `Request failed (${response.status})`), { status: response.status });
    return body.ideas ?? [];
  }

  /** Save one idea; returns the points the server computed for it. */
  async ideaSave(idea: Record<string, unknown>, valuePerYear?: number | null): Promise<{ id: string; score: IdeaScoreResponse; review?: IdeaReviewMetadataResponse }> {
    const response = await fetch(`${this.baseUrl}/ideate/ideas/${encodeURIComponent(String(idea.id))}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea, value_per_year: valuePerYear ?? null }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || `Request failed (${response.status})`), { status: response.status });
    return body;
  }

  async findSimilarIdeas(params: {
    idea_id?: string;
    idea?: Record<string, unknown>;
    text?: string;
    title?: string;
    industry?: string;
  }): Promise<SimilarIdeasResponse> {
    return this.fetch('/ideate/ideas/similar', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async compareSimilarIdeas(params: {
    idea_id?: string;
    idea?: Record<string, unknown>;
    text?: string;
    title?: string;
    industry?: string;
    match_ids: string[];
  }): Promise<IdeaComparisonResult> {
    return this.fetch('/ideate/ideas/compare', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async ideaDelete(id: string): Promise<void> {
    await fetch(`${this.baseUrl}/ideate/ideas/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  /** Anyone signed in can read an idea; only the owner can edit it. */
  async ideaGet(id: string): Promise<{ idea: Record<string, unknown>; owner: { displayName: string; avatar: string }; isOwner: boolean }> {
    const response = await fetch(`${this.baseUrl}/ideate/ideas/${encodeURIComponent(id)}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || `Request failed (${response.status})`), { status: response.status });
    return body;
  }

  /** Ask the AI judge for the idea's quality scorecard. */
  async ideaScore(id: string): Promise<{ score: IdeaScoreResponse; cached: boolean }> {
    const response = await fetch(`${this.baseUrl}/ideate/ideas/${encodeURIComponent(id)}/score`, { method: 'POST' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || `Request failed (${response.status})`), { status: response.status });
    return body;
  }

  /** Whether the signed-in user may review ideas. */
  async ideaReviewCapability(): Promise<{
    canReview: boolean;
    email?: string | null;
    reviewPolicy?: 'authenticated' | 'allowlist';
    ideaStudioVersion?: 'v1' | 'v2';
  }> {
    return this.fetch('/ideate/reviews/capability');
  }

  /** Review queue; pending is the default workspace view. */
  async ideaReviews(status: IdeaReviewStatus | 'all' = 'pending'): Promise<IdeaReviewItem[]> {
    const body = await this.fetch<{ ideas?: IdeaReviewItem[]; items?: IdeaReviewItem[] }>(
      `/ideate/reviews?status=${encodeURIComponent(status)}`,
    );
    return body.ideas ?? body.items ?? (body as unknown as IdeaReviewItem[]);
  }

  async ideaReviewDetail(id: string): Promise<IdeaReviewDetail> {
    return this.fetch(`/ideate/reviews/${encodeURIComponent(id)}`);
  }

  /** Reviewer decides the current submitted revision. */
  async ideaReviewAction(
    id: string,
    action: IdeaReviewDecision,
    note?: string,
  ): Promise<{ review: IdeaReviewMetadataResponse }> {
    return this.fetch(`/ideate/reviews/${encodeURIComponent(id)}/actions`, {
      method: 'POST',
      body: JSON.stringify({ action: action === 'changes_requested' ? 'request_changes' : action, note: note?.trim() || null }),
    });
  }

  /** Canonical server gate for every build start or revision update. */
  async ideaBuildAuthorization(id: string, revision: number, operation: 'start' | 'update'): Promise<BuildAuthorizationResponse> {
    const q = new URLSearchParams({ revision: String(revision), operation });
    const response = await fetch(`${this.baseUrl}/ideate/ideas/${encodeURIComponent(id)}/build-authorization?${q}`);
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || `Request failed (${response.status})`), { status: response.status, review: body.review });
    return body;
  }

  async insightsLeaderboard(params: { limit?: number; mode?: string; industry?: string } = {}): Promise<InsightsLeaderboardEntry[]> {
    const q = new URLSearchParams();
    if (params.limit) q.set('limit', String(params.limit));
    if (params.mode) q.set('mode', params.mode);
    if (params.industry) q.set('industry', params.industry);
    const response = await fetch(`${this.baseUrl}/insights/leaderboard?${q}`);
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return response.json();
  }

  async leaderboardSeasons(board: LeaderboardBoard): Promise<LeaderboardSeasons> {
    return this.fetch<LeaderboardSeasons>(`/leaderboards/${board}/seasons`, { headers: getDevPersonaHeader() });
  }

  /** A frozen archive; `entries` has the board's own row shape. */
  async leaderboardSeason<T = unknown>(id: string): Promise<LeaderboardSeason & { entries: T[] }> {
    return this.fetch(`/leaderboards/seasons/${encodeURIComponent(id)}`);
  }

  async leaderboardAdmin(action: 'snapshot' | 'reset', board: LeaderboardBoard | 'all', name?: string): Promise<unknown> {
    return this.adminPost(`/admin/leaderboards/${board}/${action}`, { name: name || null });
  }

  async leaderboardRestore(seasonId: string): Promise<unknown> {
    return this.adminPost(`/admin/leaderboards/seasons/${encodeURIComponent(seasonId)}/restore`, {});
  }

  private async adminPost(path: string, payload: unknown): Promise<unknown> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getDevPersonaHeader() },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
    return body;
  }

  async ideasSummary(): Promise<IdeasSummary> {
    const response = await fetch(`${this.baseUrl}/ideate/ideas-summary`);
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return response.json();
  }

  /** Stream the Ideate brief (SSE). Returns an AbortController to cancel. */
  ideateBriefStream(
    params: { idea: Record<string, unknown>; feedback?: string; current_brief?: string },
    onContent: (content: string) => void,
    onComplete: () => void,
    onError: (error: string) => void,
  ): AbortController {
    const controller = new AbortController();

    (async () => {
      try {
        const response = await fetch(`${this.baseUrl}/ideate/brief`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`API error: ${response.status}`);
        const reader = response.body?.getReader();
        if (!reader) throw new Error('No response body');

        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            onComplete();
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const jsonStr = line.slice(6).trim();
            if (!jsonStr) continue;
            try {
              const data = JSON.parse(jsonStr);
              if (data.type === 'content' && data.content) onContent(data.content);
              else if (data.type === 'done') { onComplete(); return; }
              else if (data.type === 'error') { onError(data.error || 'Unknown error'); return; }
            } catch {
              // Skip malformed chunks
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') onError((err as Error).message || 'Streaming failed');
      }
    })();

    return controller;
  }

  /** Save a use case description to the community library */
  async saveUseCase(data: {
    industry: string;
    use_case_name: string;
    description: string;
  }): Promise<{ success: boolean; id: number; message: string }> {
    const response = await fetch(`${this.baseUrl}/usecase-builder/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Save failed' }));
      throw new Error(err.detail || 'Save failed');
    }
    return response.json();
  }

  /** Get all saved use cases (public community library) */
  async listSavedUseCases(): Promise<{ use_cases: SavedUseCase[] }> {
    return this.fetch('/usecase-builder/list');
  }

  /** Update a saved use case (collaborative -- any user can edit) */
  async updateSavedUseCase(
    id: number,
    data: { industry?: string; use_case_name?: string; description?: string }
  ): Promise<{ success: boolean; message: string }> {
    const response = await fetch(`${this.baseUrl}/usecase-builder/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Update failed' }));
      throw new Error(err.detail || 'Update failed');
    }
    return response.json();
  }

  /** Soft-delete a saved use case */
  async deleteSavedUseCase(id: number): Promise<{ success: boolean; message: string }> {
    const response = await fetch(`${this.baseUrl}/usecase-builder/${id}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Delete failed' }));
      throw new Error(err.detail || 'Delete failed');
    }
    return response.json();
  }

  /** Distill a certified Build Studio prompt into plain-language Focus step guidance */
  async getBuildStepGuide(payload: {
    tag: string;
    title: string;
    description: string;
    prompt: string;
    expected?: string;
    assistant?: string;
    project?: string;
    names?: string;
  }): Promise<{ ok: boolean; guide: BuildStepGuide }> {
    return this.fetch('/build/guide', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
}

export interface BuildStepGuide {
  goal: string;
  why: string;
  minutes: number;
  needs: string;
  cover: string[];
  dont: string[];
  checks: string[];
  fallback?: boolean;
}

// ===========================================================================
// TYPE DEFINITIONS: Build Your Use Case [Beta]
// ===========================================================================

export interface SavedUseCase {
  id: number;
  created_by: string;
  display_name: string;
  updated_by: string;
  industry: string;
  use_case_name: string;
  description: string;
  version: number;
  created_at: string;
  updated_at: string;
}

// Export singleton instance
export const apiClient = new ApiClient();

// Export class for custom configurations
export { ApiClient };
