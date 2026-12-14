import { createElement, useId } from 'react';
import { Check } from 'lucide-react';
import type { SelectOption } from '../api/client';
import { CertifiedBadge } from './CertifiedBadge';
import type { OutcomeMapTheme } from './outcomeMapTheme';
import { pickerIcon, useCaseSummary } from './useCasePresentation';

interface OutcomeMapCardProps {
  useCase: SelectOption;
  isSelected: boolean;
  onSelect: (slug: string) => void;
  disabled?: boolean;
  promptTemplate?: string;
  showNative?: boolean;
  /** Omitted for the standalone preview in the library drawer. */
  gridColumn?: string;
  // Accepted for callers of the previous standalone card API.
  theme?: OutcomeMapTheme;
  hasSelection?: boolean;
  staggerIndex?: number;
}

export function OutcomeMapCard({
  useCase, isSelected, onSelect, disabled, promptTemplate, showNative, gridColumn,
}: OutcomeMapCardProps) {
  const descriptionId = useId();
  const summary = useCaseSummary(useCase, promptTemplate);
  const { contribution } = useCase;
  const attribution = [
    useCase.home_label && `From ${useCase.home_label}`,
    contribution ? `By ${contribution.contributor.display_name}` : showNative && 'Native',
    contribution?.sample && 'Sample',
    contribution?.status === 'deprecated' && 'Deprecated',
    contribution?.certifications.length && `Certified by ${contribution.certifications.map(c => c.by.display_name).join(', ')}`,
  ].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      aria-label={[useCase.label, useCase.is_certified && 'Certified', useCase.category].filter(Boolean).join(', ')}
      aria-describedby={descriptionId}
      aria-pressed={isSelected}
      disabled={disabled}
      onClick={() => !isSelected && onSelect(useCase.value)}
      style={{ gridColumn }}
      className={`grid min-w-0 w-full gap-y-1.5 rounded-xl border p-3.5 text-left [overflow-wrap:anywhere]
        ${gridColumn ? 'row-span-3 grid-rows-subgrid' : ''}
        motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring
        enabled:cursor-pointer disabled:cursor-default
        ${isSelected
          ? 'border-[var(--brand-spark)] bg-[var(--brand-spark-soft)]'
          : 'border-border bg-card enabled:hover:border-foreground/35'}`}
    >
      <span className="flex items-center gap-2 pb-1">
        <span className="mr-auto grid size-8 place-items-center rounded-lg bg-secondary text-foreground/80">
          {createElement(pickerIcon(useCase), { size: 18, strokeWidth: 1.75, 'aria-hidden': true })}
        </span>
        {useCase.is_certified && <CertifiedBadge size="sm" />}
        <span
          aria-hidden="true"
          className={`grid size-5 place-items-center rounded-full bg-[var(--brand-spark)] text-white ${isSelected ? '' : 'invisible'}`}
        >
          <Check size={14} strokeWidth={2.5} />
        </span>
      </span>
      <span className="text-ui-md font-semibold leading-snug tracking-tight text-foreground">
        {useCase.label}
      </span>
      <span id={descriptionId} className="min-w-0 text-ui-sm text-muted-foreground">
        {summary}
        {attribution && <span className="mt-2 block text-ui-2xs font-medium">{attribution}</span>}
      </span>
    </button>
  );
}
