import { Fragment, useLayoutEffect, useRef } from 'react';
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
  const stripRef = useRef<HTMLElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const currentKey = steps.find(step => step.state === 'current')?.key;
  useLayoutEffect(() => {
    const strip = stripRef.current;
    const active = activeRef.current;
    if (!strip || !active) return;
    // Only move the strip, never the page, including during sidebar transitions.
    const center = () => {
      strip.scrollLeft = active.offsetLeft + (active.offsetWidth - strip.clientWidth) / 2;
    };
    center();
    const observer = new ResizeObserver(center);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [currentKey]);

  return (
    <nav
      ref={stripRef}
      aria-label="Idea steps"
      className="relative w-full overflow-x-auto overscroll-x-contain [scrollbar-width:thin] rounded-xl border border-border/80 bg-card p-1"
    >
      <ol className="flex min-w-max items-center gap-0.5">
        {steps.map((step, index) => {
          const current = step.state === 'current';
          const done = step.completed || step.state === 'done';
          const reachable = !step.disabled;
          return (
            <Fragment key={step.key}>
              <li className="grow shrink-0">
                <button
                  ref={current ? activeRef : undefined}
                  type="button"
                  disabled={!reachable || current}
                  onClick={() => onSelectStep(step.key)}
                  aria-current={current ? 'step' : undefined}
                  aria-label={`Step ${index + 1} of ${steps.length}: ${step.label}${done ? ', complete' : current ? ', current' : step.disabled ? ', locked' : ''}`}
                  title={step.label}
                  style={current ? { backgroundColor: 'var(--brand-spark-soft)' } : undefined}
                  className={`group relative flex h-10 w-full items-center justify-center gap-1.5 rounded-lg px-2 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                    current
                      ? 'text-foreground'
                      : done
                        ? 'text-foreground hover:bg-secondary/50'
                        : reachable
                          ? 'text-muted-foreground hover:bg-secondary/45 hover:text-foreground'
                          : 'text-muted-foreground'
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
                  <span className={`text-ui-sm ${current ? 'font-semibold' : 'font-medium'}`}>
                    {SHORT[step.key] ?? step.label}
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
