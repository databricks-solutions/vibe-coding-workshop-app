import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { SelectOption } from '../api/client';

/** The grid lays out these slices together, one row at a time. */
export interface OutcomeMapColumn {
  title?: string;
  useCases: SelectOption[];
  total: number;
  disclosure?: ReactNode;
}

interface DisclosureProps {
  title?: string;
  count: number;
  total: number;
  disabled?: boolean;
  onChange: (count: number) => void;
}

/** Shared by a category's card list and the list of categories itself. */
export function OutcomeMapDisclosure({ title, count, total, disabled, onChange }: DisclosureProps) {
  const remaining = total - count;
  const next = Math.min(3, remaining);
  const label = title ? `card${next === 1 ? '' : 's'} in ${title}` : `column${next === 1 ? '' : 's'}`;
  const Icon = remaining ? ChevronDown : ChevronUp;
  return (
    <button
      type="button"
      aria-label={remaining ? `Show ${next} more use case ${label}` : `Collapse ${title || 'use case columns'}`}
      aria-expanded={count > 3}
      disabled={disabled}
      onClick={() => onChange(remaining ? count + next : 3)}
      className="inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-ui-xs font-medium
        text-muted-foreground enabled:cursor-pointer enabled:hover:bg-muted enabled:hover:text-foreground
        focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <Icon size={14} aria-hidden="true" />
      {remaining ? `Show ${next} more · ${remaining} left` : 'Collapse'}
    </button>
  );
}
