import { useState, useEffect, useMemo, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  ThumbsUp,
  ThumbsDown,
  Search,
  X,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  SkipForward,
} from 'lucide-react';
import { PageHeader, Disclosure } from './layout/PageHeader';
import { apiClient } from '../api/client';
import type {
  IdeasSummary,
  AnalyticsData,
  AnalyticsStepCount,
  AnalyticsChapterFeedback,
  AnalyticsFeedbackDetail,
  AnalyticsUserActivity,
  AnalyticsRecentSession,
} from '../api/client';
import { ALL_STEPS } from '../constants/workflowSections';
import { CHAPTERS } from '../constants/scoring';
import { stepsFor } from './journeykit/engine/types';
import {
  filterAndSortRecentSessions,
  filterAndSortUserActivity,
  paginateRows,
  type RecentSessionSortKey,
  type UserActivitySortKey,
  type SortDir,
} from './analyticsTableUtils';

const VIEWS = [
  { id: 'overview', label: 'Overview' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'chapter-feedback', label: 'Chapter Feedback' },
  { id: 'users', label: 'User Activity' },
  { id: 'ideas', label: 'Ideas' },
] as const;

const STEP_LABELS: Record<number, string> = Object.fromEntries(
  Object.entries(ALL_STEPS).map(([n, s]) => [Number(n), s.title]),
);

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function Metrics({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="border-b border-border pb-5">
      <h2 className="mb-3 text-ui-base font-semibold">{title}</h2>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">{children}</dl>
    </section>
  );
}

function Metric({ label, value, detail }: { label: string; value: number | string; detail?: string }) {
  return (
    <div>
      <dt className="text-ui-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-ui-3xl font-semibold tabular-nums">{value}</dd>
      {detail && <dd className="mt-1 text-ui-xs text-muted-foreground">{detail}</dd>}
    </div>
  );
}

