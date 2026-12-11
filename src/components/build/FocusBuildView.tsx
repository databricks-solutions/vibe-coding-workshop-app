import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  List,
  Lock,
  X,
} from 'lucide-react';
import {
  isStepRequired,
  WORKSHOP_LEVELS,
  type WorkflowSection,
  type WorkflowStep,
  type WorkshopLevel,
} from '../../constants/workflowSections';
import { computeProgress } from '../../constants/progress';
import {
  mcpUrlFromOrigin,
  startLineForSession,
  useGenieCodeMode,
} from '../../constants/genieCodeMcpConnection';
import { SessionParametersPopover } from '../session';
import { Prerequisites } from '../Prerequisites';
import { SetUpProjectStep } from '../SetUpProjectStep';
import {
  PIECE_LABEL,
  PIECE_ORDER,
  assistantDisplayName,
  isLaptopAssistant,
  pieceForTag,
  scrollWorkspaceToTop,
  sectionsForBuildStage,
  stepModesFor,
  videoForStep,
  type ArchitecturePiece,
} from './focusBridge';
import { FocusStepCard, type PromptingMode } from './FocusStepCard';
import { StepVideoCard } from './StepVideoCard';

const PREREQ_STEP = -1;
const SETUP_STEP = 2;
const PROMPT_MODE_STORAGE_KEY = 'v2v.buildMode';

interface FocusItem {
  n: number;
  title: string;
  section: WorkflowSection | null;
  step?: WorkflowStep;
}

interface FocusBuildViewProps {
  stage: 'build' | 'iterate';
  allVisibleSections: WorkflowSection[];
  level: WorkshopLevel;
  disabledTags: Set<string>;
  assistant: string | null;
  sessionId: string | null;
  industry: string;
  useCase: string;
  useCaseLabel?: string;
  currentUser?: string;
  defaultCatalog?: string;
  stepPrompts: Record<number, string>;
  step20Truncated?: boolean;
  onStepPromptGenerated: (stepNumber: number, promptText: string, truncated?: boolean) => void;
  completedSteps: Set<number>;
  skippedSteps: Set<number>;
  onMarkStepDone: (stepNumber: number) => void;
  onReopenStep: (stepNumber: number) => void;
  onSkipStep: (stepNumber: number) => void;
  prerequisitesVisible?: boolean;
  prerequisitesCompleted?: boolean;
  onPrerequisitesComplete?: () => void;
  onParametersChanged?: () => void;
  onProgressChange?: (counts: { completed: number; total: number }) => void;
  onJumpToPlan: () => void;
  onAdvanceStage: () => void;
  onPreviousStage: () => void;
  hasNextStage: boolean;
  nextStageLabel: string;
  readOnly?: boolean;
}

function realEmail(user?: string): string | undefined {
  return user && user.includes('@') && user !== 'user@databricks.com' ? user : undefined;
}

function scopedStepKey(sessionId: string | null, stage: string): string {
  return `${sessionId || 'local'}:v2v.focus.step.${stage}`;
}

