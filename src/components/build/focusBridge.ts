/**
 * Pure helpers for the reordered Build Studio horizontal progression and Focus
 * step canvas. Zero React imports — safe to run directly in node:test.
 */
import type { WorkflowSection, WorkflowStep } from '../../constants/workflowSections';

export type BuildStageId = 'define' | 'assistant' | 'plan' | 'build' | 'iterate';
export type BuildLayoutMode = 'focus' | 'classic';

export interface BuildStageDef {
  id: BuildStageId;
  number: number;
  label: string;
  tagline: string;
}

export const BUILD_STAGES: readonly BuildStageDef[] = [
  { id: 'define', number: 1, label: 'Define', tagline: 'Pick or describe your use case' },
  { id: 'assistant', number: 2, label: 'Assistant', tagline: 'Choose your coding tool' },
  { id: 'plan', number: 3, label: 'Plan', tagline: 'Track & architecture' },
  { id: 'build', number: 4, label: 'Build', tagline: 'One focused step at a time' },
  { id: 'iterate', number: 5, label: 'Iterate', tagline: 'Refine, test, and tidy up' },
];

const ITERATE_SECTION_IDS = new Set(['iterate-enhance', 'cleanup']);

/** Map a V2V section id to its Build Studio stage. */
export function stageForSection(sectionId: string): 'build' | 'iterate' {
  return ITERATE_SECTION_IDS.has(sectionId) ? 'iterate' : 'build';
}

/**
 * Partition engine-ordered visibleSections into Build vs. Iterate while
 * preserving exact server outline order.
 */
export function sectionsForBuildStage(
  visibleSections: WorkflowSection[],
  stage: 'build' | 'iterate',
): WorkflowSection[] {
  return visibleSections.filter(section => stageForSection(section.id) === stage);
}

/** Assistants that run directly inside Databricks (no local laptop tools required). */
export const IN_WORKSPACE_ASSISTANTS = new Set(['genie-code', 'coda', 'omnigent']);

export function isLaptopAssistant(assistantId: string | null | undefined): boolean {
  return !!assistantId && !IN_WORKSPACE_ASSISTANTS.has(assistantId);
}

const ASSISTANT_DISPLAY_NAMES: Record<string, string> = {
  cursor: 'Cursor',
  copilot: 'GitHub Copilot',
  vscode: 'VS Code',
  'ai-gateway': 'Claude Code',
  'claude-code': 'Claude Code',
  coda: 'CoDA',
  'genie-code': 'Genie Code',
  omnigent: 'Omnigent',
};

export function assistantDisplayName(assistantId: string | null | undefined): string {
  if (!assistantId) return '';
  return ASSISTANT_DISPLAY_NAMES[assistantId] ?? assistantId;
}

/** Architecture layer breadcrumb for the active step. */
export type ArchitecturePiece = 'data' | 'ready' | 'logic' | 'use' | 'keep';

export const PIECE_LABEL: Record<ArchitecturePiece, string> = {
  data: 'The data',
  ready: 'Cleaning it up',
  logic: 'The logic',
  use: 'The screen',
  keep: 'The record',
};

export const PIECE_ORDER: readonly ArchitecturePiece[] = ['data', 'ready', 'logic', 'use', 'keep'];

export function pieceForTag(tag: string | undefined): ArchitecturePiece | null {
  if (!tag) return null;
  if (/^bronze|^semlayer_(locate|profile)/.test(tag)) return 'data';
  if (/^semlayer_/.test(tag)) return 'logic';
  if (/^silver|silver_metadata/.test(tag)) return 'ready';
  if (/^gold|usecase_plan|deploy_lakehouse/.test(tag)) return 'logic';
  if (/lakebase|workspace_setup_deploy|reverse_sync|activation_table/.test(tag)) return 'keep';
  if (
    /ui_design|deploy_databricks_app|app_design|build_wire|genie|gagent_|gaccel_dashboard|aibi|deploy_di|deploy_validate|redeploy|iterate|agent_|appkit_|mlflow_|skill_/.test(
      tag,
    )
  ) {
    return 'use';
  }
  return null;
}

/** Workshop parameters V2V substitutes into prompts. Any left over after generation need user attention. */
const KNOWN_PARAMS = [
  'workspace_url',
  'user_schema_prefix',
  'lakehouse_default_catalog',
  'use_case_slug',
  'user_app_name',
  'use_case_title',
  'use_case_file_prefix',
  'default_warehouse',
  'databricks_cli_profile',
  'lakebase_instance_name',
  'lakebase_host_name',
  'lakebase_uc_catalog_name',
  'genie_space_id',
  'industry_name',
  'prd_document',
] as const;

