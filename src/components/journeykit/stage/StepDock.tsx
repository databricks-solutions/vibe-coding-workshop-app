import type { ReactNode } from 'react';
import type { ProgressStep } from './JourneyProgress';

export interface DockProgress {
  steps: ProgressStep[];
  onSelectStep?: (key: string) => void;
  /** What comes after the last step, e.g. "Genie build". */
  beyondLabel?: string;
}

interface StepDockProps extends DockProgress {
  /** Question and edit mode supply more specific context than step completion. */
  focused?: boolean;
  back?: ReactNode;
  secondary?: ReactNode;
  /** Short requirement or next destination, beside the primary action. */
  note?: ReactNode;
  actions?: ReactNode;
}

/**
 * The sticky action area. Direct step navigation lives at the top; this dock only
 * says where you are and keeps Back/Next/Approve within reach.
 */
export function StepDock({ steps, beyondLabel, back, secondary, note, actions, focused }: StepDockProps) {
  const here = steps.findIndex(s => s.state === 'current');
  const current = steps[Math.max(0, here)];
  const complete = steps.every(s => s.completed);
  const remaining = steps.filter((s, i) => i > here && !s.optional && !s.completed).length;
  const helper = complete
    ? 'All steps complete'
    : remaining > 0
      ? `${remaining} required step${remaining === 1 ? '' : 's'} after this`
      : beyondLabel ? `Then: ${beyondLabel}` : 'Last required step';

  return (
    <div className={`@container/dock bottom-0 z-20 py-2.5 border-t border-border bg-background/95 backdrop-blur-md shadow-[0_-10px_24px_-18px_rgb(0_0_0/0.25)] ${focused ? 'sticky mt-auto' : '[@media(min-height:32rem)]:sticky mt-5'}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 @2xl/dock:gap-4">
        {back}
        <div className={`min-w-0 items-center gap-2 ${focused ? 'hidden @xl/dock:flex @xl/dock:flex-1' : 'order-first flex w-full @2xl/dock:order-none @2xl/dock:flex-1'}`}>
          <div className="flex-1 min-w-0 text-ui-sm text-muted-foreground @4xl/dock:flex @4xl/dock:items-center @4xl/dock:justify-between @4xl/dock:gap-3" aria-live="polite">
            {!focused && current && (
              <p className={note ? 'hidden @2xl/dock:block' : undefined}>
                <span className="font-semibold text-foreground tabular-nums">
                  {complete ? 'Reviewing ' : ''}Step {here + 1} of {steps.length}
                </span>
                <span> · {current.label}{current.optional ? ' (optional)' : ''}</span>
                {(!note || complete) && <span className="hidden @5xl/dock:inline"> · {helper}</span>}
              </p>
            )}
            {note && <p className="font-medium text-foreground @4xl/dock:text-right">{note}</p>}
          </div>
          {secondary}
        </div>
        {actions && (
          <div className="ml-auto flex min-w-0 flex-1 @2xl/dock:flex-none items-center justify-end gap-2 [&>button]:h-auto [&>button]:min-h-11 [&>button]:py-2 @max-xl/dock:[&>button]:px-3 @max-xl/dock:[&>button]:text-ui-md [&_svg]:shrink-0">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
