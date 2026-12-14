import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

test.beforeEach(async ({ page }) => {
  // Production preview has no workspace backend. Use the local ideas store.
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { detail: 'Offline' } }));
});

test('the workshop title and controls stay separate at tablet widths', async ({ page }) => {
  await page.setViewportSize({ width: 847, height: 768 });
  await page.goto('/?view=insights');
  const title = page.getByRole('heading', { name: 'Build Studio' });
  const controls = page.getByRole('radiogroup', { name: 'Workflow view' });
  for (const toggle of ['Collapse sidebar', 'Expand sidebar']) {
    await expect(title).toBeInViewport();
    await expect(controls).toBeInViewport();
    const heading = await title.boundingBox();
    const toolbar = await controls.boundingBox();
    expect(heading!.x + heading!.width <= toolbar!.x || heading!.y + heading!.height <= toolbar!.y).toBe(true);
    await page.getByRole('button', { name: toggle }).click();
  }
});

test('review opens the rail once, respects an override and restores the home preference', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sidebar-collapsed', 'true'));
  await page.goto('/ideate/sample-retail');
  const steps = page.getByRole('navigation', { name: 'Idea steps' });
  await expect(steps.getByRole('button')).toHaveCount(7);
  await page.getByRole('button', { name: 'Resources' }).click();
  await expect(page.getByRole('link', { name: 'Release Notes' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Expand sidebar' }).click();
  for (let step = 2; step <= 7; step++) {
    const button = steps.getByRole('button', { name: new RegExp(`Step ${step} of 7`) });
    await button.click();
    await expect(button).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Back to Idea Studio' }).click();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start ideating' })).toBeVisible();
});

test('a resumed Idea-to-Build session uses the available space without clipping controls', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sidebar-collapsed', 'false');
    localStorage.setItem('v2v.ideate.ideas.v1', JSON.stringify([{
      id: 'layout', sessionId: 'layout-session', mode: 'insights', step: 'spark',
      title: 'Retail planning', seed: 'Identify empty shelves', trailSeenAt: new Date().toISOString(),
      spark: { title: 'Retail planning', industry: 'Retail', statement: 'Spot empty shelves early.' },
    }]));
  });
  await page.route('**/api/session/layout-session', route => route.fulfill({
    json: { success: true, session_id: 'layout-session', session_parameters: { view: 'insights' }, steps: [] },
  }));
  await page.goto('/?view=insights&sessionId=layout-session');
  const title = page.getByRole('textbox', { name: 'Idea title' });
  await expect(title).toBeEditable();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  const header = page.locator('header').filter({ has: page.getByRole('heading', { name: 'Build Studio' }) });
  const menu = header.getByRole('button', { name: /Session menu for/ });
  const steps = page.getByRole('navigation', { name: 'Idea steps' });
  const source = page.getByText('Identify empty shelves', { exact: true });
  await expect(source).toBeInViewport();
  expect((await source.boundingBox())!.x).toBeGreaterThan((await title.boundingBox())!.x);
  for (const width of [1440, 1024, 847, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(title).toBeInViewport();
    await expect(menu).toBeInViewport();
    await expect(steps.getByRole('button').first()).toBeInViewport();
    expect(await header.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await header.evaluate(el => el.parentElement!.scrollWidth <= el.parentElement!.clientWidth)).toBe(true);
    expect(await header.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(130);
    expect(await steps.getByRole('button').evaluateAll(buttons =>
      buttons.every(button => button.scrollWidth <= button.clientWidth)
    )).toBe(true);
  }
  expect((await source.boundingBox())!.y).toBeGreaterThan((await title.boundingBox())!.y);
  await menu.click();
  await expect(page.getByText('My Saved Sessions')).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await page.setViewportSize({ width: 1024, height: 800 });
  await header.getByRole('radio', { name: 'Technical view' }).click();
  await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
});