export function unresolvedParams(text: string): string[] {
  if (!text) return [];
  return KNOWN_PARAMS.filter(key => text.includes(`{${key}}`));
}

/**
 * UI-driven confirm gates (matching workshop/interactions.json).
 * Learners must explicitly tick confirmation before advancing (no quiet skip).
 */
export const CONFIRM_GATES: Record<string, string> = {
  ontology_pages: 'I published the Pages in Databricks',
  ontology_routing: 'I published the routing Page in Databricks',
  gagent_benchmarks: 'I ran the benchmarks and saved them on the Genie space',
};

/** Tabbed data-source modes for multi-variant certified steps. */
export type StepModeIconKey = 'database' | 'sparkles' | 'upload' | 'copy' | 'file' | 'bar-chart';

export interface StepModeOption {
  id: string;
  label: string;
  description: string;
  icon: StepModeIconKey;
  tag: string;
  upload?: boolean;
  source?: boolean;
}

export function stepModesFor(
  stepNumber: number,
  ctx: { hasLakebaseUc: boolean; lakehouseBuilt: boolean; disabledTags: Set<string> },
): StepModeOption[] {
  const isAvailable = (m: StepModeOption) =>
    !ctx.disabledTags.has(m.tag) ||
    m.tag === 'bronze_table_metadata' ||
    m.tag === 'genie_silver_metadata' ||
    m.tag === 'semlayer_locate';

  const byStep: Record<number, StepModeOption[]> = {
    10: [
      {
        id: 'extract',
        label: 'From tables you already have',
        description: 'Inspect existing Unity Catalog tables in your workspace',
        icon: 'database',
        tag: 'bronze_table_metadata',
        source: true,
      },
      {
        id: 'generate',
        label: 'Design it from your PRD',
        description: 'Generate a fresh Bronze schema directly from your PRD',
        icon: 'sparkles',
        tag: 'bronze_table_metadata_generate',
      },
      ...(ctx.hasLakebaseUc
        ? []
        : [{
            id: 'upload',
            label: 'Upload a CSV data dictionary',
            description: 'Import your own column and schema definitions from CSV',
            icon: 'upload' as const,
            tag: 'bronze_table_metadata_upload',
            upload: true,
          }]),
    ],
    12: [
      {
        id: 'clone',
        label: 'Copy your source tables',
        description: 'Clone existing source tables into Bronze with CDF enabled',
        icon: 'copy',
        tag: 'bronze_layer_creation',
      },
      {
        id: 'generate',
        label: 'Generate it from your design',
        description: 'Create and populate Bronze tables from your schema spec',
        icon: 'sparkles',
        tag: 'bronze_layer_creation_upload',
      },
    ],
    22: [
      {
        id: 'silver',
        label: 'Point to your Silver tables',
        description: 'Discover schemas from existing Silver tables in Unity Catalog',
        icon: 'database',
        tag: 'genie_silver_metadata',
        source: true,
      },
      {
        id: 'generate',
        label: 'Design it from your PRD',
        description: 'Draft Silver layer metadata directly from your use-case PRD',
        icon: 'sparkles',
        tag: 'genie_silver_metadata_generate',
      },
      {
        id: 'upload',
        label: 'Upload a CSV data dictionary',
        description: 'Upload a CSV schema spec to define your Silver layer',
        icon: 'upload',
        tag: 'genie_silver_metadata_upload',
        upload: true,
      },
    ],
    57: ctx.lakehouseBuilt
      ? [{
          id: 'prebuilt',
          label: 'Use the Gold you built',
          description: 'Connect directly to the Gold tables from your Lakehouse chapter',
          icon: 'database',
          tag: 'semlayer_locate_prebuilt',
        }]
      : [
          {
            id: 'existing',
            label: 'Use existing UC tables',
            description: 'Connect to Gold tables already in Unity Catalog',
            icon: 'database',
            tag: 'semlayer_locate',
            source: true,
          },
          {
            id: 'synthetic',
            label: 'Generate sample data',
            description: 'Create realistic synthetic Gold tables for your use case',
            icon: 'sparkles',
            tag: 'semlayer_locate_synthetic',
          },
          {
            id: 'upload',
            label: 'Upload data dictionary',
            description: 'Bring your own CSV schema specification',
            icon: 'upload',
            tag: 'semlayer_locate_upload',
            upload: true,
          },
        ],
    60: [
      {
        id: 'inventory',
        label: 'Write it from your tables',
        description: 'Author Metric View YAML directly from your table inventory',
        icon: 'file',
        tag: 'semlayer_metric_view',
      },
      {
        id: 'importbi',
        label: 'Import from your BI tool',
        description: 'Convert Tableau, Power BI, or LookML metrics into Metric Views',
        icon: 'bar-chart',
        tag: 'semlayer_metric_view_importbi',
      },
    ],
  };

  return (byStep[stepNumber] ?? []).filter(isAvailable);
}

