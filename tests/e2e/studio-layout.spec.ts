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

test('the retail comparison keeps both sequences visible and ordered on desktop and phones', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/ideate/sample-retail');
  const steps = page.getByRole('navigation', { name: 'Idea steps' });
  await steps.getByRole('button', { name: /Step 3 of 7/ }).click();
  const panel = page.getByRole('region', { name: 'How the workflow plays out' });
  const today = panel.getByRole('region', { name: 'Today' });
  const proposal = panel.getByRole('region', { name: 'With AI' });
  await expect(today.getByRole('listitem')).toHaveText([/Shopper.*empty shelf/, /Store manager.*after the shelf is empty/]);
  await expect(proposal.getByRole('listitem')).toHaveText([/AI flags.*48 hours.*Replenishment analyst.*Decides/, /Store manager/, /Shopper/]);
  await expect(proposal.getByText(/AI flags/)).toBeVisible();
  await expect(today.getByText('Shopper')).toBeVisible();
  expect((await today.boundingBox())!.x).toBeLessThan((await proposal.boundingBox())!.x);
  await expect.poll(() => proposal.evaluate(el => {
    const lamp = el.querySelector<HTMLImageElement>('img[src$="ai-lamp.svg"]');
    return !!lamp?.naturalWidth;
  })).toBe(true);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(proposal.getByText('Replenishment analyst')).toBeVisible();
    const upper = (await today.boundingBox())!;
    expect((await proposal.boundingBox())!.y).toBeGreaterThanOrEqual(upper.y + upper.height - 1);
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await expect(panel.getByRole('button')).toHaveCount(0);
});

test('the AI signal can be replayed without a baseline or a workflow edit', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/ideate/sample-cpg');
  await page.getByRole('navigation', { name: 'Idea steps' }).getByRole('button', { name: /Step 3 of 7/ }).click();
  const panel = page.getByRole('region', { name: 'How the workflow plays out' });
  await expect(panel.getByText('The problem you described')).toBeVisible();
  await expect(panel.getByRole('region', { name: 'Today' })).toHaveCount(0);
  const replay = panel.getByRole('button', { name: 'Replay' });
  await replay.press('Enter');
  await replay.press('Enter');
  await expect(panel.getByText(/AI estimates/)).toBeVisible();
  await expect.poll(() => panel.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
});

