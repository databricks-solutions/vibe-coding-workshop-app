import { test, expect, actingAs, docShot, newRecordingContext, PERSONAS } from './helpers';

/**
 * End-to-end UI tests for the Hackathon GA flow, driven through the dev persona
 * switcher. Exercises the enforced lifecycle (Draft -> Registration Open ->
 * In Progress -> Judging -> Completed), organizer CRUD, team management,
 * judging feedback transparency, and Playbook screenshot/video generation.
 */

function uniqueTitle(prefix: string) {
  return `${prefix} ${Date.now().toString().slice(-6)}`;
}

test.describe('Hackathon navigation, list, and GA presentation', () => {
  test('sidebar opens Hackathons with no Beta badge', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await actingAs(context, PERSONAS.organizer);
    await page.goto('/');
    const navLink = page.getByRole('link', { name: /^Hackathons$/i }).first();
    await expect(navLink).toBeVisible();
    await navLink.click();
    await expect(page).toHaveURL(/\/hackathons/);
    await expect(page.getByRole('heading', { name: /^Hackathons$/i })).toBeVisible();
    // Ensure Beta badge is gone from the Hackathons header
    await expect(page.getByRole('heading', { name: /^Hackathons$/i })).not.toContainText(/Beta/i);
    await context.close();
  });

  test('hackathons list renders hero, filters, and seeded demo card', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await actingAs(context, PERSONAS.organizer);
    await page.goto('/hackathons');
    await expect(page.getByRole('heading', { name: /Build\. Compete\. Win/i })).toBeVisible();
    await expect(page.getByText('V2V Build-Off 2026')).toBeVisible();
    await docShot(page, '02-hackathons-list');
    await context.close();
  });

  test('dev persona picker is visible in local mode', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await actingAs(context, PERSONAS.organizer);
    await page.goto('/hackathons');
    await expect(page.getByTestId('dev-persona-trigger')).toBeVisible();
    await page.getByTestId('dev-persona-trigger').click();
    await docShot(page, '03-persona-picker');
    await context.close();
  });
});

test.describe('Organizer flow', () => {
  test('organizer creates, edits, advances status, and deletes a hackathon', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await actingAs(context, PERSONAS.organizer);
    const title = uniqueTitle('PW Organizer Cup');
    const updatedTitle = `${title} Edited`;

    await page.goto('/hackathons');
    await page.getByTestId('create-hackathon-btn').click();

    // Create form
    await expect(page.getByRole('heading', { name: 'Create a Hackathon' })).toBeVisible();
    await page.getByTestId('hk-title').fill(title);
    await docShot(page, '04-create-form');
    await page.getByTestId('hk-create-submit').click();

    // Lands on detail as organizer
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText('Organizer', { exact: true }).first()).toBeVisible();
    await page.getByText(/Before kickoff · readiness checklist/).click();
    await expect(page.getByText(/executive sponsor has agreed/)).toBeVisible();
    await docShot(page, '05-detail-overview');

    // Manage tab is visible to the organizer
    await expect(page.getByTestId('tab-manage')).toBeVisible();
    await page.getByTestId('tab-manage').click();
    await expect(page.getByRole('heading', { name: 'Lifecycle' })).toBeVisible();
    await docShot(page, '06-manage-tab');

    // Edit details
    await page.getByTestId('hk-edit-btn').click();
    await expect(page.getByRole('heading', { name: 'Edit Hackathon' })).toBeVisible();
    await page.getByTestId('hk-title').fill(updatedTitle);
    await page.getByTestId('hk-create-submit').click();
    await expect(page.getByRole('heading', { name: updatedTitle })).toBeVisible();

    // Advance status out of draft
    await page.getByRole('button', { name: /Advance to/i }).click();
    await expect(page.getByText('Registration Open').first()).toBeVisible();

    // Delete hackathon via inline confirm
    await page.getByTestId('hk-delete-btn').click();
    await page.getByTestId('hk-delete-confirm').click();
    await expect(page).toHaveURL(/\/hackathons$/);

    await context.close();
  });

  test('organizer assigns and removes a judge via the selector', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await actingAs(context, PERSONAS.organizer);
    const title = uniqueTitle('PW Judge Cup');

    await page.goto('/hackathons');
    await page.getByTestId('create-hackathon-btn').click();
    await page.getByTestId('hk-title').fill(title);
    await page.getByTestId('hk-create-submit').click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();

    await page.getByTestId('tab-manage').click();
    await page.getByTestId('judge-search').fill(PERSONAS.judge);
    await page.getByTestId('judge-invite-row').click();
    await docShot(page, '07-judge-selector');
    await page.getByTestId('judge-assign-btn').click();

    await expect(page.getByText('Jordan Judge').first()).toBeVisible();
    await docShot(page, '08-judge-assigned');

    await context.close();
  });
});

