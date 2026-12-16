import { Sparkles } from 'lucide-react';
import { MOMENTS, type Moment } from '../journey';
import { ProgressRing } from '../../journeykit';
import { GenieCheck, type GenieCheckProps } from './GenieCheck';

const GENIE_CREATED_STEP = 62;

interface GenieCompanionProps extends Omit<GenieCheckProps, 'canTry'> {
  moments?: Moment[];
  name: string;
  isDone: (step: number) => boolean;
  /** Skipped steps count towards progress, not completed work. */
  isSkipped?: (step: number) => boolean;
}

export function GenieCompanion({ moments = MOMENTS, name, isDone, isSkipped, ...check }: GenieCompanionProps) {
  const done = moments.filter(m => isDone(m.step));
  const skipped = done.filter(m => isSkipped?.(m.step)).length;
  const pct = done.length / moments.length;
  const canTry = isDone(GENIE_CREATED_STEP) && !isSkipped?.(GENIE_CREATED_STEP);

  return (
    <div className="@container wrap-anywhere rounded-3xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="flex items-center gap-4 p-5 bg-gradient-to-br from-primary/[0.07] to-transparent">
        <ProgressRing value={pct} size={60}>
          <span className="text-ui-sm font-semibold tabular-nums text-foreground">{Math.round(pct * 100)}%</span>
        </ProgressRing>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-ui-xs font-medium uppercase tracking-wider text-muted-foreground">
            <Sparkles aria-hidden className="w-3 h-3 text-primary" /> Build progress
          </p>
          <p className="text-ui-lg font-semibold text-foreground">{name || 'Untitled Genie'}</p>
          <p className="text-ui-sm text-muted-foreground">
            {done.length - skipped} of {moments.length} steps done{skipped > 0 && ` · ${skipped} skipped`}
          </p>
        </div>
      </div>

      <div className="px-5 py-4 border-t border-border">
        <GenieCheck {...check} canTry={canTry} />
      </div>
    </div>
  );
}