/** Resolve which stage should be active by default for a session. */
export function initialBuildStage(opts: {
  hasIntent: boolean;
  hasAssistant?: boolean;
  hasBuildProgress: boolean;
  allBuildDone: boolean;
  hasIterateStage: boolean;
}): BuildStageId {
  if (!opts.hasIntent) return 'define';
  if (!opts.hasBuildProgress && opts.hasAssistant === false) return 'assistant';
  if (!opts.hasBuildProgress) return 'plan';
  if (opts.allBuildDone && opts.hasIterateStage) return 'iterate';
  return 'build';
}

/** Collect every step in a list of sections in exact order. */
export function flattenSectionSteps(sections: WorkflowSection[]): Array<{ section: WorkflowSection; step: WorkflowStep }> {
  const out: Array<{ section: WorkflowSection; step: WorkflowStep }> = [];
  for (const section of sections) {
    for (const step of section.steps) {
      out.push({ section, step });
    }
  }
  return out;
}

const LAYOUT_KEY = 'v2v.buildLayout';

export function readBuildLayoutMode(): BuildLayoutMode {
  if (typeof window === 'undefined') return 'focus';
  try {
    const query = new URLSearchParams(window.location.search).get('layout');
    if (query === 'classic') return 'classic';
    if (query === 'focus' || query === 'new') return 'focus';
    const saved = window.localStorage.getItem(LAYOUT_KEY);
    return saved === 'classic' ? 'classic' : 'focus';
  } catch {
    return 'focus';
  }
}

export function writeBuildLayoutMode(mode: BuildLayoutMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAYOUT_KEY, mode);
  } catch {
    /* ignore */
  }
}

/**
 * Scroll the Build Studio viewport container back to the top.
 *
 * The `/` route scrolls inside `<main> -> <div className="flex-1 overflow-auto ...">`
 * rather than `window`, so `window.scrollTo` alone is a no-op. Resetting both
 * keeps stage and step transitions anchored cleanly at the top of the page.
 */
export function scrollWorkspaceToTop(behavior: ScrollBehavior = 'auto'): void {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const effective: ScrollBehavior = prefersReducedMotion ? 'auto' : behavior;

  if (typeof document !== 'undefined') {
    const scroller = document.querySelector<HTMLElement>('main .overflow-auto');
    if (scroller) {
      if (effective === 'auto') {
        scroller.scrollTop = 0;
      } else {
        scroller.scrollTo({ top: 0, behavior: effective });
      }
    }
  }
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, behavior: effective });
  }
}

/**
 * Build a concise, copy-ready verification prompt for the active step so the
 * learner can paste it into their coding assistant to check & fix issues.
 */
export function buildVerificationPrompt(stepTitle: string, checks: string[]): string {
  const cleanTitle = (stepTitle || 'this step').trim();
  const cleanChecks = checks.map(c => c.trim()).filter(Boolean);
  if (cleanChecks.length === 0) {
    return [
      `Verify that "${cleanTitle}" worked end-to-end in my workspace.`,
      'Check for any errors or missing resources, fix anything that is broken, and summarize what passed.',
    ].join('\n');
  }
  return [
    `Verify that "${cleanTitle}" succeeded by checking each item below:`,
    '',
    ...cleanChecks.map((item, idx) => `${idx + 1}. ${item}`),
    '',
    'For each check, confirm pass/fail with evidence. If anything failed or is missing, fix it and re-verify.',
  ].join('\n');
}

/** Official Databricks YouTube walkthrough paired with a workshop topic. */
export interface StepVideo {
  id: string;
  topic: string;
  overviewLabel: string;
  title: string;
  subtitle: string;
  /** Vertical 9:16 YouTube Short vs standard 16:9 video */
  short?: boolean;
}

