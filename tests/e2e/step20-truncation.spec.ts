import { test, expect } from '@playwright/test';

/**
 * The step-20 (Iterate & Enhance) "cut off at the token limit" flag is stored in
 * session_parameters.truncated_step_20, so a reload still warns on step 20 and
 * step 21 (Redeploy & Test) warns that the plan it relies on is incomplete.
 *
 * The e2e backend stores no sessions, so the default-session load is answered
 * with a returning app-only session whose first four steps are done (and its
 * outline, which the backend cannot compose for an unstored session).
 */
test('a truncated step-20 plan still warns after load, and step 21 warns too', async ({ page }) => {
  await page.route('**/api/session/default', async route => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({
      response,
      json: {
        ...body,
        industry: 'retail',
        industry_label: 'Retail',
        use_case: 'demand_forecasting',
        use_case_label: 'Demand Forecasting',
        workshop_level: 'app-only',
        completed_gates: ['use_case_selection', 'project_setup', 'prd_generation', 'cursor_copilot_ui_design', 'deploy_databricks_app'],
        skipped_gates: [],
        step_prompts: { 20: '## Change Manifest\nA plan that was cut off mid-sentence' },
        session_parameters: {
          ...(body.session_parameters || {}),
          coding_assistant: 'cursor',
          level_explicitly_selected: true,
          truncated_step_20: true,
        },
      },
    });
  });

  // Unsaved sessions have no stored outline: answer with the app-only track's.
  await page.route('**/api/track/app-only/outline?*', route => route.fulfill({
    json: {
      track: 'app-only',
      session_id: null,
      outline: [
        ['project_setup', 'Set Up Project', 'done'],
        ['prd_generation', 'PRD Generation', 'done'],
        ['cursor_copilot_ui_design', 'UI Design', 'done'],
        ['deploy_databricks_app', 'Deploy App', 'done'],
        ['iterate_enhance', 'Iterate & Enhance', 'current'],
        ['redeploy_test', 'Redeploy & Test', 'locked'],
        ['workspace_cleanup', 'Workspace Clean Up', 'locked'],
      ].map(([sectionTag, title, status]) => ({ sectionTag, title, status, execution: 'agent-doable' })),
    },
  }));

  await page.goto('/');

  const step20 = page.locator('[data-step-number="20"]');
  await expect(step20).toBeVisible();
  if (!(await step20.getByText('A plan that was cut off mid-sentence').isVisible())) {
    await step20.getByText('Iterate & Enhance App').click();
  }
  await expect(step20.getByText('A plan that was cut off mid-sentence')).toBeVisible();
  await expect(step20.getByText(/Generation stopped at the token limit/)).toBeVisible();

  const step21 = page.locator('[data-step-number="21"]');
  await step21.getByText('Redeploy & Test Application').click();
  await expect(step21.getByText(
    'The Iterate & Enhance plan (step 20) was cut off at the token limit. Regenerate step 20 before running this step — this step relies on its Change Manifest, Smoke Tests, Regression-Risk Surface and Migrations sections.',
  )).toBeVisible();
});
