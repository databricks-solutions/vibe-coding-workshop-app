import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { MODULE_ORDER } from '../../src/components/skills/navModel';
import { ACADEMY } from '../../src/constants/skillsNavigatorData';
import { SKILLS, SKILL_MAP, TOURS } from '../../src/constants/academy/workshop';
import { aiLessons } from '../../src/constants/academy/ai';
import { appLessons } from '../../src/constants/academy/apps';
import { dataLessons } from '../../src/constants/academy/data';

/**
 * Learning Academy (/skills). Frontend-only: the page reads static data,
 * so these tests need no backend state.
 */

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { detail: 'Offline' } }));
});

test('reviewed lessons cover the imported curriculum, related skills and quiz explanations', () => {
  // Review changed upstream lesson text and answers before updating this fingerprint.
  expect(createHash('sha256').update(JSON.stringify(ACADEMY)).digest('hex'), 'Template lessons changed; review src/constants/academy before accepting this sync')
    .toBe('a873db091bfdea874c167c13e8156957a84eb296c5bc012f599cf00079a194b5');
  const ids = MODULE_ORDER.map((m) => m.id);
  expect([...new Set(ids)].sort()).toEqual([aiLessons, appLessons, dataLessons].flatMap(Object.keys).sort());
  expect(ids).toEqual(expect.arrayContaining(ACADEMY.map((m) => m.id)));
  for (const skill of SKILLS) {
    if (skill.platform) expect(ids, skill.id).toContain(skill.platform);
  }
  for (const [i, m] of MODULE_ORDER.entries()) {
    for (const id of m.related) expect(ids.slice(0, i), m.id).toContain(id);
    expect(m.sources.length, m.id).toBeGreaterThan(0);
    for (const source of m.sources) expect(new URL(source.url).protocol).toBe('https:');
    expect(m.example.result.trim(), m.id).toBeTruthy();
    expect(m.quiz.length, m.id).toBeGreaterThan(0);
    for (const q of m.quiz) {
      expect(q.opts[q.answer], q.q).toBeTruthy();
      expect(m.sections[q.section], q.q).toBeDefined();
      expect(q.why.trim(), q.q).toBeTruthy();
    }
  }
});

test('skill examples and tour explanations stay aligned with the reviewed lessons', () => {
  expect(SKILL_MAP['semantic-01'].code).toContain('MEASURE(revpar)');
  expect(SKILL_MAP['monitor-01'].code).toContain('bookings_profile_metrics');
  expect(SKILL_MAP['appkit-02'].code).toContain('@databricks/appkit-ui/react');
  expect(SKILL_MAP['ag-monitor'].code).toMatch(/judge = .*\.register\([\s\S]*judge\.start\(/);
  expect(SKILL_MAP['ag-authmem'].rationale).toContain('does not authorize access');
  expect(SKILL_MAP['gaccel-dash'].rationale).toContain('matching filters');
  const steps = Object.values(TOURS).flatMap(t => t.steps);
  const explanations = steps.map(step => step.designRationale).join('\n');
  expect(explanations).not.toMatch(/pre-computed business metrics|asset priority:|eliminating training\/serving skew|rollback is just moving/i);
  expect(steps.find(s => s.skillIds?.[0] === 'ag-signoff')?.designRationale).toContain('previous app release');
  expect(steps.find(s => s.skillIds?.[0] === 'ag-clone')?.designRationale).toContain('/api/invocations');
});

test('switches between the four views and keeps the view in the URL', async ({ page }) => {
  await page.goto('/skills');
  const tabs = page.getByRole('tablist', { name: 'Academy sections' });
  await expect(page.getByRole('heading', { name: 'The Full Picture' })).toBeVisible();

  await tabs.getByRole('tab', { name: 'Tours' }).click();
  await expect(page).toHaveURL(/view=tours/);
  await expect(page.getByRole('heading', { name: 'Choose a tour' })).toBeVisible();

  await tabs.getByRole('tab', { name: 'Skills' }).click();
  await expect(page).toHaveURL(/view=skills/);
  await expect(page.getByRole('textbox', { name: 'Filter skills' })).toBeVisible();

  await tabs.getByRole('tab', { name: 'Lessons' }).click();
  await expect(page).toHaveURL(/view=learn/);
  await expect(page.getByText(/lessons completed/)).toBeVisible();

  await tabs.getByRole('tab', { name: 'Map' }).click();
  await expect(page).not.toHaveURL(/view=/);
});

test('starts the introductory tour directly, then shows one track at a time', async ({ page }) => {
  await page.goto('/skills');
  await page.getByRole('button', { name: 'Start tour', exact: true }).click();
  await expect(page).toHaveURL(/tour=c/);
  await expect(page.getByText('Step 1 of 6')).toBeVisible();
  await page.getByRole('tab', { name: 'Map' }).click();
  await expect(page.getByRole('region', { name: 'Start here' })).toHaveCount(0);
  const data = page.getByRole('button', { name: /Data Product Accelerator/ });
  await data.click();
  await expect(data).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: /AppKit \+ Lakebase/ }).click();
  await expect(data).toHaveAttribute('aria-expanded', 'false');
});