test.describe('Step 3: clarify', () => {
  async function openQuestions(page: Page, completed = false) {
    await page.addInitScript(done => {
      localStorage.setItem('v2v.ideate.ideas.v1', JSON.stringify([{
        id: 'stock-check', mode: 'ideate', title: 'Refill shelves', seed: 'Spot shortages',
        spark: { title: 'Refill shelves', industry: 'Retail', statement: 'Spot shortages' },
        step: done ? 'brief' : 'clarify', trailSeenAt: new Date().toISOString(), revision: 7,
        approved: done ? ['spark', 'map', 'clarify', 'shape', 'questions', 'impact', 'brief'] : ['spark', 'map'],
        questions: [
          { id: 'who', question: 'Who acts?', options: ['Store manager', 'Shift lead', 'Buyer', 'Analyst'] },
          { id: 'signals', question: 'Which signals matter?', options: ['Low stock', 'Late orders'], multi: true },
        ],
        answers: done ? { who: 'Store manager', signals: 'Low stock' } : {},
        followupChecked: done, brief: done ? 'Existing brief' : undefined,
      }]));
    }, completed);
    await page.goto('/ideate/stock-check');
  }

  async function onlyAction(page: Page, label: string) {
    const action = page.getByRole('button', { name: label, exact: true });
    await expect(action).toBeVisible();
    await expect(page.getByRole('button', {
      name: /^(Next|Next question|Review answers|Checking answers…|Confirm answers|Confirm workflow|Next: Pick an approach|Back to review|Resume questions|Save changes|Apply change|Done|Save answer)$/,
    })).toHaveCount(1);
    return action;
  }

  async function cardAction(page: Page, label: string) {
    const action = await onlyAction(page, label);
    const card = page.getByRole('region', { name: 'Current question' });
    await expect(card.getByRole('button', { name: label, exact: true })).toBeVisible();
    const bounds = (await card.boundingBox())!;
    const box = (await action.boundingBox())!;
    const rightInset = bounds.x + bounds.width - box.x - box.width;
    const bottomInset = bounds.y + bounds.height - box.y - box.height;
    expect(rightInset).toBeGreaterThanOrEqual(0);
    expect(rightInset).toBeLessThan(36);
    expect(bottomInset).toBeGreaterThanOrEqual(0);
    expect(bottomInset).toBeLessThan(36);
    expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    return action;
  }

  test('one in-card action waits for a choice, a follow-up and explicit confirmation', async ({ page }) => {
    let releaseCheck!: () => void;
    const checking = new Promise<void>(resolve => { releaseCheck = resolve; });
    await page.route('**/api/ideate/step', async route => {
      if (route.request().postDataJSON().step !== 'followup') return route.fallback();
      await checking;
      return route.fulfill({ json: { data: { followup: {
        id: 'when', question: 'When must they act?', options: ['By noon', 'By closing'], isFollowup: true,
      } } } });
    });
    await openQuestions(page);
    const next = await cardAction(page, 'Next question');
    await expect(next).toBeDisabled();
    for (const [width, height] of [[320, 740], [390, 844], [768, 1024], [1920, 1080], [1280, 600]]) {
      await page.setViewportSize({ width, height });
      await cardAction(page, 'Next question');
      await expect(next).toBeInViewport({ ratio: 1 });
      const box = (await next.boundingBox())!;
      const other = (await page.getByRole('button', { name: /Something else/ }).boundingBox())!;
      if (width >= 1280) expect(Math.abs(box.y - other.y)).toBeLessThan(4);
      else expect(box.y - other.y - other.height).toBeLessThan(20);
    }
    const manager = page.getByRole('button', { name: /Store manager/ });
    await manager.click();
    await expect(manager).toHaveAttribute('aria-pressed', 'true');
    await expect(next).toBeEnabled();
    await next.click();
    const review = await cardAction(page, 'Review answers');
    await expect(review).toBeDisabled();
    await page.getByRole('button', { name: /Low stock/ }).click();
    const reviewBox = await review.boundingBox();
    await review.click();
    const pending = await cardAction(page, 'Checking answers…');
    await expect(pending).toBeDisabled();
    await expect(page.getByRole('region', { name: 'Current question' }).getByRole('button', { name: /Low stock/ })).toBeDisabled();
    expect(await pending.boundingBox()).toEqual(reviewBox);
    releaseCheck();
    await page.getByRole('button', { name: /By noon/ }).click();
    await cardAction(page, 'Review answers');
    await review.click();
    const confirm = await onlyAction(page, 'Confirm answers');
    await expect(page.getByRole('region', { name: 'Current question' })).toHaveCount(0);
    await expect(confirm).toBeEnabled();
    await expect(page.getByRole('region', { name: 'How the workflow plays out' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Step 3 of 7/ })).toHaveAttribute('aria-current', 'step');
  });

  test('the flight risk question keeps Next with the answers across card widths', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('theme', 'light');
      const title = 'Next-Hour Departure Delay Risk';
      localStorage.setItem('v2v.ideate.ideas.v1', JSON.stringify([{
        id: 'flight-risk', mode: 'ideate', title, seed: title, step: 'clarify',
        spark: { title, industry: 'Airlines', statement: title },
        trailSeenAt: new Date().toISOString(), approved: ['spark', 'map'], answers: {},
        questions: Array.from({ length: 6 }, (_, id) => ({
          id: `flight-${id}`, question: 'Which action should the first version recommend for a flight at risk?',
          why: 'Decides which data and approvals the pilot needs', recommended: 0,
          options: ['Swap gate or stand', 'Reassign or reserve standby crew', 'Add ground staff to speed the turn', 'Hold or release connecting flights'],
        })),
      }]));
    });
    await page.route('**/api/ideate/ideas', route => route.fulfill({ json: { ideas: [] } }));
    await page.route('**/api/ideate/ideas/*', route => route.fulfill({ json: {} }));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/ideate/flight-risk');
    await page.getByRole('button', { name: /Swap gate or stand/ }).click();
    for (const [width, height] of [[1440, 900], [1280, 600], [1024, 527], [390, 844], [320, 740]]) {
      await page.setViewportSize({ width, height });
      const next = await cardAction(page, 'Next question');
      const last = (await page.getByRole('button', { name: /Hold or release/ }).boundingBox())!;
      const box = (await next.boundingBox())!;
      expect(Math.abs(last.x + last.width - box.x - box.width)).toBeLessThan(2);
      await expect(next).toBeInViewport({ ratio: 1 });
    }
    // Identical question heights isolate any shift caused by a growing saved-answer list.
    await page.setViewportSize({ width: 1280, height: 720 });
    const card = page.getByRole('region', { name: 'Current question' });
    const next = await cardAction(page, 'Next question');
    const position = await next.boundingBox();
    for (let n = 1; n <= 5; n++) {
      await next.click();
      await expect(page.getByRole('heading', { name: `Saved answers (${n})` })).toBeVisible();
      const forward = await cardAction(page, n === 5 ? 'Review answers' : 'Next question');
      expect(await forward.boundingBox()).toEqual(position);
      await card.getByRole('button', { name: /Add ground staff/ }).click();
    }
  });

  test('one stable action while revising a completed airline workflow on desktop and mobile', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await page.route('**/api/ideate/ideas', route => route.fulfill({ json: { ideas: [] } }));
    await page.route('**/api/ideate/ideas/*', route => route.fulfill({ json: {} }));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/ideate/sample-airlines');
    await page.getByRole('button', { name: 'Create editable copy' }).click();
    const steps = page.getByRole('navigation', { name: 'Idea steps' });
    await steps.getByRole('button', { name: /Step 3 of 7/ }).click();
    await page.getByRole('button', { name: /Who acts on a late turn first/ }).click();
    const back = await cardAction(page, 'Back to review');
    const position = await back.boundingBox();
    await expect(page.getByRole('heading', { name: /Editing question 1 of 6/ })).toBeFocused();
    await page.getByRole('button', { name: /Gate planners/ }).click();
    const save = await cardAction(page, 'Save changes');
    await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Changes not yet saved')).toBeVisible();
    expect(await save.boundingBox()).toEqual(position);
    await page.setViewportSize({ width: 390, height: 844 });
    const history = page.getByRole('button', { name: 'Saved answers (6)' });
    await expect(history).toHaveAttribute('aria-expanded', 'false');
    await cardAction(page, 'Save changes');
    await expect(save).toBeInViewport({ ratio: 1 });
    const mobileBox = (await save.boundingBox())!;
    expect(mobileBox.y + mobileBox.height).toBeLessThan((await history.boundingBox())!.y);
    await history.click();
    expect(await save.boundingBox()).toEqual(mobileBox);
    await save.dblclick();
    await onlyAction(page, 'Confirm workflow');
    await expect(page.getByText(/Check the existing workflow/)).toBeVisible();
    await page.getByRole('button', { name: 'Change workflow' }).click();
    await expect(await onlyAction(page, 'Apply change')).toBeDisabled();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await onlyAction(page, 'Confirm workflow');
  });

  test('revisiting an answer preserves the unfinished draft and guards step navigation', async ({ page }) => {
    await openQuestions(page);
    await page.getByRole('button', { name: /Store manager/ }).click();
    await page.getByRole('button', { name: 'Next question' }).click();
    await page.getByRole('button', { name: /Something else/ }).click();
    await page.locator('textarea:visible').fill('Regional stock counts');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await (await cardAction(page, 'Resume questions')).click();
    await expect(page.locator('textarea:visible')).toHaveValue('Regional stock counts');
    page.once('dialog', dialog => dialog.dismiss());
    await page.getByRole('button', { name: /Step 2 of 7/ }).click();
    await expect(page.locator('textarea:visible')).toHaveValue('Regional stock counts');
  });

  test('editing a completed answer only reopens the step on save, then confirms once', async ({ page }) => {
    await openQuestions(page, true);
    const steps = page.getByRole('navigation', { name: 'Idea steps' });
    await steps.getByRole('button', { name: /Step 3 of 7/ }).click();
    const saved = page.getByRole('button').filter({ hasText: 'Store manager' });
    const readIdea = () => page.evaluate(() => JSON.parse(localStorage.getItem('v2v.ideate.ideas.v1')!)[0]);
    await onlyAction(page, 'Next: Pick an approach');
    await saved.click();
    const back = await onlyAction(page, 'Back to review');
    await back.click();
    await onlyAction(page, 'Next: Pick an approach');
    await saved.click();
    await page.getByRole('button', { name: /Shift lead/ }).click();
    const save = await onlyAction(page, 'Save changes');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await onlyAction(page, 'Next: Pick an approach');
    expect(await readIdea()).toMatchObject({ revision: 7, brief: 'Existing brief', answers: { who: 'Store manager' } });
    await saved.click();
    await page.getByRole('button', { name: /Shift lead/ }).click();
    await save.click();
    const confirm = await onlyAction(page, 'Confirm answers');
    await expect.poll(readIdea).toMatchObject({ revision: 8, answers: { who: 'Shift lead' }, approved: ['spark', 'map'] });
    await confirm.click();
    await expect(steps.getByRole('button', { name: /Step 4 of 7/ })).toHaveAttribute('aria-current', 'step');
    await expect(page.getByRole('button', { name: 'Keep climbing' })).toHaveCount(0);
  });

  test('typed and multi-select answers use the same action and keyboard shortcuts', async ({ page }) => {
    await page.route('**/api/ideate/step', route => route.fulfill({ json: { data: { followup: null } } }));
    await openQuestions(page);
    await page.getByRole('button', { name: /Something else/ }).click();
    const next = await onlyAction(page, 'Next question');
    await expect(next).toBeDisabled();
    await page.locator('textarea:visible').fill('Regional planner');
    const input = (await page.locator('textarea:visible').boundingBox())!;
    await cardAction(page, 'Next question');
    expect((await next.boundingBox())!.y).toBeGreaterThanOrEqual(input.y + input.height);
    await expect(next).toBeEnabled();
    await next.click();
    await onlyAction(page, 'Review answers');
    await page.keyboard.press('1');
    await page.keyboard.press('2');
    for (const name of [/Low stock/, /Late orders/]) {
      await expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    }
    const review = await onlyAction(page, 'Review answers');
    await review.press('Enter');
    await onlyAction(page, 'Confirm answers');
    await expect(page.getByRole('button').filter({ hasText: 'Regional planner' })).toBeVisible();
    await expect(page.getByRole('button').filter({ hasText: 'Low stock; Late orders' })).toBeVisible();
  });
});

