import type { LucideIcon } from 'lucide-react';
import { PROGRESS_TOKENS, type StepState } from '../tokens';
import { StepConnector, StepDot } from './StepDot';
import { SummitTrail, type TrailBeyond, type TrailSize } from './SummitTrail';

export interface ProgressStep {
  key: string;
  label: string;
  icon: LucideIcon;
  state: StepState;
  /** The underlying step is approved, even when it is currently being reviewed. */
  completed?: boolean;
  prefilled?: boolean;
  optional?: boolean;
  disabled?: boolean;
  /** Idea Points on this step: what it can earn, and what it has. */
  points?: { earned: number; available: number };
  /** One or two sentences on what happens at this step. */
  detail?: string;
  minutes?: number;
}

export interface ProgressPhase {
  key: string;
  label: string;
  icon: LucideIcon;
  state: StepState;
  /** Sub-steps, shown expanded while this phase is current. */
  steps?: ProgressStep[];
}

interface JourneyProgressProps {
  /** Phased journey (Insights). Omit to show a single flat track of `steps` (Ideate). */
  phases?: ProgressPhase[];
  steps?: ProgressStep[];
  onSelectStep?: (key: string) => void;
  /** Opens a completed/current high-level phase in phased journeys. */
  onSelectPhase?: (key: string) => void;
  /** Muted note after the last phase, e.g. "then 4 build chapters". */
  trailing?: string;
  /** `trail` draws the steps as a climb (see SummitTrail). */
  variant?: 'track' | 'trail';
  trailSize?: TrailSize;
  briefMarker?: 'summit' | 'camp';
  beyond?: TrailBeyond;
}

const stepTitle = (s: ProgressStep) => `${s.label}${s.prefilled ? ' (pre-filled)' : ''}${s.optional ? ' (optional)' : ''}`;

/**
 * The dense track inside a phase pill: the current step keeps its marker and label,
 * the rest shrink to small dots so seven steps fit beside the other phases.
 */