test('old and current names open the same reviewed lesson from search', async ({ page }) => {
  await page.goto('/skills');
  for (const query of ['Asset Bundles', 'Declarative Automation Bundles', 'deploy a job']) {
    await page.getByRole('button', { name: 'Search skills, tours, and lessons' }).click();
    await page.getByRole('combobox').fill(query);
    await page.getByRole('option', { name: /^Declarative Automation Bundles/ }).first().click();
    await expect(page).toHaveURL(/module=asset-bundles/);
    await expect(page.getByRole('heading', { name: 'Worked example' })).toBeVisible();
    await page.locator('summary').filter({ hasText: 'Sources' }).click();
    await expect(page.getByRole('link', { name: 'Bundle CLI commands' })).toBeVisible();
    await page.getByRole('button', { name: 'All lessons' }).click();
  }
});

test('explains mistakes and links back to the relevant section on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/skills?view=learn&module=dq-expectations');
  await expect(page.locator('html')).toHaveClass(/light/);
  const quiz = page.getByRole('region', { name: 'Quiz' });
  const question = MODULE_ORDER.find((m) => m.id === 'dq-expectations')!.quiz[0];
  await quiz.getByRole('button').nth((question.answer + 1) % question.opts.length).click();
  await expect(quiz.getByRole('status')).toContainText(question.why);
  await quiz.getByRole('button', { name: /^Review:/ }).click();
  await expect(page.locator(`#lesson-${question.section}`)).toBeFocused();
  await expect(page.getByRole('article')).toBeVisible();
  expect(await page.getByRole('article').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
});

test('shows review, not a restart, after all lessons are complete', async ({ page }) => {
  await page.goto('/skills');
  await page.evaluate((ids) => localStorage.setItem('v2v.skillsnav.lessonsDone', JSON.stringify(ids)), MODULE_ORDER.map((m) => m.id));
  await page.getByRole('tab', { name: 'Lessons' }).click();
  await expect(page.getByText(/All lessons complete/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Start|Next):/ })).toHaveCount(0);
});

test('deep link opens the skill drawer, and Escape closes it', async ({ page }) => {
  await page.goto('/skills?skill=gold-00');
  const drawer = page.getByRole('dialog', { name: 'Gold Layer Design' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('button', { name: /Copy prompt/ })).toBeVisible();

  await drawer.getByRole('button', { name: /^Steps/ }).click();
  await expect(drawer.getByText(/Stage 1/).first()).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/skill=/);
});

test('dashboard skill opens its lesson and keeps the link on reload with no session service', async ({ page }) => {
  await page.goto('/skills?skill=gaccel-dash');
  await page.getByRole('button', { name: 'Learn AI/BI dashboards' }).click();
  await expect(page).toHaveURL(/module=aibi/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'AI/BI dashboards', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/module=aibi/);
  await page.getByRole('button', { name: 'Review Unity Catalog Metric Views' }).click();
  await expect(page).toHaveURL(/module=metric-views/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'AI/BI dashboards', exact: true })).toBeVisible();
});

test('search palette finds a skill and opens it from the keyboard', async ({ page }) => {
  await page.goto('/skills');
  await page.getByRole('button', { name: 'Search skills, tours, and lessons' }).click();
  const palette = page.getByRole('dialog', { name: 'Search' });
  await palette.getByRole('combobox').or(palette.getByRole('textbox')).first().fill('gold layer');
  await expect(palette.getByRole('option').first()).toContainText('Gold Layer Design');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Gold Layer Design' })).toBeVisible();
});

test('filters the skill library and recovers from an empty result', async ({ page }) => {
  await page.goto('/skills?view=skills');
  const filter = page.getByRole('textbox', { name: 'Filter skills' });
  await filter.fill('zzzz-no-such-skill');
  await page.getByRole('button', { name: 'Clear filters' }).last().click();
  await expect(filter).toHaveValue('');
  await expect(page.getByText('108 skills')).toBeVisible();
});

test('steps through a tour with buttons, progress segments, and arrow keys', async ({ page }) => {
  await page.goto('/skills?view=tours');
  await page.getByRole('button', { name: /Data to Genie Agent/ }).click();
  await expect(page.getByText('Step 1 of 13')).toBeVisible();

  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Step 2 of 13')).toBeVisible();
  await expect(page).toHaveURL(/step=2/);

  await page.getByRole('button', { name: 'Go to step 5' }).click();
  await expect(page.getByText('Step 5 of 13')).toBeVisible();

  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Step 4 of 13')).toBeVisible();

  await page.getByRole('button', { name: 'All tours' }).click();
  await expect(page.getByRole('heading', { name: 'Choose a tour' })).toBeVisible();
});

test('completes a lesson quiz', async ({ page }) => {
  await page.goto('/skills?view=learn&module=lakebase');
  await expect(page.getByRole('heading', { name: 'Lakebase', exact: true })).toBeVisible();
  const quiz = page.getByRole('region', { name: 'Quiz' });
  await quiz.scrollIntoViewIfNeeded();

  for (let i = 0; i < 10; i++) {
    if (await quiz.getByText(/correct$/).isVisible()) break;
    await quiz.locator('button:not([disabled])').first().click();
    await quiz.getByRole('button', { name: /Next question|See result/ }).click();
  }
  await expect(quiz.getByText(/of \d+ correct/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/min · Completed/)).toBeVisible();
});

test('mobile: tour panes toggle between explanation and tree', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/skills?view=tours&tour=a&step=3');
  await expect(page.getByText('Step 3 of 20')).toBeVisible();
  const panes = page.getByRole('tablist', { name: 'Tour panes' });
  await panes.getByRole('tab', { name: 'Skill tree' }).click();
  await expect(page.locator('.ttree')).toBeVisible();
  await panes.getByRole('tab', { name: 'Explanation' }).click();
  await expect(page.locator('.ttree')).toBeHidden();
});