test('editing one timeline preserves repeated roles and never labels ordinary automation AI', async ({ page }) => {
  await page.addInitScript(() => {
    const manager = { actor: 'Store manager', kind: 'persona' };
    localStorage.setItem('v2v.ideate.ideas.v1', JSON.stringify([{
      id: 'test-compare', mode: 'ideate', step: 'clarify', approved: ['spark', 'map'],
      title: 'Refill shelves', seed: 'Spot shortages', trailSeenAt: new Date().toISOString(),
      spark: { title: 'Refill shelves', industry: 'Retail', statement: 'Spot shortages' },
      questions: [{ id: 'who', question: 'Who acts?', options: ['Store manager'] }],
      answers: { who: 'Store manager' }, followupChecked: true,
      currentWorkflow: [{ ...manager, id: 'a', action: 'Counts items' }, { ...manager, id: 'b', action: 'Reviews orders' }],
      workflow: [{ id: 'c', actor: 'Scheduled report', kind: 'system', action: 'Lists items' }, { ...manager, id: 'd', action: 'Reorders items' }],
    }]));
  });
  await page.goto('/ideate/test-compare');
  const panel = page.getByRole('region', { name: 'How the workflow plays out' });
  const today = panel.getByRole('region', { name: 'Today' });
  const aiInput = panel.getByLabel('What AI does before this step', { exact: false });
  await panel.getByRole('button', { name: /Edit Proposed workflow step 1/ }).click();
  await expect(aiInput).toHaveCount(0);
  await panel.getByRole('button', { name: /Edit Proposed workflow step 2/ }).click();
  await aiInput.fill('Flags shortages.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(panel.getByText('AI flags shortages.')).toBeVisible();
  await today.getByRole('button', { name: /Edit Today step 2/ }).click();
  await expect(aiInput).toHaveCount(0);
  await panel.getByLabel('What happens').fill('Checks open orders');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(today.getByRole('listitem')).toHaveText([/Counts items/, /Checks open orders/]);
  await panel.getByRole('button', { name: /Edit With AI step 2/ }).click();
  await expect(aiInput).toHaveValue('Flags shortages.');
  await aiInput.clear();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(panel.getByRole('heading', { name: 'Proposed workflow' })).toBeVisible();
  await expect(panel.getByText('Reorders items')).toBeVisible();
});

test('a builder can rehearse an exception across approaches without changing the saved decision', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/ideate/sample-retail');
  const steps = page.getByRole('navigation', { name: 'Idea steps' });
  await steps.getByRole('button', { name: /Step 4 of 7/ }).click();
  const choices = page.getByRole('group', { name: 'Preview an approach' });
  const scene = page.getByRole('region', { name: 'Decision preview' });
  await expect(scene.getByRole('button', { name: /Replay|Skip/ })).toHaveCount(0);
  await expect(choices.getByRole('button')).toHaveCount(3);
  await expect(choices.getByRole('button', { name: /Insight/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(scene.getByText('Alert', { exact: true })).toBeVisible();
  await choices.getByRole('button', { name: /Copilot/ }).press('Enter');
  await expect(scene.getByText('Draft for approval')).toBeVisible();
  await scene.getByRole('button', { name: 'Try approving' }).click();
  await expect(scene.getByText('Approval simulated. Nothing submitted.', { exact: true })).toBeVisible();
  const exception = scene.getByRole('button', { name: 'Try an exception' });
  await exception.click();
  await choices.getByRole('button', { name: /Automation/ }).click();
  await expect(exception).toHaveAttribute('aria-pressed', 'true');
  await expect(scene.getByText('Needs review. The process stops here.', { exact: true })).toBeVisible();
  await exception.click();
  await scene.getByRole('button', { name: 'Try auto-routing for review' }).click();
  await expect(scene.getByText('Routed to the review queue in this example. No external action.', { exact: true })).toBeVisible();
  await expect(scene.getByText('Review queue', { exact: true })).toBeVisible();
  await expect(page.getByText('Sample choice: Insight')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose Automation' })).toHaveCount(0);
  for (const [width, height] of [[1920, 850], [1440, 900], [1280, 720], [768, 1024], [640, 360], [390, 844], [320, 740]]) {
    await page.setViewportSize({ width, height });
    const cards = await choices.getByRole('button').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
    expect(cards[0].bottom).toBeLessThanOrEqual(cards[1].top);
    expect(cards[1].bottom).toBeLessThanOrEqual(cards[2].top);
    const example = (await scene.boundingBox())!;
    if (width >= 1280) expect(example.x).toBeGreaterThan(cards[0].right);
    if (width <= 768) expect(example.y).toBeGreaterThan(cards[2].bottom);
    expect(await choices.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await scene.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await page.getByRole('button', { name: 'See Automation in action' }).click();
  await page.getByRole('button', { name: 'Back to approaches' }).click();
  await expect(choices.getByRole('button', { name: /Automation/ })).toBeFocused();
});

test('on a phone the selected handoff plays where the builder can see it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/ideate/sample-retail');
  await page.getByRole('navigation', { name: 'Idea steps' }).getByRole('button', { name: /Step 4 of 7/ }).click();
  const choices = page.getByRole('group', { name: 'Preview an approach' });
  const scene = page.getByRole('region', { name: 'Decision preview' });
  await page.setViewportSize({ width: 390, height: 844 });
  await choices.getByRole('button', { name: /Automation/ }).click();
  await page.getByRole('button', { name: 'See Automation in action' }).click();
  await expect(scene.getByRole('button', { name: /Skip/ })).toBeInViewport();
  await expect(scene.getByRole('status')).toContainText('the case stays with the analyst');
  await expect(scene.getByRole('button', { name: 'Replay' })).toBeVisible();
});

test('keyboard previews never change the saved brief or continue without explicit selection', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('v2v.ideate.ideas.v1', JSON.stringify([{
      id: 'compare-options', title: 'Inventory', mode: 'ideate', seed: 'Stock needs review', step: 'shape',
      approved: ['spark', 'map', 'clarify'], trailSeenAt: new Date().toISOString(),
      chosenShapeId: 'insight', revision: 7, brief: 'Existing brief',
      shapes: ['insight', 'copilot', 'automation'].map(kind => ({
        id: kind, kind, title: `${kind} option`, value: 'Valuable', surfaces: [], effort: 'S',
        recommended: kind === 'copilot', humanAction: 'Reviews each request from a regional inventory manager before approving anything.',
      })),
    }]));
  });
  await page.goto('/ideate/compare-options');
  const choices = page.getByRole('group', { name: 'Preview an approach' });
  await expect(choices.getByRole('button', { name: /Insight/ })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('3');
  await expect(choices.getByRole('button', { name: /Automation/ })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Continue with Insight' })).toBeVisible();
  const readSaved = () => page.evaluate(() => JSON.parse(localStorage.getItem('v2v.ideate.ideas.v1')!)[0]);
  expect(await readSaved()).toMatchObject({ chosenShapeId: 'insight', revision: 7, brief: 'Existing brief' });
  await page.getByRole('button', { name: 'Choose Automation' }).click();
  await expect(page.getByRole('button', { name: 'Continue with Automation' })).toBeVisible();
  expect(await readSaved()).toMatchObject({ chosenShapeId: 'automation' });
});

test('switching mid-animation cancels the earlier handoff and announces only the current outcome', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/ideate/sample-retail');
  await page.getByRole('navigation', { name: 'Idea steps' }).getByRole('button', { name: /Step 4 of 7/ }).click();
  const choices = page.getByRole('group', { name: 'Preview an approach' });
  const scene = page.getByRole('region', { name: 'Decision preview' });
  await expect(scene.getByRole('button', { name: 'Replay' })).toBeVisible();
  await choices.getByRole('button', { name: /Copilot/ }).click();
  await choices.getByRole('button', { name: /Automation/ }).click();
  await scene.getByRole('button', { name: /Skip/ }).click();
  await expect(scene.getByRole('status')).toContainText('Without a routing rule, the case stays with the analyst.');
  await scene.getByRole('button', { name: 'Replay' }).click();
  await expect(scene.getByRole('status')).toBeEmpty();
  await choices.getByRole('button', { name: /Insight/ }).click();
  await expect(scene.getByRole('status')).toContainText('The AI stops at the alert.');
  await expect(scene.getByRole('button', { name: 'Replay' })).toBeVisible();
});

test('sample brief has one copy action, returns from the business case and opens an editable unsubmitted copy', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/ideate/sample-retail');
  const steps = page.getByRole('navigation', { name: 'Idea steps' });
  await steps.getByRole('button', { name: /Step 7 of 7/ }).click();
  const next = page.getByRole('complementary', { name: 'What happens next' });
  const copy = page.getByRole('button', { name: 'Create editable copy' });
  const businessCase = page.getByRole('button', { name: 'View sample business case' });
  await expect(copy).toHaveCount(1);
  await expect(copy).toBeInViewport();
  await expect(businessCase).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Submit for approval' })).toHaveCount(0);
  await businessCase.click();
  await expect(page.getByRole('button', { name: 'Regenerate' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to brief' }).click();
  await expect(steps.getByRole('button', { name: /Step 7 of 7/ })).toHaveAttribute('aria-current', 'step');
  await businessCase.click();
  await page.goBack();
  await expect(copy).toBeVisible();
  for (const width of [1920, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(copy).toBeInViewport();
    expect(await copy.evaluate(el => el.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await copy.click();
  await expect(next.getByRole('heading', { name: 'Your editable copy' })).toBeVisible();
  await expect(next.getByRole('button', { name: 'Submit for approval' })).toBeInViewport();
  await expect(copy).toHaveCount(0);
  const [saved] = await page.evaluate(() => JSON.parse(localStorage.getItem('v2v.ideate.ideas.v1')!));
  expect(saved).toMatchObject({ step: 'brief', review: { status: 'draft' } });
  expect(saved.sessionId).toBeUndefined();
  await next.getByRole('button', { name: 'Check tests' }).click();
  await expect(steps.getByRole('button', { name: /Step 5 of 7/ })).toHaveAttribute('aria-current', 'step');
});

test('confirmation does not submit, failed saves block submission and a retry reaches My Ideas', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('v2v.ideate.ideas.v1', JSON.stringify([{
      id: 'brief-flow', industry: 'Retail', title: 'Restock sooner', mode: 'ideate', step: 'brief', revision: 2,
      brief: '## Problem\nAn empty shelf', seed: 'Shortages', spark: { title: 'Restock sooner', industry: 'Retail', statement: 'Shortages' },
      approved: ['spark', 'map', 'clarify', 'shape', 'questions', 'impact'], trailSeenAt: new Date().toISOString(),
    }]));
  });
  let canSave = false;
  let submissions = 0;
  await page.route('**/api/ideate/ideas/brief-flow', route => route.fulfill(canSave
    ? { json: { id: 'brief-flow' } } : { status: 503, json: { error: 'Offline' } }));
  await page.route('**/api/ideate/ideas/similar', route => route.fulfill({ json: { matches: [] } }));
  await page.route('**/api/ideate/submit', route => {
    submissions++;
    return route.fulfill({ json: { industry: 'retail', industryLabel: 'Retail', useCase: 'shortages', useCaseLabel: 'Shortages', version: 1,
      review: { status: 'pending', revision: 2, history: [] } } });
  });
  await page.goto('/ideate/brief-flow');
  await page.getByRole('button', { name: 'Confirm my brief' }).click();
  await expect(page.getByRole('heading', { name: 'Ready to submit for approval' })).toBeFocused();
  expect(submissions).toBe(0);
  const primary = page.getByRole('complementary', { name: 'What happens next' }).getByRole('button', { name: 'Submit for approval' });
  await primary.click();
  const dialog = page.getByRole('dialog', { name: 'Submit for approval' });
  await expect(dialog).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(primary).toBeFocused();
  await primary.click();
  const submit = dialog.getByRole('button', { name: 'Submit for approval' });
  await submit.click();
  await expect(page.getByText(/Save this idea to the server/)).toBeVisible();
  expect(submissions).toBe(0);
  canSave = true;
  await submit.click();
  await expect(page.getByText('Submitted for approval', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'My ideas' })).toBeVisible();
  await expect(page.getByText('Submitted "Restock sooner" for approval')).toBeVisible();
  expect(submissions).toBe(1);
});

test('brief actions follow the current revision and reviewer role without starting a build', async ({ page }) => {
  await page.addInitScript(() => {
    const cases = ['pending', 'changes_requested', 'approved', 'stale', 'update', 'continue'];
    localStorage.setItem('v2v.ideate.ideas.v1', JSON.stringify(cases.map(id => ({
      id, title: 'Stock check', mode: 'ideate', step: 'brief', revision: 3, brief: '## Problem\nShortages',
      approved: ['spark', 'map', 'clarify', 'shape', 'questions', 'impact', 'brief'],
      review: { status: ['pending', 'changes_requested'].includes(id) ? id : 'approved', revision: 3,
        approvedRevision: id === 'stale' ? 2 : 3, note: 'Check the delivery estimate.', history: [] },
      ...(['update', 'continue'].includes(id) && { sessionId: 'project', buildTarget: 'insights', buildStage: 'studio', builtRevision: id === 'update' ? 2 : 3 }),
    }))));
  });
  let reviewer = false;
  await page.route('**/api/ideate/reviews/capability', route => route.fulfill({ json: { canReview: reviewer } }));
  const next = page.getByRole('complementary', { name: 'What happens next' });
  for (const [id, name] of [
    ['pending', 'Track in My Ideas'], ['changes_requested', 'Revise the idea'], ['stale', 'Submit for approval'],
    ['approved', 'Start building'], ['update', 'Update build'], ['continue', 'Continue build'],
  ]) {
    await page.goto(`/ideate/${id}`);
    await expect(next.getByRole('button', { name, exact: true })).toBeInViewport();
    if (id === 'changes_requested') await expect(next.getByText(/Check the delivery estimate/)).toBeVisible();
    if (id === 'stale') await expect(next.getByRole('button', { name: /Start building|Update build/ })).toHaveCount(0);
  }
  reviewer = true;
  await page.goto('/ideate/pending');
  await next.getByRole('button', { name: 'Review submission' }).click();
  await expect(page.getByRole('dialog', { name: 'Stock check' })).toBeVisible();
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
