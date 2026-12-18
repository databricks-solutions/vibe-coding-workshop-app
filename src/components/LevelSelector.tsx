/**
 * LevelSelector Component
 *
 * Apple Human Interface aligned workshop track picker:
 *
 * Forward direction:
 *   1. Top Row — 4 equal-height Guided Accelerator cards (Genie Accelerator,
 *      Agents Accelerator, Data Engineering Accelerator, Agent Skills Accelerator)
 *      using the workspace's crisp hairline-sheet selection grammar.
 *   2. Full-Width Contextual Canvas directly below:
 *      - When Genie Accelerator is selected: Full-width Genie Accelerator Path
 *        Blueprint — numbered single-layer stage cards (Lakehouse → Semantic Layer
 *        → AI and Agents → Unity Ontology → Activation) with uniform clickable service
 *        rows and a 2-column iOS-style toggle strip for optional modules.
 *      - When any other track is selected: Full-width 3-column Persona Grid
 *        (Apps and Lakebase · Lakehouse · AI and Agents) with integrated persona
 *        captions and interactive Medallion / AI sub-module toggle chips.
 *
 * Reverse direction:
 *   Accelerators are forward-only and hidden; the 3 Persona columns reorder
 *   (Lakehouse → AI and Agents → Apps and Lakebase) across the full width.
 *
 * Path locking: Once a user explicitly selects a level AND completes foundation
 * steps, switching between tracks is disabled per computeLevelLockState.
 */