function CompactTrack({ steps, onSelect }: { steps: ProgressStep[]; onSelect?: (key: string) => void }) {
  const hasCurrent = steps.some(s => s.state === 'current');
  return (
    <ol className="flex items-center gap-1 min-w-0">
      {steps.map(s => {
        const current = s.state === 'current';
        const mini = hasCurrent && !current;
        return (
          <li key={s.key} className="flex shrink-0">
            <button
              type="button"
              disabled={s.disabled || !onSelect}
              onClick={() => onSelect?.(s.key)}
              title={stepTitle(s)}
              aria-label={stepTitle(s)}
              aria-current={current ? 'step' : undefined}
              className={`flex items-center gap-2 rounded-full transition-all ${
                current ? 'bg-primary/10 pl-0.5 pr-2.5 py-0.5' : mini ? 'p-1' : 'p-0.5'
              } ${s.disabled ? 'cursor-not-allowed' : current ? '' : 'hover:bg-secondary/60'}`}
            >
              {mini ? (
                <span className={`block w-2 h-2 rounded-full transition-colors ${s.prefilled && s.state !== 'done' ? 'bg-amber-400' : PROGRESS_TOKENS.segment[s.state]}`} />
              ) : (
                <StepDot icon={s.icon} state={s.state} prefilled={s.prefilled} size="sm" />
              )}
              {current && (
                <span className="text-ui-sm font-medium whitespace-nowrap text-foreground">
                  {s.label}
                  {s.prefilled && <span className={`ml-1.5 text-ui-3xs font-semibold uppercase tracking-wide ${PROGRESS_TOKENS.prefilled}`}>Pre-filled</span>}
                  {s.optional && !s.prefilled && <span className="ml-1 text-ui-3xs font-normal text-muted-foreground/60">optional</span>}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The full track (Ideate): every step keeps its marker. The current step always shows its
 * label; the others show theirs from lg up and truncate rather than run into the connectors.
 */
function StepTrack({ steps, onSelect }: { steps: ProgressStep[]; onSelect?: (key: string) => void }) {
  return (
    <ol className="flex items-center gap-1.5 flex-1 min-w-0">
      {steps.map((s, i) => {
        const current = s.state === 'current';
        const last = i === steps.length - 1;
        return (
          <li key={s.key} className={`flex items-center gap-1.5 min-w-0 ${last ? '' : 'flex-1'} ${current ? 'shrink-0' : ''}`}>
            <button
              type="button"
              disabled={s.disabled || !onSelect}
              onClick={() => onSelect?.(s.key)}
              title={stepTitle(s)}
              aria-label={stepTitle(s)}
              aria-current={current ? 'step' : undefined}
              className={`flex items-center gap-2 min-w-0 rounded-full transition-all pl-0.5 py-0.5 ${current ? 'pr-3 shrink-0 bg-primary/10 ring-1 ring-primary/20' : 'pr-0.5 lg:pr-2'} ${
                s.disabled ? 'opacity-50 cursor-not-allowed' : current ? '' : 'hover:bg-secondary/60'
              }`}
            >
              <StepDot icon={s.icon} state={s.state} prefilled={s.prefilled} size="md" />
              <span
                className={`text-ui-sm font-medium whitespace-nowrap ${
                  current ? 'inline text-foreground' : `hidden lg:inline truncate ${s.state === 'done' ? 'text-foreground/80' : 'text-muted-foreground'}`
                }`}
              >
                {s.label}
                {current && s.prefilled && <span className={`ml-1.5 text-ui-3xs font-semibold uppercase tracking-wide ${PROGRESS_TOKENS.prefilled}`}>Pre-filled</span>}
                {current && s.optional && !s.prefilled && <span className="ml-1 text-ui-3xs font-normal text-muted-foreground/60">optional</span>}
              </span>
            </button>
            {!last && <StepConnector done={s.state === 'done'} />}
          </li>
        );
      })}
    </ol>
  );
}

function trailSummary(steps: ProgressStep[]) {
  const i = steps.findIndex(s => s.state === 'current');
  return i >= 0 ? `Stop ${i + 1} of ${steps.length}: ${steps[i].label}` : `${steps.filter(s => s.state === 'done').length} of ${steps.length} stops`;
}

function mobileSummary(phases: ProgressPhase[]) {
  const phase = phases.find(p => p.state === 'current') ?? phases[phases.length - 1];
  const steps = phase.steps;
  const i = steps?.findIndex(s => s.state === 'current') ?? -1;
  return steps && i >= 0 ? `${phase.label} · step ${i + 1} of ${steps.length}: ${steps[i].label}` : phase.label;
}

/** The one progress bar for every guided flow: same markers, colours and motion everywhere. */
export function JourneyProgress({ phases, steps, onSelectStep, onSelectPhase, trailing, variant = 'track', trailSize = 'md', briefMarker, beyond }: JourneyProgressProps) {
  if (variant === 'trail') {
    const flat = steps ?? phases?.flatMap(p => p.steps ?? []) ?? [];
    return (
      <nav aria-label="Progress" className="min-w-0 flex-1">
        <div className="hidden sm:block px-4">
          <SummitTrail steps={flat} size={trailSize} briefMarker={briefMarker} beyond={beyond} onSelectStep={onSelectStep} />
        </div>
        <p className="sm:hidden text-ui-sm font-medium text-muted-foreground">
          <span className="text-primary">●</span> {trailSummary(flat)}
        </p>
      </nav>
    );
  }
  if (!phases) return <StepTrack steps={steps ?? []} onSelect={onSelectStep} />;
  const anyExpanded = phases.some(p => p.state === 'current' && !!p.steps?.length);

  return (
    <nav aria-label="Progress" className="@container/progress min-w-0 flex-1">
      <ol className="hidden @min-[32rem]/progress:flex items-center gap-2">
        {phases.map((p, i) => {
          const expanded = p.state === 'current' && !!p.steps?.length;
          const last = i === phases.length - 1;
          return (
            <li key={p.key} className={`flex items-center gap-2 ${expanded ? 'flex-1 min-w-0' : anyExpanded || last ? 'shrink-0' : 'flex-1 min-w-0'}`}>
              {expanded ? (
                <div className="flex items-center gap-2.5 flex-1 min-w-0 rounded-full border border-primary/15 bg-primary/[0.05] pl-3 pr-1.5 py-1">
                  <button
                    type="button"
                    disabled={!onSelectPhase}
                    onClick={() => onSelectPhase?.(p.key)}
                    className="text-ui-xs font-semibold uppercase tracking-wider text-primary whitespace-nowrap disabled:cursor-default"
                    title={`Open ${p.label}`}
                  >
                    {p.label}
                  </button>
                  <CompactTrack steps={p.steps!} onSelect={onSelectStep} />
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!onSelectPhase || p.state === 'upcoming'}
                  onClick={() => onSelectPhase?.(p.key)}
                  title={p.state === 'upcoming' ? `${p.label} is not available yet` : `Open ${p.label}`}
                  className="flex items-center gap-2 shrink-0 rounded-full px-1 py-0.5 transition-colors enabled:hover:bg-secondary/60 disabled:cursor-default"
                  aria-current={p.state === 'current' ? 'step' : undefined}
                >
                  <StepDot icon={p.icon} state={p.state} size="sm" />
                  <span className={`text-ui-sm font-medium whitespace-nowrap ${p.state === 'current' ? 'text-foreground' : 'text-muted-foreground'}`}>{p.label}</span>
                </button>
              )}
              {!last && <StepConnector done={p.state === 'done'} className={anyExpanded ? 'flex-none w-6 lg:w-10' : ''} />}
            </li>
          );
        })}
        {trailing && <li className="hidden @min-[45rem]/progress:block pl-1 text-ui-xs text-muted-foreground whitespace-nowrap">{trailing}</li>}
      </ol>
      <p className="@min-[32rem]/progress:hidden text-ui-sm font-medium text-muted-foreground">
        <span className="text-primary">●</span> {mobileSummary(phases)}
      </p>
    </nav>
  );
}
