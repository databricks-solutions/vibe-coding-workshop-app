import type { SelectOption } from '../../api/client';
import type { CollectionKind } from '../../api/library';

export const COLLECTION_KIND_ORDER: readonly CollectionKind[] = ['industry', 'function', 'solution'];

/**
 * Returns the first visible collection tab rendered by `IndustryTabs`, matching its
 * default kind ordering (`industry` -> `function` -> `solution`).
 */
export function firstVisibleCollection(industries: SelectOption[]): SelectOption | undefined {
  const all = industries.filter(i => i.value !== '');
  if (all.length === 0) return undefined;
  const kindOf = (o: SelectOption): CollectionKind => o.kind || 'industry';
  const firstKind = COLLECTION_KIND_ORDER.find(k => all.some(o => kindOf(o) === k)) ?? 'industry';
  return all.find(o => kindOf(o) === firstKind) ?? all[0];
}

/**
 * Default collapsed state for the Use Case Library sidebar groups.
 * Industries always starts expanded; other groups start collapsed unless deep-linking
 * directly to a collection in that group.
 */
export function defaultCollapsedGroups(activeKind?: CollectionKind): Record<CollectionKind, boolean> {
  return {
    industry: false,
    function: activeKind !== 'function',
    solution: activeKind !== 'solution',
  };
}
