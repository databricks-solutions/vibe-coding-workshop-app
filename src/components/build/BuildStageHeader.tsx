import { Fragment } from 'react';
import { Check, ChevronRight, LayoutList, PlayCircle, Sparkles } from 'lucide-react';
import {
  BUILD_STAGES,
  type BuildLayoutMode,
  type BuildStageId,
} from './focusBridge';

export interface StageCount {
  done: number;
  total: number;
}

interface BuildStageHeaderProps {
  activeStage: BuildStageId;
  onSelectStage: (stage: BuildStageId) => void;
  layoutMode: BuildLayoutMode;
  onLayoutModeChange: (mode: BuildLayoutMode) => void;
  stageCounts: Record<BuildStageId, StageCount>;
  hasIterateStage: boolean;
  onToggleOverview: () => void;
  showOverview: boolean;
  assistantLabel?: string;
  trackLabel?: string;
}

export function BuildStageHeader({
  activeStage,
  onSelectStage,
  layoutMode,
  onLayoutModeChange,
  stageCounts,
  hasIterateStage,
  onToggleOverview,
  showOverview,
  assistantLabel,
  trackLabel,
}: BuildStageHeaderProps) {
  const visibleStages = hasIterateStage
    ? BUILD_STAGES
    : BUILD_STAGES.filter(s => s.id !== 'iterate');

  return (
    <div className="w-full space-y-3">
      {/* Quiet Studio Top Bar — sits directly on canvas, zero nested boxes */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className="h-2 w-2 rounded-full flex-shrink-0"
            style={{ backgroundColor: 'var(--brand-spark)' }}
            aria-hidden="true"
          />
          <span className="text-ui-sm font-semibold tracking-tight text-foreground">
            Build Studio
          </span>
          {(trackLabel || assistantLabel) && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-ui-xs text-muted-foreground truncate">
              <span className="opacity-40">/</span>
              {trackLabel && <span className="truncate max-w-[240px]">{trackLabel}</span>}
              {trackLabel && assistantLabel && <span className="opacity-40">·</span>}
              {assistantLabel && <span>{assistantLabel}</span>}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleOverview}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-ui-xs font-medium transition-colors ${
              showOverview
                ? 'bg-foreground text-background'
                : 'text-muted-foreground hover:text-foreground hover:bg-secondary/80'
            }`}
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>{showOverview ? 'Hide walkthrough' : 'Watch walkthrough'}</span>
          </button>

          {/* Apple-style translucent segmented control */}
          <div
            className="inline-flex items-center rounded-full bg-secondary/90 p-0.5 border border-border/60"
            role="group"
            aria-label="Build Studio layout"
          >
            <button
              type="button"
              onClick={() => onLayoutModeChange('focus')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-ui-xs font-medium transition-all ${
                layoutMode === 'focus'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              Focus
            </button>
            <button
              type="button"
              onClick={() => onLayoutModeChange('classic')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-ui-xs font-medium transition-all ${
                layoutMode === 'classic'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutList className="w-3 h-3" />
              Classic
            </button>
          </div>
        </div>
      </div>

      {/* Connected 4-Stage Directional Stepper (Focus mode) */}
      {layoutMode === 'focus' && (
        <nav
          aria-label="Build Studio stages"
          className="w-full rounded-2xl border border-border/80 bg-card studio-sheet p-1.5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-1">
            {visibleStages.map((stage, idx) => {
              const count = stageCounts[stage.id];
              const isActive = activeStage === stage.id;
              const isDone = count.total > 0 && count.done >= count.total;
              const showRatio =
                (stage.id === 'build' || stage.id === 'iterate') && count.total > 0;

              return (
                <Fragment key={stage.id}>
                  <button
                    type="button"
                    onClick={() => onSelectStage(stage.id)}
                    aria-current={isActive ? 'step' : undefined}
                    style={isActive ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
                    className={`group relative flex-1 min-w-0 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20 ${
                      isActive
                        ? 'text-foreground'
                        : 'hover:bg-secondary/45 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {/* Calm blue active bottom indicator */}
                    {isActive && (
                      <span
                        className="absolute bottom-0 left-3.5 right-3.5 h-[2px] rounded-full"
                        style={{ backgroundColor: 'var(--brand-spark)' }}
                        aria-hidden="true"
                      />
                    )}

                    {/* Number / Done Circle */}
                    <span
                      className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-ui-xs font-semibold tabular-nums transition-colors ${
                        isDone
                          ? 'bg-emerald-600 text-white'
                          : isActive
                            ? 'text-white'
                            : 'bg-muted text-muted-foreground group-hover:text-foreground'
                      }`}
                      style={
                        isActive && !isDone
                          ? { backgroundColor: 'var(--brand-spark)' }
                          : undefined
                      }
                    >
                      {isDone ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : stage.number}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-ui-sm font-semibold truncate ${
                            isActive || isDone ? 'text-foreground' : 'text-foreground/75 group-hover:text-foreground'
                          }`}
                        >
                          {stage.label}
                        </span>
                        {showRatio && (
                          <span
                            className={`text-ui-xs font-medium tabular-nums flex-shrink-0 ${
                              isDone ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
                            }`}
                          >
                            {count.done}/{count.total}
                          </span>
                        )}
                      </div>
                      <p className="text-ui-xs text-muted-foreground truncate mt-0.5">
                        {stage.tagline}
                      </p>
                    </div>
                  </button>

                  {/* Directional flow chevron between stages */}
                  {idx < visibleStages.length - 1 && (
                    <span
                      className="hidden sm:flex items-center justify-center flex-shrink-0 text-muted-foreground/45 px-0.5"
                      aria-hidden="true"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  )}
                </Fragment>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
