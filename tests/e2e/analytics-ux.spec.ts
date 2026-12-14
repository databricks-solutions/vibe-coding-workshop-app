import { expect, test } from '@playwright/test';
import type { AnalyticsData, IdeasSummary } from '../../src/api/client';

const workshop: AnalyticsData = {
  summary: { total_sessions: 601, total_users: 2, total_feedback: 1, positive_count: 1, negative_count: 0 },
  usage: { avg_steps_per_session: 1, prereqs_completed: 0, total_prompts_generated: 601, saved_sessions: 0, avg_score: 10 },
  by_industry: [{ industry: 'Retail', count: 601 }],
  by_use_case: [{ use_case: 'Forecasting', count: 601 }],
  by_level: [
    { level: 'lakehouse', label: 'Lakehouse', count: 499 },
    { level: 'legacy', label: 'Earlier path', count: 101 },
    { level: 'apps_agent', label: 'Apps + Agent', count: 1 },
  ],
  step_completion_counts: [{ step_number: 1, completed: 601, skipped: 0 }],
  recent_sessions: Array.from({ length: 500 }, (_, index) => ({
    session_id: `session-${index}`,
    display_name: index === 0 ? 'Alice Rivera' : 'Bob Chen',
    industry_label: 'Retail',
    use_case_label: 'Forecasting',
    workshop_level: index === 0 ? 'apps_agent' : 'lakehouse',
    workshop_level_label: index === 0 ? 'Apps + Agent' : 'Lakehouse',
    completed_count: 1,
    created_at: new Date(Date.UTC(2026, 10, 1, 0, -index)).toISOString(),
  })),
  chapter_feedback: [{ chapter: 'Foundation', up: 1, down: 0 }],
  user_activity: [
    { email: 'alice@example.com', display_name: 'Alice Rivera', session_count: 1, total_steps: 1, best_score: 10, feedback_given: 0 },
    { email: 'bob@example.com', display_name: 'Bob Chen', session_count: 600, total_steps: 600, best_score: 10, feedback_given: 1 },
  ],
  feedback_details: [{
    session_id: 'session-1', display_name: 'Bob Chen', feedback_rating: 'thumbs_up',
    feedback_comment: 'Helpful examples', industry_label: 'Retail', use_case_label: 'Forecasting',
    created_at: '2026-10-31T23:59:00Z',
  }],
};

const ideas: IdeasSummary = {
  total: 1, byMode: { ideate: 0, insights: 1 }, scored: 0, avgQuality: null, qualityMax: 600,
  funnel: { ideate: {}, insights: { spark: 1, brief: 1 } },
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { detail: 'Offline' } }));
  await page.route('**/api/admin/analytics', route => route.fulfill({ json: workshop }));
  await page.route('**/api/ideate/ideas-summary', route => route.fulfill({ json: ideas }));
});

test('level filters only recent sessions and survives switching views and Back', async ({ page }) => {
  await page.goto('/analytics');
  const nav = page.getByRole('navigation', { name: 'Analytics views' });
  const recent = page.getByRole('region', { name: 'Recent Activity' });
  const level = recent.getByRole('combobox', { name: 'Level' });
  const search = recent.getByRole('textbox', { name: 'Search recent activity' });
  const table = recent.getByRole('table');
  await expect(table).toContainText('Bob Chen');
  await expect(level.getByRole('option', { name: 'Earlier path' })).toHaveCount(0);
  await search.fill('Retail');
  await recent.getByRole('button', { name: 'Next' }).click();
  await level.selectOption({ label: 'Apps + Agent' });
  await expect(nav.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  await expect(nav).toBeInViewport();
  await expect(table).toContainText('Alice Rivera');
  await expect(table).not.toContainText('Bob Chen');
  await expect(recent.getByRole('status')).toHaveText('1 of 500 recent sessions match');
  await expect(page.getByRole('region', { name: 'Participation · All time' })).toContainText('601');

  await nav.getByRole('link', { name: 'User Activity' }).click();
  await expect(page.getByRole('table', { name: 'User activity' })).toContainText('Bob Chen');
  await expect(level).toBeHidden();
  await page.goBack();
  await expect(level).toHaveValue('apps_agent');
  await expect(search).toHaveValue('Retail');
  await recent.getByRole('button', { name: 'Clear filters' }).click();
  await expect(table).toContainText('Bob Chen');
  await expect(table).toContainText('Alice Rivera');
});

test('an Ideas failure can be retried without losing workshop filters', async ({ page }) => {
  let failIdeas = true;
  await page.route('**/api/ideate/ideas-summary', route =>
    failIdeas ? route.fulfill({ status: 503 }) : route.fallback());
  await page.goto('/analytics');
  const nav = page.getByRole('navigation', { name: 'Analytics views' });
  const level = page.getByRole('combobox', { name: 'Level' });
  await level.selectOption('apps_agent');
  await nav.getByRole('link', { name: 'Ideas' }).click();
  const panel = page.getByRole('region', { name: 'Ideas', exact: true });
  await expect(panel.getByRole('alert')).toContainText('Could not load idea analytics');
  failIdeas = false;
  await panel.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('heading', { name: 'Idea-to-Build Funnel' })).toBeVisible();
  await expect(page.getByText('Genie Builds')).toHaveCount(0);
  await nav.getByRole('link', { name: 'Overview' }).click();
  await expect(level).toHaveValue('apps_agent');
});

test('Ideas remains available when workshop analytics fails on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  let failWorkshop = true;
  await page.route('**/api/admin/analytics', route =>
    failWorkshop ? route.fulfill({ status: 503 }) : route.fallback());
  await page.goto('/analytics#feedback');
  const nav = page.getByRole('navigation', { name: 'Analytics views' });
  const panel = page.getByRole('region', { name: 'Feedback', exact: true });
  await expect(panel.getByRole('alert')).toContainText('Could not load workshop analytics');
  await expect(nav.getByRole('link', { name: 'Ideas' })).toBeInViewport();
  await nav.getByRole('link', { name: 'Ideas' }).click();
  await expect(page.getByRole('heading', { name: 'Idea Studio Funnel' })).toBeVisible();
  await nav.getByRole('link', { name: 'Feedback', exact: true }).click();
  failWorkshop = false;
  await panel.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText(/latest 100 feedback entries/)).toBeVisible();
  await expect(page.getByText(/Helpful examples/)).toBeVisible();
});