import { motion, LayoutGroup } from 'framer-motion';
import { Fragment, useEffect, useState, type CSSProperties } from 'react';
import {
  WORKSHOP_LEVELS,
  SKILLS_ACCELERATOR_STATUS,
  getActiveChain,
  levelSupportsAIModuleToggles,
  getApplicableAIModules,
  ALL_AI_MODULES,
  NON_AI_FALLBACK,
  levelSupportsMedallionToggles,
  getApplicableMedallionLayers,
  ALL_MEDALLION_LAYERS,
  NON_LAKEHOUSE_FALLBACK,
  type WorkshopLevel,
  type WorkflowDirection,
  type AIAgentModule,
  type MedallionLayer,
  type ChainContext,
} from '../constants/workflowSections';
import {
  Check,
  ChevronRight,
  Info,
  Globe,
  HardDrive,
  Brain,
  Database,
  Lock,
  Layers,
  MessageSquareText,
  BookOpen,
  Bot,
  Code2,
  Star,
  ArrowLeft,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { CHAPTER_BLOCKS, genieAcceleratorServices, type ChapterBlock, type ChapterBlockId, type ChipTone } from '../constants/chapterBlocks';
import { PathDurationBar } from './PathDurationBar';
import { ServicePopover } from './ServicePopover';
import { ModuleBox, ModuleChip, StageCard, StageServiceRow } from './ModuleBox';
import { computeBuildTime, formatHM } from '../constants/pathDurations';
import { useReadOnly } from '../contexts/ReadOnlyContext';
import { computeLevelLockState, getHighlightedButtons, hasStartedWorkflow as workflowStarted, type LevelLockContext, type LevelLockState, type LockReason } from '../constants/levelLock';
import { apiClient, FALLBACK_WORKSHOP_DEFAULTS } from '../api/client';

// Reasons a path button can be locked. Drives the tooltip wording so the user
// always knows *why* a path is unavailable.
const LOCK_REASON_TEXT: Record<LockReason, { title: string; body: string }> = {
  'workflow-started': {
    title: 'Path is locked',
    body: 'Start a new session to switch tracks.',
  },
  'use-case': {
    title: 'Path is locked',
    body: 'The selected use case pinned the workshop level.',
  },
  'assistant': {
    title: 'Not available with this assistant',
    body: "This path isn't supported by the selected coding assistant. Switch coding assistants to use it, or pick another path.",
  },
};

export function LockedTooltip({
  reason = 'workflow-started',
  title,
  body,
}: { reason?: LockReason; title?: string; body?: string } = {}) {
  const fallback = LOCK_REASON_TEXT[reason];
  return (
    <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 z-50
      opacity-0 scale-95 translate-y-1 group-hover:opacity-100 group-hover:scale-100 group-hover:translate-y-0
      transition-all duration-200 ease-out pointer-events-none">
      <div className="w-2.5 h-2.5 rotate-45 bg-popover border-l border-t border-border/50 absolute -top-[5px] left-1/2 -translate-x-1/2 z-10" />
      <div className="relative bg-popover/95 backdrop-blur-md border border-border/50 shadow-xl rounded-lg px-3.5 py-2.5 max-w-xs">
        <div className="flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="text-ui-sm font-semibold text-foreground whitespace-nowrap">{title ?? fallback.title}</span>
        </div>
        <p className="text-ui-xs text-muted-foreground mt-1 ml-[22px] whitespace-normal">
          {body ?? fallback.body}
        </p>
      </div>
    </div>
  );
}

interface LevelSelectorProps {
  selectedLevel: WorkshopLevel;
  chainContext?: ChainContext;
  onLevelChange: (level: WorkshopLevel) => void;
  completedSteps?: Set<number>;
  levelExplicitlySelected?: boolean;
  useCaseLockedLevel?: WorkshopLevel | null;
  hasUseCaseSelected?: boolean;
  direction?: WorkflowDirection;
  aiAgentsModules?: Set<AIAgentModule>;
  onAIModulesChange?: (modules: Set<AIAgentModule>) => void;
  medallionLayers?: Set<MedallionLayer>;
  onMedallionLayersChange?: (layers: Set<MedallionLayer>) => void;
  includeLakehouse?: boolean;
  onIncludeLakehouseChange?: (next: boolean) => void;
  includeGenieOntology?: boolean;
  onIncludeGenieOntologyChange?: (next: boolean) => void;
  /** Workshop levels disabled for the active coding assistant. The currently-
   * selected level is grandfathered (always clickable) inside the picker so
   * shared sessions and mid-session assistant changes never lose state. */
  disabledWorkshopLevels?: Set<WorkshopLevel>;
  /** Legacy prop preserved for compatibility. */
  view?: TrackView;
  /** Whether to render the inline Genie path blueprint below the chooser.
   *  Defaults to true for standalone callers; PathAndArchitecture sets false
   *  and mounts GeniePathBlueprint inside its Beat 2 review panel. */
  showBlueprint?: boolean;
}

/** The track picker's two tabs (preserved for external imports). */
export type TrackView = 'genie' | 'other';

const BUTTON_LABELS: Record<WorkshopLevel, string> = {
  'app-only': 'Databricks Apps',
  'app-database': '+ Lakebase',
  'lakehouse': 'Lakehouse',
  'lakehouse-di': '+ AI and Agents',
  'end-to-end': 'Complete Workshop',
  'accelerator': 'Data Product Accelerator',
  'genie-accelerator': 'Genie Accelerator',
  'data-engineering-accelerator': 'Data Engineering Accelerator',
  'skills-accelerator': 'Agent Skills Accelerator',
  'agents-accelerator': 'Agents Accelerator',
  'reverse-lakehouse': 'Lakehouse',
  'reverse-lakehouse-di': '+ AI and Agents',
  'reverse-lakebase': '+ Lakebase (Synced)',
  'reverse-app': '+ Analytics App',
};

const LEVEL_DESCRIPTIONS: Record<WorkshopLevel, string> = {
  'app-only': 'Build and deploy a web app with Databricks Apps',
  'app-database': 'Add a PostgreSQL database to your web app',
  'lakehouse': 'Build Bronze/Silver/Gold data pipelines',
  'lakehouse-di': 'Add Genie Agents, AI Agents & AI/BI Dashboards on top of your Lakehouse',
  'end-to-end': 'The complete end-to-end workshop covering all chapters',
  'accelerator': 'Start with table metadata and build end-to-end Bronze/Silver/Gold layers that power your AI and agents',
  'genie-accelerator': 'Build a Genie Agent and dashboard on a governed Metric View, optionally add business context with Unity Ontology, then sync to Lakebase and deploy an app',
  'data-engineering-accelerator': 'Build production-ready Bronze, Silver, and Gold data pipelines using Databricks Lakehouse best practices',
  'skills-accelerator': 'Build a Data Contract Governance Skill that tags gold-layer tables and validates compliance for certification',
  'agents-accelerator': 'Build, evaluate, and deploy a production-ready agent app — Databricks App + Lakebase + Agent Bricks & Agents on Apps + MLflow 3 GenAI lifecycle.',
  'reverse-lakehouse': 'Start with Lakehouse data engineering, then sync analytics into Lakebase.',
  'reverse-lakehouse-di': 'Build Gold layer analytics and Genie Agents, then sync into Lakebase.',
  'reverse-lakebase': 'Push curated analytics data into Lakebase PostgreSQL using Databricks Synced Tables.',
  'reverse-app': 'Design and deploy an analytics application powered by synced Lakebase data.',
};

type Track = 'apps-lakebase' | 'lakehouse' | 'ai-agents' | 'accelerator';

function getTrack(level: WorkshopLevel): Track {
  if (level === 'app-only' || level === 'app-database' || level === 'reverse-lakebase' || level === 'reverse-app') return 'apps-lakebase';
  if (level === 'lakehouse' || level === 'reverse-lakehouse') return 'lakehouse';
  if (level === 'lakehouse-di' || level === 'reverse-lakehouse-di') return 'ai-agents';
  return 'accelerator';
}

const TRACK_LABEL: Record<Track, string> = {
  'apps-lakebase': 'Apps and Lakebase',
  'lakehouse': 'Lakehouse',
  'ai-agents': 'AI and Agents',
  'accelerator': 'Accelerators',
};

const TRACK_PERSONA: Record<Exclude<Track, 'accelerator'>, { icon: LucideIcon; label: string; roleTitle: string; dot: string; badgeBg: string; badgeText: string }> = {
  'apps-lakebase': { icon: Code2,    label: 'For Application Developers', roleTitle: 'Application Developers', dot: 'bg-amber-500', badgeBg: 'bg-amber-500/12 border-amber-500/25', badgeText: 'text-amber-700 dark:text-amber-300' },
  'lakehouse':     { icon: Database, label: 'For Data Engineering',       roleTitle: 'Data Engineers',         dot: 'bg-teal-500',  badgeBg: 'bg-teal-500/12 border-teal-500/25',   badgeText: 'text-teal-700 dark:text-teal-300' },
  'ai-agents':     { icon: Brain,    label: 'For Data Science',           roleTitle: 'Data Scientists',        dot: 'bg-sky-500',   badgeBg: 'bg-sky-500/12 border-sky-500/25',     badgeText: 'text-sky-700 dark:text-sky-300' },
};

export { BUTTON_LABELS, LEVEL_DESCRIPTIONS };

/**
 * Inner grid content without wrapper card or description block.
 * Used by PathAndArchitecture to embed inside a combined collapsible card.
 */
export function LevelSelectorContent({
  selectedLevel,
  chainContext,
  onLevelChange,
  completedSteps = new Set(),
  useCaseLockedLevel,
  hasUseCaseSelected,
  direction,
  aiAgentsModules,
  onAIModulesChange,
  medallionLayers,
  onMedallionLayersChange,
  includeLakehouse,
  onIncludeLakehouseChange,
  includeGenieOntology,
  onIncludeGenieOntologyChange,
  disabledWorkshopLevels,
  view,
  showBlueprint = true,
}: LevelSelectorProps) {
  return (
    <LevelSelectorGrid
      selectedLevel={selectedLevel}
      chainContext={chainContext}
      onLevelChange={onLevelChange}
      completedSteps={completedSteps}
      useCaseLockedLevel={useCaseLockedLevel}
      hasUseCaseSelected={hasUseCaseSelected}
      direction={direction}
      aiAgentsModules={aiAgentsModules}
      onAIModulesChange={onAIModulesChange}
      medallionLayers={medallionLayers}
      onMedallionLayersChange={onMedallionLayersChange}
      includeLakehouse={includeLakehouse}
      onIncludeLakehouseChange={onIncludeLakehouseChange}
      includeGenieOntology={includeGenieOntology}
      onIncludeGenieOntologyChange={onIncludeGenieOntologyChange}
      disabledWorkshopLevels={disabledWorkshopLevels}
      view={view}
      showBlueprint={showBlueprint}
    />
  );
}

// ---------------------------------------------------------------------------
// Genie Accelerator metadata helpers
// ---------------------------------------------------------------------------

/** The Genie Accelerator chapters in canonical order; unticked options drop out. */
function genieChapterLine(includeLakehouse: boolean, includeGenieOntology: boolean): string[] {
  return [
    ...(includeLakehouse ? ['Lakehouse'] : []),
    'Metric View',
    'Genie Agent',
    'Dashboard',
    ...(includeGenieOntology ? ['Unity Ontology'] : []),
    'Lakebase sync',
    'App',
  ];
}

// One engine-outline fetch per composition per page.
const genieStepCounts = new Map<string, Promise<number | null>>();

/** Step count of the Genie Accelerator outline for this composition; null until known. */
function useGenieStepCount(includeLakehouse: boolean, includeGenieOntology: boolean): number | null {
  const key = `${includeLakehouse}|${includeGenieOntology}`;
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  useEffect(() => {
    let cancelled = false;
    let pending = genieStepCounts.get(key);
    if (!pending) {
      pending = apiClient
        .previewTrackOutline('genie-accelerator', { flags: { includeLakehouse, includeGenieOntology } })
        .then(resp => resp.outline.length)
        .catch(err => {
          console.error('Error fetching the Genie Accelerator outline:', err);
          genieStepCounts.delete(key);
          return null;
        });
      genieStepCounts.set(key, pending);
    }
    pending.then(n => { if (!cancelled) setCounts(prev => ({ ...prev, [key]: n })); });
    return () => { cancelled = true; };
  }, [key, includeLakehouse, includeGenieOntology]);
  return counts[key] ?? null;
}

/** The facilitator's workshop defaults (ontology switch + recommended track badge). */
function useWorkshopDefaultsState(): { includeGenieOntology: boolean; recommendedTrack: string } {
  const [state, setState] = useState({
    includeGenieOntology: FALLBACK_WORKSHOP_DEFAULTS.includeGenieOntology,
    recommendedTrack: FALLBACK_WORKSHOP_DEFAULTS.recommendedTrack ?? 'genie-accelerator',
  });
  useEffect(() => {
    let cancelled = false;
    apiClient.getWorkshopDefaults().then(d => {
      if (!cancelled) {
        setState({
          includeGenieOntology: d.includeGenieOntology,
          recommendedTrack: d.recommendedTrack ?? 'genie-accelerator',
        });
      }
    });
    return () => { cancelled = true; };
  }, []);
  return state;
}

// ---------------------------------------------------------------------------
// Apple-style iOS Pill Toggle Switch Row (reused in Blueprint & Standalone Card)
// ---------------------------------------------------------------------------

interface OptionSwitchRowProps {
  title: string;
  description: string;
  durationBadge: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}

function OptionSwitchRow({
  title,
  description,
  durationBadge,
  checked,
  disabled,
  onChange,
}: OptionSwitchRowProps) {
  return (
    <label
      className={`group flex items-center justify-between gap-3.5 rounded-xl border px-3.5 py-2.5 select-none transition-all duration-150 ${
        disabled
          ? 'border-border/60 bg-secondary/25 opacity-65 cursor-not-allowed'
          : checked
            ? 'border-foreground/25 bg-secondary/45 hover:bg-secondary/60 cursor-pointer'
            : 'border-border/75 bg-card hover:border-foreground/25 hover:bg-secondary/30 cursor-pointer'
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 flex-wrap">
          <span className="text-ui-xs font-semibold text-foreground leading-snug">
            {title}
          </span>
          <span className="inline-flex items-center rounded-md border border-border/80 bg-card px-1.5 py-0.5 text-ui-3xs font-medium text-muted-foreground tabular-nums leading-none">
            {durationBadge}
          </span>
        </span>
        <span className="block text-ui-2xs text-muted-foreground leading-snug mt-0.5">
          {description}
        </span>
      </span>

      <span className="relative inline-flex h-5 w-9 flex-shrink-0 items-center">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={e => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="h-5 w-9 rounded-full border border-border/80 bg-muted transition-colors duration-200 peer-checked:border-emerald-600 peer-checked:bg-emerald-600 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-1"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-200 peer-checked:translate-x-4"
        />
      </span>
    </label>
  );
}

// ---------------------------------------------------------------------------
// Standalone GenieRecommendedCard (exported for unit tests & external callers)
// ---------------------------------------------------------------------------

interface GenieRecommendedCardProps {
  selected: boolean;
  /** Why the card can't be picked (path lock, use case, assistant); null when it can. */
  lockState: { reason: LockReason; title?: string; body?: string } | null;
  readOnly: boolean;
  includeLakehouse: boolean;
  includeGenieOntology: boolean;
  stepCount: number | null;
  buildMinutes: number;
  onSelect: () => void;
  onIncludeLakehouseChange?: (next: boolean) => void;
  onIncludeGenieOntologyChange?: (next: boolean) => void;
}

export function GenieRecommendedCard({
  selected,
  lockState,
  readOnly,
  includeLakehouse,
  includeGenieOntology,
  stepCount,
  buildMinutes,
  onSelect,
  onIncludeLakehouseChange,
  onIncludeGenieOntologyChange,
}: GenieRecommendedCardProps) {
  const locked = lockState !== null;
  const disabled = readOnly || locked;
  const chapters = genieChapterLine(includeLakehouse, includeGenieOntology);
  const showToggles = selected && (onIncludeLakehouseChange || onIncludeGenieOntologyChange);

  return (
    <div
      data-testid="genie-recommended-card"
      data-selected={selected ? 'true' : 'false'}
      className={`relative mb-4 rounded-2xl border transition-all duration-150 ${
        selected
          ? 'border-foreground bg-secondary/45 ring-1 ring-foreground/15 shadow-xs'
          : disabled
            ? 'border-border/50 bg-secondary/25 opacity-60'
            : 'border-border/80 bg-card hover:border-foreground/30 hover:bg-secondary/25'
      }`}
    >
      <div className={locked ? 'relative group' : undefined}>
        <button
          type="button"
          onClick={() => { if (!selected && !disabled) onSelect(); }}
          disabled={disabled}
          aria-pressed={selected}
          className={`w-full text-left px-4 py-3.5 rounded-2xl ${disabled ? 'cursor-not-allowed' : selected ? 'cursor-default' : 'cursor-pointer'}`}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 text-ui-3xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Star className="w-3 h-3 text-amber-500 fill-amber-500/20" aria-hidden="true" />
              Recommended track
            </span>
            {selected && (
              <span className="inline-flex items-center gap-1 text-ui-3xs font-semibold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                <Check className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                Selected
              </span>
            )}
            {locked && <Lock className="w-3 h-3 text-muted-foreground/60" aria-hidden="true" />}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 flex-shrink-0 text-foreground" />
            <span className="text-ui-md font-semibold tracking-tight text-foreground">{BUTTON_LABELS['genie-accelerator']}</span>
          </div>
          <div className="mt-1 text-ui-xs text-muted-foreground" data-testid="genie-chapter-line">
            {chapters.join(' → ')}
          </div>
          <div className="mt-1 text-ui-2xs text-muted-foreground tabular-nums" data-testid="genie-card-meta">
            {stepCount !== null && <span>{stepCount} steps · </span>}
            <span>est. {formatHM(buildMinutes)} build time</span>
          </div>
        </button>
        {locked && lockState && <LockedTooltip reason={lockState.reason} title={lockState.title} body={lockState.body} />}
      </div>
      {showToggles && (
        <div className="px-4 pb-4 grid gap-2.5 sm:grid-cols-2">
          {onIncludeGenieOntologyChange && (
            <OptionSwitchRow
              title="Include Unity Ontology"
              description="Model your domain and write Pages that guide questions to governed metric views."
              durationBadge="+25 min"
              checked={includeGenieOntology}
              disabled={readOnly}
              onChange={onIncludeGenieOntologyChange}
            />
          )}
          {onIncludeLakehouseChange && (
            <OptionSwitchRow
              title="Include Lakehouse"
              description="Build Bronze → Silver → Gold medallion layers first instead of starting from existing tables."
              durationBadge="+90 min"
              checked={includeLakehouse}
              disabled={readOnly}
              onChange={onIncludeLakehouseChange}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Genie Accelerator stage order
// ---------------------------------------------------------------------------

const GENIE_STRIP_ORDER: ChapterBlockId[] = [
  'lakehouse',
  'semantic-layer',
  'ai-agents',
  'ontology',
  'activation',
];

export interface GeniePathBlueprintProps {
  includeLakehouse: boolean;
  onIncludeLakehouseChange?: (value: boolean) => void;
  includeGenieOntology: boolean;
  onIncludeGenieOntologyChange?: (value: boolean) => void;
  canDeselectGenie?: boolean;
  onDeselectGenie?: () => void;
  readOnly?: boolean;
  /** When embedded inside PathAndArchitecture's Beat 2 sheet, render borderless/flat. */
  embedded?: boolean;
}

export function GeniePathBlueprint({
  includeLakehouse,
  onIncludeLakehouseChange,
  includeGenieOntology,
  onIncludeGenieOntologyChange,
  canDeselectGenie = false,
  onDeselectGenie,
  readOnly = false,
  embedded = false,
}: GeniePathBlueprintProps) {
  const genieChapters = genieChapterLine(includeLakehouse, includeGenieOntology);
  const geniePathStages: ChapterBlock[] = [];
  for (const id of GENIE_STRIP_ORDER) {
    if (id === 'lakehouse' && !includeLakehouse) continue;
    if (id === 'ontology' && !includeGenieOntology) continue;
    geniePathStages.push(CHAPTER_BLOCKS[id]);
  }

  return (
    <LayoutGroup>
      <motion.div
        key="genie-path-blueprint"
        layout
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        data-testid="genie-path-blueprint"
        className={
          embedded
            ? 'space-y-4'
            : 'rounded-2xl border border-border/80 bg-card p-4 sm:p-5 space-y-4'
        }
      >
        {/* Blueprint Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-500 fill-amber-500/20 flex-shrink-0" aria-hidden="true" />
              <h3 className="text-ui-lg font-semibold tracking-tight text-foreground">
                Your Genie Accelerator Path
              </h3>
            </div>
            <p
              className="text-ui-xs text-muted-foreground"
              data-testid="genie-chapter-line"
            >
              {genieChapters.join(' → ')}
            </p>
          </div>

          {canDeselectGenie && onDeselectGenie && (
            <button
              type="button"
              data-testid="see-other-tracks-btn"
              onClick={onDeselectGenie}
              title="Switch to Build by Role"
              className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-secondary/50 hover:bg-secondary hover:border-foreground/25 px-3 py-1.5 text-ui-xs font-medium text-foreground transition-all duration-150 cursor-pointer flex-shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-muted-foreground" />
              <span>See other tracks</span>
            </button>
          )}
        </div>

        {/* Horizontal Flow Pipeline — uniform height & clean service rows */}
        <div className="flex flex-col lg:flex-row lg:items-stretch gap-2">
          {geniePathStages.map((stage, idx) => {
            const services = genieAcceleratorServices(stage);
            return (
              <Fragment key={stage.id}>
                {idx > 0 && (
                  <div
                    className="hidden lg:flex items-center justify-center text-muted-foreground/35 flex-shrink-0"
                    aria-hidden="true"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </div>
                )}
                <StageCard
                  layoutId={`genie-stage-${stage.id}`}
                  stepNumber={idx + 1}
                  title={stage.title}
                  dotClass={stage.accent.dot}
                >
                  {services.map(ss => {
                    const tone: ChipTone = ss.chipTone ?? stage.accent.chip;
                    const ChipIcon = ss.icon ?? stage.icon;
                    return (
                      <ServicePopover
                        key={ss.label}
                        serviceKey={ss.serviceKey}
                        position="top"
                        block
                        subtle
                      >
                        <StageServiceRow
                          label={ss.label}
                          icon={ChipIcon}
                          iconToneClass={tone.icon}
                        />
                      </ServicePopover>
                    );
                  })}
                </StageCard>
              </Fragment>
            );
          })}
        </div>

        {/* Optional Modules Footer Strip */}
        {(onIncludeGenieOntologyChange || onIncludeLakehouseChange) && (
          <div className="pt-3.5 border-t border-border/60 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-ui-2xs font-semibold text-muted-foreground tracking-wide">
                Optional modules
              </span>
              <span className="text-ui-2xs text-muted-foreground/80">
                Click any service above to explore details &amp; ask AI
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {onIncludeGenieOntologyChange && (
                <OptionSwitchRow
                  title="Include Unity Ontology"
                  description="Model your domain and write Pages that guide questions to governed metric views."
                  durationBadge="+25 min"
                  checked={includeGenieOntology}
                  disabled={readOnly}
                  onChange={onIncludeGenieOntologyChange}
                />
              )}
              {onIncludeLakehouseChange && (
                <OptionSwitchRow
                  title="Include Lakehouse"
                  description="Off by default — turn on to build Bronze → Gold medallion layers first."
                  durationBadge="+90 min"
                  checked={includeLakehouse}
                  disabled={readOnly}
                  onChange={onIncludeLakehouseChange}
                />
              )}
            </div>
          </div>
        )}
      </motion.div>
    </LayoutGroup>
  );
}

function LevelSelectorGrid({
  selectedLevel,
  chainContext = null,
  onLevelChange,
  completedSteps = new Set(),
  useCaseLockedLevel,
  hasUseCaseSelected = false,
  direction = 'forward',
  aiAgentsModules,
  onAIModulesChange,
  medallionLayers,
  onMedallionLayersChange,
  includeLakehouse = false,
  onIncludeLakehouseChange,
  includeGenieOntology = false,
  onIncludeGenieOntologyChange,
  disabledWorkshopLevels,
  showBlueprint = true,
}: LevelSelectorProps) {
  const highlightedButtons = getHighlightedButtons(selectedLevel, completedSteps, chainContext);

  const hasStartedWorkflow = workflowStarted(completedSteps);
  const activeChain = hasStartedWorkflow ? getActiveChain(selectedLevel, completedSteps, chainContext) : null;
  const chainIdx = activeChain ? activeChain.indexOf(selectedLevel) : -1;
  const isPathLocked = hasStartedWorkflow || !!useCaseLockedLevel;

  const lockCtx: LevelLockContext = {
    selectedLevel, completedSteps, chainContext, useCaseLockedLevel, hasUseCaseSelected, direction, disabledWorkshopLevels,
  };
  const getLockState = (level: WorkshopLevel): LevelLockState | null => computeLevelLockState(level, lockCtx);
  const isButtonDisabled = (level: WorkshopLevel): boolean => getLockState(level) !== null;

  const getButtonLabel = (level: WorkshopLevel): string => {
    if (level === 'lakehouse' && chainContext === 'app' && direction !== 'reverse') {
      return '+ Lakehouse';
    }
    return BUTTON_LABELS[level];
  };

  const isHighlighted = (level: WorkshopLevel) => highlightedButtons.has(level);

  const getPersonaButtonClass = (level: WorkshopLevel) => {
    const isSelected = selectedLevel === level;
    const isIncluded = isHighlighted(level);
    const disabled = isButtonDisabled(level);

    if (disabled) {
      return 'px-3 py-2.5 rounded-xl text-ui-xs sm:text-ui-sm font-medium transition-all duration-150 w-full bg-secondary/25 text-muted-foreground/55 border border-dashed border-border/75 cursor-not-allowed';
    } else if (isSelected) {
      return 'px-3 py-2.5 rounded-xl text-ui-xs sm:text-ui-sm font-semibold transition-all duration-150 w-full text-white border border-transparent shadow-xs cursor-pointer';
    } else if (isIncluded) {
      return 'px-3 py-2.5 rounded-xl text-ui-xs sm:text-ui-sm font-medium transition-all duration-150 w-full text-foreground border hover:brightness-[0.98] cursor-pointer';
    } else {
      return 'px-3 py-2.5 rounded-xl text-ui-xs sm:text-ui-sm font-medium transition-all duration-150 w-full bg-card text-foreground border border-border/80 hover:border-foreground/30 hover:bg-secondary/40 cursor-pointer';
    }
  };

  const getPersonaButtonStyle = (level: WorkshopLevel): CSSProperties | undefined => {
    const disabled = isButtonDisabled(level);
    if (disabled) return undefined;
    if (selectedLevel === level) {
      return { backgroundColor: 'var(--brand-spark)' };
    }
    if (isHighlighted(level)) {
      return {
        backgroundColor: 'var(--brand-spark-soft)',
        borderColor: 'color-mix(in srgb, var(--brand-spark) 30%, transparent)',
      };
    }
    return undefined;
  };

  const getPersonaCardClass = (isActive: boolean, hasHighlighted: boolean, isLocked: boolean) => `
    p-3.5 rounded-xl border transition-all duration-150 flex flex-col
    ${isLocked
      ? 'border-border/50 bg-secondary/20 opacity-60'
      : isActive
        ? 'border-[var(--brand-spark)]/40 bg-card shadow-2xs'
        : hasHighlighted
          ? 'border-[var(--brand-spark)]/25 bg-card/90'
          : 'border-border/75 bg-card/85 hover:border-foreground/20'
    }
  `;

  const appHasHighlight = isHighlighted('app-only') || isHighlighted('app-database') || isHighlighted('reverse-lakebase') || isHighlighted('reverse-app');
  const lakehouseHasHighlight = isHighlighted('lakehouse') || isHighlighted('reverse-lakehouse');
  const aiAgentsHasHighlight = isHighlighted('lakehouse-di') || isHighlighted('reverse-lakehouse-di');

  const isAppSelected = appHasHighlight && (selectedLevel === 'app-only' || selectedLevel === 'app-database' || selectedLevel === 'reverse-lakebase' || selectedLevel === 'reverse-app');
  const isLakehouseSelected = lakehouseHasHighlight && (selectedLevel === 'lakehouse' || selectedLevel === 'reverse-lakehouse');
  const isAiAgentsSelected = aiAgentsHasHighlight && (selectedLevel === 'lakehouse-di' || selectedLevel === 'reverse-lakehouse-di');
  const isAcceleratorSelected = selectedLevel === 'accelerator' || selectedLevel === 'genie-accelerator' || selectedLevel === 'data-engineering-accelerator' || selectedLevel === 'skills-accelerator' || selectedLevel === 'agents-accelerator';

  const isColumnLocked = (track: Track) => {
    if (!isPathLocked) return false;
    if (activeChain) {
      const trackLevels = (Object.keys(WORKSHOP_LEVELS) as WorkshopLevel[]).filter(
        l => getTrack(l) === track,
      );
      return !trackLevels.some(l => {
        const ti = activeChain.indexOf(l);
        return ti !== -1 && ti <= chainIdx + 1;
      });
    }
    const trackLevels = (Object.keys(WORKSHOP_LEVELS) as WorkshopLevel[]).filter(
      l => getTrack(l) === track,
    );
    return !trackLevels.includes(selectedLevel);
  };

  const getToggleOffBaseline = (): WorkshopLevel => {
    if (chainContext === 'lakehouse') return 'lakehouse';
    return 'app-database';
  };

  const handleLevelClick = (level: WorkshopLevel) => {
    if (isButtonDisabled(level)) return;
    const baseline = getToggleOffBaseline();
    const isBaselineLevel = level === 'app-only' || level === baseline;
    const isReverse = direction === 'reverse';
    if (
      level === selectedLevel &&
      !isBaselineLevel &&
      !hasStartedWorkflow &&
      !useCaseLockedLevel &&
      !isReverse
    ) {
      onLevelChange(baseline);
      return;
    }
    onLevelChange(level);
  };

  const renderPersonaButton = (level: WorkshopLevel, icon: React.ReactNode) => {
    const lockState = getLockState(level);
    const disabled = lockState !== null;
    const isSelected = selectedLevel === level;
    const isIncluded = isHighlighted(level);
    const btn = (
      <button
        type="button"
        onClick={() => handleLevelClick(level)}
        disabled={disabled}
        className={getPersonaButtonClass(level)}
        style={getPersonaButtonStyle(level)}
      >
        <div className="flex items-center gap-2">
          <span className={isSelected ? 'text-white' : isIncluded ? 'text-[var(--brand-spark)]' : 'text-muted-foreground'}>{icon}</span>
          <span className="flex-1 text-left truncate">{getButtonLabel(level)}</span>
          {!disabled && isSelected && (
            <span className="flex h-4.5 w-4.5 flex-shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
              <Check className="w-2.5 h-2.5 stroke-[2.75]" />
            </span>
          )}
          {!disabled && !isSelected && isIncluded && (
            <Check className="w-3.5 h-3.5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
        </div>
      </button>
    );
    if (disabled && lockState) {
      return (
        <div className="relative group">
          {btn}
          <LockedTooltip
            reason={lockState.reason}
            title={lockState.title}
            body={lockState.body}
          />
        </div>
      );
    }
    return btn;
  };

  const personaColumnHeader = (track: Exclude<Track, 'accelerator'>) => {
    const persona = TRACK_PERSONA[track];
    const PersonaIcon = persona.icon;
    return (
      <div className="mb-3 flex items-start gap-2.5">
        <span
          className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border ${persona.badgeBg} ${persona.badgeText}`}
          aria-hidden="true"
        >
          <PersonaIcon className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-ui-md font-semibold tracking-tight text-foreground leading-snug truncate">
              {persona.roleTitle}
            </span>
            {isColumnLocked(track) && <Lock className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-ui-xs text-muted-foreground">
            <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${persona.dot}`} aria-hidden="true" />
            <span className="truncate">{TRACK_LABEL[track]}</span>
          </div>
        </div>
      </div>
    );
  };

  const effectiveAIModules = aiAgentsModules ?? new Set(ALL_AI_MODULES);
  const effectiveMedallionLayers = medallionLayers ?? new Set(ALL_MEDALLION_LAYERS);

  const isGeniePathView = selectedLevel === 'genie-accelerator' && direction !== 'reverse';

  const readOnly = useReadOnly();
  const { includeGenieOntology: facilitatorOntology, recommendedTrack } = useWorkshopDefaultsState();
  const cardLakehouse = isGeniePathView ? includeLakehouse : false;
  const cardOntology = isGeniePathView ? includeGenieOntology : facilitatorOntology;
  const genieStepCount = useGenieStepCount(cardLakehouse, cardOntology);
  const genieBuildMinutes = computeBuildTime({
    level: 'genie-accelerator',
    direction: 'forward',
    aiModules: effectiveAIModules,
    medallionLayers: effectiveMedallionLayers,
    completedSteps,
    includeLakehouse: cardLakehouse,
    includeGenieOntology: cardOntology,
  }).total;

  const canDeselectGenie = isGeniePathView && !readOnly && !hasStartedWorkflow && !useCaseLockedLevel;
  const genieChapters = genieChapterLine(cardLakehouse, cardOntology);

  // Reusable Apple-style Accelerator top-row card helper (for Agents / DE / Skills)
  const renderAcceleratorCard = ({
    level,
    icon: Icon,
    subtitle,
    badge,
    comingSoon = false,
  }: {
    level: WorkshopLevel;
    icon: LucideIcon;
    subtitle: string;
    badge?: { label: string; tone: 'amber' | 'muted' };
    comingSoon?: boolean;
  }) => {
    const lockState = comingSoon ? null : getLockState(level);
    const locked = lockState !== null;
    const disabled = comingSoon || readOnly || locked;
    const isSelected = selectedLevel === level;
    const cardMinutes = comingSoon
      ? 0
      : computeBuildTime({
          level,
          direction: 'forward',
          aiModules: effectiveAIModules,
          medallionLayers: effectiveMedallionLayers,
          completedSteps,
        }).total;

    const cardBtn = (
      <button
        type="button"
        onClick={() => !disabled && handleLevelClick(level)}
        disabled={disabled}
        aria-pressed={isSelected}
        title={comingSoon ? `Coming soon — ${BUTTON_LABELS[level]}` : undefined}
        style={isSelected && !disabled ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
        className={`group relative flex h-full w-full flex-col justify-between rounded-xl border px-3.5 py-3.5 text-left transition-all duration-150 ${
          comingSoon
            ? 'border-dashed border-border/80 bg-secondary/20 opacity-70 cursor-not-allowed'
            : disabled
              ? 'border-border/50 bg-secondary/25 opacity-55 cursor-not-allowed'
              : isSelected
                ? 'border-[var(--brand-spark)] ring-1 ring-[var(--brand-spark)]/20 shadow-xs cursor-pointer'
                : 'border-border/80 bg-card hover:border-foreground/30 hover:bg-secondary/25 hover:shadow-xs cursor-pointer'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <span
            className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
              isSelected
                ? 'text-white'
                : 'bg-secondary text-muted-foreground group-hover:text-foreground'
            }`}
            style={isSelected ? { backgroundColor: 'var(--brand-spark)' } : undefined}
          >
            <Icon className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-ui-md font-semibold tracking-tight text-foreground leading-snug">
                {BUTTON_LABELS[level]}
              </span>
              {badge && (
                <span
                  className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-ui-3xs font-semibold leading-none ${
                    badge.tone === 'amber'
                      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25'
                      : 'bg-secondary text-muted-foreground border border-border/70'
                  }`}
                >
                  {badge.label}
                </span>
              )}
            </div>
            <p className="mt-1 text-ui-xs text-muted-foreground leading-snug">
              {subtitle}
            </p>
          </div>
          <span className="flex-shrink-0 pt-0.5">
            {locked ? (
              <Lock className="w-3.5 h-3.5 text-muted-foreground/60" aria-hidden="true" />
            ) : !comingSoon ? (
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full transition-all ${
                  isSelected
                    ? 'bg-emerald-600 text-white'
                    : 'border border-border bg-background/60'
                }`}
                aria-hidden="true"
              >
                {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
              </span>
            ) : null}
          </span>
        </div>

        <div className="mt-3 pt-2 border-t border-border/50 text-ui-2xs text-muted-foreground tabular-nums">
          {comingSoon ? (
            <span>Coming soon</span>
          ) : (
            <span>est. {formatHM(cardMinutes)} build time</span>
          )}
        </div>
      </button>
    );

    if (locked && lockState) {
      return (
        <div className="relative group h-full">
          {cardBtn}
          <LockedTooltip reason={lockState.reason} title={lockState.title} body={lockState.body} />
        </div>
      );
    }
    return cardBtn;
  };

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap mb-3.5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h2 className="text-ui-xl font-semibold tracking-tight text-foreground">
            Choose Your Workshop Path
          </h2>
          {isPathLocked ? (
            <div className={`inline-flex items-center gap-1 text-ui-2xs px-2.5 py-0.5 rounded-full border ${
              activeChain
                ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
                : 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/25'
            }`}>
              <Lock className="w-2.5 h-2.5" />
              <span className="font-medium">{activeChain ? 'Progressive' : 'Locked'}</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-ui-2xs text-muted-foreground bg-secondary/60 px-2.5 py-0.5 rounded-full">
              <Info className="w-3 h-3" />
              <span>Options within each track build on each other</span>
            </div>
          )}
        </div>
      </div>

      {/* Estimated Build Time */}
      <div className="mb-4">
        <PathDurationBar
          level={selectedLevel}
          direction={direction}
          aiModules={effectiveAIModules}
          medallionLayers={effectiveMedallionLayers}
          completedSteps={completedSteps}
          chainContext={chainContext}
          includeLakehouse={includeLakehouse}
          includeGenieOntology={includeGenieOntology}
          variant="full"
        />
      </div>

      <div id="other-workshop-paths" data-testid="other-paths" className="space-y-4">
        {direction !== 'reverse' ? (
          <>
            {/* Side-by-Side Mutually Exclusive Chooser: Guided Accelerators | OR | Build by Role */}
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-4 items-stretch">
              {/* Option A: Guided Accelerators (2x2 Grid) */}
              <div
                className={`rounded-2xl border p-4 sm:p-5 transition-all duration-150 flex flex-col ${
                  isAcceleratorSelected
                    ? 'border-[var(--brand-spark)]/45 bg-card ring-1 ring-[var(--brand-spark)]/10 shadow-xs'
                    : 'border-border/80 bg-card/90 hover:border-foreground/25 hover:bg-card'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-3.5">
                  <div className="min-w-0">
                    <h3 className="text-ui-lg font-semibold tracking-tight text-foreground leading-snug">
                      Guided Accelerators
                    </h3>
                    <p className="text-ui-xs text-muted-foreground mt-0.5">
                      Ready-made end-to-end tracks
                    </p>
                  </div>
                  {isAcceleratorSelected && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-ui-3xs font-semibold shrink-0"
                      style={{ backgroundColor: 'var(--brand-spark-soft)', color: 'var(--brand-spark)' }}
                    >
                      Active
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 items-stretch">
                  {/* Card 1: Genie Accelerator */}
                  {(() => {
                    const lockState = getLockState('genie-accelerator');
                    const locked = lockState !== null;
                    const disabled = readOnly || locked;
                    const isSelected = selectedLevel === 'genie-accelerator';
                    const isRecommended = recommendedTrack === 'genie-accelerator';

                    return (
                      <div
                        data-testid="genie-recommended-card"
                        data-selected={isSelected ? 'true' : 'false'}
                        className="h-full"
                      >
                        <div className={locked ? 'relative group h-full' : 'h-full'}>
                          <button
                            type="button"
                            onClick={() => handleLevelClick('genie-accelerator')}
                            disabled={disabled}
                            aria-pressed={isSelected}
                            style={isSelected && !disabled ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
                            className={`group relative flex h-full w-full flex-col justify-between rounded-xl border px-3.5 py-3.5 text-left transition-all duration-150 ${
                              disabled
                                ? 'border-border/50 bg-secondary/25 opacity-55 cursor-not-allowed'
                                : isSelected
                                  ? 'border-[var(--brand-spark)] ring-1 ring-[var(--brand-spark)]/20 shadow-xs cursor-pointer'
                                  : 'border-border/80 bg-card hover:border-foreground/30 hover:bg-secondary/25 hover:shadow-xs cursor-pointer'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <span
                                className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                                  isSelected
                                    ? 'text-white'
                                    : 'bg-secondary text-muted-foreground group-hover:text-foreground'
                                }`}
                                style={isSelected ? { backgroundColor: 'var(--brand-spark)' } : undefined}
                              >
                                <MessageSquareText className="w-4 h-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <span className="block text-ui-md font-semibold tracking-tight text-foreground leading-snug">
                                  {BUTTON_LABELS['genie-accelerator']}
                                </span>
                                {isRecommended && (
                                  <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                    <span
                                      data-testid="genie-recommended-badge"
                                      className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-ui-3xs font-semibold leading-none text-amber-700 dark:text-amber-300"
                                    >
                                      <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                                      <span>Recommended</span>
                                    </span>
                                  </div>
                                )}
                                <p className="mt-1 text-ui-xs text-muted-foreground leading-snug">
                                  Metric View, Genie Agent, Dashboard &amp; App
                                </p>
                              </div>
                              <span className="flex-shrink-0 pt-0.5">
                                {locked ? (
                                  <Lock className="w-3.5 h-3.5 text-muted-foreground/60" aria-hidden="true" />
                                ) : (
                                  <span
                                    className={`flex h-5 w-5 items-center justify-center rounded-full transition-all ${
                                      isSelected
                                        ? 'bg-emerald-600 text-white'
                                        : 'border border-border bg-background/60'
                                    }`}
                                    aria-hidden="true"
                                  >
                                    {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                                  </span>
                                )}
                              </span>
                            </div>

                            <div className="mt-3 pt-2 border-t border-border/50 space-y-0.5">
                              {(!isGeniePathView || !showBlueprint) && (
                                <div
                                  className="text-ui-3xs text-muted-foreground truncate"
                                  data-testid="genie-chapter-line"
                                  title={genieChapters.join(' → ')}
                                >
                                  {genieChapters.join(' → ')}
                                </div>
                              )}
                              <div
                                className="text-ui-2xs text-muted-foreground tabular-nums"
                                data-testid="genie-card-meta"
                              >
                                {genieStepCount !== null && <span>{genieStepCount} steps · </span>}
                                <span>est. {formatHM(genieBuildMinutes)} build time</span>
                              </div>
                            </div>
                          </button>
                          {locked && lockState && <LockedTooltip reason={lockState.reason} title={lockState.title} body={lockState.body} />}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Card 2: Agents Accelerator */}
                  {renderAcceleratorCard({
                    level: 'agents-accelerator',
                    icon: Bot,
                    subtitle: 'Agent Bricks, Agents on Apps, MCP & MLflow 3',
                    badge: { label: 'Beta', tone: 'amber' },
                  })}

                  {/* Card 3: Data Engineering Accelerator */}
                  {renderAcceleratorCard({
                    level: 'data-engineering-accelerator',
                    icon: Database,
                    subtitle: 'Bronze → Silver → Gold pipelines',
                  })}

                  {/* Card 4: Agent Skills Accelerator */}
                  {renderAcceleratorCard({
                    level: 'skills-accelerator',
                    icon: BookOpen,
                    subtitle: 'Data contract governance SKILL.md',
                    badge: SKILLS_ACCELERATOR_STATUS === 'coming-soon' ? { label: 'Soon', tone: 'muted' } : undefined,
                    comingSoon: SKILLS_ACCELERATOR_STATUS === 'coming-soon',
                  })}
                </div>
              </div>

              {/* Explicit OR Divider */}
              <div className="hidden lg:flex flex-col items-center justify-center py-4" aria-hidden="true">
                <div className="w-px flex-1 bg-border/80" />
                <span className="my-2 inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/80 bg-card text-ui-3xs font-semibold uppercase tracking-wider text-muted-foreground shadow-2xs">
                  or
                </span>
                <div className="w-px flex-1 bg-border/80" />
              </div>
              <div className="flex lg:hidden items-center gap-3" aria-hidden="true">
                <div className="h-px flex-1 bg-border/80" />
                <span className="inline-flex items-center justify-center rounded-full border border-border/80 bg-card px-2.5 py-0.5 text-ui-3xs font-semibold uppercase tracking-wider text-muted-foreground">
                  or
                </span>
                <div className="h-px flex-1 bg-border/80" />
              </div>

              {/* Option B: Build by Role (2 Progressive 2-Step Tracks — Role-first hierarchy) */}
              {(() => {
                const showMedallion =
                  !isAcceleratorSelected && levelSupportsMedallionToggles(selectedLevel) && !!medallionLayers && !!onMedallionLayersChange;
                const showAIModules =
                  !isAcceleratorSelected && levelSupportsAIModuleToggles(selectedLevel) && !!aiAgentsModules && !!onAIModulesChange;
                const isDataTrackSelected = isLakehouseSelected || isAiAgentsSelected;
                const dataTrackHighlighted = (lakehouseHasHighlight || aiAgentsHasHighlight) && !isDataTrackSelected;

                return (
                  <div
                    className={`rounded-2xl border p-4 sm:p-5 transition-all duration-150 flex flex-col ${
                      !isAcceleratorSelected
                        ? 'border-[var(--brand-spark)]/45 bg-card ring-1 ring-[var(--brand-spark)]/10 shadow-xs'
                        : 'border-border/80 bg-card/90 hover:border-foreground/25 hover:bg-card'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-3.5">
                      <div className="min-w-0">
                        <h3 className="text-ui-lg font-semibold tracking-tight text-foreground leading-snug">
                          Build by Role
                        </h3>
                        <p className="text-ui-xs text-muted-foreground mt-0.5">
                          Start from your role, then layer on capabilities
                        </p>
                      </div>
                      {!isAcceleratorSelected && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-ui-3xs font-semibold shrink-0"
                          style={{ backgroundColor: 'var(--brand-spark-soft)', color: 'var(--brand-spark)' }}
                        >
                          Active
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-3 flex-1">
                      {/* Progressive Track 1: Application Developers (Databricks Apps -> + Lakebase) */}
                      <div className={getPersonaCardClass(isAppSelected, appHasHighlight && !isAppSelected, isColumnLocked('apps-lakebase'))}>
                        <div className="flex items-start gap-2.5 mb-3">
                          <span
                            className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border ${TRACK_PERSONA['apps-lakebase'].badgeBg} ${TRACK_PERSONA['apps-lakebase'].badgeText}`}
                            aria-hidden="true"
                          >
                            <Code2 className="w-4 h-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-ui-md font-semibold tracking-tight text-foreground leading-snug">
                                Application Developers
                              </span>
                              {isColumnLocked('apps-lakebase') && (
                                <Lock className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
                              )}
                            </div>
                            <p className="mt-0.5 text-ui-xs text-muted-foreground leading-snug">
                              Build web apps and add operational Postgres state
                            </p>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                          {renderPersonaButton('app-only', <Globe className="w-4 h-4 flex-shrink-0" />)}
                          <ChevronRight className="hidden sm:block w-4 h-4 text-muted-foreground/45 shrink-0" aria-hidden="true" />
                          {renderPersonaButton('app-database', <HardDrive className="w-4 h-4 flex-shrink-0" />)}
                        </div>
                      </div>

                      {/* Progressive Track 2: Data Engineers & Data Scientists (Lakehouse -> + AI and Agents) */}
                      <div className={`${getPersonaCardClass(isDataTrackSelected, dataTrackHighlighted, isColumnLocked('lakehouse') && isColumnLocked('ai-agents'))} flex-1 justify-between`}>
                        <div>
                          <div className="flex items-start gap-2.5 mb-3">
                            <span
                              className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border ${TRACK_PERSONA.lakehouse.badgeBg} ${TRACK_PERSONA.lakehouse.badgeText}`}
                              aria-hidden="true"
                            >
                              <Database className="w-4 h-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-ui-md font-semibold tracking-tight text-foreground leading-snug">
                                  Data Engineers &amp; Data Scientists
                                </span>
                                {isColumnLocked('lakehouse') && isColumnLocked('ai-agents') && (
                                  <Lock className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
                                )}
                              </div>
                              <p className="mt-0.5 text-ui-xs text-muted-foreground leading-snug">
                                Build medallion pipelines, then layer on AI &amp; agents
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                            {renderPersonaButton('lakehouse', <Database className="w-4 h-4 flex-shrink-0" />)}
                            <ChevronRight className="hidden sm:block w-4 h-4 text-muted-foreground/45 shrink-0" aria-hidden="true" />
                            {renderPersonaButton('lakehouse-di', <Brain className="w-4 h-4 flex-shrink-0" />)}
                          </div>
                        </div>

                        {(showMedallion || showAIModules) && (
                          <div className={`mt-3 pt-3 border-t border-border/60 grid gap-2.5 ${showMedallion && showAIModules ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                            {showMedallion && (
                              <div className={`rounded-xl border p-2.5 ${CHAPTER_BLOCKS.lakehouse.accent.container}`}>
                                <MedallionLayerSelector
                                  level={selectedLevel}
                                  layers={medallionLayers!}
                                  onChange={onMedallionLayersChange!}
                                  onLevelChange={onLevelChange}
                                  hasStartedWorkflow={hasStartedWorkflow}
                                  useCaseLockedLevel={useCaseLockedLevel ?? null}
                                />
                              </div>
                            )}
                            {showAIModules && (
                              <div className={`rounded-xl border p-2.5 ${CHAPTER_BLOCKS['ai-agents'].accent.container}`}>
                                <AIAgentsModuleSelector
                                  level={selectedLevel}
                                  modules={aiAgentsModules!}
                                  onChange={onAIModulesChange!}
                                  onLevelChange={onLevelChange}
                                  hasStartedWorkflow={hasStartedWorkflow}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Contextual Detail Drawer: Genie Accelerator Path Blueprint (hidden when PathAndArchitecture mounts it in Beat 2) */}
            {showBlueprint && isGeniePathView && (
              <GeniePathBlueprint
                includeLakehouse={includeLakehouse}
                onIncludeLakehouseChange={onIncludeLakehouseChange}
                includeGenieOntology={includeGenieOntology}
                onIncludeGenieOntologyChange={onIncludeGenieOntologyChange}
                canDeselectGenie={canDeselectGenie}
                onDeselectGenie={() => handleLevelClick('genie-accelerator')}
                readOnly={readOnly}
              />
            )}
          </>
        ) : (
          /* Reverse ETL Direction: Accelerators are forward-only; show 3-column Build by Role flow */
          <LayoutGroup>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(() => {
                const appsLakebaseColumn = (
                  <motion.div
                    key="col-app"
                    layout
                    layoutId="col-app"
                    className={getPersonaCardClass(isAppSelected, appHasHighlight && !isAppSelected, isColumnLocked('apps-lakebase'))}
                    transition={{ type: 'spring', stiffness: 280, damping: 26, mass: 0.85 }}
                  >
                    {personaColumnHeader('apps-lakebase')}
                    <div className="space-y-2">
                      {renderPersonaButton('reverse-lakebase', <HardDrive className="w-4 h-4 flex-shrink-0" />)}
                      {renderPersonaButton('reverse-app', <Globe className="w-4 h-4 flex-shrink-0" />)}
                    </div>
                  </motion.div>
                );

                const showMedallion =
                  !isAcceleratorSelected && levelSupportsMedallionToggles(selectedLevel) && !!medallionLayers && !!onMedallionLayersChange;
                const lakehouseColumn = (
                  <ModuleBox
                    key="col-lakehouse"
                    layoutId="col-lakehouse"
                    cardClassName={getPersonaCardClass(isLakehouseSelected, lakehouseHasHighlight && !isLakehouseSelected, isColumnLocked('lakehouse'))}
                    header={personaColumnHeader('lakehouse')}
                    accentContainer={showMedallion ? CHAPTER_BLOCKS.lakehouse.accent.container : undefined}
                    button={renderPersonaButton('reverse-lakehouse', <Database className="w-4 h-4 flex-shrink-0" />)}
                  >
                    {showMedallion ? (
                      <MedallionLayerSelector
                        level={selectedLevel}
                        layers={medallionLayers!}
                        onChange={onMedallionLayersChange!}
                        onLevelChange={onLevelChange}
                        hasStartedWorkflow={hasStartedWorkflow}
                        useCaseLockedLevel={useCaseLockedLevel ?? null}
                      />
                    ) : null}
                  </ModuleBox>
                );

                const showAIModules =
                  !isAcceleratorSelected && levelSupportsAIModuleToggles(selectedLevel) && !!aiAgentsModules && !!onAIModulesChange;
                const aiAgentsColumn = (
                  <ModuleBox
                    key="col-ai-agents"
                    layoutId="col-ai-agents"
                    cardClassName={getPersonaCardClass(isAiAgentsSelected, aiAgentsHasHighlight && !isAiAgentsSelected, isColumnLocked('ai-agents'))}
                    header={personaColumnHeader('ai-agents')}
                    accentContainer={showAIModules ? CHAPTER_BLOCKS['ai-agents'].accent.container : undefined}
                    button={renderPersonaButton('reverse-lakehouse-di', <Brain className="w-4 h-4 flex-shrink-0" />)}
                  >
                    {showAIModules ? (
                      <AIAgentsModuleSelector
                        level={selectedLevel}
                        modules={aiAgentsModules!}
                        onChange={onAIModulesChange!}
                        onLevelChange={onLevelChange}
                        hasStartedWorkflow={hasStartedWorkflow}
                      />
                    ) : null}
                  </ModuleBox>
                );

                return <>{lakehouseColumn}{aiAgentsColumn}{appsLakebaseColumn}</>;
              })()}
            </div>
          </LayoutGroup>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// AI and Agents sub-module selector (Genie / Agent / Dashboard chips)
// ---------------------------------------------------------------------------

interface AIAgentsModuleSelectorProps {
  level: WorkshopLevel;
  modules: Set<AIAgentModule>;
  onChange: (modules: Set<AIAgentModule>) => void;
  onLevelChange: (level: WorkshopLevel) => void;
  hasStartedWorkflow: boolean;
}

const AI_MODULE_ITEMS: { id: AIAgentModule; label: string; icon: LucideIcon }[] =
  CHAPTER_BLOCKS['ai-agents'].services.map(s => ({
    id: s.toggleId as AIAgentModule,
    label: s.label,
    icon: s.icon ?? Brain,
  }));

const AI_CHIP_TONE: ChipTone = CHAPTER_BLOCKS['ai-agents'].accent.chip;

function AIAgentsModuleSelector({
  level,
  modules,
  onChange,
  onLevelChange,
  hasStartedWorkflow,
}: AIAgentsModuleSelectorProps) {
  const applicable = getApplicableAIModules(level);
  const items = AI_MODULE_ITEMS.filter(i => applicable.has(i.id));
  const effective = new Set<AIAgentModule>([...modules].filter(m => applicable.has(m)));

  const [shakeId, setShakeId] = useState<AIAgentModule | null>(null);
  const triggerShake = (id: AIAgentModule) => {
    setShakeId(id);
    window.setTimeout(() => setShakeId(prev => (prev === id ? null : prev)), 450);
  };

  const handleToggle = (id: AIAgentModule) => {
    const next = new Set(effective);
    if (next.has(id)) next.delete(id); else next.add(id);

    if (next.size === 0) {
      const fallback = NON_AI_FALLBACK[level];
      if (fallback && !hasStartedWorkflow) {
        onLevelChange(fallback);
        onChange(new Set(ALL_AI_MODULES));
        return;
      }
      triggerShake(id);
      return;
    }

    const stored = new Set(modules);
    items.forEach(i => {
      if (next.has(i.id)) stored.add(i.id); else stored.delete(i.id);
    });
    onChange(stored);
  };

  const onlyOneActive = effective.size === 1;
  const willBlockOnLastOff = !NON_AI_FALLBACK[level] || hasStartedWorkflow;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 280, damping: 26, mass: 0.8 }}
      className="grid grid-cols-3 gap-1.5"
      title="Customize the AI section. Use-Case Plan and Deploy Assets are always included."
    >
      {items.map(item => {
        const isOn = effective.has(item.id);
        const isShaking = shakeId === item.id;
        const wouldBlockClick = isOn && onlyOneActive && willBlockOnLastOff;

        return (
          <ModuleChip
            key={item.id}
            label={item.label}
            icon={item.icon}
            tone={AI_CHIP_TONE}
            on={isOn}
            onClick={() => handleToggle(item.id)}
            shaking={isShaking}
            title={
              wouldBlockClick
                ? 'At least one module required for this path'
                : isOn
                  ? `Click to remove ${item.label}`
                  : `Click to add ${item.label}`
            }
          />
        );
      })}
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Medallion layer selector (Bronze / Silver / Gold chips)
// ---------------------------------------------------------------------------

interface MedallionLayerSelectorProps {
  level: WorkshopLevel;
  layers: Set<MedallionLayer>;
  onChange: (layers: Set<MedallionLayer>) => void;
  onLevelChange: (level: WorkshopLevel) => void;
  hasStartedWorkflow: boolean;
  useCaseLockedLevel: WorkshopLevel | null;
}

const MEDALLION_ITEMS: { id: MedallionLayer; label: string; tone: ChipTone }[] =
  CHAPTER_BLOCKS.lakehouse.services.map(s => ({
    id: s.toggleId as MedallionLayer,
    label: s.label,
    tone: s.chipTone ?? CHAPTER_BLOCKS.lakehouse.accent.chip,
  }));

function MedallionLayerSelector({
  level,
  layers,
  onChange,
  onLevelChange,
  hasStartedWorkflow,
  useCaseLockedLevel,
}: MedallionLayerSelectorProps) {
  const applicable = getApplicableMedallionLayers(level);
  const items = MEDALLION_ITEMS.filter(i => applicable.has(i.id));
  const effective = new Set<MedallionLayer>([...layers].filter(l => applicable.has(l)));

  const [shakeId, setShakeId] = useState<MedallionLayer | null>(null);
  const triggerShake = (id: MedallionLayer) => {
    setShakeId(id);
    window.setTimeout(() => setShakeId(prev => (prev === id ? null : prev)), 450);
  };

  const fallback = NON_LAKEHOUSE_FALLBACK[level];
  const fallbackViable =
    !!fallback && !hasStartedWorkflow && (!useCaseLockedLevel || useCaseLockedLevel === fallback);

  const handleToggle = (id: MedallionLayer) => {
    const cascaded = new Set(effective);
    if (cascaded.has(id)) {
      cascaded.delete(id);
      if (id === 'bronze') { cascaded.delete('silver'); cascaded.delete('gold'); }
      if (id === 'silver') { cascaded.delete('gold'); }
    } else {
      cascaded.add(id);
      if (id === 'silver') cascaded.add('bronze');
      if (id === 'gold')   { cascaded.add('silver'); cascaded.add('bronze'); }
    }

    if (cascaded.size === 0) {
      if (fallbackViable && fallback) {
        onLevelChange(fallback);
        return;
      }
      triggerShake(id);
      return;
    }

    const stored = new Set(layers);
    items.forEach(i => {
      if (cascaded.has(i.id)) stored.add(i.id); else stored.delete(i.id);
    });
    onChange(stored);
  };

  const onlyOneActive = effective.size === 1;
  const willBlockOnLastOff = !fallbackViable;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 280, damping: 26, mass: 0.8 }}
      className="grid grid-cols-3 gap-1.5"
      title="Customize the Lakehouse layers. Bronze→Silver→Gold cascade automatically."
    >
      {items.map(item => {
        const isOn = effective.has(item.id);
        const isShaking = shakeId === item.id;
        const wouldBlockClick = isOn && onlyOneActive && willBlockOnLastOff;

        return (
          <ModuleChip
            key={item.id}
            label={item.label}
            icon={Layers}
            tone={item.tone}
            on={isOn}
            onClick={() => handleToggle(item.id)}
            shaking={isShaking}
            title={
              wouldBlockClick
                ? 'At least one medallion layer required for this path'
                : isOn
                  ? `Click to remove ${item.label}`
                  : `Click to add ${item.label}`
            }
          />
        );
      })}
    </motion.div>
  );
}

export function LevelSelector({
  selectedLevel,
  onLevelChange,
  completedSteps = new Set(),
  direction = 'forward',
}: LevelSelectorProps) {
  const chain = getActiveChain(selectedLevel, completedSteps);
  const isAppChainCrossColumn = chain && chain.length === 4 && (selectedLevel === 'lakehouse' || selectedLevel === 'lakehouse-di');

  const descriptionLabel = (() => {
    if (isAppChainCrossColumn) {
      return selectedLevel === 'lakehouse'
        ? 'Progressive — App + Lakebase + Lakehouse'
        : 'Progressive — App + Lakebase + Lakehouse + AI and Agents';
    }
    const isAppSelected = selectedLevel === 'app-only' || selectedLevel === 'app-database' || selectedLevel === 'reverse-lakebase' || selectedLevel === 'reverse-app';
    const isLakehouseSelected = selectedLevel === 'lakehouse' || selectedLevel === 'reverse-lakehouse';
    const isAiAgentsSelected = selectedLevel === 'lakehouse-di' || selectedLevel === 'reverse-lakehouse-di';
    const isEndToEndSelected = selectedLevel === 'end-to-end';
    const isAcceleratorSelected = selectedLevel === 'accelerator' || selectedLevel === 'genie-accelerator' || selectedLevel === 'data-engineering-accelerator' || selectedLevel === 'skills-accelerator' || selectedLevel === 'agents-accelerator';
    if (isAppSelected) return `Apps and Lakebase — ${BUTTON_LABELS[selectedLevel]}`;
    if (isLakehouseSelected) return `Lakehouse — ${BUTTON_LABELS[selectedLevel]}`;
    if (isAiAgentsSelected) return `AI and Agents — ${BUTTON_LABELS[selectedLevel]}`;
    if (isEndToEndSelected) return 'Complete Workshop — All chapters selected';
    if (isAcceleratorSelected) return `Accelerators — ${BUTTON_LABELS[selectedLevel]}`;
    return BUTTON_LABELS[selectedLevel];
  })();

  const includesText = (() => {
    if (isAppChainCrossColumn) {
      return selectedLevel === 'lakehouse'
        ? 'Foundation → Databricks App → Lakebase → Lakehouse → Refinement'
        : 'Foundation → Databricks App → Lakebase → Lakehouse → AI and Agents → Refinement';
    }
    switch (selectedLevel) {
      case 'app-only': return 'Foundation → Databricks App → Refinement';
      case 'app-database': return 'Foundation → Databricks App → Lakebase → Refinement';
      case 'lakehouse': return 'Foundation → Lakehouse → Refinement';
      case 'lakehouse-di': return 'Foundation → Lakehouse → AI and Agents → Refinement';
      case 'end-to-end': return 'Foundation → All Sections (App, Lakebase, Lakehouse, AI and Agents) → Refinement';
      case 'accelerator': return 'Foundation → Lakehouse → AI and Agents → Refinement';
      case 'genie-accelerator': return 'Foundation → Lakehouse → Semantic Layer → Genie Agent → Unity Ontology → Activate → Refinement';
      case 'data-engineering-accelerator': return 'Foundation → Lakehouse (Bronze → Silver → Gold) → Refinement';
      case 'skills-accelerator': return 'Foundation → Build Agent Skill (Explore, Strategy, SKILL.md, Apply & Test, Validate) → Refinement';
      case 'agents-accelerator': return 'Foundation → Databricks App → Lakebase → Agents on Apps → MLflow for Gen-AI → Refinement';
      case 'reverse-lakehouse': return 'Foundation → Lakehouse → Refinement';
      case 'reverse-lakehouse-di': return 'Foundation → Lakehouse → AI and Agents → Refinement';
      case 'reverse-lakebase': return 'Foundation → Lakehouse → AI and Agents → Reverse ETL (Synced Tables) → Refinement';
      case 'reverse-app': return 'Foundation → Lakehouse → AI and Agents → Reverse ETL (Analytics App) → Refinement';
      default: return '';
    }
  })();

  return (
    <div className="bg-card rounded-2xl border border-border/80 p-4 sm:p-5 mb-4">
      <LevelSelectorGrid selectedLevel={selectedLevel} onLevelChange={onLevelChange} completedSteps={completedSteps} direction={direction} />

      {/* Description for selected level */}
      <div className="mt-4 pt-3 border-t border-border/50">
        <div className="flex items-start gap-2">
          <div className="flex-shrink-0 mt-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-foreground" />
          </div>
          <div>
            <span className="text-ui-base font-semibold text-foreground">
              {descriptionLabel}:
            </span>{' '}
            <span className="text-ui-base text-muted-foreground">
              {LEVEL_DESCRIPTIONS[selectedLevel]}
            </span>
          </div>
        </div>

        {/* What's included hint */}
        <div className="mt-2 text-ui-xs text-muted-foreground/80 pl-3.5">
          <span className="font-medium">Includes: </span>
          {includesText}
        </div>
      </div>
    </div>
  );
}
