/**
 * Workflow Sections Configuration
 * 
 * Defines the logical groupings of the workflow steps.
 * Each section has a chapter, title, focus, description, and the steps it contains.
 * 
 * 4-Chapter Structure:
 * - Ch1: Databricks App (UI Design, Deploy App)
 * - Ch2: Lakebase (Setup Lakebase, Wire UI, Deploy and Test)
 * - Ch3: Lakehouse (Bronze/Silver/Gold pipelines)
 * - Ch4: AI and Agents (Dashboards, Genie, Agents, Wire UI to Agent)
 * 
 * Build: 2026-01-31T08:30:00Z
 */

import { 
  Database, 
  Brain, 
  Rocket,
  Sparkles,
  FolderGit2,
  FileText,
  Palette,
  Server,
  Link2,
  ClipboardList,
  Play,
  Table2,
  GitBranch,
  FlaskConical,
  Shield,
  Merge,
  BarChart3,
  MessageSquareText,
  Bot,
  LayoutDashboard,
  RefreshCw,
  Target,
  Globe,
  HardDrive,
  Plug,
  Search,
  BookOpen,
  FileCode,
  Tag,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface WorkflowStep {
  number: number;
  title: string;
  icon: LucideIcon;
  color: string;
  sectionTag?: string;
}

export interface WorkflowSection {
  id: string;
  chapter: string;
  title: string;
  focus: string;
  description: string;
  icon: LucideIcon;
  color: string;
  bgColor: string;
  borderColor: string;
  steps: WorkflowStep[];
  // Display-only: the learner may leave this section's steps out. It labels the
  // steps "Optional" in the UI and `required: false` in the manifest / outline /
  // MCP payloads; gating, strict order, skipping and scoring are unchanged.
  optional?: boolean;
}

// Workshop Level Types - 4-column structure
export type WorkshopLevel = 'app-only' | 'app-database' | 'lakehouse' | 'lakehouse-di' | 'end-to-end' | 'accelerator' | 'genie-accelerator' | 'data-engineering-accelerator' | 'skills-accelerator' | 'agents-accelerator' | 'reverse-lakehouse' | 'reverse-lakehouse-di' | 'reverse-lakebase' | 'reverse-app';

export type WorkflowDirection = 'forward' | 'reverse';

// ---------------------------------------------------------------------------
// AI and Agents sub-modules — three toggleable chips that compose the AI section.
// Use-Case Plan (15) and Deploy Assets (24) remain common (always included).
// ---------------------------------------------------------------------------
export type AIAgentModule = 'genie' | 'agent' | 'dashboard';

export const ALL_AI_MODULES: AIAgentModule[] = ['genie', 'agent', 'dashboard'];

// Levels where the AI module chips should be rendered.
export const LEVELS_WITH_AI_MODULES: ReadonlySet<WorkshopLevel> = new Set<WorkshopLevel>([
  'lakehouse-di',
  'end-to-end',
  'accelerator',
  'reverse-lakehouse-di',
  'reverse-lakebase',
  'reverse-app',
]);

// Auto-revert mapping when the user turns off the last AI module on a path that
// has a clean non-AI sibling. Available pre-workflow-start only (the started-
// workflow guard in App.handleWorkshopLevelChange would silently reject mid-flow).
export const NON_AI_FALLBACK: Partial<Record<WorkshopLevel, WorkshopLevel>> = {
  'lakehouse-di': 'lakehouse',
  'reverse-lakehouse-di': 'reverse-lakehouse',
};

// Some paths pre-remove specific AI steps regardless of toggles (e.g. reverse-
// lakebase already strips Build Agent and Wire UI). Showing an Agent chip there
// would be a no-op, so we narrow the visible chips to those that actually change
// the visible step list.
export const APPLICABLE_AI_MODULES: Partial<Record<WorkshopLevel, ReadonlySet<AIAgentModule>>> = {
  'lakehouse-di':         new Set<AIAgentModule>(['genie', 'agent', 'dashboard']),
  'end-to-end':           new Set<AIAgentModule>(['genie', 'agent', 'dashboard']),
  'accelerator':          new Set<AIAgentModule>(['genie', 'agent', 'dashboard']),
  'reverse-lakehouse-di': new Set<AIAgentModule>(['genie', 'agent', 'dashboard']),
  'reverse-lakebase':     new Set<AIAgentModule>(['genie', 'dashboard']), // Agent pre-removed by the engine outline for this track
  'reverse-app':          new Set<AIAgentModule>(['genie', 'agent', 'dashboard']),
};

export function levelSupportsAIModuleToggles(level: WorkshopLevel): boolean {
  return LEVELS_WITH_AI_MODULES.has(level);
}

export function getApplicableAIModules(level: WorkshopLevel): ReadonlySet<AIAgentModule> {
  return APPLICABLE_AI_MODULES[level] ?? new Set<AIAgentModule>();
}

// Translate the user's chip selection into section_tag strings to disable.
// Only modules that are *applicable* on this level can disable steps — turning
// off a non-applicable module never adds tags.
export function getDisabledTagsForAIModules(
  level: WorkshopLevel,
  modules: Set<AIAgentModule>,
): string[] {
  if (!levelSupportsAIModuleToggles(level)) return [];
  const applicable = getApplicableAIModules(level);
  const tags: string[] = [];
  if (applicable.has('genie')     && !modules.has('genie'))     tags.push('genie_space', 'optimize_genie');
  if (applicable.has('agent')     && !modules.has('agent'))     tags.push('agent_framework', 'wire_ui_agent');
  if (applicable.has('dashboard') && !modules.has('dashboard')) tags.push('aibi_dashboard');
  return tags;
}

// ---------------------------------------------------------------------------
// Medallion layer toggles (Bronze / Silver / Gold).
// Mirrors the AI module pattern but cascades by data-flow dependency: Gold
// requires Silver, Silver requires Bronze. The chips appear on every level
// that includes the Lakehouse chapter except `genie-accelerator`, which only
// consumes Silver+Gold metadata via its own (different) section tags.
// ---------------------------------------------------------------------------
export type MedallionLayer = 'bronze' | 'silver' | 'gold';
export const ALL_MEDALLION_LAYERS: MedallionLayer[] = ['bronze', 'silver', 'gold'];

export const LEVELS_WITH_MEDALLION_TOGGLES: ReadonlySet<WorkshopLevel> = new Set<WorkshopLevel>([
  'lakehouse', 'lakehouse-di', 'end-to-end', 'accelerator',
  'data-engineering-accelerator',
  'reverse-lakehouse', 'reverse-lakehouse-di', 'reverse-lakebase', 'reverse-app',
]);

// When the user deselects the last medallion chip, drop down to a non-lakehouse
// path where one cleanly exists. Levels not listed here block the last-chip
// deselect with a shake animation instead.
export const NON_LAKEHOUSE_FALLBACK: Partial<Record<WorkshopLevel, WorkshopLevel>> = {
  'end-to-end': 'app-database',
};

// Reserved for future per-level narrowing (parity with APPLICABLE_AI_MODULES).
// Empty entry == default to all three layers.
export const APPLICABLE_MEDALLION_LAYERS: Partial<Record<WorkshopLevel, ReadonlySet<MedallionLayer>>> = {};

export function levelSupportsMedallionToggles(level: WorkshopLevel): boolean {
  return LEVELS_WITH_MEDALLION_TOGGLES.has(level);
}

export function getApplicableMedallionLayers(level: WorkshopLevel): ReadonlySet<MedallionLayer> {
  return APPLICABLE_MEDALLION_LAYERS[level] ?? new Set<MedallionLayer>(ALL_MEDALLION_LAYERS);
}

// Cascading invariant: Gold requires Silver, Silver requires Bronze.
// Also clamps an empty set back to all-on so the architecture diagram never
// renders an empty Lakehouse box (last-chip behavior is enforced in the UI,
// but this is a safety net for stale/restored state).
export function normalizeMedallionLayers(s: Set<MedallionLayer>): Set<MedallionLayer> {
  if (s.size === 0) return new Set<MedallionLayer>(ALL_MEDALLION_LAYERS);
  const out = new Set<MedallionLayer>(s);
  if (!out.has('bronze')) { out.delete('silver'); out.delete('gold'); }
  if (!out.has('silver')) { out.delete('gold'); }
  // After clamping, an originally-Silver-only or Gold-only selection can collapse
  // to empty. Restore to all-on rather than leave a dead UI state.
  if (out.size === 0) return new Set<MedallionLayer>(ALL_MEDALLION_LAYERS);
  return out;
}

// Translate the user's medallion chip selection into section_tag strings to
// disable. Only layers applicable to the current level can disable steps.
export function getDisabledTagsForMedallionLayers(
  level: WorkshopLevel,
  layers: Set<MedallionLayer>,
): string[] {
  if (!levelSupportsMedallionToggles(level)) return [];
  const applicable = getApplicableMedallionLayers(level);
  const tags: string[] = [];
  if (applicable.has('bronze') && !layers.has('bronze')) tags.push('bronze_table_metadata', 'bronze_layer_creation');
  if (applicable.has('silver') && !layers.has('silver')) tags.push('silver_layer_sdp');
  if (applicable.has('gold')   && !layers.has('gold'))   tags.push('gold_layer_design', 'gold_layer_pipeline');
  return tags;
}

// ---------------------------------------------------------------------------
// Optional Lakehouse toggle (Genie Accelerator only).
// Unlike the medallion / AI-module toggles (which default ON), the Genie
// Accelerator's Lakehouse block is OFF by default: the learner starts from
// existing / uploaded / synthetic data via the semantic-layer step, and only
// opts into building Bronze -> Gold first. Because the default is OFF, this is
// modelled as a single boolean rather than a Set.
// ---------------------------------------------------------------------------
export const LEVELS_WITH_LAKEHOUSE_TOGGLE: ReadonlySet<WorkshopLevel> =
  new Set<WorkshopLevel>(['genie-accelerator']);

// The four Genie Accelerator lakehouse steps (the engine outline filters the
// lakehouse section to [22, 11, 14, 23] for genie-accelerator).
// Disabling these tags removes the whole LAKEHOUSE section from the default path.
export const GENIE_LAKEHOUSE_TAGS = [
  'genie_silver_metadata', // step 22 — Analyze Silver Metadata
  'gold_layer_design',     // step 11 — Gold Layer Design
  'gold_layer_pipeline',   // step 14 — Gold Pipeline
  'deploy_lakehouse_assets', // step 23 — Deploy Assets
] as const;

export function levelSupportsLakehouseToggle(level: WorkshopLevel): boolean {
  return LEVELS_WITH_LAKEHOUSE_TOGGLE.has(level);
}

// Translate the Lakehouse toggle into section_tag strings to disable.
// includeLakehouse === false (the default) disables the Genie lakehouse steps.
export function getDisabledTagsForLakehouse(
  level: WorkshopLevel,
  includeLakehouse: boolean,
): string[] {
  if (!levelSupportsLakehouseToggle(level)) return [];
  return includeLakehouse ? [] : [...GENIE_LAKEHOUSE_TAGS];
}

// ---------------------------------------------------------------------------
// Optional Unity Ontology toggle (Genie Accelerator only).
// Same shape as the Lakehouse toggle: a single boolean. The manifest flag
// default stays OFF; NEW sessions take the facilitator default
// (VIBE_DEFAULT_GENIE_ONTOLOGY) instead. The Unity Ontology block (Model the
// Domain, Author Pages, Write the Routing Page)
// follows the AI/BI Dashboard and comes before Activation (Lakebase sync, app).
// Because these three tags cover the entire `genie-ontology` section,
// disabling them drops the whole section via the engine outline's
// empty-section filter.
// ---------------------------------------------------------------------------
export const LEVELS_WITH_ONTOLOGY_TOGGLE: ReadonlySet<WorkshopLevel> =
  new Set<WorkshopLevel>(['genie-accelerator']);

// The three Unity Ontology steps (67, 68, 69) — see the `genie-ontology`
// section definition. Disabling these tags removes the whole ONTOLOGY section
// from the default path.
export const GENIE_ONTOLOGY_TAGS = [
  'ontology_domain',  // step 67 — Model the Domain + Subdomains
  'ontology_pages',   // step 68 — Author Pages
  'ontology_routing', // step 69 — Write the Routing Page
] as const;

export function levelSupportsOntologyToggle(level: WorkshopLevel): boolean {
  return LEVELS_WITH_ONTOLOGY_TOGGLE.has(level);
}

// Translate the Unity Ontology toggle into section_tag strings to disable.
// includeGenieOntology === false disables the ontology steps. New sessions take
// the value from VIBE_DEFAULT_GENIE_ONTOLOGY (unset = on; routes.py
// default_genie_ontology); the manifest flag default stays false, and a resumed
// session with no stored flag hydrates as off.
export function getDisabledTagsForGenieOntology(
  level: WorkshopLevel,
  includeGenieOntology: boolean,
): string[] {
  if (!levelSupportsOntologyToggle(level)) return [];
  return includeGenieOntology ? [] : [...GENIE_ONTOLOGY_TAGS];
}

// ---------------------------------------------------------------------------
// Feature flag for the Agent Skills Accelerator
// ---------------------------------------------------------------------------
export type AcceleratorStatus = 'enabled' | 'beta' | 'coming-soon';
export const SKILLS_ACCELERATOR_STATUS: AcceleratorStatus = 'enabled';

// ---------------------------------------------------------------------------
// Use-case-driven path lock: selecting certain use cases auto-locks the
// workshop level so the user cannot switch tracks.
// ---------------------------------------------------------------------------
export const USE_CASE_LEVEL_LOCK: Partial<Record<string, WorkshopLevel>> = {
  build_skill: 'skills-accelerator',
};

// Level configuration with descriptions
export interface LevelConfig {
  label: string;
  tooltip: string;
  description: string;
  sectionIds: string[];
}

export const WORKSHOP_LEVELS: Record<WorkshopLevel, LevelConfig> = {
  'app-only': {
    label: 'Databricks Apps',
    tooltip: 'Build and deploy a web app on Databricks Apps',
    description: 'Build and deploy a web application using Databricks Apps.',
    sectionIds: ['define-usecase', 'databricks-app', 'iterate-enhance', 'cleanup'],
  },
  'app-database': {
    label: '+ Lakebase',
    tooltip: 'Add a PostgreSQL database to your web app',
    description: 'Connect your Databricks App to a PostgreSQL database for data persistence.',
    sectionIds: ['define-usecase', 'databricks-app', 'lakebase', 'iterate-enhance', 'cleanup'],
  },
  'lakehouse': {
    label: 'Lakehouse',
    tooltip: 'Build Bronze/Silver/Gold data pipelines',
    description: 'Build a Lakehouse data foundation with Bronze, Silver, and Gold layer pipelines.',
    sectionIds: ['define-usecase', 'lakehouse', 'iterate-enhance', 'cleanup'],
  },
  'lakehouse-di': {
    label: '+ AI and Agents',
    tooltip: 'Add Genie Spaces, Agents & AI/BI Dashboards',
    description: 'Add AI capabilities with Genie Spaces, Agents & AI/BI Dashboards on top of your Lakehouse.',
    sectionIds: ['define-usecase', 'lakehouse', 'data-intelligence', 'iterate-enhance', 'cleanup'],
  },
  'end-to-end': {
    label: 'Complete Workshop',
    tooltip: 'All chapters: App, Database, Lakehouse & AI and Agents',
    description: 'The full end-to-end workshop covering every chapter — from Databricks App to AI and Agents.',
    sectionIds: ['define-usecase', 'databricks-app', 'lakebase', 'lakehouse', 'data-intelligence', 'activation', 'iterate-enhance', 'cleanup'],
  },
  'accelerator': {
    label: 'Data Product Accelerator',
    tooltip: 'Focus on Lakehouse + AI and Agents',
    description: 'Start with table metadata and build end-to-end Bronze/Silver/Gold layers that power your AI and agents.',
    sectionIds: ['define-usecase', 'lakehouse', 'data-intelligence', 'iterate-enhance', 'cleanup'],
  },
  'genie-accelerator': {
    label: 'Genie Accelerator',
    tooltip: 'Build a Genie Agent and dashboard with optional business context from Unity Ontology',
    description: 'Build a governed Metric View, tune a Genie Agent, and create a dashboard. Optionally model your domain in Unity Ontology before syncing to Lakebase and deploying your app.',
    // The new track sections (semantic-layer, genie-agent, genie-ontology, genie-activate)
    // REPLACE the legacy AI/BI beats; data-intelligence is emptied by the engine outline
    // and dropped by its empty-steps filter. This array is a membership set, not display
    // order: sections display in WORKFLOW_SECTIONS declaration order (genie-ontology before
    // genie-activate), and scripts/generate_manifest.py reads it into a set. Regenerate
    // manifest.json after changing which sections it lists.
    sectionIds: ['define-usecase', 'lakehouse', 'data-intelligence', 'semantic-layer', 'genie-agent', 'genie-activate', 'genie-ontology', 'iterate-enhance', 'cleanup'],
  },
  'data-engineering-accelerator': {
    label: 'Data Engineering Accelerator',
    tooltip: 'Build Bronze/Silver/Gold data pipelines with best practices',
    description: 'Focus on building production-ready Bronze, Silver, and Gold data pipelines using Databricks Lakehouse best practices.',
    sectionIds: ['define-usecase', 'lakehouse', 'iterate-enhance', 'cleanup'],
  },
  'skills-accelerator': {
    label: 'Agent Skills Accelerator',
    tooltip: 'Build a custom Agent Skill guided by your use case',
    description: 'Learn to build an Agent Skill following the agentskills.io standard — explore existing skills, define a strategy, generate SKILL.md, apply it, and validate.',
    sectionIds: ['define-usecase', 'agent-skills', 'iterate-enhance', 'cleanup'],
  },
  'agents-accelerator': {
    label: 'Agents Accelerator',
    tooltip: 'Build, evaluate, and deploy a production agent app',
    description: 'Build a production-ready agent app — Databricks App + Lakebase + Agent Bricks & Agents on Apps + MLflow 3 GenAI lifecycle.',
    sectionIds: ['define-usecase', 'databricks-app', 'lakebase', 'agents-on-apps', 'mlflow-genai', 'iterate-enhance', 'cleanup'],
  },
  'reverse-lakehouse': {
    label: 'Lakehouse',
    tooltip: 'Build Bronze/Silver/Gold data pipelines (reverse ETL start)',
    description: 'Start with Lakehouse data engineering, then sync analytics into Lakebase.',
    sectionIds: ['define-usecase', 'lakehouse', 'iterate-enhance', 'cleanup'],
  },
  'reverse-lakehouse-di': {
    label: '+ AI and Agents',
    tooltip: 'Add DI outputs on top of your Lakehouse (reverse ETL)',
    description: 'Build Gold layer analytics and Genie Agents, then sync into Lakebase.',
    sectionIds: ['define-usecase', 'lakehouse', 'data-intelligence', 'iterate-enhance', 'cleanup'],
  },
  'reverse-lakebase': {
    label: '+ Lakebase (Synced)',
    tooltip: 'Sync Gold layer data into Lakebase via Synced Tables',
    description: 'Push curated analytics data into Lakebase PostgreSQL using Databricks Synced Tables.',
    sectionIds: ['define-usecase', 'lakehouse', 'data-intelligence', 'activation', 'iterate-enhance', 'cleanup'],
  },
  'reverse-app': {
    label: '+ Analytics App',
    tooltip: 'Build an analytics-serving app on top of synced Lakebase data',
    description: 'Design and deploy an analytics application powered by synced Lakebase data.',
    sectionIds: ['define-usecase', 'lakehouse', 'data-intelligence', 'activation', 'iterate-enhance', 'cleanup'],
  },
};

// Define all steps with their properties
// IMPORTANT: sectionTag must match exactly with backend section_input_prompts.section_tag
export const ALL_STEPS: Record<number, WorkflowStep> = {
  // Step 1: Define Your Intent (standalone top-level section, not part of Foundation workflow)
  1: { number: 1, title: 'Define Your Intent', icon: Sparkles, color: 'text-primary', sectionTag: 'usecase_selection' },
  2: { number: 2, title: 'Set Up Project', icon: FolderGit2, color: 'text-orange-400', sectionTag: 'project_setup' },
  3: { number: 3, title: 'PRD Generation', icon: FileText, color: 'text-indigo-400', sectionTag: 'prd_generation' },
  
  // Section: Chapter 1 - Databricks App (Steps 4-5)
  4: { number: 4, title: 'UI Design', icon: Palette, color: 'text-purple-400', sectionTag: 'cursor_copilot_ui_design' },
  5: { number: 5, title: 'Deploy App', icon: Rocket, color: 'text-green-400', sectionTag: 'deploy_databricks_app' },
  
  // Section: Chapter 2 - Lakebase (Steps 6-8)
  6: { number: 6, title: 'Setup Lakebase', icon: Server, color: 'text-cyan-400', sectionTag: 'setup_lakebase' },
  7: { number: 7, title: 'Wire UI to Lakebase', icon: Link2, color: 'text-teal-400', sectionTag: 'wire_ui_lakebase' },
  8: { number: 8, title: 'Deploy and Test', icon: Play, color: 'text-lime-400', sectionTag: 'workspace_setup_deploy' },
  
  // Section: Chapter 3 - Lakehouse (Steps 9-14)
  // NOTE: Step 9 only shows when Lakebase (Chapter 2) is in the workflow
  9: { number: 9, title: 'Register Lakebase in UC', icon: Database, color: 'text-cyan-500', sectionTag: 'sync_from_lakebase' },
  10: { number: 10, title: 'Bring your Metadata', icon: Table2, color: 'text-amber-400', sectionTag: 'bronze_table_metadata' },
  11: { number: 11, title: 'Gold Layer Design', icon: GitBranch, color: 'text-yellow-400', sectionTag: 'gold_layer_design' },
  12: { number: 12, title: 'Bronze Layer Creation', icon: FlaskConical, color: 'text-orange-400', sectionTag: 'bronze_layer_creation' },
  13: { number: 13, title: 'Silver Layer', icon: Shield, color: 'text-slate-400', sectionTag: 'silver_layer_sdp' },
  14: { number: 14, title: 'Gold Pipeline', icon: Merge, color: 'text-amber-500', sectionTag: 'gold_layer_pipeline' },
  
  // Section: Chapter 4 - AI and Agents (Steps 15-19)
  15: { number: 15, title: 'Use-Case Plan', icon: BarChart3, color: 'text-violet-400', sectionTag: 'usecase_plan' },
  16: { number: 16, title: 'AI/BI Dashboard', icon: LayoutDashboard, color: 'text-emerald-400', sectionTag: 'aibi_dashboard' },
  17: { number: 17, title: 'Genie Space', icon: MessageSquareText, color: 'text-cyan-400', sectionTag: 'genie_space' },
  18: { number: 18, title: 'Build Agent', icon: Bot, color: 'text-blue-400', sectionTag: 'agent_framework' },
  19: { number: 19, title: 'Wire UI to Agent', icon: Plug, color: 'text-teal-400', sectionTag: 'wire_ui_agent' },
  
  // Section: Refinement (Steps 20-21)
  20: { number: 20, title: 'Iterate & Enhance', icon: Rocket, color: 'text-pink-400', sectionTag: 'iterate_enhance' },
  21: { number: 21, title: 'Redeploy & Test', icon: RefreshCw, color: 'text-red-400', sectionTag: 'redeploy_test' },

  // Genie Accelerator - Step 22 (lives in Lakehouse section, only visible for genie-accelerator path)
  22: { number: 22, title: 'Analyze Silver Metadata', icon: Search, color: 'text-amber-300', sectionTag: 'genie_silver_metadata' },

  // Deployment & Optimization (Steps 23-25)
  23: { number: 23, title: 'Deploy Assets', icon: Rocket, color: 'text-emerald-400', sectionTag: 'deploy_lakehouse_assets' },
  24: { number: 24, title: 'Deploy Assets', icon: Rocket, color: 'text-violet-400', sectionTag: 'deploy_di_assets' },
  25: { number: 25, title: 'Optimize Genie', icon: Sparkles, color: 'text-amber-400', sectionTag: 'optimize_genie' },

  // Agent Skills Accelerator (Steps 26-30)
  26: { number: 26, title: 'Explore Existing Skills', icon: BookOpen, color: 'text-violet-400', sectionTag: 'skill_install_explore' },
  27: { number: 27, title: 'Define Skill Strategy', icon: FileText, color: 'text-indigo-400', sectionTag: 'skill_define_strategy' },
  28: { number: 28, title: 'Create SKILL.md', icon: FileCode, color: 'text-purple-400', sectionTag: 'skill_create_skillmd' },
  29: { number: 29, title: 'Apply & Test Skill', icon: Tag, color: 'text-teal-400', sectionTag: 'skill_apply_contracts' },
  30: { number: 30, title: 'Validate & Automate', icon: ShieldCheck, color: 'text-emerald-400', sectionTag: 'skill_certify_tables' },

  // Section: Clean Up (Step 31)
  31: { number: 31, title: 'Workspace Clean Up', icon: Trash2, color: 'text-rose-400', sectionTag: 'workspace_cleanup' },

  // Activation: Reverse ETL (Steps 32-37) - Only visible in reverse direction
  32: { number: 32, title: 'Design & Provision Synced Tables', icon: Table2, color: 'text-emerald-400', sectionTag: 'activation_table_design' },
  33: { number: 33, title: 'Create Synced Tables', icon: RefreshCw, color: 'text-emerald-500', sectionTag: 'activation_reverse_sync' },
  34: { number: 34, title: 'Design Analytics App', icon: Palette, color: 'text-emerald-400', sectionTag: 'activation_app_design' },
  35: { number: 35, title: 'Build Analytics App', icon: Plug, color: 'text-emerald-500', sectionTag: 'activation_build_wire' },
  36: { number: 36, title: 'Wire to Lakebase', icon: Link2, color: 'text-emerald-500', sectionTag: 'activation_wire_lakebase' },
  37: { number: 37, title: 'Deploy & Validate', icon: Rocket, color: 'text-emerald-400', sectionTag: 'activation_deploy_validate' },

  // Agents Accelerator — Agents on Apps (Steps 38-48)
  // Steps 38 and 39 are the design phase; they produce docs/agent_spec.yaml and
  // docs/agent_tool_plan.yaml so uc_resources_foundation (Step 40) can satisfy
  // its require_prior_gate of "Agent tool plan ready".
  38: { number: 38, title: 'Agent Spec Design', icon: FileText, color: 'text-sky-400', sectionTag: 'agent_spec_design' },
  39: { number: 39, title: 'Agent Tool Selection', icon: Tag, color: 'text-sky-500', sectionTag: 'agent_tool_selection' },
  40: { number: 40, title: 'UC Resources Foundation', icon: Database, color: 'text-blue-400', sectionTag: 'uc_resources_foundation' },
  41: { number: 41, title: 'MLflow Tracing + UC OTel', icon: FlaskConical, color: 'text-blue-500', sectionTag: 'mlflow_agent_tracing_uc' },
  42: { number: 42, title: 'Knowledge Assistant', icon: BookOpen, color: 'text-blue-400', sectionTag: 'knowledge_assistant_create' },
  43: { number: 43, title: 'Clone + Framework', icon: GitBranch, color: 'text-blue-500', sectionTag: 'track_a_agent_app_clone_framework' },
  44: { number: 44, title: 'Tools and MCP', icon: Plug, color: 'text-blue-400', sectionTag: 'track_a_agent_ka_genie_tools' },
  45: { number: 45, title: 'Auth + Memory', icon: Shield, color: 'text-blue-500', sectionTag: 'track_a_agent_auth_memory' },
  46: { number: 46, title: 'Smoke Eval + Deploy', icon: Rocket, color: 'text-blue-400', sectionTag: 'track_a_agent_eval_deploy' },
  47: { number: 47, title: 'AppKit Agent Proxy', icon: Link2, color: 'text-blue-500', sectionTag: 'appkit_agent_app_proxy_chat' },
  48: { number: 48, title: 'Chat Feedback to MLflow', icon: MessageSquareText, color: 'text-blue-400', sectionTag: 'appkit_chat_feedback_mlflow' },

  // Agents Accelerator — MLflow for Gen-AI (Steps 49-56)
  49: { number: 49, title: 'Prompt Registry', icon: BookOpen, color: 'text-violet-400', sectionTag: 'mlflow_prompt_registry' },
  50: { number: 50, title: 'Evaluation Datasets', icon: Table2, color: 'text-violet-500', sectionTag: 'mlflow_evaluation_datasets' },
  51: { number: 51, title: 'Scorers and Judges', icon: ShieldCheck, color: 'text-violet-400', sectionTag: 'mlflow_scorers_and_judges' },
  52: { number: 52, title: 'Evaluation Runs + Iteration', icon: FlaskConical, color: 'text-violet-500', sectionTag: 'mlflow_evaluation_runs_and_iteration' },
  53: { number: 53, title: 'Human Review + Sign-off', icon: Tag, color: 'text-violet-400', sectionTag: 'mlflow_human_review_and_signoff' },
  54: { number: 54, title: 'Logged Model & UC Registration', icon: Database, color: 'text-violet-500', sectionTag: 'mlflow_logged_model_uc_registration' },
  55: { number: 55, title: 'AI Gateway + Deployment', icon: Rocket, color: 'text-violet-400', sectionTag: 'mlflow_gateway_and_deployment' },
  56: { number: 56, title: 'Production Monitoring + Debugging', icon: BarChart3, color: 'text-violet-500', sectionTag: 'mlflow_production_monitoring_and_debugging' },
  // --- Genie Accelerator track (steps 57-73). Bound to seed rows by sectionTag ONLY. ---
  57: { number: 57, title: 'Locate Data & Bring Context', icon: Search, color: 'text-cyan-400', sectionTag: 'semlayer_locate' },
  58: { number: 58, title: 'Profile Your Schema', icon: Table2, color: 'text-cyan-400', sectionTag: 'semlayer_profile' },
  59: { number: 59, title: 'Measures Analysis', icon: BarChart3, color: 'text-cyan-400', sectionTag: 'semlayer_measures' },
  60: { number: 60, title: 'Draft the Metric View', icon: FileCode, color: 'text-cyan-400', sectionTag: 'semlayer_metric_view' },
  61: { number: 61, title: 'Review & Expand Synonyms', icon: Tag, color: 'text-cyan-400', sectionTag: 'semlayer_synonyms' },
  62: { number: 62, title: 'Describe the Agent', icon: MessageSquareText, color: 'text-sky-400', sectionTag: 'gagent_describe' },
  63: { number: 63, title: 'Author Instructions', icon: FileText, color: 'text-sky-400', sectionTag: 'gagent_instructions' },
  64: { number: 64, title: 'Add Verified Queries', icon: ShieldCheck, color: 'text-sky-400', sectionTag: 'gagent_verified' },
  65: { number: 65, title: 'Load Benchmarks', icon: Target, color: 'text-sky-400', sectionTag: 'gagent_benchmarks' },
  66: { number: 66, title: 'Optimize Loop', icon: RefreshCw, color: 'text-sky-400', sectionTag: 'gagent_optimize' },
  67: { number: 67, title: 'Model the Domain + Subdomains', icon: Globe, color: 'text-teal-400', sectionTag: 'ontology_domain' },
  68: { number: 68, title: 'Author Pages', icon: BookOpen, color: 'text-teal-400', sectionTag: 'ontology_pages' },
  69: { number: 69, title: 'Write the Routing Page', icon: GitBranch, color: 'text-teal-400', sectionTag: 'ontology_routing' },
  // NOTE: step 70 (`use_case_selection`, "Define Your Use Case") was retired as a
  // numbered outline step. Use-case capture is a PRE-JOURNEY intent beat resolved
  // up front (mirroring the App's step 1 "Define Your Intent"), not a numbered node
  // inside FOUNDATION > Project Setup. The `use_case_selection` gate string stays
  // valid and stays the `use_case_brief` producer, resolved by the MCP engine before
  // the first numbered step (see backend/workshop/engine.resolve_use_case).
  71: { number: 71, title: 'AI/BI Dashboard', icon: LayoutDashboard, color: 'text-emerald-400', sectionTag: 'gaccel_dashboard' },
  72: { number: 72, title: 'Choose What to Activate', icon: ClipboardList, color: 'text-emerald-400', sectionTag: 'gaccel_activation' },
  73: { number: 73, title: 'Wire Genie', icon: MessageSquareText, color: 'text-emerald-500', sectionTag: 'activation_wire_genie' },
};

// Reverse lookup: sectionTag -> global step number. Single source of truth for
// cross-surface numbering. The MCP/engine records progress as sectionTags
// (completed_gates); this maps them back to the fixed ALL_STEPS numbers the App
// positions against, so a session started in MCP resumes on the right step in
// the App (the backend's own dense track positions do NOT line up with these
// global numbers).
export const SECTION_TAG_TO_STEP_NUMBER: Record<string, number> = Object.fromEntries(
  Object.values(ALL_STEPS).map(s => [s.sectionTag, s.number]),
);

export function completedGatesToStepNumbers(gates: string[]): number[] {
  return gates
    .map(tag => SECTION_TAG_TO_STEP_NUMBER[tag])
    .filter((n): n is number => n != null);
}

// Forward bridge (Phase 3 T5): global ALL_STEPS numbers -> sectionTags. The SPA
// writes `completed_gates`/`skipped_gates` by mapping its live step-number set,
// so the gate set is the complete, authoritative progress — never a delta.
// Unmapped numbers are dropped (harmless: the engine ignores tags not in the
// track's outline). This MUST be the complete set: the backend read path trusts
// the gates verbatim.
export function stepNumbersToGates(steps: number[]): string[] {
  return steps
    .map(n => ALL_STEPS[n]?.sectionTag)
    .filter((tag): tag is string => tag != null);
}

// Presentation-only projection of ALL_STEPS, keyed by sectionTag (Phase 3
// T3b-2b, piece 5). Carries ONLY the visual attributes the sidebar/divider
// surfaces need (title / icon / color) — ZERO ordering or identity logic. This
// mirrors the already-tag-keyed GENIE_STEP_META shape in WorkflowDiagram and is
// the forward-looking presentation source as the surfaces move off numeric step
// identity. The `number` key on ALL_STEPS and the tag<->number maps above STAY
// (they back the Set<number> compat shim); dropping them is a later task.
export interface StepPresentation {
  title: string;
  icon: LucideIcon;
  color: string;
}

export const STEP_PRESENTATION: Record<string, StepPresentation> = Object.fromEntries(
  Object.values(ALL_STEPS)
    .filter(step => !!step.sectionTag)
    .map(step => [
      step.sectionTag as string,
      { title: step.title, icon: step.icon, color: step.color },
    ]),
);

// The logical sections with their step groupings (4-chapter structure + activation + skills)
export const WORKFLOW_SECTIONS: WorkflowSection[] = [
  {
    id: 'define-usecase',
    chapter: 'Foundation',
    title: 'Project Setup',
    focus: 'Configure your environment and generate product requirements',
    description: 'Set up your development environment with the template repository and generate a focused Product Requirements Document (PRD) that guides all subsequent development.',
    icon: Target,
    color: 'text-blue-400',
    bgColor: 'bg-blue-500/15',
    borderColor: 'border-blue-500/30',
    // Base order: project_setup -> prd_generation. Use-case selection is a
    // PRE-JOURNEY intent beat resolved up front (App step 1 / MCP engine), not a
    // numbered node here. Skills Accelerator still drops the PRD step (see below).
    steps: [2, 3].map(n => ALL_STEPS[n]),
  },
  {
    id: 'databricks-app',
    chapter: 'Databricks App',
    title: 'Databricks App',
    focus: 'Design user interface and deploy to Databricks Apps',
    description: 'Build the frontend of your application. You\'ll design the user interface using AI-assisted tools, test locally, and deploy your first working Databricks App.',
    icon: Globe,
    color: 'text-red-400',
    bgColor: 'bg-red-500/15',
    borderColor: 'border-red-500/30',
    steps: [4, 5].map(n => ALL_STEPS[n]),
  },
  {
    id: 'lakebase',
    chapter: 'Lakebase',
    title: 'Lakebase',
    focus: 'Set up PostgreSQL database, connect to your app, and deploy',
    description: 'Add data persistence to your application. You\'ll set up Lakebase as your PostgreSQL backend, wire the UI to pull data from the database, and deploy your working Databricks App.',
    icon: HardDrive,
    color: 'text-violet-400',
    bgColor: 'bg-violet-500/15',
    borderColor: 'border-violet-500/30',
    steps: [6, 7, 8].map(n => ALL_STEPS[n]),
  },
  {
    id: 'lakehouse',
    chapter: 'Lakehouse',
    title: 'Lakehouse',
    focus: 'Data foundation, modeling, and pipelines',
    description: 'Build the data backbone of your solution. You\'ll extract metadata, create data dictionaries, clone source tables, and build Bronze → Silver → Gold layer pipelines following Databricks best practices.',
    icon: Database,
    color: 'text-amber-400',
    bgColor: 'bg-amber-500/15',
    borderColor: 'border-amber-500/30',
    steps: [9, 10, 22, 12, 13, 11, 14, 23].map(n => ALL_STEPS[n]),
  },
  {
    id: 'data-intelligence',
    chapter: 'AI and Agents',
    title: 'AI and Agents',
    focus: 'Translating data into insights, logic, and decisions',
    description: 'Convert raw data into actionable intelligence. You\'ll build Genie Spaces with Metric Views and TVFs, create AI agents using the Databricks Agent Framework, and build AI/BI dashboards.',
    icon: Brain,
    color: 'text-cyan-400',
    bgColor: 'bg-cyan-500/15',
    borderColor: 'border-cyan-500/30',
    steps: [15, 16, 17, 24, 25, 18, 19].map(n => ALL_STEPS[n]),
  },
  // --- Genie Accelerator track sections (scoped to genie-accelerator level) ---
  {
    id: 'semantic-layer',
    chapter: 'AI and Agents',
    title: 'Semantic Layer',
    focus: 'Locate data, analyze measures, and build a governed Metric View',
    description: 'Point Genie Code at your data (existing, uploaded, or synthetic), profile the schema, analyze the measures and reconcile definitional conflicts, then author a governed Metric View with synonyms.',
    icon: FileCode,
    color: 'text-cyan-400',
    bgColor: 'bg-cyan-500/15',
    borderColor: 'border-cyan-500/30',
    steps: [57, 58, 59, 60, 61].map(n => ALL_STEPS[n]),
  },
  {
    id: 'genie-agent',
    chapter: 'AI and Agents',
    title: 'Genie Agent',
    focus: 'Stand up a Genie Agent on the Metric View, tune it, and prove it with an AI/BI dashboard',
    description: 'Create a Genie space bound to the Metric View, add lean instructions and verified queries, load benchmarks with expected SQL, run the GC-native optimize loop until it clears the target pass rate, then build an AI/BI dashboard on the same governed Metric View.',
    icon: MessageSquareText,
    color: 'text-sky-400',
    bgColor: 'bg-sky-500/15',
    borderColor: 'border-sky-500/30',
    // The AI/BI Dashboard (71) shares the governed Metric View with the agent, so
    // it lives here (matching the master path, where the dashboard sits in the
    // AI/Data-Intelligence chapter — not in activation).
    steps: [62, 63, 64, 65, 66, 71].map(n => ALL_STEPS[n]),
  },
  {
    // Unity Ontology sits right after the Genie Agent chapter (agent live,
    // AI/BI Dashboard built) and before Activation: domain-scoping comes
    // before any Lakebase or app step. Optional (includeGenieOntology).
    id: 'genie-ontology',
    optional: true,
    chapter: 'AI and Agents',
    title: 'Unity Ontology',
    focus: 'Model your domain and publish Pages for Genie Code and Genie One',
    description: 'Unity Ontology and Pages are generally available. Genie Code and Genie One use Unity Ontology to combine your modeled definitions with learned snippets. Open Discover → Ontology to model your domain in Ontology Manager, then write a routing Page to guide questions to governed metric views.',
    icon: Globe,
    color: 'text-teal-400',
    bgColor: 'bg-teal-500/15',
    borderColor: 'border-teal-500/30',
    steps: [67, 68, 69].map(n => ALL_STEPS[n]),
  },
  {
    id: 'genie-activate',
    chapter: 'Activation',
    title: 'Activate',
    focus: 'Plan activation, then sync to Lakebase and stand up an app',
    description: 'Plan which Gold dimensions + facts to activate, then run the proven Synced Tables → Design → Build → Wire → Deploy sequence to stand up an app on Lakebase.',
    icon: Rocket,
    color: 'text-emerald-400',
    bgColor: 'bg-emerald-500/15',
    borderColor: 'border-emerald-500/30',
    // Choose What to Activate wrapper (72) → the reused reverse-ETL activation sequence
    // (32-37: Synced Tables → Design → Build → Wire → Deploy), with Wire Genie (73)
    // inserted after Wire to Lakebase so the app gains a Genie chat panel before Deploy.
    // This mirrors the master "Reverse ETL" section (32-37) plus a thin planning lead-in
    // and the genie-accelerator-only Wire Genie step.
    // Step numbers are incidental; order follows this list.
    steps: [72, 32, 33, 34, 35, 36, 73, 37].map(n => ALL_STEPS[n]),
  },
  {
    id: 'activation',
    chapter: 'Activation',
    title: 'Reverse ETL',
    focus: 'Sync analytics into Lakebase and build an analytics-serving app',
    description: 'Use Databricks Synced Tables to push Gold layer data into Lakebase, then design and build an app that serves analytics to users.',
    icon: RefreshCw,
    color: 'text-emerald-400',
    bgColor: 'bg-emerald-500/15',
    borderColor: 'border-emerald-500/30',
    steps: [32, 33, 34, 35, 36, 37].map(n => ALL_STEPS[n]),
  },
  {
    id: 'agent-skills',
    chapter: 'Workshop',
    title: 'Build Agent Skill',
    focus: 'Build a custom Agent Skill guided by your use case',
    description: 'Explore existing skills, define your skill strategy, generate a complete SKILL.md package, apply and test it, then validate and automate.',
    icon: BookOpen,
    color: 'text-violet-400',
    bgColor: 'bg-violet-500/15',
    borderColor: 'border-violet-500/30',
    steps: [26, 27, 28, 29, 30].map(n => ALL_STEPS[n]),
  },
  {
    id: 'iterate-enhance',
    optional: true,
    chapter: 'Refinement',
    title: 'Iterate & Enhance',
    focus: 'Continuous improvement, testing, and optimization',
    description: 'Ensure the solution evolves through feedback, redeployment, and enhancement. You\'ll iterate to add new features and improvements, then redeploy and test the complete application.',
    icon: Rocket,
    color: 'text-pink-400',
    bgColor: 'bg-pink-500/15',
    borderColor: 'border-pink-500/30',
    steps: [20, 21].map(n => ALL_STEPS[n]),
  },
  {
    id: 'agents-on-apps',
    chapter: 'Agents Accelerator',
    title: 'Agents on Apps',
    focus: 'Design the agent, then build it on top of your Databricks App + Lakebase',
    description: "Design the agent's intent and tool plan, then stand up a production-grade agent on top of your Databricks App and Lakebase foundation. Author docs/agent_spec.yaml and docs/agent_tool_plan.yaml, then create UC resources, tracing, Knowledge Assistant, tools, OBO auth, Lakebase memory, deployment, AppKit proxying, and feedback capture.",
    icon: Bot,
    color: 'text-blue-400',
    bgColor: 'bg-blue-500/15',
    borderColor: 'border-blue-500/30',
    steps: [38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48].map(n => ALL_STEPS[n]),
  },
  {
    id: 'mlflow-genai',
    chapter: 'Agents Accelerator',
    title: 'MLflow for Gen-AI',
    focus: 'Manage the agent lifecycle: prompts, evaluation, registry, deployment, monitoring',
    description: 'Bring the MLflow 3 GenAI lifecycle to your agent: Prompt Registry, evaluation datasets, scorers and judges, evaluation runs with iteration routing, human review, UC model registration, AI Gateway deployment, and production monitoring.',
    icon: FlaskConical,
    color: 'text-violet-400',
    bgColor: 'bg-violet-500/15',
    borderColor: 'border-violet-500/30',
    steps: [49, 50, 51, 52, 53, 54, 55, 56].map(n => ALL_STEPS[n]),
  },
  {
    id: 'cleanup',
    optional: true,
    chapter: 'Clean Up',
    title: 'Clean Up',
    focus: 'Safely remove all workshop-created resources from your workspace',
    description: 'Generate a cleanup prompt to safely delete all Databricks resources created during the workshop — apps, Lakebase projects, lakehouse schemas, dashboards, Genie spaces, agents, jobs, and more. Resources that exist are deleted; resources that don\'t are skipped.',
    icon: Trash2,
    color: 'text-rose-400',
    bgColor: 'bg-rose-500/15',
    borderColor: 'border-rose-500/30',
    steps: [31].map(n => ALL_STEPS[n]),
  },
];

// Helper to find which section a step belongs to.
// Some steps (e.g. the activation steps 32-37) are reused across tracks and thus
// appear in more than one section definition (the reverse-ETL `activation` section
// AND the Genie Accelerator `genie-activate` section). Callers that know which
// sections are actually on-screen should pass their filtered `sections` list so the
// lookup resolves to the visible section rather than the first static match.
export function getSectionForStep(
  stepNumber: number,
  sections: WorkflowSection[] = WORKFLOW_SECTIONS,
): WorkflowSection | null {
  return sections.find(section =>
    section.steps.some(step => step.number === stepNumber)
  ) || null;
}

// Display-only "Required" flag: a step is required unless a section that holds it
// is `optional`. Steps 32-37 sit in two sections (activation, genie-activate);
// neither is optional, so they stay required.
export function isStepRequired(stepNumber: number): boolean {
  return !WORKFLOW_SECTIONS.some(
    section => section.optional && section.steps.some(step => step.number === stepNumber),
  );
}

// Helper to get section index for a step
// Build version for cache busting
export const BUILD_VERSION = '2026-01-31-chapter-restructure';

// Map old level values to new ones for backwards compatibility
export function normalizeLevel(level: string): WorkshopLevel {
  switch (level) {
    case '100-ui': return 'app-only';
    case '100-lakebase': return 'app-database';
    case '200-lakehouse': return 'end-to-end';
    case '200-di': return 'end-to-end';
    case '200': return 'end-to-end';
    case '300': return 'end-to-end';
    default:
      if (level in WORKSHOP_LEVELS) return level as WorkshopLevel;
      return 'end-to-end';
  }
}

// Phase 3 T3c: the GET /api/track/{track}/outline endpoint is the ORDER authority
// for the read path (its per-step status becomes authoritative in a later task).
//
// This helper projects the engine's flat, ordered sectionTag list onto the
// sidebar/step surfaces WITHOUT re-deriving the order client-side: each step's
// chrome + object comes from the global ALL_STEPS registry, and each tag's PARENT SECTION
// is resolved from the track's OWN `sectionIds` (WORKSHOP_LEVELS[level] + any climb
// `overrides`). Resolving the section via the track's sectionIds — not a global
// scan — disambiguates the tags shared across sections: the activation steps 32-37
// live in BOTH the reverse-ETL `activation` section AND the Genie Accelerator
// `genie-activate` section, and only the track's sectionIds say which one is on
// screen. Client-side disabled-tag FILTERING is applied on top so live chip
// toggles hide steps instantly (filtering removes; it never reorders).
//
// When the outline hasn't resolved (null/empty — unresolved or errored fetch) it
// returns an EMPTY list; the CALLER renders a loading skeleton and never blanks the
// sidebar or silently re-derives the order client-side (guardrail #3). The
// former reverse/interleaving/coverage fallbacks are gone: the endpoint is already
// ordered for the PERSISTED direction/variant (refetch-after-persist keeps it
// fresh), so its order is adopted as-is; section contiguity is asserted by the
// parity / write->read round-trip tests rather than guarded at runtime.
function trackStepIndex(
  level: WorkshopLevel,
  overrides?: { sectionIds: string[] },
): Map<string, { section: WorkflowSection; step: WorkflowStep }> {
  const normalizedLevel = normalizeLevel(level);
  const levelConfig = WORKSHOP_LEVELS[normalizedLevel] ?? WORKSHOP_LEVELS['end-to-end'];
  const sectionIds = overrides?.sectionIds ?? levelConfig.sectionIds;
  const byId = new Map(WORKFLOW_SECTIONS.map(s => [s.id, s]));
  const index = new Map<string, { section: WorkflowSection; step: WorkflowStep }>();
  for (const id of sectionIds) {
    const section = byId.get(id);
    if (!section) continue;
    for (const step of section.steps) {
      // First section wins for a shared tag; the track's sectionIds never list
      // both `activation` and `genie-activate`, so 32-37 resolve unambiguously.
      if (step.sectionTag && !index.has(step.sectionTag)) {
        index.set(step.sectionTag, { section, step });
      }
    }
  }
  return index;
}

export function orderedSectionsForRead(
  outlineTags: string[] | null | undefined,
  disabledSectionTags: Set<string>,
  level: WorkshopLevel,
  overrides?: { sectionIds: string[]; chapterVisibility: Set<'ch1' | 'ch2' | 'ch3' | 'ch4'> },
): WorkflowSection[] {
  if (!outlineTags || outlineTags.length === 0) return [];

  const index = trackStepIndex(level, overrides);
  const result: WorkflowSection[] = [];
  let current: WorkflowSection | null = null;
  for (const tag of outlineTags) {
    if (disabledSectionTags.has(tag)) continue; // instant client-side filter
    const hit = index.get(tag);
    if (!hit) continue; // endpoint tag not in this track's client sections
    if (!current || current.id !== hit.section.id) {
      current = { ...hit.section, steps: [hit.step] };
      result.push(current);
    } else {
      current.steps = [...current.steps, hit.step];
    }
  }
  return result;
}

// Chapter visibility for Learning Objectives
export const CHAPTER_VISIBILITY: Record<WorkshopLevel, Set<'ch1' | 'ch2' | 'ch3' | 'ch4'>> = {
  'app-only': new Set(['ch1']),
  'app-database': new Set(['ch1', 'ch2']),
  'lakehouse': new Set(['ch3']),
  'lakehouse-di': new Set(['ch3', 'ch4']),
  'end-to-end': new Set(['ch1', 'ch2', 'ch3', 'ch4']),
  'accelerator': new Set(['ch3', 'ch4']),
  // Genie Accelerator renders the App endpoint (ch1/ch2) and the Genie arc (ch4)
  // by default; the Lakehouse chapter (ch3) is opt-in via the Include Lakehouse toggle.
  'genie-accelerator': new Set(['ch1', 'ch2', 'ch4']),
  'data-engineering-accelerator': new Set(['ch3']),
  'skills-accelerator': new Set([]),
  'agents-accelerator': new Set(['ch1', 'ch2', 'ch4']),
  'reverse-lakehouse': new Set(['ch3']),
  'reverse-lakehouse-di': new Set(['ch3', 'ch4']),
  'reverse-lakebase': new Set(['ch2', 'ch3', 'ch4']),
  'reverse-app': new Set(['ch1', 'ch2', 'ch3', 'ch4']),
};

// Architecture visibility for diagram sections
export const ARCH_VISIBILITY: Record<WorkshopLevel, { ch1: boolean; ch2: boolean; ch3: boolean; ch4: boolean }> = {
  'app-only': { ch1: true, ch2: false, ch3: false, ch4: false },
  'app-database': { ch1: true, ch2: true, ch3: false, ch4: false },
  'lakehouse': { ch1: false, ch2: false, ch3: true, ch4: false },
  'lakehouse-di': { ch1: false, ch2: false, ch3: true, ch4: true },
  'end-to-end': { ch1: true, ch2: true, ch3: true, ch4: true },
  'accelerator': { ch1: false, ch2: false, ch3: true, ch4: true },
  // App endpoint always shown; Lakehouse (ch3) is opt-in (component overrides
  // ch3 from the includeLakehouse toggle for the embedded diagram).
  'genie-accelerator': { ch1: true, ch2: true, ch3: false, ch4: true },
  'data-engineering-accelerator': { ch1: false, ch2: false, ch3: true, ch4: false },
  'skills-accelerator': { ch1: false, ch2: false, ch3: false, ch4: false },
  'agents-accelerator': { ch1: true, ch2: true, ch3: false, ch4: true },
  'reverse-lakehouse': { ch1: false, ch2: false, ch3: true, ch4: false },
  'reverse-lakehouse-di': { ch1: false, ch2: false, ch3: true, ch4: true },
  'reverse-lakebase': { ch1: false, ch2: true, ch3: true, ch4: true },
  'reverse-app': { ch1: true, ch2: true, ch3: true, ch4: true },
};

// ---------------------------------------------------------------------------
// Per-level UI overrides -- centralised config for level-specific UI behaviour.
// Only levels that deviate from defaults need entries.
// Add new optional fields to the interface as new per-level tweaks arise.
// ---------------------------------------------------------------------------
export interface LevelUIOverrides {
  defaultUseCaseMode?: 'library' | 'custom';
}

export const LEVEL_UI_OVERRIDES: Partial<Record<WorkshopLevel, LevelUIOverrides>> = {
  'genie-accelerator': {
    defaultUseCaseMode: 'library',
  },
  'skills-accelerator': {
    defaultUseCaseMode: 'library',
  },
  'agents-accelerator': {
    defaultUseCaseMode: 'library',
  },
};

export function getLevelUIOverrides(level: WorkshopLevel): LevelUIOverrides {
  return LEVEL_UI_OVERRIDES[level] ?? {};
}

// ---------------------------------------------------------------------------
// Progressive path expansion: forward-only chains using existing levels.
// Users can incrementally add capabilities but never go back.
// ---------------------------------------------------------------------------

export const APP_CHAIN: WorkshopLevel[] = ['app-only', 'app-database', 'lakehouse', 'lakehouse-di'];
const LAKEHOUSE_CHAIN: WorkshopLevel[] = ['lakehouse', 'lakehouse-di'];

const REVERSE_ANALYTICS_CHAIN: WorkshopLevel[] = ['reverse-lakehouse', 'reverse-lakehouse-di', 'reverse-lakebase', 'reverse-app'];
export { REVERSE_ANALYTICS_CHAIN };

export const PROGRESSION_CHAINS: WorkshopLevel[][] = [APP_CHAIN, LAKEHOUSE_CHAIN, REVERSE_ANALYTICS_CHAIN];

const APP_LAKEBASE_STEPS = new Set([4, 5, 6, 7, 8]);

/**
 * Determine which progression chain a user is on, using completedSteps
 * to disambiguate when `lakehouse` / `lakehouse-di` appear in both chains.
 */
/**
 * Explicit chain context tracked in App state.
 *
 * The user may climb APP_CHAIN cumulatively (Apps → +Lakebase → +Lakehouse → +AI/Agents)
 * or LAKEHOUSE_CHAIN (Lakehouse → +AI/Agents) or REVERSE_ANALYTICS_CHAIN.
 * Accelerators have no chain (`null`). When set, this overrides the older
 * "infer from completedSteps" heuristic so that switching levels mid-flow
 * preserves the cumulative composition (e.g. clicking Lakehouse from
 * `app-database` keeps Apps + Lakebase visible instead of dropping them).
 */
export type ChainContext = 'app' | 'lakehouse' | 'reverse' | null;

/**
 * Compute the new chain context after a level click.
 *
 * Rules:
 *  - Accelerator levels      → null
 *  - reverse-* levels        → 'reverse'
 *  - app-only / app-database → 'app'
 *  - end-to-end              → 'app' (its sectionIds already cover everything;
 *                              APP_CHAIN context preserves cumulative semantics)
 *  - lakehouse / lakehouse-di:
 *      keep 'app' only when the user is genuinely climbing APP_CHAIN — i.e.
 *      the previous level was Apps/Lakebase, OR it was Lakehouse/Lakehouse+AI
 *      and the prior chain was already 'app' (so chained +AI clicks preserve
 *      the additive context). Otherwise → 'lakehouse' (standalone).
 *      This is what fixes the reported "click Lakehouse from app-database
 *      drops Apps+Lakebase" bug while still letting cold→Lakehouse render
 *      Lakehouse-only.
 */
export function computeChainContext(
  prevChain: ChainContext,
  prevLevel: WorkshopLevel,
  nextLevel: WorkshopLevel,
): ChainContext {
  if (
    nextLevel === 'accelerator' ||
    nextLevel === 'genie-accelerator' ||
    nextLevel === 'data-engineering-accelerator' ||
    nextLevel === 'skills-accelerator' ||
    nextLevel === 'agents-accelerator'
  ) {
    return null;
  }
  if (
    nextLevel === 'reverse-lakehouse' ||
    nextLevel === 'reverse-lakehouse-di' ||
    nextLevel === 'reverse-lakebase' ||
    nextLevel === 'reverse-app'
  ) {
    return 'reverse';
  }
  if (nextLevel === 'app-only' || nextLevel === 'app-database') return 'app';
  if (nextLevel === 'end-to-end') return 'app';
  if (nextLevel === 'lakehouse' || nextLevel === 'lakehouse-di') {
    const climbingFromApp =
      prevLevel === 'app-only' ||
      prevLevel === 'app-database' ||
      ((prevLevel === 'lakehouse' || prevLevel === 'lakehouse-di') && prevChain === 'app');
    return climbingFromApp ? 'app' : 'lakehouse';
  }
  return prevChain;
}

/**
 * Derive the initial chain context on session load from the restored
 * `workshop_level` and `completedSteps`. We don't persist chainContext
 * separately on the backend, so this reconstructs it the same way the
 * legacy `getActiveChain` heuristic would: any of the app-lakebase steps
 * completed implies the user climbed APP_CHAIN.
 */
export function deriveInitialChainContext(
  level: WorkshopLevel,
  completedSteps: Set<number> = new Set(),
): ChainContext {
  if (level === 'lakehouse' || level === 'lakehouse-di') {
    for (const s of APP_LAKEBASE_STEPS) {
      if (completedSteps.has(s)) return 'app';
    }
    return 'lakehouse';
  }
  return computeChainContext(null, level, level);
}

export function getActiveChain(
  level: WorkshopLevel,
  completedSteps: Set<number>,
  chainContext?: ChainContext,
): WorkshopLevel[] | null {
  // Explicit chain context (from App state) wins over step-based inference.
  if (chainContext === 'app') return APP_CHAIN;
  if (chainContext === 'lakehouse') return LAKEHOUSE_CHAIN;
  if (chainContext === 'reverse') return REVERSE_ANALYTICS_CHAIN;

  if (level === 'app-only' || level === 'app-database') return APP_CHAIN;
  if (
    level === 'reverse-lakehouse' ||
    level === 'reverse-lakehouse-di' ||
    level === 'reverse-lakebase' ||
    level === 'reverse-app'
  ) {
    return REVERSE_ANALYTICS_CHAIN;
  }
  if (level === 'lakehouse' || level === 'lakehouse-di') {
    for (const s of APP_LAKEBASE_STEPS) {
      if (completedSteps.has(s)) return APP_CHAIN;
    }
    return LAKEHOUSE_CHAIN;
  }
  return null;
}

export function isOnProgressiveChain(level: WorkshopLevel): boolean {
  return PROGRESSION_CHAINS.some(chain => chain.includes(level));
}

export function isForwardProgression(
  from: WorkshopLevel,
  to: WorkshopLevel,
): boolean {
  for (const chain of PROGRESSION_CHAINS) {
    const fi = chain.indexOf(from);
    const ti = chain.indexOf(to);
    if (fi !== -1 && ti !== -1 && ti > fi) return true;
  }
  return false;
}

export function getNextLevel(
  current: WorkshopLevel,
  completedSteps: Set<number>,
): WorkshopLevel | null {
  const chain = getActiveChain(current, completedSteps);
  if (!chain) return null;
  const idx = chain.indexOf(current);
  return idx !== -1 && idx < chain.length - 1 ? chain[idx + 1] : null;
}

// ---------------------------------------------------------------------------
// Cumulative section overrides for the app-chain cross-column bridge.
// When someone progresses from app-database → lakehouse, the lakehouse level
// normally drops app+lakebase sections. These helpers compute the union of
// all prior chain levels' sectionIds and chapterVisibility so those sections
// remain visible.
// ---------------------------------------------------------------------------

export interface CumulativeOverrides {
  sectionIds: string[];
  chapterVisibility: Set<'ch1' | 'ch2' | 'ch3' | 'ch4'>;
  archVisibility: { ch1: boolean; ch2: boolean; ch3: boolean; ch4: boolean };
}

export function getCumulativeOverrides(
  level: WorkshopLevel,
  completedSteps: Set<number>,
  chainContext?: ChainContext,
): CumulativeOverrides | null {
  const chain = getActiveChain(level, completedSteps, chainContext);
  if (!chain || chain === LAKEHOUSE_CHAIN) return null;

  const idx = chain.indexOf(level);
  if (idx <= 1) return null; // app-only and app-database don't need overrides

  const sectionIdSet = new Set<string>();
  const chVis = new Set<'ch1' | 'ch2' | 'ch3' | 'ch4'>();
  const aVis = { ch1: false, ch2: false, ch3: false, ch4: false };

  for (let i = 0; i <= idx; i++) {
    const l = chain[i];
    const wl = WORKSHOP_LEVELS[l];
    if (!wl) continue;
    for (const sid of wl.sectionIds) sectionIdSet.add(sid);
    const cv = CHAPTER_VISIBILITY[l];
    if (cv) for (const ch of cv) chVis.add(ch);
    const av = ARCH_VISIBILITY[l];
    if (av) {
      if (av.ch1) aVis.ch1 = true;
      if (av.ch2) aVis.ch2 = true;
      if (av.ch3) aVis.ch3 = true;
      if (av.ch4) aVis.ch4 = true;
    }
  }

  return { sectionIds: Array.from(sectionIdSet), chapterVisibility: chVis, archVisibility: aVis };
}
