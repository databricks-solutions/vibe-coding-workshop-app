import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndSortRecentSessions,
  filterAndSortUserActivity,
  paginateRows,
} from '../../src/components/analyticsTableUtils.ts';
import type { AnalyticsRecentSession, AnalyticsUserActivity } from '../../src/api/client.ts';

const SAMPLE_SESSIONS: AnalyticsRecentSession[] = [
  {
    session_id: 's1',
    display_name: 'Alice Rivera',
    industry_label: 'Retail',
    use_case_label: 'Demand Forecasting',
    workshop_level: 'apps_agent',
    workshop_level_label: 'Apps + Agent',
    completed_count: 5,
    created_at: '2026-08-10T10:00:00Z',
  },
  {
    session_id: 's2',
    display_name: 'Bob Chen',
    industry_label: 'CPG',
    use_case_label: 'Promo Lift',
    workshop_level: 'lakehouse',
    workshop_level_label: 'Lakehouse',
    completed_count: 9,
    created_at: '2026-08-14T15:30:00Z',
  },
  {
    session_id: 's3',
    display_name: 'Cara Singh',
    industry_label: '',
    use_case_label: '',
    workshop_level: 'apps_agent',
    workshop_level_label: 'Apps + Agent',
    completed_count: 2,
    created_at: '2026-08-12T08:00:00Z',
  },
];

const SAMPLE_USERS: AnalyticsUserActivity[] = [
  { email: 'alice@example.com', display_name: 'Alice Rivera', session_count: 3, total_steps: 14, best_score: 80, feedback_given: 2 },
  { email: 'bob@example.com', display_name: 'Bob Chen', session_count: 1, total_steps: 20, best_score: 95, feedback_given: 0 },
  { email: 'cara@example.com', display_name: 'Cara Singh', session_count: 5, total_steps: 10, best_score: 70, feedback_given: 4 },
];

describe('filterAndSortRecentSessions', () => {
  it('filters by workshop level and case-insensitive search query across columns', () => {
    const byLevel = filterAndSortRecentSessions(SAMPLE_SESSIONS, {
      levelFilter: 'apps_agent',
      sortKey: 'created',
      sortDir: 'desc',
    });
    assert.deepEqual(byLevel.map(s => s.session_id), ['s3', 's1']);

    const byUseCase = filterAndSortRecentSessions(SAMPLE_SESSIONS, {
      query: 'forecast',
      sortKey: 'created',
      sortDir: 'desc',
    });
    assert.deepEqual(byUseCase.map(s => s.session_id), ['s1']);

    const byPath = filterAndSortRecentSessions(SAMPLE_SESSIONS, {
      query: 'lakehouse',
      sortKey: 'created',
      sortDir: 'desc',
    });
    assert.deepEqual(byPath.map(s => s.session_id), ['s2']);
  });

  it('sorts numeric steps and timestamps correctly', () => {
    const byStepsDesc = filterAndSortRecentSessions(SAMPLE_SESSIONS, {
      sortKey: 'steps',
      sortDir: 'desc',
    });
    assert.deepEqual(byStepsDesc.map(s => s.session_id), ['s2', 's1', 's3']);

    const byCreatedAsc = filterAndSortRecentSessions(SAMPLE_SESSIONS, {
      sortKey: 'created',
      sortDir: 'asc',
    });
    assert.deepEqual(byCreatedAsc.map(s => s.session_id), ['s1', 's3', 's2']);
  });

  it('keeps empty text values at the bottom for both asc and desc sorts', () => {
    const asc = filterAndSortRecentSessions(SAMPLE_SESSIONS, {
      sortKey: 'industry',
      sortDir: 'asc',
    });
    assert.deepEqual(asc.map(s => s.session_id), ['s2', 's1', 's3']);

    const desc = filterAndSortRecentSessions(SAMPLE_SESSIONS, {
      sortKey: 'industry',
      sortDir: 'desc',
    });
    assert.deepEqual(desc.map(s => s.session_id), ['s1', 's2', 's3']);
  });
});

describe('filterAndSortUserActivity', () => {
  it('filters by name or email and sorts by metrics', () => {
    const byEmail = filterAndSortUserActivity(SAMPLE_USERS, {
      query: 'BOB@EXAMPLE',
      sortKey: 'best_score',
      sortDir: 'desc',
    });
    assert.deepEqual(byEmail.map(u => u.email), ['bob@example.com']);

    const bySessionsDesc = filterAndSortUserActivity(SAMPLE_USERS, {
      sortKey: 'sessions',
      sortDir: 'desc',
    });
    assert.deepEqual(bySessionsDesc.map(u => u.email), ['cara@example.com', 'alice@example.com', 'bob@example.com']);

    const byUserAsc = filterAndSortUserActivity(SAMPLE_USERS, {
      sortKey: 'user',
      sortDir: 'asc',
    });
    assert.deepEqual(byUserAsc.map(u => u.email), ['alice@example.com', 'bob@example.com', 'cara@example.com']);
  });
});

describe('paginateRows', () => {
  it('clamps out-of-range pages and computes start/end bounds', () => {
    const rows = Array.from({ length: 25 }, (_, i) => i + 1);
    const p1 = paginateRows(rows, 1, 10);
    assert.deepEqual({ page: p1.page, totalPages: p1.totalPages, start: p1.start, end: p1.end, len: p1.items.length }, {
      page: 1, totalPages: 3, start: 1, end: 10, len: 10,
    });

    const pOverflow = paginateRows(rows, 99, 10);
    assert.deepEqual({ page: pOverflow.page, start: pOverflow.start, end: pOverflow.end, len: pOverflow.items.length }, {
      page: 3, start: 21, end: 25, len: 5,
    });

    const empty = paginateRows([], 1, 10);
    assert.deepEqual({ page: empty.page, totalPages: empty.totalPages, start: empty.start, end: empty.end }, {
      page: 1, totalPages: 1, start: 0, end: 0,
    });
  });
});