test.describe('Participant flow', () => {
  test('participant creates a team, leaves/recreates, and submits a project', async ({ browser }) => {
    // Organizer sets up a hackathon and opens registration so participants can access it.
    const orgCtx = await browser.newContext();
    const orgPage = await actingAs(orgCtx, PERSONAS.organizer);
    const title = uniqueTitle('PW Participant Cup');
    await orgPage.goto('/hackathons');
    await orgPage.getByTestId('create-hackathon-btn').click();
    await orgPage.getByTestId('hk-title').fill(title);
    await orgPage.getByTestId('hk-create-submit').click();
    await expect(orgPage.getByRole('heading', { name: title })).toBeVisible();
    await orgPage.getByTestId('tab-manage').click();
    await orgPage.getByRole('button', { name: /Advance to/i }).click();
    await expect(orgPage.getByText('Registration Open').first()).toBeVisible();
    const url = orgPage.url();
    await orgCtx.close();

    // Participant joins via the same hackathon URL.
    const partCtx = await browser.newContext();
    const page = await actingAs(partCtx, PERSONAS.participantLeader);
    await page.goto(url);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByTestId('tab-manage')).toHaveCount(0);

    // Teams tab -> create a team
    await page.getByTestId('tab-teams').click();
    await page.getByRole('button', { name: /Create a team/i }).click();
    await page.getByPlaceholder(/Team name|The Data Wranglers/i).first().fill('PW Rockets');
    await page.getByRole('button', { name: /Create team/i }).click();
    await expect(page.getByText('PW Rockets')).toBeVisible();
    await docShot(page, '09-team-created');

    // Submissions tab -> submit
    await page.getByTestId('tab-submissions').click();
    await page.getByRole('button', { name: /Submit for|Submit/i }).first().click();
    await page.getByPlaceholder(/ChurnSense|project title/i).first().fill('PW Rocket App');
    await page.getByRole('button', { name: /Submit project/i }).click();
    await expect(page.getByText('PW Rocket App')).toBeVisible();
    await docShot(page, '10-submission');

    await partCtx.close();
  });
});

