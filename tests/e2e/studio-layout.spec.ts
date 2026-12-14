import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.use({ reducedMotion: 'reduce' });

test.beforeEach(async ({ page }) => {
  // Production preview has no workspace backend. Use the local ideas store.
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { detail: 'Offline' } }));
});

async function mockPicker(page: Page, flat = false) {
  const cards = [
    { value: 'demand_inventory', label: 'Store Replenishment', is_certified: true },
    { value: 'commerce_media', label: 'Retail Media Network' },
    { value: 'customer_data_management', label: 'Customer Identity' },
    { value: 'stock', label: 'Inventory alerts for stores with seasonal supply constraints' },
    { value: 'missing', label: 'No template', provenance: 'partner' },
  ];
  const industry = flat ? 'sample' : 'retail';
  await page.route('**/api/all-data', route => route.fulfill({ json: {
    industries: [{ value: industry, label: flat ? 'Sample' : 'Retail' }],
    use_cases: { [industry]: flat ? cards : cards.map((card, idx) => ({
      ...card, category: ['Operations', 'Advertising', 'Customer'][idx % 3], category_order: idx % 3 + 1, display_order: idx + 1,
    })) },
    prompt_templates: { [industry]: {
      demand_inventory: 'Track inventory changes.',
      commerce_media: 'Measure sales for each campaign.\n\n### 1. Campaign reporting\n\nCompare every store.',
      customer_data_management: 'Identify customers at checkout.',
      stock: 'Review stock reports. Alert managers when supplies run low.',
    } },
    skills: {},
  } }));
}

test('the running version stays visible at the top of the sidebar, rail and mobile drawer', async ({ page }) => {
  const version = `v${readFileSync('VERSION', 'utf8').trim()}`;
  await page.goto('/');
  const brand = page.getByRole('link', { name: /Vibe Coding Workshop, version/ });
  const badge = brand.getByText(version, { exact: true });
  const checkVersion = async () => {
    await expect(badge).toBeInViewport();
    await expect.poll(() => badge.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  };
  await checkVersion();
  await expect(page.locator('aside footer').getByText(version, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await checkVersion();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await checkVersion();
});

test('Build Studio comes first; advancing past Define collapses the sidebar once', async ({ page }) => {
  await mockPicker(page);
  await page.goto('/?view=technical&layout=focus');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.getByRole('link').first()).toHaveAccessibleName(/Build Studio/);
  await expect(nav.getByRole('link').nth(1)).toHaveAccessibleName(/Idea Studio/);
  const picker = page.locator('#define-intent-section');
  const card = picker.getByRole('button', { name: /^Retail Media Network/ });
  const preview = picker.getByRole('region', { name: 'Selected use case' });
  await expect(card).toContainText('Show brands which ads led to sales.');
  await expect(preview).toHaveCount(0);
  await expect(picker.getByText(/Branding|Get Started/)).toHaveCount(0);
  await card.focus();
  const before = await card.boundingBox();
  await card.press('Enter');
  await expect(card).toBeFocused();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(preview).toHaveCount(1);
  await expect(preview).toContainText('Measure sales for each campaign.');
  await expect(preview.getByText('Compare every store.')).toHaveCount(0);
  const after = await card.boundingBox();
  expect(after).toMatchObject({ width: before!.width, height: before!.height, x: before!.x });
  const secondRow = picker.getByRole('button', { name: /^Inventory alerts/ });
  await expect.poll(async () => (await preview.boundingBox())!.y).toBeGreaterThan(after!.y);
  expect((await secondRow.boundingBox())!.y).toBeGreaterThan((await preview.boundingBox())!.y);
  const expand = page.getByRole('button', { name: 'Expand sidebar' });
  const collapse = page.getByRole('button', { name: 'Collapse sidebar' });
  await expect(collapse).toBeVisible();
  await preview.getByRole('button', { name: 'Get Started' }).click();
  await expect(expand).toBeVisible();
  await expand.click();
  const stages = page.getByRole('navigation', { name: 'Build Studio stages' });
  await stages.getByRole('button').nth(2).click();
  await expect(collapse).toBeVisible();
  await stages.getByRole('button').first().click();
  await expect(preview.getByRole('button', { name: 'Change use case' })).toBeVisible();
  await expect(picker.getByText('Get Started')).toHaveCount(0);
  await expect(collapse).toBeVisible();
  await page.getByRole('button', { name: 'Continue to Assistant' }).click();
  await expect(expand).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('sidebar-collapsed'))).not.toBe('true');
});

