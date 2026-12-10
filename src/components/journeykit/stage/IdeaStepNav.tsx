import { Fragment, useEffect, useRef } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import type { ProgressStep } from './JourneyProgress';

const SHORT: Record<string, string> = {
  spark: 'Idea',
  map: 'Fit',
  clarify: 'Clarify',
  shape: 'Approach',
  questions: 'Business questions',
  impact: 'ROI',
  brief: 'Brief',
};

/** The one persistent navigator for the seven Idea steps. */
export function IdeaStepNav({ steps, onSelectStep }: { steps: ProgressStep[]; onSelectStep: (key: string) => void }) {
  const activeRef = useRef<HTMLButtonElement>(null);
  const currentKey = steps.find(step => step.state === 'current')?.key;
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [currentKey]);

  return (
    <nav
      aria-label="Idea steps"
      className="w-full overflow-x-auto [scrollbar-width:none] rounded-2xl border border-border/80 bg-card studio-sheet p-1.5"
    >
      <ol className="flex min-w-[780px] items-center gap-0.5">
        {steps.map((step, index) => {
          const current = step.state === 'current';
          const done = step.completed || step.state === 'done';
          const reachable = !step.disabled;
          return (
            <Fragment key={step.key}>
              <li className="flex-1 min-w-0">
                <button
                  ref={current ? activeRef : undefined}
                  type="button"
                  disabled={!reachable || current}
                  onClick={() => onSelectStep(step.key)}
                  aria-current={current ? 'step' : undefined}
                  aria-label={`Step ${index + 1} of ${steps.length}: ${step.label}${done ? ', complete' : current ? ', current' : step.disabled ? ', locked' : ''}`}
                  title={step.label}
                  style={current ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
                  className={`group relative flex h-12 w-full items-center gap-2.5 rounded-xl px-3 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-foreground/20 ${
                    current
                      ? 'text-foreground'
                      : done
                        ? 'text-foreground hover:bg-secondary/50'
                        : reachable
                          ? 'text-muted-foreground hover:bg-secondary/45 hover:text-foreground'
                          : 'text-muted-foreground/45'
                  } disabled:cursor-default`}
                >
                  {current && (
                    <span
                      className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full"
                      style={{ backgroundColor: 'var(--brand-spark)' }}
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ui-xs font-semibold tabular-nums transition-colors ${
                      current
                        ? 'text-white'
                        : done
                          ? 'bg-emerald-600 text-white'
                          : reachable
                            ? 'bg-muted text-muted-foreground group-hover:text-foreground'
                            : 'bg-muted/70 text-muted-foreground/50'
                    }`}
                    style={current ? { backgroundColor: 'var(--brand-spark)' } : undefined}
                  >
                    {done && !current ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-ui-xs leading-tight ${
                        current ? 'font-semibold text-foreground' : done ? 'font-medium text-foreground' : 'font-medium'
                      }`}
                    >
                      {SHORT[step.key] ?? step.label}
                    </span>
                    {current && (
                      <span
                        className="block truncate text-ui-3xs font-medium mt-0.5"
                        style={{ color: 'var(--brand-spark)' }}
                      >
                        You are here
                      </span>
                    )}
                  </span>
                </button>
              </li>
              {index < steps.length - 1 && (
                <li
                  aria-hidden="true"
                  className="flex shrink-0 items-center justify-center px-0.5 text-muted-foreground/40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
