import { useCallback, useState, type ReactNode } from 'react';
import type { SelectOption } from '../api/client';
import { ColumnHeaderBand } from './ColumnHeaderBand';
import { OutcomeMapCard } from './OutcomeMapCard';
import type { OutcomeMapColumn } from './OutcomeMapColumn';
import { hasContributions } from './provenance/provenance';

export interface UseCaseGridProps {
  useCases: SelectOption[];
  selectedUseCase: string;
  onSelect: (slug: string) => void;
  disabled?: boolean;
  promptTemplates?: Record<string, string>;
  preview?: ReactNode;
}

export function UseCaseCardGrid(props: UseCaseGridProps) {
  // Preserve the backend's order within each certification tier.
  const cards = props.useCases
    .filter(uc => uc.value && uc.path_type !== 'skill')
    .sort((a, b) => Number(!!b.is_certified) - Number(!!a.is_certified));
  if (!cards.length) return null;
  return <UseCaseRows {...props} useCases={cards} columns={[{ useCases: cards, total: cards.length }]} />;
}

interface UseCaseRowsProps extends UseCaseGridProps {
  columns: OutcomeMapColumn[];
  moreColumns?: ReactNode;
}

/** Measure the picker, not the viewport: both the sidebar and the studio can resize. */
function useGridCapacity() {
  const [capacity, setCapacity] = useState(1);
  const ref = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const measure = () => {
      // Allow roughly 228px per card and a 12px gutter.
      setCapacity(Math.max(1, Math.min(4, Math.floor((node.clientWidth + 12) / 240))));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, capacity };
}

export function UseCaseRows({
  columns, moreColumns, useCases, selectedUseCase, onSelect, disabled, promptTemplates, preview,
}: UseCaseRowsProps) {
  const { ref, capacity } = useGridCapacity();
  const showNative = hasContributions(useCases);
  const groupSize = columns.length === 4 ? capacity : Math.min(3, capacity);
  // Keep cards and the preview keyed under one parent. Reflow then moves
  // existing elements instead of remounting the focused button or open editor.
  const cells: ReactNode[] = [];
  for (let start = 0; start < columns.length; start += groupSize) {
    const group = columns.slice(start, start + groupSize);
    const layout = { gridTemplateColumns: `repeat(${group.length}, minmax(0, 1fr))` };
    const single = group.length === 1;
    const first = group[0];
    const slots = single ? Math.min(capacity, first.useCases.length) : group.length;
    const rows = single
      ? Math.ceil(first.useCases.length / slots)
      : Math.max(...group.map(col => col.useCases.length));

    if (first.title) {
      cells.push(
        <div key={`headers:${start}`} className="col-span-full grid gap-3" style={layout}>
          {group.map(col => col.title && (
            <ColumnHeaderBand key={col.useCases[0].value} title={col.title} count={col.total} />
          ))}
        </div>,
      );
    }

    for (let row = 0; row < rows; row++) {
      // A lone category (including a final unpaired group) can use the full row.
      const cards = single
        ? first.useCases.slice(row * slots, (row + 1) * slots)
        : group.map(col => col.useCases[row]);
      // Twelve tracks fit one, two, three or four cards. Explicit starts keep
      // sparse rows aligned with the category headings above them.
      const span = 12 / slots;
      cards.forEach((uc, slot) => {
        if (!uc) return;
        cells.push(
          <OutcomeMapCard
            key={`case:${uc.value}`}
            gridColumn={`${1 + slot * span} / span ${span}`}
            useCase={uc}
            isSelected={selectedUseCase === uc.value}
            onSelect={onSelect}
            disabled={disabled}
            promptTemplate={promptTemplates?.[uc.value]}
            showNative={showNative}
          />,
        );
      });
      if (preview && cards.some(uc => uc?.value === selectedUseCase)) {
        cells.push(<div key="preview" className="col-span-full min-w-0">{preview}</div>);
      }
    }

    if (group.some(col => col.disclosure)) {
      cells.push(
        <div key={`controls:${start}`} className="col-span-full grid gap-3" style={layout}>
          {group.map(col => (
            <div key={col.useCases[0].value} className="text-center">{col.disclosure}</div>
          ))}
        </div>,
      );
    }
  }

  return (
    <div className="mb-5">
      <div className="mb-3 flex items-center gap-2">
        <span className="inline-flex size-5 items-center justify-center rounded-full bg-secondary text-ui-2xs font-semibold tabular-nums text-foreground">
          2
        </span>
        <span className="text-ui-xs font-semibold tracking-wide text-muted-foreground">Use Case</span>
      </div>
      <div ref={ref} className="grid grid-cols-12 gap-3">{cells}</div>
      {moreColumns && <div className="mt-3 text-center">{moreColumns}</div>}
    </div>
  );
}