function HorizontalBarList({
  title,
  subtitle,
  items,
  emptyMessage,
  scale,
}: {
  title: string;
  subtitle: string;
  items: { label: string; count: number }[];
  emptyMessage: string;
  scale?: number;
}) {
  const maxCount = Math.max(1, scale ?? 0, ...items.map(i => i.count));

  return (
    <div className="min-w-0">
      <h3 className="text-ui-base font-semibold mb-1">{title}</h3>
      <p className="text-ui-sm text-muted-foreground mb-4">{items.length ? subtitle : emptyMessage}</p>
      <div className="space-y-2.5">
        {items.map((item, idx) => (
          <div key={item.label}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-ui-sm font-medium [overflow-wrap:anywhere]">
                {idx + 1}. {item.label}
              </span>
              <span className="text-ui-xs font-semibold text-muted-foreground tabular-nums ml-2 shrink-0">
                {item.count}
              </span>
            </div>
            <div className="h-[0.375rem] rounded-full overflow-hidden bg-secondary">
              <div
                className="h-full bg-primary/60 rounded-full"
                style={{ width: `${(item.count / maxCount) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ChapterProgressChart({
  stepCounts,
  totalSessions,
}: {
  stepCounts: AnalyticsStepCount[];
  totalSessions: number;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const stepMap = useMemo(() => {
    const m: Record<number, AnalyticsStepCount> = {};
    for (const sc of stepCounts) m[sc.step_number] = sc;
    return m;
  }, [stepCounts]);

  const toggle = (ch: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(ch)) next.delete(ch);
      else next.add(ch);
      return next;
    });

  return (
    <section>
      <h2 className="text-ui-base font-semibold mb-1">Step Completion by Chapter</h2>
      <p className="text-ui-sm text-muted-foreground mb-4">
        {stepCounts.length
          ? 'Completed and skipped steps across all sessions, including paths that omit steps. Expand a chapter for details.'
          : 'No completed or skipped steps reported.'}
      </p>
      {stepCounts.length > 0 && <div className="grid gap-x-8 gap-y-3 lg:grid-cols-2">
        {Object.entries(CHAPTERS).map(([chapterName, chapterInfo]) => {
          const chSteps = Array.from(chapterInfo.steps);
          const completedTotal = chSteps.reduce(
            (sum, s) => sum + (stepMap[s]?.completed ?? 0),
            0,
          );
          const skippedTotal = chSteps.reduce(
            (sum, s) => sum + (stepMap[s]?.skipped ?? 0),
            0,
          );
          const maxPossible = chSteps.length * totalSessions;
          const completedPct = maxPossible > 0 ? (completedTotal / maxPossible) * 100 : 0;
          const skippedPct = maxPossible > 0 ? (skippedTotal / maxPossible) * 100 : 0;
          const isOpen = expanded.has(chapterName);

          return (
            <div key={chapterName}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggle(chapterName)}
                className="w-full text-left py-1"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="flex items-center gap-1.5 text-ui-sm font-semibold text-foreground">
                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    {chapterInfo.display}
                  </span>
                  <div className="flex items-center gap-2 text-ui-xs text-muted-foreground tabular-nums">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 size={13} aria-hidden className="text-success" />
                      {completedTotal}<span className="sr-only"> completed</span>
                    </span>
                    {skippedTotal > 0 && (
                      <span className="flex items-center gap-1">
                        <SkipForward size={13} aria-hidden className="text-warning" />
                        {skippedTotal}<span className="sr-only"> skipped</span>
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex gap-0.5 h-[0.375rem] rounded-full overflow-hidden bg-secondary">
                  {completedPct > 0 && (
                    <div
                      className="h-full bg-success/80 rounded-l-full"
                      style={{ width: `${completedPct}%` }}
                    />
                  )}
                  {skippedPct > 0 && (
                    <div
                      className="h-full bg-warning/70"
                      style={{ width: `${skippedPct}%` }}
                    />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="mt-2 ml-5 space-y-2 pb-1">
                  {chSteps.map((stepNum) => {
                    const sc = stepMap[stepNum];
                    const c = sc?.completed ?? 0;
                    const sk = sc?.skipped ?? 0;
                    const cPct = totalSessions > 0 ? (c / totalSessions) * 100 : 0;
                    const sPct = totalSessions > 0 ? (sk / totalSessions) * 100 : 0;
                    return (
                      <div key={stepNum}>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-ui-xs text-muted-foreground">
                            {stepNum}. {STEP_LABELS[stepNum] || `Step ${stepNum}`}
                          </span>
                          <div className="ml-2 shrink-0 flex items-center gap-2 text-ui-xs tabular-nums">
                            <span>{c} done</span>
                            {sk > 0 && <span>{sk} skipped</span>}
                          </div>
                        </div>
                        <div className="flex gap-0.5 h-[0.25rem] rounded-full overflow-hidden bg-secondary">
                          {cPct > 0 && (
                            <div
                              className="h-full bg-success/80 rounded-l-full"
                              style={{ width: `${cPct}%` }}
                            />
                          )}
                          {sPct > 0 && (
                            <div
                              className="h-full bg-warning/70"
                              style={{ width: `${sPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>}
    </section>
  );
}

function ChapterFeedbackChart({ data }: { data: AnalyticsChapterFeedback[] }) {
  if (data.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center">
        <p className="text-ui-base text-muted-foreground">No chapter feedback yet.</p>
      </div>
    );
  }

  const maxTotal = Math.max(...data.map((d) => d.up + d.down), 1);

  return (
    <div>
      <h2 className="text-ui-base font-semibold mb-1">Chapter Feedback · All time</h2>
      <p className="text-ui-sm text-muted-foreground mb-4">Positive and negative ratings at each chapter milestone.</p>
      <div className="space-y-3">
        {data.map((item) => {
          const upPct = (item.up / maxTotal) * 100;
          const downPct = (item.down / maxTotal) * 100;
          return (
            <div key={item.chapter}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-ui-sm font-medium [overflow-wrap:anywhere]">
                  {item.chapter}
                </span>
                <div className="ml-2 flex items-center gap-3 text-ui-sm tabular-nums">
                  <span className="flex items-center gap-1">
                    <ThumbsUp size={14} aria-hidden /> {item.up}<span className="sr-only"> positive</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <ThumbsDown size={14} aria-hidden /> {item.down}<span className="sr-only"> negative</span>
                  </span>
                </div>
              </div>
              <div className="flex gap-0.5 h-[0.375rem] rounded-full overflow-hidden bg-secondary">
                {upPct > 0 && (
                  <div
                    className="h-full bg-success/80 rounded-l-full"
                    style={{ width: `${upPct}%` }}
                  />
                )}
                {downPct > 0 && (
                  <div
                    className="h-full bg-destructive/80 rounded-r-full"
                    style={{ width: `${downPct}%` }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TopContributors({ users }: { users: AnalyticsUserActivity[] }) {
  return (
    <Disclosure title="Top Contributors" summary="Best session scores · All time">
      <div className="space-y-2.5">
        {users.slice(0, 8).map((u, idx) => (
          <div key={u.email} className="flex items-center gap-3">
            <span className="w-5 text-right text-ui-sm font-bold text-muted-foreground tabular-nums">
              {idx + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-ui-base font-medium [overflow-wrap:anywhere]">
                {u.display_name}
              </div>
            </div>
            <div className="text-ui-sm font-medium text-muted-foreground tabular-nums shrink-0">
              {u.best_score} pts · {u.session_count} {u.session_count === 1 ? 'session' : 'sessions'}
            </div>
          </div>
        ))}
      </div>
    </Disclosure>
  );
}

function SortableHeader<K extends string>({
  label,
  sortKey,
  activeKey,
  sortDir,
  onSort,
  align = 'left',
  size = 'sm',
}: {
  label: string;
  sortKey: K;
  activeKey: K;
  sortDir: SortDir;
  onSort: (key: K) => void;
  align?: 'left' | 'center';
  size?: 'sm' | 'md';
}) {
  const isActive = activeKey === sortKey;
  const ariaSort: 'ascending' | 'descending' | 'none' = isActive
    ? sortDir === 'asc'
      ? 'ascending'
      : 'descending'
    : 'none';
  const Icon = isActive ? (sortDir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th
      aria-sort={ariaSort}
      className={`px-5 ${size === 'md' ? 'py-3 text-ui-xs' : 'py-2.5 text-ui-2xs'} font-bold uppercase tracking-[0.06em] ${
        align === 'center' ? 'text-center' : 'text-left'
      } ${isActive ? 'text-foreground' : 'text-muted-foreground'}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1.5 hover:text-foreground transition-colors ${
          align === 'center' ? 'justify-center' : ''
        }`}
      >
        <span>{label}</span>
        <Icon className={`h-3 w-3 ${isActive ? 'text-primary' : 'opacity-45'}`} />
      </button>
    </th>
  );
}

function TablePagination({
  page,
  totalPages,
  start,
  end,
  total,
  label,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  start: number;
  end: number;
  total: number;
  label: string;
  onPageChange: (next: number) => void;
}) {
  if (total === 0) return null;
  return (
    <div className="px-5 py-2.5 border-t border-border bg-secondary/20 flex flex-wrap items-center justify-between gap-2 text-ui-xs text-muted-foreground">
      <span className="tabular-nums">
        Showing <span className="font-semibold text-foreground">{start}–{end}</span> of{' '}
        <span className="font-semibold text-foreground">{total}</span> {label}
      </span>
      {totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-card text-foreground hover:bg-secondary disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <span className="px-2 tabular-nums">
            Page {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-card text-foreground hover:bg-secondary disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

const RECENT_DEFAULT_DIR: Record<RecentSessionSortKey, SortDir> = {
  user: 'asc',
  industry: 'asc',
  use_case: 'asc',
  path: 'asc',
  steps: 'desc',
  created: 'desc',
};

const RECENT_PAGE_SIZE = 10;

function RecentActivityTable({ sessions }: { sessions: AnalyticsRecentSession[] }) {
  const [levelFilter, setLevelFilter] = useState('');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<RecentSessionSortKey>('created');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [page, setPage] = useState(1);

  // by_level covers all time. Only offer levels present in this table's window.
  const { rows, levels } = useMemo(() => {
    const levels = new Map<string, string>();
    const rows = sessions.map(session => {
      const level = session.workshop_level || 'unknown';
      const label = session.workshop_level_label || session.workshop_level || 'Unknown';
      levels.set(level, label);
      return { ...session, workshop_level: level, workshop_level_label: label };
    });
    return { rows, levels };
  }, [sessions]);

  const visible = useMemo(
    () => filterAndSortRecentSessions(rows, { levelFilter, query, sortKey, sortDir }),
    [rows, levelFilter, query, sortKey, sortDir],
  );

  const { items: pageRows, page: currentPage, totalPages, start, end } = useMemo(
    () => paginateRows(visible, page, RECENT_PAGE_SIZE),
    [visible, page],
  );

  const handleSort = (key: RecentSessionSortKey) => {
    setPage(1);
    if (key === sortKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(RECENT_DEFAULT_DIR[key]);
    }
  };

  const handleQueryChange = (next: string) => {
    setQuery(next);
    setPage(1);
  };

  const hasFilters = Boolean(levelFilter || query.trim());

  return (
    <section aria-labelledby="recent-activity" className="border-t border-border pt-5">
      <div className="flex flex-wrap items-end gap-3 mb-3">
        <div className="mr-auto">
          <h2 id="recent-activity" className="text-ui-base font-semibold">Recent Activity</h2>
          <p className="text-ui-sm text-muted-foreground">
            Search and level apply only to the latest 500 sessions.
          </p>
        </div>
        <label className="flex w-full items-center gap-2 text-ui-sm sm:w-auto">
          Level
          <select
            value={levelFilter}
            onChange={(event) => {
              setLevelFilter(event.target.value);
              setPage(1);
            }}
            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-2 text-ui-sm sm:max-w-52"
          >
            <option value="">All levels</option>
            {Array.from(levels, ([level, label]) => <option key={level} value={level}>{label}</option>)}
          </select>
        </label>
        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="User, industry, use case or level"
            aria-label="Search recent activity"
            className="w-full rounded-lg border border-border bg-background pl-8 pr-7 py-2 text-ui-sm placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleQueryChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      {hasFilters && (
        <div className="flex items-center justify-between gap-3 pb-3 text-ui-sm">
          <span role="status">{visible.length} of {sessions.length} recent sessions match</span>
          <button
            type="button"
            onClick={() => {
              setLevelFilter('');
              handleQueryChange('');
            }}
            className="text-primary hover:underline font-medium"
          >
            Clear filters
          </button>
        </div>
      )}
      {visible.length === 0 ? (
        <div className="px-5 py-6 text-center text-ui-sm text-muted-foreground">
          {hasFilters ? 'No recent sessions match these filters.' : 'No recent sessions reported.'}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto" tabIndex={0}>
            <table aria-label="Recent sessions" className="w-full text-left">
              <thead>
                <tr className="border-b border-border">
                  <SortableHeader
                    label="User"
                    sortKey="user"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                  <SortableHeader
                    label="Industry"
                    sortKey="industry"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                  <SortableHeader
                    label="Use Case"
                    sortKey="use_case"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                  <SortableHeader
                    label="Level"
                    sortKey="path"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                  <SortableHeader
                    label="Steps"
                    sortKey="steps"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                    align="center"
                  />
                  <SortableHeader
                    label="Created"
                    sortKey="created"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pageRows.map((s) => (
                  <tr
                    key={s.session_id}
                    className="hover:bg-secondary/30 transition-colors duration-150"
                  >
                    <td className="px-5 py-2.5 text-ui-sm font-medium text-foreground">
                      {s.display_name}
                    </td>
                    <td className="px-5 py-2.5 text-ui-sm text-muted-foreground">
                      {s.industry_label || '—'}
                    </td>
                    <td className="px-5 py-2.5 text-ui-sm text-muted-foreground min-w-36 max-w-72 [overflow-wrap:anywhere]">
                      {s.use_case_label || '—'}
                    </td>
                    <td className="px-5 py-2.5">
                      <span className="text-ui-sm text-muted-foreground">
                        {s.workshop_level_label}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 text-center text-ui-sm font-medium text-muted-foreground tabular-nums">
                      {s.completed_count}
                    </td>
                    <td className="px-5 py-2.5 text-ui-xs text-muted-foreground">
                      {s.created_at ? new Date(s.created_at).toLocaleDateString() : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={currentPage}
            totalPages={totalPages}
            start={start}
            end={end}
            total={visible.length}
            label="sessions"
            onPageChange={setPage}
          />
        </>
      )}
    </section>
  );
}

function FeedbackList({
  items,
  searchTerm,
}: {
  items: AnalyticsFeedbackDetail[];
  searchTerm: string;
}) {
  const filtered = useMemo(() => {
    const lower = searchTerm.trim().toLowerCase();
    if (!lower) return items;
    return items.filter(
      (item) =>
        item.feedback_comment?.toLowerCase().includes(lower) ||
        item.display_name?.toLowerCase().includes(lower) ||
        item.industry_label?.toLowerCase().includes(lower) ||
        item.use_case_label?.toLowerCase().includes(lower),
    );
  }, [items, searchTerm]);

  if (filtered.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
        <p className="text-ui-md text-muted-foreground">
          {items.length === 0 ? 'No feedback entries reported.' : 'No results match your search.'}
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border border-t border-border">
      {filtered.map((item, idx) => (
        <div
          key={`${item.session_id}-${idx}`}
          className="py-4 [overflow-wrap:anywhere]"
        >
          <div className="flex flex-col sm:flex-row items-start justify-between gap-2 sm:gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="inline-flex items-center gap-1 text-ui-sm font-medium">
                  {item.feedback_rating === 'thumbs_down'
                    ? <><ThumbsDown size={14} aria-hidden /> Negative</>
                    : item.feedback_rating === 'thumbs_up'
                      ? <><ThumbsUp size={14} aria-hidden /> Positive</>
                      : 'Other rating'}
                </span>
                {(item.industry_label || item.use_case_label) && (
                  <span className="text-ui-xs text-muted-foreground">
                    {[item.industry_label, item.use_case_label].filter(Boolean).join(' · ')}
                  </span>
                )}
              </div>
              {item.feedback_comment && (
                <p className="text-ui-base text-foreground leading-relaxed mt-1">
                  &ldquo;{item.feedback_comment}&rdquo;
                </p>
              )}
            </div>
            <div className="sm:text-right sm:max-w-[35%]">
              <div className="text-ui-sm font-medium text-muted-foreground">
                {item.display_name}
              </div>
              <div className="text-ui-xs text-muted-foreground">
                {item.created_at && `Session created ${new Date(item.created_at).toLocaleDateString()}`}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

const USER_ACTIVITY_DEFAULT_DIR: Record<UserActivitySortKey, SortDir> = {
  user: 'asc',
  sessions: 'desc',
  steps: 'desc',
  best_score: 'desc',
  feedback: 'desc',
};

const USER_ACTIVITY_PAGE_SIZE = 20;

function UserActivityTable({ users }: { users: AnalyticsUserActivity[] }) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<UserActivitySortKey>('best_score');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [page, setPage] = useState(1);

  const visible = useMemo(
    () => filterAndSortUserActivity(users, { query, sortKey, sortDir }),
    [users, query, sortKey, sortDir],
  );

  const { items: pageRows, page: currentPage, totalPages, start, end } = useMemo(
    () => paginateRows(visible, page, USER_ACTIVITY_PAGE_SIZE),
    [visible, page],
  );

  const handleSort = (key: UserActivitySortKey) => {
    setPage(1);
    if (key === sortKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(USER_ACTIVITY_DEFAULT_DIR[key]);
    }
  };

  const handleQueryChange = (next: string) => {
    setQuery(next);
    setPage(1);
  };

  if (users.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
        <p className="text-ui-md text-muted-foreground">No user activity data yet.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="pb-3 border-b border-border flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-ui-base font-semibold">User Activity · All time</h2>
          <p className="text-ui-sm text-muted-foreground">
            {query.trim()
              ? `${visible.length} matching of ${users.length} users`
              : `${users.length} users with sessions`}
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Search by name or email..."
            aria-label="Search users"
            className="w-full rounded-lg border border-border bg-background pl-8 pr-7 py-2 text-ui-sm placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleQueryChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      {visible.length === 0 ? (
        <div className="px-5 py-8 text-center text-ui-sm text-muted-foreground [overflow-wrap:anywhere]">
          No users match <span className="font-semibold">"{query.trim()}"</span>.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto" tabIndex={0}>
            <table aria-label="User activity" className="w-full text-left">
              <thead>
                <tr className="border-b border-border bg-secondary/50">
                  <SortableHeader
                    label="User"
                    sortKey="user"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                    size="md"
                  />
                  <SortableHeader
                    label="Sessions"
                    sortKey="sessions"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                    align="center"
                    size="md"
                  />
                  <SortableHeader
                    label="Steps"
                    sortKey="steps"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                    align="center"
                    size="md"
                  />
                  <SortableHeader
                    label="Best Score"
                    sortKey="best_score"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                    align="center"
                    size="md"
                  />
                  <SortableHeader
                    label="Feedback"
                    sortKey="feedback"
                    activeKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                    align="center"
                    size="md"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pageRows.map((u) => (
                  <tr
                    key={u.email}
                    className="hover:bg-secondary/30 transition-colors duration-150"
                  >
                    <td className="px-5 py-3">
                      <div className="text-ui-base font-semibold text-foreground">
                        {u.display_name}
                      </div>
                      <div className="text-ui-xs text-muted-foreground">{u.email}</div>
                    </td>
                    <td className="px-5 py-3 text-center text-ui-base font-medium text-muted-foreground tabular-nums">
                      {u.session_count}
                    </td>
                    <td className="px-5 py-3 text-center text-ui-base font-medium text-muted-foreground tabular-nums">
                      {u.total_steps}
                    </td>
                    <td className="px-5 py-3 text-center text-ui-base font-medium text-muted-foreground tabular-nums">
                      {u.best_score}
                    </td>
                    <td className="px-5 py-3 text-center text-ui-base font-medium text-muted-foreground tabular-nums">
                      {u.feedback_given}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={currentPage}
            totalPages={totalPages}
            start={start}
            end={end}
            total={visible.length}
            label="users"
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Dashboard
// ---------------------------------------------------------------------------

function Overview({ data }: { data: AnalyticsData }) {
  const { summary, usage, by_level } = data;
  const levelTotal = by_level.reduce((sum, item) => sum + item.count, 0);
  return (
    <>
      <Metrics title="Participation · All time">
        <Metric label="Users" value={summary.total_users} detail="Distinct session creators" />
        <Metric label="Sessions" value={summary.total_sessions} detail={`${usage.saved_sessions} named sessions`} />
        <Metric label="Average steps" value={summary.total_sessions ? usage.avg_steps_per_session : '—'} detail="Completed per session" />
        <Metric label="Average score" value={summary.total_sessions ? usage.avg_score : '—'} detail="Points per scored session" />
      </Metrics>
      {summary.total_sessions === 0 ? (
        <p className="text-ui-base text-muted-foreground">No workshop sessions reported.</p>
      ) : (
        <>
          <ChapterProgressChart stepCounts={data.step_completion_counts} totalSessions={summary.total_sessions} />
          <RecentActivityTable sessions={data.recent_sessions} />
          <Disclosure title="Session breakdown" summary="All time · Levels, industries and use cases">
            <p className="mb-5 text-ui-sm text-muted-foreground">
              {usage.total_prompts_generated} prompts generated · {usage.prereqs_completed} sessions with prerequisites completed
            </p>
            <div className="grid gap-6 lg:grid-cols-3">
              <HorizontalBarList
                title="Workshop levels"
                subtitle="Sessions and share of all levels"
                items={by_level.map(({ label, count }) => ({
                  label: levelTotal ? `${label} (${Math.round(count / levelTotal * 100)}%)` : label,
                  count,
                }))}
                scale={levelTotal}
                emptyMessage="No levels reported."
              />
              <HorizontalBarList
                title="Industries"
                subtitle="Top 10 by session count"
                items={data.by_industry.map(({ industry, count }) => ({ label: industry, count }))}
                emptyMessage="No industries reported."
              />
              <HorizontalBarList
                title="Use cases"
                subtitle="Top 10 by session count"
                items={data.by_use_case.map(({ use_case, count }) => ({ label: use_case, count }))}
                emptyMessage="No use cases reported."
              />
            </div>
          </Disclosure>
        </>
      )}
    </>
  );
}

function Feedback({ data }: { data: AnalyticsData }) {
  const [searchTerm, setSearchTerm] = useState('');
  const { total_feedback, positive_count, negative_count } = data.summary;
  return (
    <>
      <Metrics title="Session feedback · All time">
        <Metric label="Ratings" value={total_feedback} />
        <Metric label="Positive" value={positive_count} />
        <Metric label="Negative" value={negative_count} />
        <Metric label="Positive share" value={total_feedback ? `${Math.round(positive_count / total_feedback * 100)}%` : '—'} />
      </Metrics>
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-ui-base font-semibold">Recent feedback</h2>
            <p className="text-ui-sm text-muted-foreground">
              Search covers the latest 100 feedback entries by session creation date.
            </p>
          </div>
          <input
            type="search"
            aria-label="Search feedback"
            value={searchTerm}
            onChange={event => setSearchTerm(event.target.value)}
            placeholder="Search feedback…"
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-ui-sm placeholder:text-muted-foreground sm:w-64"
          />
        </div>
        <FeedbackList items={data.feedback_details} searchTerm={searchTerm} />
      </section>
    </>
  );
}

function Ideas({ ideas }: { ideas: IdeasSummary }) {
  if (!ideas.total) {
    return <p className="text-ui-base text-muted-foreground">No saved ideas with approved steps reported.</p>;
  }
  const buildBriefs = ideas.funnel.insights.brief ?? 0;
  const briefs = (ideas.funnel.ideate.brief ?? 0) + buildBriefs;
  return (
    <>
      <Metrics title="Saved ideas with approved steps">
        <Metric label="Ideas" value={ideas.total} detail={`${ideas.byMode.ideate} Idea Studio · ${ideas.byMode.insights} Idea-to-Build`} />
        <Metric label="Brief step approved" value={briefs} detail={`${Math.round(briefs / ideas.total * 100)}% of ideas`} />
        <Metric label="Average quality" value={ideas.avgQuality ?? '—'} detail={`Out of ${ideas.qualityMax} · ${ideas.scored} scored`} />
        <Metric label="Idea-to-Build briefs" value={buildBriefs} detail="Brief step approved" />
      </Metrics>
      <div className="grid gap-6 lg:grid-cols-2">
        {(['ideate', 'insights'] as const).map(mode => (
          <HorizontalBarList
            key={mode}
            title={mode === 'ideate' ? 'Idea Studio Funnel' : 'Idea-to-Build Funnel'}
            subtitle={`Approvals per step across ${ideas.byMode[mode]} ideas`}
            scale={ideas.byMode[mode]}
            items={ideas.byMode[mode] ? stepsFor(mode).map(step => ({
              label: step.optional ? `${step.label} (optional)` : step.label,
              count: ideas.funnel[mode][step.key] ?? 0,
            })) : []}
            emptyMessage="No ideas in this path."
          />
        ))}
      </div>
    </>
  );
}

async function loadWorkshop() {
  const data = await apiClient.getAnalytics();
  if (!data?.summary || !data.usage || ![
    data.by_industry, data.by_use_case, data.by_level, data.step_completion_counts,
    data.recent_sessions, data.chapter_feedback, data.user_activity, data.feedback_details,
  ].every(Array.isArray)) {
    throw new Error('Incomplete workshop analytics');
  }
  return data;
}

async function loadIdeas() {
  const data = await apiClient.ideasSummary();
  if (!Number.isFinite(data?.total) || !data.byMode || !data.funnel?.ideate || !data.funnel.insights) {
    throw new Error('Incomplete idea analytics');
  }
  return data;
}

// Keep the two endpoints independent: retrying one must not reset the other's tables.
function useReport<T>(load: () => Promise<T>, label: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    load().then(
      result => { if (current) setData(result); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [load, attempt]);

  const retry = () => {
    setFailed(false);
    setAttempt(previous => previous + 1);
  };
  const status = failed ? (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-ui-base">
      Could not load {label}.
      <button type="button" onClick={retry} className="rounded-lg border border-border px-3 py-2 font-medium hover:bg-secondary">
        Retry
      </button>
    </div>
  ) : (
    <p role="status" className="text-ui-base text-muted-foreground">Loading {label}…</p>
  );
  return { data, status };
}

export function AnalyticsDashboard({ onOpenMobileNav }: { onOpenMobileNav?: () => void }) {
  // Keep reports linkable without losing local table state on Back.
  const { search, hash } = useLocation();
  const activeView = VIEWS.find(view => `#${view.id}` === hash)?.id ?? 'overview';
  const { data, status } = useReport(loadWorkshop, 'workshop analytics');
  const { data: ideas, status: ideasStatus } = useReport(loadIdeas, 'idea analytics');
  const panels = {
    overview: data ? <Overview data={data} /> : status,
    feedback: data ? <Feedback data={data} /> : status,
    'chapter-feedback': data ? <ChapterFeedbackChart data={data.chapter_feedback} /> : status,
    users: data ? (
      <>
        <UserActivityTable users={data.user_activity} />
        {data.user_activity.length > 0 && <TopContributors users={data.user_activity} />}
      </>
    ) : status,
    ideas: ideas ? <Ideas ideas={ideas} /> : ideasStatus,
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <PageHeader
        title="Analytics"
        onOpenMobileNav={onOpenMobileNav}
        actions={<Link to="/" className="text-ui-sm text-muted-foreground hover:text-foreground">Home</Link>}
      >
        <nav aria-label="Analytics views" className="flex flex-wrap gap-x-4 md:gap-x-6">
          {VIEWS.map(({ id, label }) => (
            <Link
              key={id}
              to={{ search, hash: id === 'overview' ? '' : `#${id}` }}
              aria-current={activeView === id ? 'page' : undefined}
              className={`border-b-2 py-2.5 text-ui-sm font-medium ${
                activeView === id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </PageHeader>

      {/* Separate scroll areas retain position, filters, sorting and expansions on Back. */}
      {VIEWS.map(({ id, label }) => (
        <section key={id} aria-label={label} hidden={id !== activeView} className="h-full min-h-0 overflow-y-auto bg-background">
          <div className="max-w-7xl space-y-6 px-4 py-5 md:px-6">{panels[id]}</div>
        </section>
      ))}
    </div>
  );
}