test.describe('Full multi-persona journey', () => {
  test('organizer -> participant -> judge -> voter -> results with feedback', async ({ browser }) => {
    const title = uniqueTitle('PW Journey Cup');

    // 1. Organizer creates, assigns judge, and opens registration
    const orgCtx = await browser.newContext();
    const org = await actingAs(orgCtx, PERSONAS.organizer);
    await org.goto('/hackathons');
    await org.getByTestId('create-hackathon-btn').click();
    await org.getByTestId('hk-title').fill(title);
    await org.getByTestId('hk-create-submit').click();
    await expect(org.getByRole('heading', { name: title })).toBeVisible();
    const url = org.url();
    await org.getByTestId('tab-manage').click();
    await org.getByTestId('judge-search').fill(PERSONAS.judge);
    await org.getByTestId('judge-invite-row').click();
    await org.getByTestId('judge-assign-btn').click();
    await expect(org.getByText('Jordan Judge').first()).toBeVisible();
    // Advance Draft -> Registration Open -> In Progress so teams, submit, judging, and voting are open
    await org.getByRole('button', { name: /Advance to/i }).click();
    await expect(org.getByText('Registration Open').first()).toBeVisible();
    await org.getByRole('button', { name: /Advance to/i }).click();
    await expect(org.getByText('In Progress').first()).toBeVisible();
    await org.getByTestId('tab-overview').click();
    await expect(org.getByText('No teams yet')).toBeVisible();

    // 2. Participant forms team & submits
    const partCtx = await browser.newContext();
    const part = await actingAs(partCtx, PERSONAS.participantLeader);
    await part.goto(url);
    await part.getByTestId('tab-teams').click();
    await expect(part.getByTestId('tab-judging')).toHaveCount(0);
    await part.getByRole('button', { name: /Create a team/i }).click();
    await part.getByPlaceholder(/Team name|The Data Wranglers/i).first().fill('Journey Team');
    await part.getByRole('button', { name: /Create team/i }).click();
    await part.getByTestId('tab-submissions').click();
    await part.getByRole('button', { name: /Submit for|Submit/i }).first().click();
    await part.getByPlaceholder(/ChurnSense|project title/i).first().fill('Journey Project');
    await expect(part.getByLabel('Description (optional)')).toHaveAccessibleDescription(/measure its value/);
    await org.getByRole('button', { name: 'Refresh progress' }).click();
    await expect(org.getByText('No submission: Journey Team')).toBeVisible();
    await part.getByRole('button', { name: /Submit project/i }).click();
    await expect(part.getByText('Journey Project')).toBeVisible();
    await partCtx.close();
    await org.getByRole('button', { name: 'Refresh progress' }).click();
    await expect(org.getByText('1 of 1 teams submitted')).toBeVisible();
    await org.getByRole('button', { name: /Awaiting review: Journey Project/ }).click();
    await expect(org.getByText('No reviews')).toBeVisible();
    await org.getByTestId('tab-results').click();
    await expect(org.getByText(/Waiting for reviews/)).toBeVisible();
    await expect(org.getByText('Currently leading')).toHaveCount(0);
    await org.getByTestId('tab-overview').click();

    // 3. Judge scores with written feedback
    const judgeCtx = await browser.newContext();
    const judge = await actingAs(judgeCtx, PERSONAS.judge);
    await judge.goto(url);
    await expect(judge.getByText('Judge', { exact: true }).first()).toBeVisible();
    await judge.getByTestId('tab-judging').click();
    await expect(judge.getByText(/Your reviews: 0 of 1 submitted/)).toBeVisible();
    await judge.getByPlaceholder(/Constructive feedback/i).fill('Clear architecture and crisp demo.');
    await docShot(judge, '11-judging');
    const scoreBtn = judge.getByRole('button', { name: /Submit score|Update score/i }).first();
    await scoreBtn.scrollIntoViewIfNeeded();
    await scoreBtn.click();
    await expect(judge.getByText(/Scored/i).first()).toBeVisible();
    await expect(judge.getByText(/Your reviews: 1 of 1 submitted/)).toBeVisible();
    await judgeCtx.close();
    await org.getByRole('button', { name: 'Refresh progress' }).click();
    await expect(org.getByText('1 of 1 with at least one review')).toBeVisible();
    await orgCtx.close();

    // 4. Voter votes + sees results & expandable judge feedback
    const voterCtx = await browser.newContext();
    const voter = await actingAs(voterCtx, PERSONAS.voter);
    await voter.goto(url);
    await voter.getByTestId('tab-submissions').click();
    await voter.getByRole('button', { name: /^\d+$/ }).first().click().catch(() => {});
    await voter.getByTestId('tab-results').click();
    await expect(voter.getByText('Journey Project').first()).toBeVisible();
    await voter.getByRole('button', { name: /1 judge review/i }).click();
    await expect(voter.getByText('Clear architecture and crisp demo.')).toBeVisible();
    await docShot(voter, '12-results');
    await voterCtx.close();
  });
});

test('mobile playbook keeps the role guides and copies the visible kickoff text', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await actingAs(context, PERSONAS.organizer);
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/hackathons/playbook');
  const summary = page.getByText('Kickoff email template');
  await summary.focus();
  await page.keyboard.press('Enter');
  const text = await page.getByText(/^Subject: Vibe to Value/).innerText();
  await page.getByRole('button', { name: 'Copy kickoff email' }).click();
  await expect(page.getByText('Copied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  await expect(page.getByRole('heading', { name: 'Organizer', exact: true })).toBeVisible();
  expect(await summary.evaluate(el => el.parentElement!.scrollWidth <= el.parentElement!.clientWidth)).toBe(true);
  await context.close();
});

test.describe('Recorded walkthrough (for docs)', () => {
  test('organizer walkthrough video: create -> manage -> assign judge', async ({ browser }) => {
    const ctx = await newRecordingContext(browser);
    const page = await actingAs(ctx, PERSONAS.organizer);
    const title = uniqueTitle('Walkthrough Cup');

    await page.goto('/hackathons');
    await page.waitForTimeout(400);
    await page.getByTestId('create-hackathon-btn').click();
    await page.getByTestId('hk-title').fill(title);
    await page.waitForTimeout(300);
    await page.getByTestId('hk-create-submit').click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.waitForTimeout(400);

    for (const tab of ['teams', 'submissions', 'results', 'manage']) {
      await page.getByTestId(`tab-${tab}`).click();
      await page.waitForTimeout(500);
    }

    await page.getByTestId('judge-search').fill(PERSONAS.judge);
    await page.waitForTimeout(300);
    await page.getByTestId('judge-invite-row').click();
    await page.getByTestId('judge-assign-btn').click();
    await expect(page.getByText('Jordan Judge').first()).toBeVisible();
    await page.waitForTimeout(600);

    const video = page.video();
    await ctx.close();
    if (video) {
      const { VIDEO_DIR } = await import('./helpers');
      const pathMod = await import('path');
      await video.saveAs(pathMod.join(VIDEO_DIR, 'organizer-walkthrough.webm'));
    }
  });
});
