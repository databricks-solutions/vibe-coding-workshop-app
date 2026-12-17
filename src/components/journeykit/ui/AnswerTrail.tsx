import { useState } from 'react';
import { Check, ChevronDown, Pencil } from 'lucide-react';

export interface TrailItem {
  key: string;
  question: string;
  answer: string;
  /** Shown in amber, e.g. "Not sure" or an estimate the user didn't give. */
  soft?: boolean;
}

/** The answers given so far in a question step; click one to change it. */
export function AnswerTrail({
  items,
  onEdit,
  activeIndex = null,
  compact = false,
  disabled = false,
}: {
  items: (TrailItem & { index: number })[];
  onEdit: (index: number) => void;
  activeIndex?: number | null;
  compact?: boolean;
  disabled?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (compact) {
    const label = `Saved answers (${items.length})`;
    return (
      <aside aria-label="Saved answers" className={`min-w-0 @5xl/step:block @5xl/step:pt-3 ${!items.length ? 'hidden' : ''}`}>
        <h2 className="hidden px-3 text-ui-sm font-semibold @5xl/step:block">{label}</h2>
        <button type="button" className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-ui-sm font-semibold hover:bg-secondary @5xl/step:hidden"
          aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {label} <ChevronDown className={`size-4 ${expanded ? 'rotate-180' : ''}`} />
        </button>
        {!items.length && <p className="mt-2 px-3 text-ui-sm text-muted-foreground">As you answer, you can revisit each choice here.</p>}
        <ol className={`mt-2 divide-y divide-border @5xl/step:block ${expanded ? '' : 'hidden'}`}>
          {items.map(item => {
            const active = activeIndex === item.index;
            return (
              <li key={item.key}>
                <button type="button" aria-current={active ? 'step' : undefined} disabled={active || disabled}
                  onClick={() => { setExpanded(false); onEdit(item.index); }}
                  className={`group flex min-h-11 w-full items-start gap-2 rounded-lg px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-primary ${
                    active ? 'bg-[var(--brand-spark-soft)]' : 'enabled:hover:bg-secondary/60'
                  }`}>
                  <span className="text-ui-xs font-medium tabular-nums text-muted-foreground">{item.index + 1}.</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ui-xs text-muted-foreground" title={item.question}>{item.question}</span>
                    <span className={`mt-0.5 block text-ui-sm font-medium ${item.soft ? 'text-amber-700 dark:text-amber-300' : ''}`}>{item.answer}</span>
                  </span>
                  {active ? <Pencil className="size-3.5 shrink-0" aria-label="Editing" />
                    : <Check aria-hidden className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400 motion-safe:animate-fade-in" />}
                </button>
              </li>
            );
          })}
        </ol>
      </aside>
    );
  }
  if (!items.length) return null;
  const ordered = [...items].sort((a, b) => {
    if (a.index === activeIndex) return -1;
    if (b.index === activeIndex) return 1;
    return a.index - b.index;
  });
  return (
    <div className="space-y-1.5 animate-fade-in">
      <p className="text-ui-2xs uppercase tracking-wider font-semibold text-muted-foreground">Your answers so far</p>
      {ordered.map(x => {
        const active = x.index === activeIndex;
        return (
        <button
          key={x.key}
          onClick={() => onEdit(x.index)}
          aria-current={active ? 'step' : undefined}
          className={`group w-full flex items-center gap-3 text-left rounded-lg border px-3 py-2 transition-colors ${
            active
              ? 'border-primary/40 bg-primary/[0.06] ring-1 ring-primary/15'
              : 'border-border bg-card/60 hover:border-primary/40'
          }`}
        >
          <Check className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-primary' : 'text-emerald-500'}`} />
          <span className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2">
            <span className="text-ui-xs text-muted-foreground truncate max-w-full">{x.question}</span>
            <span className={`text-ui-sm font-medium ${x.soft ? 'text-amber-500' : 'text-foreground'}`}>{x.answer}</span>
          </span>
          {active && <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-ui-2xs font-semibold text-primary">Editing</span>}
          <Pencil className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 shrink-0" />
        </button>
        );
      })}
    </div>
  );
}
