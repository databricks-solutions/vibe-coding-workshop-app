import type { CSSProperties } from 'react';
import {
  Activity,
  AppWindow,
  BadgeCheck,
  BookOpen,
  Bot,
  Boxes,
  Brain,
  ChartColumn,
  ClipboardCheck,
  Compass,
  Database,
  FlaskConical,
  KeyRound,
  Layers,
  Network,
  Package,
  Radar,
  Ruler,
  ShieldCheck,
  Sparkles,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { aiLessons } from '../../constants/academy/ai';
import { appLessons } from '../../constants/academy/apps';
import { dataLessons } from '../../constants/academy/data';
import type { Lesson } from '../../constants/academy/types';
import {
  AGENT_STAGES,
  GENIE_STAGES,
  NAV_META,
  SKILLS,
  SKILL_MAP,
  STAGES,
  TOURS,
  type NavSkill,
  type NavStage,
  type TourId,
} from '../../constants/academy/workshop';

export type View = 'map' | 'tours' | 'skills' | 'learn';
export type TrackId = 'dpa' | 'appkit' | 'agents' | 'gaccel' | 'agentic';

export const tint = (color: string): CSSProperties => ({ '--tint': color } as CSSProperties);

export interface Track {
  id: TrackId;
  label: string;
  outcome: string;
  icon: LucideIcon;
  color: string;
  tour: TourId | null;
  stages?: NavStage[];
}

export const TRACKS: Track[] = [
  {
    id: 'dpa',
    label: 'Data Product Accelerator',
    outcome: 'Turn a schema CSV into Gold tables, a semantic layer, Genie, monitoring, ML, and GenAI agents.',
    icon: Database,
    color: 'var(--purple)',
    tour: 'a',
    stages: STAGES,
  },
  {
    id: 'appkit',
    label: 'AppKit + Lakebase',
    outcome: 'Go from a PRD to a deployed Databricks App with live Lakebase data.',
    icon: AppWindow,
    color: 'var(--green)',
    tour: 'b',
  },
  {
    id: 'agents',
    label: 'Agents + MLflow',
    outcome: 'Turn the app into a governed agent with tools, memory, and auth, then evaluate, deploy, and monitor it.',
    icon: Bot,
    color: 'var(--blue)',
    tour: 'd',
    stages: AGENT_STAGES,
  },
  {
    id: 'gaccel',
    label: 'Genie Accelerator',
    outcome: 'Build a metric view, test a Genie Agent and dashboard, and use Unity Ontology to connect questions to measures.',
    icon: Sparkles,
    color: 'var(--gold)',
    tour: 'e',
    stages: GENIE_STAGES,
  },
  {
    id: 'agentic',
    label: 'Agentic Framework',
    outcome: 'Prompts for designing and building multi-agent systems.',
    icon: Network,
    color: 'var(--pink)',
    tour: null,
  },
];

export const TRACK_MAP = Object.fromEntries(TRACKS.map((t) => [t.id, t])) as Record<TrackId, Track>;

export function trackOf(skill: NavSkill): Track | undefined {
  return TRACK_MAP[skill.component as TrackId];
}

export function skillsInTrack(id: TrackId): NavSkill[] {
  return SKILLS.filter((s) => s.component === id);
}

const STAGE_LABELS: Record<string, string> = {
  'Gold Impl': 'Gold Implementation',
  'Genie Opt': 'Genie Optimization',
  'Observ.': 'Observability',
};

export const stageLabel = (st: NavStage) => STAGE_LABELS[st.label] ?? st.label;

export const TYPE_INFO: Record<string, { label: string; color: string; meaning: string }> = {
  orchestrator: { label: 'Orchestrator', color: 'var(--purple)', meaning: 'Leads a stage and calls its steps in order.' },
  worker: { label: 'Worker', color: 'var(--gold)', meaning: 'One focused step inside a stage.' },
  common: { label: 'Shared', color: 'var(--green)', meaning: 'Standards every stage loads, like naming and automation bundles.' },
  entry: { label: 'Entry point', color: 'var(--cyan)', meaning: 'Where the coding assistant starts reading.' },
};

export function typeInfo(type: string) {
  return TYPE_INFO[type] ?? { label: type, color: 'var(--sn-text-dim)', meaning: '' };
}

/** Where a skill sits: its stage (or the stage of the orchestrator that owns it). */
export function placeOf(skill: NavSkill): string | null {
  const stages = [...STAGES, ...AGENT_STAGES, ...GENIE_STAGES];
  const own = stages.find((st) => st.orch === skill.id);
  const parent = own ? null : SKILLS.find((s) => s.workers?.includes(skill.id));
  const stage = own ?? (parent ? stages.find((st) => st.orch === parent.id) : undefined);
  if (stage) return `Stage ${stage.num}: ${stageLabel(stage)}`;
  if (skill.phase !== undefined) return `Phase ${skill.phase}`;
  return null;
}

export function parentOf(skill: NavSkill): NavSkill | undefined {
  return SKILLS.find((s) => s.workers?.includes(skill.id));
}

/** Full plain text of authored HTML (no truncation). */
export function plainText(html?: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** A one-sentence summary of a skill, skipping boilerplate headings. */
export function summaryOf(skill: NavSkill): string {
  const text = plainText(skill.desc).replace(/^What This (Stage|Step|Skill|Phase) Does\s*/i, '');
  const m = text.match(/^(.{20,320}?[.!?])(\s|$)/);
  if (m) return m[1];
  if (text.length <= 260) return text;
  return `${text.slice(0, 260).replace(/\s+\S*$/, '')}…`;
}

/** True when the full description adds little beyond the one-line summary. */
export function descIsSummary(skill: NavSkill): boolean {
  return plainText(skill.desc).length <= summaryOf(skill).length + 40;
}

export function canCopyPrompt(skill: NavSkill): boolean {
  return !!skill.prompt && skill.component !== 'gaccel';
}

// Use the original template IDs for deep links, skill associations and saved progress.
// The raw template lessons are checked for drift in tests, not shipped alongside the reviewed ones.
export const MODULE_MAP: Record<string, Lesson> = Object.fromEntries(
  Object.entries({ ...appLessons, ...dataLessons, ...aiLessons }).map(([id, lesson]) => [id, { id, ...lesson }])
);

export function moduleFor(skill: NavSkill): Lesson | undefined {
  return skill.platform ? MODULE_MAP[skill.platform] : undefined;
}

// ---------------------------------------------------------------- Tours

export interface TourMeta {
  id: TourId;
  title: string;
  outcome: string;
  color: string;
}

const TOUR_COPY: Record<TourId, Omit<TourMeta, 'id'>> = {
  a: { title: 'Schema to Production', outcome: 'All 9 data stages, from a schema CSV to GenAI agents.', color: 'var(--purple)' },
  b: { title: 'PRD to Deployed App', outcome: 'Build and deploy a Databricks App through the AppKit lifecycle.', color: 'var(--green)' },
  c: { title: 'The Full Picture', outcome: 'Follow data from its source through a pipeline and into a working app.', color: 'var(--cyan)' },
  d: { title: 'App to Agent', outcome: 'Tools, memory, and auth, then evaluate, deploy, and monitor with MLflow.', color: 'var(--blue)' },
  e: { title: 'Data to Genie Agent', outcome: 'Follow a measure from a metric view to a Genie Agent, dashboard and Unity Ontology Page.', color: 'var(--gold)' },
};

export const TOUR_IDS = Object.keys(TOURS) as TourId[];

export const TOUR_LIST: TourMeta[] = TOUR_IDS.map((id) => ({
  id,
  ...(TOUR_COPY[id] ?? { title: TOURS[id].name, outcome: '', color: 'var(--cyan)' }),
}));

export function tourMinutes(id: TourId): number {
  return Math.max(3, Math.round(TOURS[id].steps.length * 0.5));
}

/** Tours that feature a skill, with the first step that covers it (or -1). */
export function toursForSkill(skillId: string): { tour: TourMeta; step: number }[] {
  const out: { tour: TourMeta; step: number }[] = [];
  for (const t of TOUR_LIST) {
    const tour = TOURS[t.id];
    const step = tour.steps.findIndex((s) => s.skillIds?.includes(skillId));
    if (step >= 0 || tour.tree.includes(`data-skill="${skillId}"`)) out.push({ tour: t, step });
  }
  return out;
}

// ---------------------------------------------------------------- Academy

export const MODULE_ICONS: Record<string, LucideIcon> = {
  apps: AppWindow,
  aibi: ChartColumn,
  appkit: Boxes,
  lakebase: Database,
  sdp: Workflow,
  genie: Sparkles,
  uc: ShieldCheck,
  medallion: Layers,
  skills: Compass,
  'dq-expectations': BadgeCheck,
  'lakehouse-monitoring': Activity,
  'metric-views': Ruler,
  'asset-bundles': Package,
  'ml-pipelines': FlaskConical,
  'genai-agents': Bot,
  'agent-memory': Brain,
  'agent-auth': KeyRound,
  'knowledge-assistant': BookOpen,
  'mlflow-eval': ClipboardCheck,
  'agent-monitoring': Radar,
};

export const moduleIcon = (id: string): LucideIcon => MODULE_ICONS[id] ?? BookOpen;

export interface ModuleGroup {
  id: string;
  label: string;
  color: string;
  modules: Lesson[];
}

const GROUPS: { id: string; label: string; color: string; ids: string[] }[] = [
  { id: 'start', label: 'Foundations', color: 'var(--cyan)', ids: ['skills', 'uc'] },
  { id: 'apps', label: 'Build apps', color: 'var(--green)', ids: ['apps', 'appkit', 'lakebase', 'asset-bundles'] },
  { id: 'data', label: 'Data engineering', color: 'var(--purple)', ids: ['medallion', 'sdp', 'dq-expectations', 'lakehouse-monitoring'] },
  { id: 'gov', label: 'Analytics', color: 'var(--teal)', ids: ['metric-views', 'aibi', 'genie'] },
  {
    id: 'ai',
    label: 'AI and agents',
    color: 'var(--blue)',
    ids: ['ml-pipelines', 'genai-agents', 'agent-auth', 'agent-memory', 'knowledge-assistant', 'mlflow-eval', 'agent-monitoring'],
  },
];

export const MODULE_GROUPS: ModuleGroup[] = GROUPS.map(({ ids, ...group }) => ({
  ...group,
  modules: ids.map((id) => MODULE_MAP[id]),
}));

/** Modules in reading order (group order). */
export const MODULE_ORDER = MODULE_GROUPS.flatMap((g) => g.modules);

export function groupOfModule(id: string): ModuleGroup | undefined {
  return MODULE_GROUPS.find((g) => g.modules.some((m) => m.id === id));
}

export function moduleMinutes(m: Lesson): number {
  const words = plainText(m.sections.map((s) => s.body).join(' ')).split(' ').length;
  // Reading at ~200 wpm plus time for the worked example and knowledge check.
  return Math.ceil(words / 200 + 1 + m.quiz.length * 0.5);
}

export function relatedSkills(moduleId: string): NavSkill[] {
  return SKILLS.filter((s) => s.platform === moduleId);
}

// ---------------------------------------------------------------- What's new

export const NEW_SKILLS = new Set(NAV_META.newSkillIds);
export const NEW_TOURS = new Set<string>(NAV_META.newTourIds);

export const isNewSkill = (id: string) => NEW_SKILLS.has(id);

// ---------------------------------------------------------------- Local storage

const KEY = 'v2v.skillsnav.';

export function readStore<T>(name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(KEY + name);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStore(name: string, value: unknown) {
  try {
    localStorage.setItem(KEY + name, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export function pushRecent(skillId: string) {
  if (!SKILL_MAP[skillId]) return;
  const list = readStore<string[]>('recent', []).filter((id) => id !== skillId);
  writeStore('recent', [skillId, ...list].slice(0, 5));
}