export function FocusBuildView({
  stage,
  allVisibleSections,
  level,
  disabledTags,
  assistant,
  sessionId,
  industry,
  useCase,
  useCaseLabel,
  currentUser,
  defaultCatalog,
  stepPrompts,
  step20Truncated,
  onStepPromptGenerated,
  completedSteps,
  skippedSteps,
  onMarkStepDone,
  onReopenStep,
  onSkipStep,
  prerequisitesVisible = true,
  prerequisitesCompleted = false,
  onPrerequisitesComplete,
  onParametersChanged,
  onProgressChange,
  onJumpToPlan,
  onAdvanceStage,
  onPreviousStage,
  hasNextStage,
  nextStageLabel,
  readOnly = false,
}: FocusBuildViewProps) {
  const chapters = useMemo(
    () => sectionsForBuildStage(allVisibleSections, stage),
    [allVisibleSections, stage],
  );

  const showLaptopPrereq =
    stage === 'build' && prerequisitesVisible && isLaptopAssistant(assistant);

  const items: FocusItem[] = useMemo(
    () => [
      ...(showLaptopPrereq
        ? [{ n: PREREQ_STEP, title: 'Install workshop tools', section: null }]
        : []),
      ...chapters.flatMap(section =>
        section.steps.map(step => ({
          n: step.number,
          title: step.number === SETUP_STEP ? 'Set up your project' : step.title,
          section,
          step,
        })),
      ),
    ],
    [chapters, showLaptopPrereq],
  );

  const order = useMemo(() => items.map(i => i.n), [items]);
  const realStepNumbers = useMemo(() => order.filter(n => n !== PREREQ_STEP), [order]);

  const isDone = (n: number) => (n === PREREQ_STEP ? prerequisitesCompleted : completedSteps.has(n));
  const isSkipped = (n: number) => n !== PREREQ_STEP && skippedSteps.has(n);

  // Report overall visible-section progress to HeaderSessionMenu so counts always match Classic
  const overallProgress = useMemo(
    () => computeProgress(allVisibleSections, n => completedSteps.has(n) || skippedSteps.has(n)),
    [allVisibleSections, completedSteps, skippedSteps],
  );

  useEffect(() => {
    onProgressChange?.({ completed: overallProgress.completed, total: overallProgress.total });
  }, [onProgressChange, overallProgress.completed, overallProgress.total]);

  const [activeStep, setActiveStepState] = useState<number>(() => {
    try {
      const saved = Number(window.sessionStorage.getItem(scopedStepKey(sessionId, stage)));
      if (order.includes(saved)) return saved;
    } catch {
      /* ignore */
    }
    return order.find(n => !isDone(n) && !isSkipped(n)) ?? order[0] ?? SETUP_STEP;
  });

  const setActiveStep = (n: number) => {
    setActiveStepState(n);
    try {
      window.sessionStorage.setItem(scopedStepKey(sessionId, stage), String(n));
    } catch {
      /* ignore */
    }
  };

  // Re-anchor when switching stages, sessions, or when outline resolves
  const orderKey = order.join(',');
  const [trackedScope, setTrackedScope] = useState(`${sessionId || 'anon'}::${stage}::${orderKey}`);
  const currentScope = `${sessionId || 'anon'}::${stage}::${orderKey}`;
  if (trackedScope !== currentScope) {
    setTrackedScope(currentScope);
    if (order.length && !order.includes(activeStep)) {
      let restored: number | null = null;
      try {
        const saved = Number(window.sessionStorage.getItem(scopedStepKey(sessionId, stage)));
        if (order.includes(saved)) restored = saved;
      } catch {
        /* ignore */
      }
      setActiveStepState(
        restored ?? order.find(n => !isDone(n) && !isSkipped(n)) ?? order[0],
      );
    }
  }

  const [promptingMode, setPromptingModeState] = useState<PromptingMode>(() => {
    try {
      const saved = window.localStorage.getItem(PROMPT_MODE_STORAGE_KEY);
      return saved === 'self' ? 'self' : 'help';
    } catch {
      return 'help';
    }
  });
  const setPromptingMode = (m: PromptingMode) => {
    setPromptingModeState(m);
    try {
      window.localStorage.setItem(PROMPT_MODE_STORAGE_KEY, m);
    } catch {
      /* ignore */
    }
  };

  const [gcMode, setGcMode] = useGenieCodeMode();
  const viaMcp = assistant === 'genie-code' && gcMode === 'mcp';
  const [setupByHand, setSetupByHand] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);

  useEffect(() => {
    if (!howOpen && !drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHowOpen(false);
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [howOpen, drawerOpen]);

  // Auto-advance when MCP / another tab completes the currently viewed step
  const selfTriggeredRef = useRef(false);
  useEffect(() => {
    if (selfTriggeredRef.current) {
      selfTriggeredRef.current = false;
      return;
    }
    if (activeStep !== PREREQ_STEP && completedSteps.has(activeStep)) {
      const nextOpen = order.find(n => !isDone(n) && !isSkipped(n));
      if (nextOpen !== undefined && nextOpen !== activeStep) {
        const timer = window.setTimeout(() => {
          setActiveStep(nextOpen);
          scrollWorkspaceToTop('smooth');
        }, 0);
        return () => window.clearTimeout(timer);
      }
    }
    return undefined;
  }, [completedSteps]); // eslint-disable-line react-hooks/exhaustive-deps

  // Strict step order within the stage (Prerequisites is advisory, never blocks)
  const blockerOf = (n: number): FocusItem | undefined => {
    const idx = order.indexOf(n);
    if (idx <= 0) return undefined;
    return items
      .slice(0, idx)
      .find(i => i.n !== PREREQ_STEP && !isDone(i.n) && !isSkipped(i.n));
  };

  const activeIdx = order.indexOf(activeStep);
  const activeItem = activeIdx >= 0 ? items[activeIdx] : items[0];
  const nextItem = activeIdx >= 0 ? items[activeIdx + 1] : undefined;
  const stepNo = realStepNumbers.indexOf(activeItem?.n ?? -99) + 1;
  const stageDoneCount = realStepNumbers.filter(n => isDone(n) || isSkipped(n)).length;

  const goToStep = (n: number) => {
    setActiveStep(n);
    setDrawerOpen(false);
    window.requestAnimationFrame(() => scrollWorkspaceToTop('smooth'));
  };

  const goNext = () => {
    if (nextItem) {
      goToStep(nextItem.n);
    } else if (hasNextStage) {
      onAdvanceStage();
    }
  };

  const handleMarkWorked = () => {
    if (!activeItem) return;
    if (activeItem.n === PREREQ_STEP) {
      onPrerequisitesComplete?.();
      goNext();
      return;
    }
    selfTriggeredRef.current = true;
    onMarkStepDone(activeItem.n);
    goNext();
  };

  const handleSkipCurrent = () => {
    if (!activeItem || activeItem.n === PREREQ_STEP) return;
    selfTriggeredRef.current = true;
    onSkipStep(activeItem.n);
    goNext();
  };

  const handleReopenCurrent = () => {
    if (!activeItem || activeItem.n === PREREQ_STEP) return;
    selfTriggeredRef.current = true;
    onReopenStep(activeItem.n);
  };

  // Architecture breadcrumb pieces present in this track
  const activePiece = activeItem?.step ? pieceForTag(activeItem.step.sectionTag) : null;
  const activeVideo = activeItem?.step ? videoForStep(activeItem.step.sectionTag) : null;
  const piecesInBuild: ArchitecturePiece[] = useMemo(() => {
    const present = new Set(
      chapters
        .flatMap(c => c.steps.map(s => pieceForTag(s.sectionTag)))
        .filter((k): k is ArchitecturePiece => k !== null),
    );
    return PIECE_ORDER.filter(k => present.has(k));
  }, [chapters]);

  const isPieceDone = (piece: ArchitecturePiece) => {
    const nums = chapters
      .flatMap(c => c.steps)
      .filter(s => pieceForTag(s.sectionTag) === piece)
      .map(s => s.number);
    return nums.length > 0 && nums.every(n => isDone(n) || isSkipped(n));
  };

  const allTrackTags = useMemo(
    () =>
      new Set(
        allVisibleSections.flatMap(s => s.steps.map(st => st.sectionTag || '')).filter(Boolean),
      ),
    [allVisibleSections],
  );
  const allTrackStepNumbers = useMemo(
    () => new Set(allVisibleSections.flatMap(s => s.steps.map(st => st.number))),
    [allVisibleSections],
  );

  const levelLabel = WORKSHOP_LEVELS[level]?.label ?? level;
  const who = assistantDisplayName(assistant) || 'your coding assistant';

  if (!chapters.length) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center space-y-2">
        <p className="text-ui-md font-semibold text-foreground">
          No steps in {stage === 'iterate' ? 'Iterate' : 'Build'} for {levelLabel}
        </p>
        <p className="text-ui-sm text-muted-foreground">
          Adjust your track in Plan or switch chapters above.
        </p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-5">
      {/* Full-Width Top Segmented Chapter Progress Strip */}
      <div className="rounded-2xl border border-border/80 bg-card studio-sheet px-5 py-4 space-y-3.5">
        <div className="flex items-start gap-4">
          <div
            className="flex-1 flex flex-wrap items-end gap-x-5 gap-y-3 min-w-0"
            aria-label={`${stageDoneCount} of ${realStepNumbers.length} steps done`}
          >
            {showLaptopPrereq && (
              <div className="flex flex-col gap-2 min-w-[56px]">
                <div className="flex items-center gap-1.5 py-0.5">
                  <button
                    type="button"
                    title="Install workshop tools"
                    onClick={() => goToStep(PREREQ_STEP)}
                    className={`h-2 flex-1 min-w-[24px] rounded-full transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 ${
                      isDone(PREREQ_STEP)
                        ? activeItem?.n === PREREQ_STEP
                          ? 'bg-emerald-500 studio-glow-done'
                          : 'bg-emerald-500/90 hover:bg-emerald-600'
                        : activeItem?.n === PREREQ_STEP
                          ? 'studio-glow-active'
                          : 'bg-muted-foreground/18 hover:bg-muted-foreground/30'
                    }`}
                    style={
                      activeItem?.n === PREREQ_STEP && !isDone(PREREQ_STEP)
                        ? { backgroundColor: 'var(--brand-spark)' }
                        : undefined
                    }
                  />
                </div>
                <span
                  className={`text-ui-xs leading-none truncate ${
                    activeItem?.n === PREREQ_STEP
                      ? 'text-foreground font-semibold'
                      : isDone(PREREQ_STEP)
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : 'text-muted-foreground font-medium'
                  }`}
                >
                  Tools
                </span>
              </div>
            )}

            {chapters.map(chapter => {
              const isChapterActive = activeItem?.section?.id === chapter.id;
              const chapterDoneCount = chapter.steps.filter(s => isDone(s.number)).length;
              const chapterComplete = chapter.steps.length > 0 && chapterDoneCount === chapter.steps.length;

              return (
                <div key={chapter.id} className="flex-1 min-w-[116px] flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 py-0.5">
                    {chapter.steps.map(step => {
                      const stepDone = isDone(step.number);
                      const stepSkipped = isSkipped(step.number);
                      const isCurrent = activeItem?.n === step.number;
                      return (
                        <button
                          key={step.number}
                          type="button"
                          title={`Step ${step.number}: ${step.title}${
                            stepDone ? ' (Done)' : isCurrent ? ' (Active)' : stepSkipped ? ' (Skipped)' : ''
                          }`}
                          onClick={() => goToStep(step.number)}
                          className={`h-2 flex-1 min-w-[12px] rounded-full transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/30 ${
                            stepDone
                              ? isCurrent
                                ? 'bg-emerald-500 studio-glow-done'
                                : 'bg-emerald-500/90 hover:bg-emerald-600'
                              : isCurrent
                                ? 'studio-glow-active'
                                : stepSkipped
                                  ? 'bg-amber-400/75 hover:bg-amber-400'
                                  : 'bg-muted-foreground/18 hover:bg-muted-foreground/30'
                          }`}
                          style={
                            isCurrent && !stepDone
                              ? { backgroundColor: 'var(--brand-spark)' }
                              : undefined
                          }
                        />
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1.5 text-ui-xs leading-none truncate ${
                        isChapterActive
                          ? 'text-foreground font-semibold'
                          : chapterComplete
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-muted-foreground font-medium'
                      }`}
                    >
                      {isChapterActive && (
                        <span
                          className="h-1.5 w-1.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: 'var(--brand-spark)' }}
                          aria-hidden="true"
                        />
                      )}
                      {chapterComplete && !isChapterActive && (
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                      )}
                      <span className="truncate">{chapter.title}</span>
                    </span>
                    <span
                      className={`text-ui-xs leading-none font-medium tabular-nums flex-shrink-0 ${
                        isChapterActive
                          ? 'text-foreground/80'
                          : chapterComplete
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-muted-foreground/75'
                      }`}
                    >
                      {chapterDoneCount}/{chapter.steps.length}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="lg:hidden inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-ui-xs font-medium text-foreground hover:bg-secondary/70 flex-shrink-0 transition-colors"
          >
            <List className="w-3.5 h-3.5" />
            All steps
          </button>
        </div>

        {/* Quiet Sub-bar: completion ratio, color legend, session params, and "How you're working" popover */}
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 pt-3 border-t border-border/60 text-ui-xs">
          <span className="font-medium text-muted-foreground tabular-nums">
            <strong className="font-semibold text-foreground">{stageDoneCount}</strong> of {realStepNumbers.length} steps completed
          </span>

          <span className="hidden sm:inline-block h-3.5 w-px bg-border/80" aria-hidden="true" />

          <div className="hidden sm:inline-flex items-center gap-3.5 font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500/90" aria-hidden="true" />
              Done
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: 'var(--brand-spark)' }}
                aria-hidden="true"
              />
              Active
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-muted-foreground/25" aria-hidden="true" />
              Up next
            </span>
          </div>

          <span className="hidden sm:inline-block h-3.5 w-px bg-border/80" aria-hidden="true" />

          <SessionParametersPopover
            sessionId={sessionId}
            onParametersChanged={onParametersChanged}
          />
          <span className="flex-1" />

          <div className="relative">
            <button
              type="button"
              onClick={() => setHowOpen(v => !v)}
              aria-expanded={howOpen}
              className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-secondary/50 px-3.5 py-1 text-ui-xs font-medium text-foreground hover:bg-secondary transition-colors"
            >
              <span>
                {viaMcp
                  ? 'Genie Code runs the steps'
                  : `${assistantDisplayName(assistant) || 'Pick assistant'} · ${
                      promptingMode === 'self' ? 'Self-guided' : 'Help me prompt'
                    }`}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
            </button>

            {howOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setHowOpen(false)} />
                <div
                  role="dialog"
                  aria-label="How you're working"
                  className="absolute right-0 top-9 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-popover p-4 shadow-xl space-y-3.5"
                >
                  {assistant === 'genie-code' && (
                    <div className="space-y-1.5">
                      <p className="text-ui-xs font-semibold text-foreground">Who runs the steps</p>
                      <div className="inline-flex rounded-full border border-border bg-background p-0.5">
                        <button
                          type="button"
                          onClick={() => setGcMode('copy-paste')}
                          className={`rounded-full px-3 py-1 text-ui-xs font-medium transition-colors ${
                            !viaMcp
                              ? 'bg-foreground text-background'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          I paste prompts
                        </button>
                        <button
                          type="button"
                          onClick={() => setGcMode('mcp')}
                          className={`rounded-full px-3 py-1 text-ui-xs font-medium transition-colors ${
                            viaMcp
                              ? 'bg-foreground text-background'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Genie Code MCP <span className="ml-1 text-amber-500 font-bold">Beta</span>
                        </button>
                      </div>
                      <p className="text-ui-xs text-muted-foreground">
                        {viaMcp
                          ? 'Connect once, then say "next step" in Genie Code. This page follows along.'
                          : 'Copy each prompt, paste into Genie Code, and tick the checks.'}
                      </p>
                    </div>
                  )}

                  {!viaMcp && (
                    <div className="space-y-1.5">
                      <p className="text-ui-xs font-semibold text-foreground">How you prompt</p>
                      <div className="inline-flex rounded-full border border-border bg-background p-0.5">
                        <button
                          type="button"
                          onClick={() => setPromptingMode('help')}
                          className={`rounded-full px-3 py-1 text-ui-xs font-medium transition-colors ${
                            promptingMode === 'help'
                              ? 'bg-foreground text-background'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Help me prompt
                        </button>
                        <button
                          type="button"
                          onClick={() => setPromptingMode('self')}
                          className={`rounded-full px-3 py-1 text-ui-xs font-medium transition-colors ${
                            promptingMode === 'self'
                              ? 'bg-foreground text-background'
                              : 'text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          Self-guided
                        </button>
                      </div>
                      <p className="text-ui-xs text-muted-foreground">
                        {promptingMode === 'self'
                          ? 'Write prompts in your own words from plain-English guidance. Our prompt stays behind "Stuck?".'
                          : 'Each step gives you a certified prompt tailored to your build.'}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2.5 border-t border-border text-ui-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setHowOpen(false);
                        onJumpToPlan();
                      }}
                      className="font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
                    >
                      Change assistant
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHowOpen(false);
                        onJumpToPlan();
                      }}
                      className="font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
                    >
                      Track: {levelLabel}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Genie Code MCP quick connector */}
      {viaMcp && (
        <ConnectGenieCodeBanner
          level={level}
          sessionId={sessionId}
          started={stageDoneCount > 0}
        />
      )}

      {/* Mobile architecture breadcrumb (desktop shows vertical stack in right rail) */}
      {piecesInBuild.length > 1 && activePiece && (
        <div className="lg:hidden flex flex-wrap items-center gap-1.5 text-ui-xs text-muted-foreground px-1">
          <span className="font-medium">You&apos;re building:</span>
          {piecesInBuild.map((piece, idx) => {
            const isCurrent = piece === activePiece;
            const pieceComplete = isPieceDone(piece);
            return (
              <span key={piece} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span className="opacity-50">›</span>}
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 transition-colors ${
                    isCurrent
                      ? 'border-primary bg-primary/10 text-primary font-semibold'
                      : pieceComplete
                        ? 'border-border bg-card text-foreground'
                        : 'border-border bg-card/60 text-muted-foreground'
                  }`}
                >
                  {pieceComplete && !isCurrent && <Check className="w-3 h-3 text-primary" />}
                  {PIECE_LABEL[piece]}
                </span>
              </span>
            );
          })}
        </div>
      )}

      {/* Full-Width 2-Column Studio Grid: Left Sticky Roadmap Rail | Right Active Step Sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-[308px_minmax(0,1fr)] xl:grid-cols-[332px_minmax(0,1fr)] gap-6 items-start">
        {/* Main Column (Right on Desktop): Active Step Sheet + Step Footer */}
        <div className="min-w-0 space-y-4 lg:order-2">
          {activeItem && (
            activeItem.n === PREREQ_STEP ? (
              <div className="rounded-2xl border border-border/80 bg-card studio-sheet p-6 sm:p-8 space-y-5">
                <header className="space-y-2">
                  <span className="text-ui-xs font-medium text-muted-foreground">
                    Before you start
                  </span>
                  <h1 className="text-ui-2xl font-semibold tracking-tight text-foreground">
                    Install workshop tools
                  </h1>
                  <p className="text-ui-base text-muted-foreground max-w-[64ch] leading-relaxed">
                    {who} runs on your laptop, so make sure these local prerequisites are ready before Step 2.
                  </p>
                </header>
                <Prerequisites
                  isComplete={prerequisitesCompleted}
                  onMarkComplete={handleMarkWorked}
                  highlightMarkDone={!prerequisitesCompleted && !readOnly}
                  forceExpanded
                  hideMarkDone={readOnly}
                />
              </div>
            ) : activeItem.n === SETUP_STEP ? (
              <article className="rounded-2xl border border-border/80 bg-card studio-sheet p-6 sm:p-8 space-y-5">
                <header className="space-y-2">
                  <span className="text-ui-xs font-medium text-muted-foreground">
                    {activeItem.section?.title} · Step {stepNo} of {realStepNumbers.length}
                  </span>
                  <h1 className="text-ui-2xl font-semibold tracking-tight text-foreground">
                    Set up your project
                  </h1>
                  <p className="text-ui-base text-muted-foreground max-w-[64ch] leading-relaxed">
                    Get the workshop project ready in {who}. Every later step runs inside it.
                  </p>
                </header>

                {viaMcp && !setupByHand ? (
                  <section className="border-t border-border/60 pt-5 space-y-4">
                    <p className="text-ui-base text-muted-foreground max-w-[64ch] leading-relaxed">
                      Genie Code runs project setup for you as its first MCP step. After sending the start line above, click <strong className="font-medium text-foreground">Allow</strong> when it copies the workshop guides, then continue here once setup finishes.
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      {isDone(SETUP_STEP) ? (
                        <button
                          type="button"
                          onClick={goNext}
                          className="group inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-ui-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 transition-all"
                        >
                          <span>Next step</span>
                          <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={handleMarkWorked}
                          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-ui-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-40 transition-all"
                        >
                          Genie Code finished it
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSetupByHand(true)}
                        className="text-ui-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                      >
                        Do it by hand instead
                      </button>
                    </div>
                  </section>
                ) : (
                  <section className="border-t border-border/60 pt-4">
                    <SetUpProjectStep
                      isComplete={isDone(SETUP_STEP)}
                      onMarkComplete={handleMarkWorked}
                      isExpanded
                      onToggleExpand={() => {}}
                      isPreviousStepComplete
                      sessionId={sessionId}
                      useCaseLabel={useCaseLabel || undefined}
                      codingAssistant={assistant}
                      currentUserEmail={realEmail(currentUser)}
                      workshopLevel={level}
                      onStepReset={handleReopenCurrent}
                    />
                  </section>
                )}
              </article>
            ) : activeItem.step && blockerOf(activeItem.n) && !isDone(activeItem.n) ? (
              <article className="rounded-2xl border border-border/80 bg-card studio-sheet p-6 sm:p-8 space-y-5">
                <header className="space-y-1.5">
                  <span className="text-ui-xs font-medium text-muted-foreground">
                    {activeItem.section?.title} · Step {stepNo} of {realStepNumbers.length}
                  </span>
                  <h1 className="text-ui-2xl font-semibold tracking-tight text-foreground">
                    {activeItem.title}
                  </h1>
                </header>
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 pt-5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                      <Lock className="w-4 h-4" />
                    </span>
                    <p className="text-ui-base text-muted-foreground">
                      Steps run in order — finish or skip{' '}
                      <strong className="font-medium text-foreground">{blockerOf(activeItem.n)!.title}</strong> first.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goToStep(blockerOf(activeItem.n)!.n)}
                    className="group inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-ui-sm font-medium text-primary-foreground shadow-sm hover:opacity-90 transition-all"
                  >
                    <span>Go to {blockerOf(activeItem.n)!.title}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </div>
              </article>
            ) : activeItem.step && activeItem.section ? (
              <FocusStepCard
                key={`${sessionId || 'local'}-${activeItem.n}`}
                step={activeItem.step}
                chapter={activeItem.section}
                positionLabel={`${activeItem.section.title} · Step ${stepNo} of ${realStepNumbers.length}`}
                modes={stepModesFor(activeItem.n, {
                  hasLakebaseUc: allTrackStepNumbers.has(9),
                  lakehouseBuilt: allTrackTags.has('gold_layer_pipeline'),
                  disabledTags,
                })}
                promptingMode={promptingMode}
                viaMcp={viaMcp}
                level={level}
                assistant={assistant}
                sessionId={sessionId}
                industry={industry}
                useCase={useCase}
                useCaseLabel={useCaseLabel}
                currentUser={currentUser}
                defaultCatalog={defaultCatalog}
                stepPrompts={stepPrompts}
                step20Truncated={step20Truncated}
                onStepPromptGenerated={onStepPromptGenerated}
                done={isDone(activeItem.n)}
                readOnly={readOnly}
                onWorked={handleMarkWorked}
                onReopen={handleReopenCurrent}
              />
            ) : null
          )}

          {/* Quiet Step Navigation Footer */}
          <footer className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-card/80 px-5 py-3.5 text-ui-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => (activeIdx > 0 ? goToStep(order[activeIdx - 1]) : onPreviousStage())}
              className="group inline-flex items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span>{activeIdx > 0 ? 'Previous step' : stage === 'iterate' ? 'Back to Build' : 'Back to Plan'}</span>
            </button>

            <span className="flex-1" />

            {nextItem ? (
              <span className="truncate">
                Up next: <strong className="font-medium text-foreground">{nextItem.title}</strong>
              </span>
            ) : hasNextStage ? (
              <button
                type="button"
                onClick={onAdvanceStage}
                className="group inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-ui-xs font-medium text-primary-foreground shadow-xs hover:opacity-90 transition-all"
              >
                <span>Continue to {nextStageLabel}</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </button>
            ) : (
              <span className="font-medium text-foreground">Final step of the workshop</span>
            )}

            {activeItem && activeItem.n !== PREREQ_STEP && !isDone(activeItem.n) && !readOnly && (
              <button
                type="button"
                onClick={handleSkipCurrent}
                className="font-medium text-muted-foreground/80 hover:text-foreground transition-colors"
              >
                Skip step
              </button>
            )}
          </footer>
        </div>

        {/* Left Column (Desktop lg+): Quiet Sticky Roadmap & Architecture Rail */}
        <aside aria-label="Stage roadmap" className="hidden lg:flex lg:order-1 flex-col gap-4 sticky top-4">
          {/* Step Roadmap Sheet */}
          <div className="rounded-2xl border border-border/80 bg-card studio-sheet overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-border/60">
              <span className="text-ui-sm font-semibold text-foreground">
                {stage === 'iterate' ? 'Iterate steps' : 'Build roadmap'}
              </span>
              <span className="text-ui-xs font-medium text-muted-foreground tabular-nums">
                {stageDoneCount}/{realStepNumbers.length}
              </span>
            </div>

            <div className="max-h-[54vh] overflow-y-auto px-3 py-3 space-y-4">
              {showLaptopPrereq && (
                <div className="space-y-1">
                  <div className="px-2 text-ui-2xs font-medium text-muted-foreground">
                    Before you start
                  </div>
                  <button
                    type="button"
                    onClick={() => goToStep(PREREQ_STEP)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-ui-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20 ${
                      activeItem?.n === PREREQ_STEP
                        ? 'bg-secondary text-foreground font-semibold'
                        : 'text-foreground/80 hover:bg-secondary/60 hover:text-foreground'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full ${
                        isDone(PREREQ_STEP)
                          ? 'bg-emerald-600 text-white'
                          : 'border border-border text-muted-foreground'
                      }`}
                    >
                      {isDone(PREREQ_STEP) && <Check className="w-3 h-3 stroke-[2.5]" />}
                    </span>
                    <span className="flex-1 truncate">Install workshop tools</span>
                  </button>
                </div>
              )}

              {chapters.map(chapter => {
                const chapterRequired = chapter.steps.some(st => isStepRequired(st.number));
                return (
                  <div key={chapter.id} className="space-y-1">
                    <div className="flex items-center justify-between px-2">
                      <span className="text-ui-2xs font-semibold text-muted-foreground">
                        {chapter.title}
                      </span>
                      {!chapterRequired && (
                        <span className="text-ui-3xs text-muted-foreground/75">Optional</span>
                      )}
                    </div>
                    {chapter.steps.map(step => {
                      const done = isDone(step.number);
                      const skipped = isSkipped(step.number);
                      const locked = !done && !!blockerOf(step.number);
                      const current = activeItem?.n === step.number;
                      return (
                        <button
                          key={step.number}
                          type="button"
                          onClick={() => goToStep(step.number)}
                          style={current ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
                          className={`relative flex w-full items-center gap-2.5 rounded-xl pl-3.5 pr-2.5 py-2 text-left text-ui-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20 ${
                            current
                              ? 'text-foreground font-semibold'
                              : locked
                                ? 'text-muted-foreground hover:bg-secondary/45'
                                : 'text-foreground/85 hover:bg-secondary/60 hover:text-foreground'
                          }`}
                        >
                          {current && (
                            <span
                              className="absolute left-1 top-2 bottom-2 w-[3px] rounded-full"
                              style={{ backgroundColor: 'var(--brand-spark)' }}
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-ui-3xs ${
                              done
                                ? 'bg-emerald-600 text-white'
                                : current
                                  ? 'text-white'
                                  : locked
                                    ? 'border border-dashed border-border text-muted-foreground'
                                    : 'border border-border text-muted-foreground'
                            }`}
                            style={
                              current && !done
                                ? { backgroundColor: 'var(--brand-spark)' }
                                : undefined
                            }
                          >
                            {done ? (
                              <Check className="w-3 h-3 stroke-[2.5]" />
                            ) : locked ? (
                              <Lock className="w-2.5 h-2.5" />
                            ) : null}
                          </span>
                          <span className="flex-1 truncate leading-snug">
                            {step.number === SETUP_STEP ? 'Set up your project' : step.title}
                          </span>
                          {skipped && (
                            <span className="text-ui-3xs font-medium text-amber-600 dark:text-amber-400">
                              skipped
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Architecture Layer Stack Sheet */}
          {piecesInBuild.length > 1 && (
            <div className="rounded-2xl border border-border/80 bg-card studio-sheet p-4 space-y-3">
              <span className="text-ui-sm font-semibold text-foreground">
                What you&apos;re building
              </span>
              <ol className="space-y-1.5">
                {piecesInBuild.map((piece, idx) => {
                  const isCurrent = piece === activePiece;
                  const pieceComplete = isPieceDone(piece);
                  return (
                    <li
                      key={piece}
                      style={isCurrent ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
                      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-ui-xs transition-colors ${
                        isCurrent
                          ? 'font-semibold text-foreground'
                          : pieceComplete
                            ? 'text-foreground/85'
                            : 'text-muted-foreground'
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full text-ui-3xs font-semibold tabular-nums ${
                          pieceComplete
                            ? 'bg-emerald-600 text-white'
                            : isCurrent
                              ? 'text-white'
                              : 'bg-muted text-muted-foreground'
                        }`}
                        style={
                          isCurrent && !pieceComplete
                            ? { backgroundColor: 'var(--brand-spark)' }
                            : undefined
                        }
                      >
                        {pieceComplete ? <Check className="w-2.5 h-2.5 stroke-[2.5]" /> : idx + 1}
                      </span>
                      <span className="flex-1 truncate">{PIECE_LABEL[piece]}</span>
                      {isCurrent && (
                        <span
                          className="h-1.5 w-1.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: 'var(--brand-spark)' }}
                          aria-hidden="true"
                        />
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {/* Contextual Databricks Topic Walkthrough Video */}
          {activeVideo && <StepVideoCard video={activeVideo} variant="rail" />}
        </aside>
      </div>

      {/* Right Slide-Over: All Steps Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px]"
          onClick={() => setDrawerOpen(false)}
        />
      )}
      <aside
        aria-label="All steps"
        aria-hidden={!drawerOpen}
        className={`fixed top-0 right-0 bottom-0 z-50 w-96 max-w-[92vw] border-l border-border bg-card shadow-2xl transition-transform duration-200 flex flex-col ${
          drawerOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-ui-md font-semibold text-foreground">All steps</h2>
            <p className="text-ui-xs text-muted-foreground tabular-nums">
              {stageDoneCount} of {realStepNumbers.length} done in {stage === 'iterate' ? 'Iterate' : 'Build'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {showLaptopPrereq && (
            <div className="space-y-1">
              <div className="px-2 text-ui-xs font-semibold text-muted-foreground">
                Before you start
              </div>
              <button
                type="button"
                onClick={() => goToStep(PREREQ_STEP)}
                style={activeItem?.n === PREREQ_STEP ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
                className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-ui-sm transition-colors ${
                  activeItem?.n === PREREQ_STEP
                    ? 'text-foreground font-semibold'
                    : 'hover:bg-secondary text-foreground'
                }`}
              >
                <span
                  className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full ${
                    isDone(PREREQ_STEP)
                      ? 'bg-emerald-600 text-white'
                      : 'border border-border text-muted-foreground'
                  }`}
                >
                  {isDone(PREREQ_STEP) && <Check className="w-3 h-3 stroke-[2.5]" />}
                </span>
                <span className="flex-1 truncate">Install workshop tools</span>
              </button>
            </div>
          )}

          {chapters.map(chapter => {
            const chapterRequired = chapter.steps.some(st => isStepRequired(st.number));
            return (
              <div key={chapter.id} className="space-y-1">
                <div className="flex items-center justify-between px-2">
                  <span className="text-ui-xs font-semibold text-muted-foreground">
                    {chapter.title}
                  </span>
                  {!chapterRequired && (
                    <span className="text-ui-3xs font-medium text-muted-foreground/80">
                      Optional
                    </span>
                  )}
                </div>
                {chapter.steps.map(step => {
                  const done = isDone(step.number);
                  const skipped = isSkipped(step.number);
                  const locked = !done && !!blockerOf(step.number);
                  const current = activeItem?.n === step.number;
                  return (
                    <button
                      key={step.number}
                      type="button"
                      onClick={() => goToStep(step.number)}
                      style={current ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-ui-sm transition-colors ${
                        current
                          ? 'text-foreground font-semibold'
                          : locked
                            ? 'text-muted-foreground hover:bg-secondary/60'
                            : 'text-foreground hover:bg-secondary'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-ui-3xs ${
                          done
                            ? 'bg-emerald-600 text-white'
                            : current
                              ? 'text-white'
                              : locked
                                ? 'border border-dashed border-border text-muted-foreground'
                                : 'border border-border text-muted-foreground'
                        }`}
                        style={
                          current && !done
                            ? { backgroundColor: 'var(--brand-spark)' }
                            : undefined
                        }
                      >
                        {done ? (
                          <Check className="w-3 h-3 stroke-[2.5]" />
                        ) : locked ? (
                          <Lock className="w-2.5 h-2.5" />
                        ) : null}
                      </span>
                      <span className="flex-1 truncate">
                        {step.number === SETUP_STEP ? 'Set up your project' : step.title}
                      </span>
                      {skipped && (
                        <span className="text-ui-2xs font-medium text-amber-600 dark:text-amber-400">
                          skipped
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}

function ConnectGenieCodeBanner({
  level,
  sessionId,
  started,
}: {
  level: WorkshopLevel;
  sessionId: string | null;
  started: boolean;
}) {
  const [open, setOpen] = useState(!started);
  const [copiedKey, setCopiedKey] = useState('');
  const startLine = startLineForSession(level, sessionId);
  const mcpUrl =
    typeof window !== 'undefined' ? mcpUrlFromOrigin(window.location.origin) : '/mcp';

  const copyText = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(''), 1600);
  };

  return (
    <section className="rounded-2xl border border-border/80 bg-card studio-sheet overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        style={{ backgroundColor: 'var(--brand-spark-soft)' }}
        className="flex w-full flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-left transition-colors"
      >
        <div className="min-w-0">
          <span className="text-ui-sm font-semibold text-foreground">
            Genie Code runs the steps (MCP Beta)
          </span>
          <span className="ml-2 text-ui-xs text-muted-foreground">
            {open
              ? 'Connect once; this page follows your progress automatically.'
              : 'Already connected? Tell Genie Code "next step".'}
          </span>
        </div>
        <span
          className="text-ui-xs font-semibold hover:opacity-80 transition-opacity"
          style={{ color: 'var(--brand-spark)' }}
        >
          {open ? 'Hide' : 'How to connect'}
        </span>
      </button>

      {open && (
        <ol className="px-5 py-4 space-y-3 text-ui-xs text-muted-foreground">
          <li className="flex items-start gap-2.5">
            <span
              className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-white font-semibold text-ui-2xs"
              style={{ backgroundColor: 'var(--brand-spark)' }}
            >
              1
            </span>
            <div className="space-y-1">
              <p className="font-semibold text-foreground">Set approvals to Ask first</p>
              <p>
                In Genie Code, open the ⋮ menu → Settings → Actions → choose <strong className="text-foreground">Ask first</strong> so setup can copy the workshop skills.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-2.5">
            <span
              className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-white font-semibold text-ui-2xs"
              style={{ backgroundColor: 'var(--brand-spark)' }}
            >
              2
            </span>
            <div className="space-y-1.5 min-w-0 flex-1">
              <p className="font-semibold text-foreground">Add this workshop as a custom MCP server</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded-lg border border-border bg-secondary/60 px-2.5 py-1 text-ui-xs text-foreground break-all">
                  {mcpUrl}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(mcpUrl, 'url')}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-ui-xs font-medium text-foreground hover:bg-secondary"
                >
                  <Copy className="w-3 h-3" />
                  {copiedKey === 'url' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </li>
          <li className="flex items-start gap-2.5">
            <span
              className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-white font-semibold text-ui-2xs"
              style={{ backgroundColor: 'var(--brand-spark)' }}
            >
              3
            </span>
            <div className="space-y-1.5 min-w-0 flex-1">
              <p className="font-semibold text-foreground">Start this session in Genie Code</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded-lg border border-border bg-secondary/60 px-2.5 py-1 text-ui-xs text-foreground break-all">
                  {startLine}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(startLine, 'line')}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-ui-xs font-medium text-foreground hover:bg-secondary"
                >
                  <Copy className="w-3 h-3" />
                  {copiedKey === 'line' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </li>
        </ol>
      )}
    </section>
  );
}
