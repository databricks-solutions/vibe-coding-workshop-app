import { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  Lock,
  Map,
  ArrowLeft,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { GeniePathBlueprint, LevelSelectorContent } from './LevelSelector';
import { ArchitectureDiagramContent } from './ArchitectureDiagram';
import { BorderBeamButton } from './BorderBeamButton';
import { NewBadge } from './NewBadge';
import { CopyLinkButton } from './CopyLinkButton';
import { PathDurationBar } from './PathDurationBar';
import {
  ALL_AI_MODULES,
  ALL_MEDALLION_LAYERS,
  WORKSHOP_LEVELS,
  type WorkshopLevel,
  type WorkflowDirection,
  type AIAgentModule,
  type MedallionLayer,
  type ChainContext,
} from '../constants/workflowSections';
import { computeBuildTime, formatHM } from '../constants/pathDurations';
import { useReadOnly } from '../contexts/ReadOnlyContext';

interface PathAndArchitectureProps {
  selectedLevel: WorkshopLevel;
  chainContext?: ChainContext;
  onLevelChange: (level: WorkshopLevel) => void;
  completedSteps: Set<number>;
  levelExplicitlySelected?: boolean;
  forceCollapsed?: boolean;
  forceExpanded?: boolean;
  /** When true (Focus mode), renders as a clean non-collapsible sheet with no Collapse chrome
   *  and uses the 2-beat "Pick Track -> Review Build Plan -> Start Building" flow. */
  embedded?: boolean;
  onBack?: () => void;
  onContinue?: () => void;
  activeAssistantLabel?: string | null;
  hasBuildProgress?: boolean;
  useCaseLockedLevel?: WorkshopLevel | null;
  hasUseCaseSelected?: boolean;
  direction?: WorkflowDirection;
  directionLocked?: boolean;
  onDirectionChange?: (direction: WorkflowDirection) => void;
  aiAgentsModules?: Set<AIAgentModule>;
  onAIModulesChange?: (modules: Set<AIAgentModule>) => void;
  medallionLayers?: Set<MedallionLayer>;
  onMedallionLayersChange?: (layers: Set<MedallionLayer>) => void;
  includeLakehouse?: boolean;
  onIncludeLakehouseChange?: (next: boolean) => void;
  includeGenieOntology?: boolean;
  onIncludeGenieOntologyChange?: (next: boolean) => void;
  /** Workshop levels disabled for the active coding assistant. The currently-
   * selected level is grandfathered (still clickable) inside LevelSelector
   * so saved/shared sessions never break and mid-session assistant changes
   * never lose progress. */
  disabledWorkshopLevels?: Set<WorkshopLevel>;
}

export function PathAndArchitecture({
  selectedLevel,
  chainContext = null,
  onLevelChange,
  completedSteps,
  forceCollapsed = false,
  forceExpanded = false,
  embedded = false,
  onBack,
  onContinue,
  activeAssistantLabel,
  hasBuildProgress = false,
  useCaseLockedLevel,
  hasUseCaseSelected,
  direction = 'forward',
  directionLocked = false,
  onDirectionChange,
  aiAgentsModules,
  onAIModulesChange,
  medallionLayers,
  onMedallionLayersChange,
  includeLakehouse = false,
  onIncludeLakehouseChange,
  includeGenieOntology = false,
  onIncludeGenieOntologyChange,
  disabledWorkshopLevels,
}: PathAndArchitectureProps) {
  const [userOverride, setUserOverride] = useState<boolean | null>(null);
  const [prevForceCollapsed, setPrevForceCollapsed] = useState(forceCollapsed);
  const [reviewExpanded, setReviewExpanded] = useState<boolean>(hasBuildProgress);
  const blueprintRef = useRef<HTMLDivElement | null>(null);
  const readOnly = useReadOnly();

  if (forceCollapsed !== prevForceCollapsed) {
    setPrevForceCollapsed(forceCollapsed);
    if (forceCollapsed) setUserOverride(null);
  }

  // forceExpanded is authoritative; forceCollapsed sets the default (user can still override)
  const isExpanded = forceExpanded ? true : (userOverride ?? (forceCollapsed ? false : true));

  const effectiveAIModules = aiAgentsModules ?? new Set(ALL_AI_MODULES);
  const effectiveMedallionLayers = medallionLayers ?? new Set(ALL_MEDALLION_LAYERS);

  const selectedLevelMeta = WORKSHOP_LEVELS[selectedLevel];
  const isGeniePathView = selectedLevel === 'genie-accelerator' && direction !== 'reverse';
  const estimatedMinutes = computeBuildTime({
    level: selectedLevel,
    direction,
    aiModules: effectiveAIModules,
    medallionLayers: effectiveMedallionLayers,
    completedSteps,
    chainContext,
    includeLakehouse,
    includeGenieOntology,
  }).total;

  const openBlueprintReview = () => {
    setReviewExpanded(true);
    window.setTimeout(() => {
      blueprintRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  return (
    <div id="path-architecture-section" className={embedded ? 'rounded-2xl border border-border/80 bg-card studio-sheet overflow-hidden' : 'bg-card rounded-lg border border-border overflow-hidden'}>
      {/* Header */}
      {embedded ? (
        <div className="px-6 sm:px-8 pt-6 sm:pt-7 pb-5 flex flex-wrap items-start justify-between gap-3 border-b border-border/60">
          <div className="space-y-1">
            <h2 className="text-ui-2xl font-semibold tracking-tight text-foreground">
              Workshop track &amp; architecture
            </h2>
            <p className="text-ui-base text-muted-foreground max-w-[62ch] leading-relaxed">
              Choose your path, then review your build blueprint and architecture before starting.
            </p>
          </div>
          <CopyLinkButton sectionId="path-architecture-section" />
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-expanded={isExpanded}
          onClick={() => setUserOverride(!isExpanded)}
          onKeyDown={event => {
            if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
            event.preventDefault();
            setUserOverride(!isExpanded);
          }}
          className="group w-full p-4 flex items-center gap-3 hover:bg-secondary/30 transition-colors cursor-pointer"
        >
          <div className="p-2 rounded-md bg-primary/15">
            <Map className="w-5 h-5 text-primary" />
          </div>
          <div className="flex-1 text-left">
            <h2 className="text-ui-md2 font-semibold text-foreground">
              Workshop Path &amp; Architecture
            </h2>
            <p className="text-muted-foreground text-ui-base">
              Choose your track and preview the services you&apos;ll build
            </p>
          </div>

          {!isExpanded && (
            <PathDurationBar
              level={selectedLevel}
              direction={direction}
              aiModules={effectiveAIModules}
              medallionLayers={effectiveMedallionLayers}
              completedSteps={completedSteps}
              chainContext={chainContext}
              includeLakehouse={includeLakehouse}
              includeGenieOntology={includeGenieOntology}
              variant="compact"
            />
          )}

          <CopyLinkButton sectionId="path-architecture-section" />

          <span className="inline-flex items-center gap-1 text-ui-xs font-medium text-muted-foreground border border-border rounded-full px-2.5 py-1 bg-secondary/40 group-hover:bg-secondary group-hover:text-foreground transition-colors">
            <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
            {isExpanded ? 'Collapse' : 'Expand'}
          </span>
        </div>
      )}

      {/* Collapsible Content */}
      <div className={`transition-all duration-300 ease-in-out ${
        embedded || isExpanded ? 'max-h-[4200px] opacity-100' : 'max-h-0 opacity-0 overflow-hidden'
      }`}>
        <div className={embedded ? 'px-6 sm:px-8 py-6 space-y-6' : 'px-4 pb-4 space-y-4'}>
          {/* Direction Switcher — compact 2-tile Apple selection cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-3xl mx-auto">
            {/* Build Forward */}
            {(() => {
              const isSelected = direction === 'forward';
              const isLockedOut = directionLocked && !isSelected;
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (isLockedOut) return;
                    onDirectionChange?.('forward');
                  }}
                  disabled={isLockedOut}
                  aria-pressed={isSelected}
                  className={`group relative flex items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left transition-all duration-150 ${
                    isLockedOut
                      ? 'border-border/50 bg-secondary/25 opacity-55 cursor-not-allowed'
                      : isSelected
                        ? 'border-foreground bg-secondary/55 ring-1 ring-foreground/15 shadow-xs cursor-pointer'
                        : 'border-border/80 bg-card hover:border-foreground/30 hover:bg-secondary/25 cursor-pointer'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-foreground text-background'
                        : 'bg-secondary text-muted-foreground group-hover:text-foreground'
                    }`}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-ui-md font-semibold tracking-tight text-foreground leading-snug">
                        Build Forward
                      </span>
                    </div>
                    <p className="text-ui-xs text-muted-foreground mt-0.5 line-clamp-1">
                      App + Lakebase → Lakehouse Bronze–Gold → AI, dashboards &amp; agents
                    </p>
                  </div>
                  <span className="flex-shrink-0">
                    {directionLocked && isSelected ? (
                      <Lock className="w-3.5 h-3.5 text-muted-foreground/70 animate-lock-icon-enter" aria-hidden="true" />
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
                </button>
              );
            })()}

            {/* Reverse ETL */}
            {(() => {
              const isSelected = direction === 'reverse';
              const isLockedOut = directionLocked && !isSelected;
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (isLockedOut) return;
                    onDirectionChange?.('reverse');
                  }}
                  disabled={isLockedOut}
                  aria-pressed={isSelected}
                  title={
                    direction === 'forward' && !directionLocked
                      ? 'Try Reverse ETL — flip the flow to start from Lakehouse Gold and sync into a Lakebase-powered analytics app.'
                      : undefined
                  }
                  className={`group relative flex items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left transition-all duration-150 ${
                    isLockedOut
                      ? 'border-border/50 bg-secondary/25 opacity-55 cursor-not-allowed'
                      : isSelected
                        ? 'border-foreground bg-secondary/55 ring-1 ring-foreground/15 shadow-xs cursor-pointer'
                        : 'border-border/80 bg-card hover:border-foreground/30 hover:bg-secondary/25 cursor-pointer'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-foreground text-background'
                        : 'bg-secondary text-muted-foreground group-hover:text-foreground'
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-ui-md font-semibold tracking-tight text-foreground leading-snug">
                        Reverse ETL
                      </span>
                      {!directionLocked && (
                        <NewBadge
                          tone="emerald"
                          animated={direction === 'forward'}
                        />
                      )}
                    </div>
                    <p className="text-ui-xs text-muted-foreground mt-0.5 line-clamp-1">
                      Curated Gold tables → Synced Tables into Lakebase → Analytics app
                    </p>
                  </div>
                  <span className="flex-shrink-0">
                    {directionLocked && isSelected ? (
                      <Lock className="w-3.5 h-3.5 text-muted-foreground/70 animate-lock-icon-enter" aria-hidden="true" />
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
                </button>
              );
            })()}
          </div>

          {/* Beat 1: Track Chooser Grid */}
          <LevelSelectorContent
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
            showBlueprint={!embedded}
          />

          {/* Beat 1 -> Beat 2 Transition Bar (Focus/embedded mode) */}
          {embedded && !reviewExpanded && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border/70">
              {onBack ? (
                <button
                  type="button"
                  onClick={onBack}
                  className="group inline-flex items-center gap-1.5 text-ui-sm font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
                  <span>Back to Assistant</span>
                </button>
              ) : <span />}

              <div className="hidden md:flex items-center gap-2 text-ui-sm text-muted-foreground">
                <span>Selected:</span>
                <strong className="font-semibold text-foreground">{selectedLevelMeta?.label ?? selectedLevel}</strong>
                <span className="text-muted-foreground/50">·</span>
                <span className="tabular-nums">~{formatHM(estimatedMinutes)}</span>
              </div>

              <button
                type="button"
                data-testid="review-build-plan-btn"
                onClick={openBlueprintReview}
                className="group inline-flex items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-ui-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 transition-all cursor-pointer"
              >
                <span>Review Build Plan</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </button>
            </div>
          )}

          {/* Beat 2: Unified Build Blueprint Review Sheet (Focus/embedded mode) */}
          {embedded && reviewExpanded && (
            <div
              ref={blueprintRef}
              id="build-blueprint-review"
              data-testid="build-blueprint-review"
              className="rounded-2xl border border-border/80 bg-secondary/15 p-5 sm:p-6 space-y-6 scroll-mt-6"
            >
              {/* Review Sheet Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-border/70">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                    <Layers className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-ui-lg font-semibold tracking-tight text-foreground">
                      Your Build Blueprint
                    </h3>
                    <p className="text-ui-xs text-muted-foreground mt-0.5">
                      Review the stages and Databricks services for{' '}
                      <strong className="font-medium text-foreground">{selectedLevelMeta?.label ?? selectedLevel}</strong>
                      {' '}({formatHM(estimatedMinutes)} est.) before starting.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewExpanded(false)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card hover:bg-secondary px-3 py-1.5 text-ui-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Hide blueprint</span>
                </button>
              </div>

              {/* Selected Track Stage Pipeline (Genie) or Concise Track Summary */}
              {isGeniePathView ? (
                <GeniePathBlueprint
                  embedded
                  includeLakehouse={includeLakehouse}
                  onIncludeLakehouseChange={onIncludeLakehouseChange}
                  includeGenieOntology={includeGenieOntology}
                  onIncludeGenieOntologyChange={onIncludeGenieOntologyChange}
                  readOnly={readOnly}
                />
              ) : (
                <div className="rounded-xl border border-border/70 bg-card px-4 py-3.5">
                  <div className="text-ui-md font-semibold text-foreground">
                    {selectedLevelMeta?.label ?? selectedLevel}
                  </div>
                  {selectedLevelMeta?.description && (
                    <p className="text-ui-xs text-muted-foreground mt-1 leading-relaxed">
                      {selectedLevelMeta.description}
                    </p>
                  )}
                </div>
              )}

              {/* Interactive Architecture Diagram */}
              <div id="interactive-architecture-diagram">
                <ArchitectureDiagramContent
                  workshopLevel={selectedLevel}
                  chainContext={chainContext}
                  completedSteps={completedSteps}
                  direction={direction}
                  aiAgentsModules={aiAgentsModules}
                  medallionLayers={medallionLayers}
                  includeLakehouse={includeLakehouse}
                  includeGenieOntology={includeGenieOntology}
                />
              </div>

              {/* Embedded Commit Footer inside the Blueprint Sheet */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border/70">
                <div className="flex items-center gap-4">
                  {onBack && (
                    <button
                      type="button"
                      onClick={onBack}
                      className="group inline-flex items-center gap-1.5 text-ui-sm font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
                      <span>Back to Assistant</span>
                    </button>
                  )}
                </div>

                <span className="hidden md:inline text-ui-sm text-muted-foreground">
                  Ready to build <strong className="font-medium text-foreground">{selectedLevelMeta?.label ?? selectedLevel}</strong>
                  {activeAssistantLabel ? <> with <strong className="font-medium text-foreground">{activeAssistantLabel}</strong></> : null}
                </span>

                {onContinue && (
                  <button
                    type="button"
                    data-testid="start-building-btn"
                    onClick={() => {
                      setUserOverride(null);
                      onContinue();
                    }}
                    className="group inline-flex items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-ui-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 transition-all cursor-pointer"
                  >
                    <span>{hasBuildProgress ? 'Resume Building' : 'Start Building'}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Classic (non-embedded) Mode: Interactive Architecture & Continue CTA */}
          {!embedded && (
            <>
              <div id="interactive-architecture-diagram" className="pt-1">
                <ArchitectureDiagramContent
                  workshopLevel={selectedLevel}
                  chainContext={chainContext}
                  completedSteps={completedSteps}
                  direction={direction}
                  aiAgentsModules={aiAgentsModules}
                  medallionLayers={medallionLayers}
                  includeLakehouse={includeLakehouse}
                  includeGenieOntology={includeGenieOntology}
                />
              </div>

              {onContinue && (
                <div className="flex justify-end pt-2">
                  <BorderBeamButton
                    active
                    onClick={() => {
                      setUserOverride(null);
                      onContinue();
                    }}
                    className="flex items-center gap-2 px-5 py-2.5 text-ui-base font-medium"
                  >
                    <span>Start Building</span>
                    <ArrowRight className="w-4 h-4" />
                  </BorderBeamButton>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