test('details and customization share one panel and edits survive reflow and comparison', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await mockPicker(page);
  await page.goto('/?view=technical&layout=focus');
  const card = page.getByRole('button', { name: /^Retail Media Network/ });
  const preview = page.getByRole('region', { name: 'Selected use case' });
  await card.click();
  await preview.getByRole('button', { name: 'View details' }).click();
  await expect(preview.getByText('Compare every store.')).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Copy brief' })).toBeVisible();
  const customize = preview.getByRole('button', { name: 'Customize' });
  await customize.click();
  await expect(preview.getByText('Full brief')).toHaveCount(0);
  const name = preview.getByLabel('Use case name');
  await name.fill('Campaign performance');
  await preview.getByRole('button', { name: 'Edit', exact: true }).click();
  const description = preview.getByLabel('Use case description');
  await description.fill('Compare in-store purchases across campaigns.');
  for (const width of [847, 390, 320, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    await expect(name).toHaveValue('Campaign performance');
    await expect(description).toHaveValue('Compare in-store purchases across campaigns.');
    await expect.poll(() => preview.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await preview.getByRole('button', { name: 'Apply changes' }).click();
  await expect(customize).toBeFocused();
  await card.click();
  await expect(preview).toContainText('Campaign performance');
  await preview.getByRole('button', { name: 'View details' }).click();
  await page.getByRole('button', { name: /^Customer Identity/ }).click();
  await expect(preview.getByText('Full brief')).toHaveCount(0);
  await card.click();
  await expect(preview).toContainText('Campaign performance');
  await expect(preview).toContainText('Compare in-store purchases across campaigns.');
  await customize.click();
  await preview.getByRole('button', { name: 'Reset to default' }).click();
  await expect(preview).not.toContainText('Edited');
  await expect(preview).toContainText('Retail Media Network');
});

for (const layout of ['focus', 'classic']) {
  test(`${layout}: the only use case opens its preview without starting the workshop`, async ({ page }) => {
    await page.route('**/api/all-data', route => route.fulfill({ json: {
      industries: [{ value: 'sample', label: 'Sample' }, { value: 'retail', label: 'Retail' }],
      use_cases: {
        sample: [
          { value: '', label: 'Choose a use case' },
          { value: 'booking', label: 'Booking App' },
          { value: 'build_skill', label: 'Build a Skill', path_type: 'skill' },
        ],
        retail: [
          { value: 'stock', label: 'Store inventory', category: 'Operations' },
          { value: 'returns', label: 'Returns', category: 'Operations' },
        ],
      },
      prompt_templates: {
        sample: { booking: 'Let guests search for available stays.' },
        retail: { stock: 'Review stock reports.', returns: 'Review returns.' },
      },
      skills: {},
    } }));
    await page.goto(`/?view=technical&layout=${layout}`);
    const picker = page.locator('#define-intent-section');
    if (layout === 'classic') await picker.getByRole('button', { name: /Define Your Intent/ }).click();
    const card = picker.getByRole('button', { name: 'Booking App' });
    const preview = picker.getByRole('region', { name: 'Selected use case' });
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await expect(preview.getByRole('heading', { name: 'Booking App' })).toBeVisible();
    await expect(preview.getByRole('button', { name: 'View details' })).toHaveAttribute('aria-expanded', 'false');
    await expect(preview.getByRole('button', { name: 'Customize' })).toHaveAttribute('aria-expanded', 'false');
    const bounds = (await card.boundingBox())!;
    expect((await preview.boundingBox())!.y).toBeGreaterThanOrEqual(bounds.y + bounds.height);

    await picker.getByRole('tab', { name: 'Retail' }).click();
    await expect(picker.getByRole('button', { name: /^Store inventory/ })).toHaveAttribute('aria-pressed', 'false');
    await expect(preview).toHaveCount(0);
    const sample = picker.getByRole('tab', { name: 'Sample' });
    await sample.click();
    await expect(sample).toBeFocused();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
    await preview.getByRole('button', { name: 'Get Started' }).click();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  });
}

test('mobile: a single filtered result previews without replacing the explicit choice', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await mockPicker(page, true);
  await page.goto('/?view=technical&layout=focus');
  const first = page.getByRole('button', { name: /^Store Replenishment/ });
  const preview = page.getByRole('region', { name: 'Selected use case' });
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await expect(preview).toHaveCount(0);
  await first.click();
  const next = page.getByRole('button', { name: /^Retail Media Network/ });
  await expect(preview).toBeInViewport();
  expect((await preview.boundingBox())!.y).toBeGreaterThan((await first.boundingBox())!.y);
  expect((await next.boundingBox())!.y).toBeGreaterThan((await preview.boundingBox())!.y);
  await page.getByRole('button', { name: /^Partner \d/ }).click();
  await expect(page.getByRole('button', { name: 'No template' })).toHaveAttribute('aria-pressed', 'true');
  await expect(preview.getByRole('heading', { name: 'No template' })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Get Started' })).toBeDisabled();
  await page.getByRole('button', { name: /^All \d/ }).click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(preview.getByRole('heading', { name: 'Store Replenishment' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).not.toBeVisible();
});

test('Classic collapses the desktop rail after a use case is started', async ({ page }) => {
  await mockPicker(page);
  await page.goto('/?view=technical&layout=classic');
  const picker = page.locator('#define-intent-section');
  await picker.getByRole('button', { name: /Define Your Intent/ }).click();
  await picker.getByRole('button', { name: /^Store Replenishment/ }).click();
  await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
  await picker.getByRole('button', { name: 'Get Started' }).click();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
});

test('resuming Technical work collapses the rail and restores the saved brief in Define', async ({ page }) => {
  await mockPicker(page);
  await page.route('**/api/session/retail-build', route => route.fulfill({ json: {
    success: true, session_id: 'retail-build', industry: 'retail', use_case: 'commerce_media',
    workshop_level: 'app-only', completed_gates: ['use_case_selection'], skipped_gates: [],
    session_parameters: {
      custom_use_case_label: 'Advertising review',
      custom_use_case_description: 'Compare purchases after a campaign.',
    },
    steps: [],
  } }));
  await page.route('**/api/track/*/outline*', route => route.fulfill({ json: {
    track: 'app-only', session_id: 'retail-build',
    outline: [{ sectionTag: 'project_setup', title: 'Set Up Project', status: 'current', execution: 'agent-doable' }],
  } }));
  await page.goto('/?sessionId=retail-build');
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Build Studio stages' }).getByRole('button').first().click();
  await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
  const preview = page.getByRole('region', { name: 'Selected use case' });
  await expect(preview).toContainText('Advertising review');
  await preview.getByRole('button', { name: 'View details' }).click();
  await expect(preview).toContainText('Compare purchases after a campaign.');
  await preview.getByRole('button', { name: 'Change use case' }).click();
  await expect(preview.getByRole('button', { name: 'Get Started' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Continue to Assistant' })).toHaveCount(0);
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
