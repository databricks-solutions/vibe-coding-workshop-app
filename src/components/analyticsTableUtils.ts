import type { AnalyticsRecentSession, AnalyticsUserActivity } from '../api/client';

export type SortDir = 'asc' | 'desc';

export type RecentSessionSortKey = 'user' | 'industry' | 'use_case' | 'path' | 'steps' | 'created';
export type UserActivitySortKey = 'user' | 'sessions' | 'steps' | 'best_score' | 'feedback';

function compareText(a: string, b: string, dir: SortDir): number {
  const aTrim = a.trim();
  const bTrim = b.trim();
  if (!aTrim && !bTrim) return 0;
  // Always keep blank/empty text values at the bottom regardless of sort direction.
  if (!aTrim) return 1;
  if (!bTrim) return -1;
  const cmp = aTrim.localeCompare(bTrim, undefined, { sensitivity: 'base' });
  return dir === 'asc' ? cmp : -cmp;
}

function compareNumber(a: number, b: number, dir: SortDir): number {
  return dir === 'asc' ? a - b : b - a;
}

function timestampOf(iso: string | null | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function filterAndSortRecentSessions(
  sessions: AnalyticsRecentSession[],
  opts: {
    levelFilter?: string | null;
    query?: string;
    sortKey: RecentSessionSortKey;
    sortDir: SortDir;
  },
): AnalyticsRecentSession[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  const filtered = sessions.filter((s) => {
    if (opts.levelFilter && s.workshop_level !== opts.levelFilter) return false;
    if (!q) return true;
    return (
      (s.display_name || '').toLowerCase().includes(q)
      || (s.industry_label || '').toLowerCase().includes(q)
      || (s.use_case_label || '').toLowerCase().includes(q)
      || (s.workshop_level_label || '').toLowerCase().includes(q)
    );
  });

  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (opts.sortKey) {
      case 'user':
        cmp = compareText(a.display_name || '', b.display_name || '', opts.sortDir);
        break;
      case 'industry':
        cmp = compareText(a.industry_label || '', b.industry_label || '', opts.sortDir);
        break;
      case 'use_case':
        cmp = compareText(a.use_case_label || '', b.use_case_label || '', opts.sortDir);
        break;
      case 'path':
        cmp = compareText(a.workshop_level_label || '', b.workshop_level_label || '', opts.sortDir);
        break;
      case 'steps':
        cmp = compareNumber(a.completed_count, b.completed_count, opts.sortDir);
        break;
      case 'created':
        cmp = compareNumber(timestampOf(a.created_at), timestampOf(b.created_at), opts.sortDir);
        break;
    }
    if (cmp !== 0) return cmp;
    // Stable tie-breaker: newest first, then session_id.
    const timeTie = timestampOf(b.created_at) - timestampOf(a.created_at);
    if (timeTie !== 0) return timeTie;
    return a.session_id.localeCompare(b.session_id);
  });

  return sorted;
}

export function filterAndSortUserActivity(
  users: AnalyticsUserActivity[],
  opts: {
    query?: string;
    sortKey: UserActivitySortKey;
    sortDir: SortDir;
  },
): AnalyticsUserActivity[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  const filtered = q
    ? users.filter(
        (u) =>
          (u.display_name || '').toLowerCase().includes(q)
          || (u.email || '').toLowerCase().includes(q),
      )
    : users;

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (opts.sortKey) {
      case 'user':
        cmp = compareText(a.display_name || a.email || '', b.display_name || b.email || '', opts.sortDir);
        break;
      case 'sessions':
        cmp = compareNumber(a.session_count, b.session_count, opts.sortDir);
        break;
      case 'steps':
        cmp = compareNumber(a.total_steps, b.total_steps, opts.sortDir);
        break;
      case 'best_score':
        cmp = compareNumber(a.best_score, b.best_score, opts.sortDir);
        break;
      case 'feedback':
        cmp = compareNumber(a.feedback_given, b.feedback_given, opts.sortDir);
        break;
    }
    if (cmp !== 0) return cmp;
    return (a.email || '').localeCompare(b.email || '');
  });
}

export function paginateRows<T>(
  rows: T[],
  page: number,
  pageSize: number,
): {
  items: T[];
  page: number;
  totalPages: number;
  start: number;
  end: number;
} {
  const safePageSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(rows.length / safePageSize));
  const clampedPage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (clampedPage - 1) * safePageSize;
  const items = rows.slice(startIdx, startIdx + safePageSize);
  const start = rows.length === 0 ? 0 : startIdx + 1;
  const end = rows.length === 0 ? 0 : startIdx + items.length;
  return { items, page: clampedPage, totalPages, start, end };
}