export const WORKSHOP_WALKTHROUGH_VIDEO: StepVideo = {
  id: 'MUa5kbIV1Lc',
  topic: 'Build Studio',
  overviewLabel: 'Workshop walkthrough',
  title: 'Vibe Coding Workshop Walkthrough',
  subtitle: 'See the full workshop flow from intent to deployed app.',
};

export const IDEA_STUDIO_VIDEO: StepVideo = {
  id: 'x9AqatyrCJw',
  topic: 'Idea Studio',
  overviewLabel: 'How Idea Studio works',
  title: 'Idea Studio Overview',
  subtitle: 'Turn a rough idea into a structured brief and business case.',
};

const TOPIC_VIDEOS = {
  apps: {
    id: '_nMgCvsCcns',
    topic: 'Databricks Apps',
    overviewLabel: 'Building a Databricks App',
    title: 'Vibe-coding an AI app',
    subtitle: "A short walkthrough of the app you're building.",
    short: true,
  },
  lakebase: {
    id: 'ed2WJ5YayQ4',
    topic: 'Lakebase',
    overviewLabel: 'What is Lakebase?',
    title: 'What is Lakebase',
    subtitle: 'Managed Postgres that stores what your app writes.',
    short: true,
  },
  genie: {
    id: '7eSOvPsSjgU',
    topic: 'Genie Agent',
    overviewLabel: 'How Genie Agents work',
    title: 'Building a Genie Agent with Genie Code',
    subtitle: 'See how a governed Genie space comes together.',
    short: true,
  },
  ontology: {
    id: 'HtR5m5VjaDQ',
    topic: 'Unity Ontology',
    overviewLabel: 'What is Unity Ontology?',
    title: 'Databricks Genie Ontology Explained',
    subtitle: 'This video uses the earlier name “Genie Ontology” for Unity Ontology.',
  },
  metricViews: {
    id: 'HhWH8KbyyE4',
    topic: 'Metric Views',
    overviewLabel: 'What are Metric Views?',
    title: 'Metric Views in Databricks',
    subtitle: 'Define governed KPIs once in Unity Catalog.',
  },
  pipelines: {
    id: 'lq8w9kpbGB4',
    topic: 'Declarative Pipelines',
    overviewLabel: 'Lakeflow Declarative Pipelines',
    title: 'Introducing Lakeflow Declarative Pipelines',
    subtitle: 'Move data cleanly across bronze, silver, and gold.',
  },
  dashboards: {
    id: 'mEmnp1B6PUU',
    topic: 'AI/BI Dashboards',
    overviewLabel: 'AI/BI Dashboards overview',
    title: 'Building an AI/BI Dashboard in Databricks',
    subtitle: 'Visual dashboards with Genie built right in.',
  },
  agents: {
    id: 'OpMMcxcRr_I',
    topic: 'Agent Bricks',
    overviewLabel: 'What is Agent Bricks?',
    title: 'Agent Bricks: The Agent Developer Platform',
    subtitle: 'Build, evaluate, and trace production AI agents.',
  },
} as const satisfies Record<string, StepVideo>;

export function videoForStep(sectionTag: string | undefined): StepVideo | null {
  if (!sectionTag) return null;
  if (/^ontology_/.test(sectionTag)) return TOPIC_VIDEOS.ontology;
  if (/^semlayer_/.test(sectionTag)) return TOPIC_VIDEOS.metricViews;
  if (/lakebase|workspace_setup_deploy|activation_table_design|activation_reverse_sync/.test(sectionTag)) {
    return TOPIC_VIDEOS.lakebase;
  }
  if (/genie|gagent_|gaccel_activation/.test(sectionTag) && !/silver_metadata/.test(sectionTag)) {
    return TOPIC_VIDEOS.genie;
  }
  if (/aibi_dashboard|gaccel_dashboard|usecase_plan|deploy_di_assets/.test(sectionTag)) {
    return TOPIC_VIDEOS.dashboards;
  }
  if (/^bronze|^silver|^gold|silver_metadata|deploy_lakehouse_assets/.test(sectionTag)) {
    return TOPIC_VIDEOS.pipelines;
  }
  if (/agent_|wire_ui_agent|track_a_agent_|mlflow_|knowledge_assistant_|uc_resources_foundation/.test(sectionTag)) {
    return TOPIC_VIDEOS.agents;
  }
  if (
    /ui_design|deploy_databricks_app|activation_app_design|activation_build_wire|activation_deploy_validate|iterate_enhance|redeploy_test|appkit_/.test(
      sectionTag,
    )
  ) {
    return TOPIC_VIDEOS.apps;
  }
  return null;
}

