import { useMemo, useState } from 'react';
import type { SelectOption } from '../api/client';
import { OutcomeMapDisclosure } from './OutcomeMapColumn';
import { UseCaseCardGrid, UseCaseRows, type UseCaseGridProps } from './UseCaseCardGrid';

interface Category {
  title: string;
  order: number;
  useCases: SelectOption[];
}

function categorize(useCases: SelectOption[]) {
  const groups = new Map<string, Category>();
  const other: SelectOption[] = [];
  for (const uc of useCases) {
    if (!uc.value || uc.path_type === 'skill') continue;
    const title = uc.category?.trim();
    if (!title) {
      other.push(uc);
      continue;
    }
    if (!groups.has(title)) {
      groups.set(title, { title, order: uc.category_order ?? Infinity, useCases: [] });
    }
    groups.get(title)!.useCases.push(uc);
  }
  const columns = Array.from(groups.values()).sort((a, b) => a.order - b.order);
  if (columns.length && other.length) {
    columns.push({ title: 'Other', order: Infinity, useCases: other });
  }
  for (const col of columns) {
    col.useCases.sort((a, b) =>
      Number(!!b.is_certified) - Number(!!a.is_certified)
      || (a.display_order ?? Infinity) - (b.display_order ?? Infinity)
      || a.label.localeCompare(b.label),
    );
  }
  return columns;
}

export function OutcomeMapGrid(props: UseCaseGridProps) {
  const columns = useMemo(() => categorize(props.useCases), [props.useCases]);
  if (!columns.length) return <UseCaseCardGrid {...props} />;

  // Reset reveal limits for a different collection, not for new array instances.
  const collection = JSON.stringify(columns.map(col => col.useCases.map(uc => uc.value)));
  return <GroupedPicker key={collection} {...props} columns={columns} />;
}

function GroupedPicker({ columns, ...props }: UseCaseGridProps & { columns: Category[] }) {
  const [limits, setLimits] = useState<Record<string, number>>({});
  const selected = (uc: SelectOption) => uc.value === props.selectedUseCase;

  function page<T>(items: T[], selectedIndex: number, key: string, title?: string) {
    // Four categories fit comfortably on wide screens; don't gate just the last one.
    const initial = !title && items.length === 4 ? 4 : 3;
    const count = Math.min(items.length, limits[key] ?? Math.max(initial, selectedIndex + 1));
    const visible = items.slice(0, count);
    // Explicit collapse keeps a late selection in the last visible slot.
    if (selectedIndex >= count) visible[count - 1] = items[selectedIndex];
    const disclosure = items.length > initial && (
      <OutcomeMapDisclosure
        title={title}
        count={count}
        total={items.length}
        disabled={props.disabled}
        onChange={limit => setLimits(prev => ({ ...prev, [key]: limit }))}
      />
    );
    return { visible, disclosure };
  }

  const categories = page(columns, columns.findIndex(col => col.useCases.some(selected)), 'categories');
  const visibleColumns = categories.visible.map(col => {
    const cards = page(col.useCases, col.useCases.findIndex(selected), `cards:${col.useCases[0].value}`, col.title);
    return {
      title: col.title,
      useCases: cards.visible,
      total: col.useCases.length,
      disclosure: cards.disclosure,
    };
  });

  return <UseCaseRows {...props} columns={visibleColumns} moreColumns={categories.disclosure} />;
}
