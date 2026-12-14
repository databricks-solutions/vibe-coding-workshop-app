import { expect, test } from '@playwright/test';

const setup = {
  section_tag: 'project_setup', section_title: 'Set up project', order_number: 2,
  system_prompt: 'Shared instructions', input_template: 'Shared template',
  bypass_llm: false, version: 2, coding_assistant: '__default__',
};
const genie = { ...setup, coding_assistant: 'genie-code', system_prompt: 'Genie instructions' };
const requirements = { ...setup, section_tag: 'prd_generation', section_title: 'Write requirements', order_number: 3 };

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { detail: 'Offline' } }));
  await page.route('**/api/session/default', route => route.fulfill({ json: { success: false } }));
  await page.route('**/api/session/status/lakebase', route =>
    route.fulfill({ json: { configured: true, mode: 'lakebase', reachable: true } }));
  await page.route('**/api/user/current', route =>
    route.fulfill({ json: { user: 'organizer@example.test', display_name: 'Organizer' } }));

  const rows = [setup, requirements, genie];
  await page.route(url => /^\/api\/config\/section-inputs(?:\/|$)/.test(url.pathname), route => {
    const request = route.request();
    const url = new URL(request.url());
    const assistant = url.searchParams.get('coding_assistant') ?? '__default__';
    if (url.pathname.endsWith('/latest')) {
      return route.fulfill({ json: rows.filter(row => row.coding_assistant === assistant) });
    }
    if (url.pathname.endsWith('/versions')) {
      return route.fulfill({ json: [{ version: 2 }, { version: 1 }] });
    }
    if (url.pathname.endsWith('/version/project_setup/1')) {
      return route.fulfill({ json: { ...setup, version: 1, system_prompt: 'Earlier instructions' } });
    }
    if (request.method() === 'POST' && url.pathname.endsWith('/section-inputs')) {
      const input = request.postDataJSON();
      const index = rows.findIndex(row => row.section_tag === input.section_tag && row.coding_assistant === input.coding_assistant);
      const saved = { ...input, version: 3 };
      rows[index] = saved;
      return route.fulfill({ json: saved });
    }
    return route.fulfill({ status: 404 });
  });
  await page.route('**/api/test-prompt-stream', route => route.fulfill({
    contentType: 'text/event-stream',
    body: 'data: {"type":"content","content":"Generated preview"}\n\ndata: {"type":"done"}\n\n',
  }));
});

test('groups the existing settings links and finds sections by chapter, title or tag', async ({ page }) => {
  await page.goto('/config');
  const nav = page.getByRole('navigation', { name: 'Configuration settings' });
  const workshop = nav.getByRole('group', { name: 'Workshop' });
  await expect(workshop.getByRole('link', { name: 'Parameters' })).toHaveAttribute('href', '/config/workshop-parameters');
  await expect(workshop.getByRole('link', { name: 'Visibility' })).toHaveAttribute('href', '/config/step-visibility');
  await expect(workshop.getByRole('link', { name: 'Leaderboards' })).toHaveAttribute('href', '/config/leaderboards');
  await expect(nav.getByRole('group', { name: 'Content' }).getByRole('link', { name: 'Section prompts' })).toHaveAttribute('aria-current', 'page');
  const tools = nav.getByRole('group', { name: 'Tools' });
  await expect(tools.getByRole('link', { name: 'AI Gateway' })).toHaveAttribute('href', '/config/ai-gateway');
  await expect(tools.getByRole('link', { name: 'Test scenario' })).toHaveAttribute('href', '/config/test-scenario');

  const search = page.getByRole('searchbox', { name: 'Search sections and chapters' });
  await search.fill('Foundation');
  await expect(page.getByRole('heading', { name: /Foundation/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Prompt editor' })).toHaveCount(0);
  await search.fill('requirements');
  await expect(page.getByRole('button', { name: /Set up project/ })).toHaveCount(0);
  await search.fill('project_setup');
  await page.getByRole('button', { name: /Set up project/ }).press('Enter');
  await expect(page).toHaveURL(/step=project_setup/);
  await expect(page.getByRole('heading', { name: 'Set up project' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Version 1' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Create CoDA variant' })).toBeHidden();
});

test('guards section, assistant, version and route changes and restores drafts on Back', async ({ page }) => {
  await page.goto('/config/section-inputs?step=project_setup');
  const editor = page.getByRole('region', { name: 'Prompt editor' });
  const assistant = editor.getByRole('combobox', { name: 'Assistant' });
  const field = editor.getByRole('textbox', { name: 'System prompt' });
  await editor.getByRole('button', { name: 'Edit', exact: true }).click();
  await field.fill('Keep these changes');
  await expect(editor.getByText('Unsaved changes')).toBeVisible();

  page.once('dialog', dialog => dialog.dismiss());
  await assistant.selectOption('genie-code');
  await expect(assistant).toHaveValue('__default__');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: /Write requirements/ }).click();
  await expect(page).toHaveURL(/step=project_setup/);
  await editor.locator('summary', { hasText: 'Version history' }).click();
  page.once('dialog', dialog => dialog.dismiss());
  await editor.getByRole('button', { name: 'Version 1', exact: true }).click();
  const settings = page.getByRole('navigation', { name: 'Configuration settings' });
  const gateway = settings.getByRole('link', { name: 'AI Gateway' });
  page.once('dialog', dialog => dialog.dismiss());
  await gateway.click();
  await expect(field).toHaveValue('Keep these changes');

  page.once('dialog', dialog => dialog.accept());
  await assistant.selectOption('genie-code');
  await expect(editor.getByText('Genie instructions')).toBeVisible();
  await page.goBack();
  await expect(field).toHaveValue('Keep these changes');
  page.once('dialog', dialog => dialog.accept());
  await gateway.click();
  await expect(gateway).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(field).toHaveValue('Keep these changes');
});

test('keeps a copied version after a failed save and a reload', async ({ page }) => {
  await page.route('**/api/config/section-inputs', route => route.fulfill({ status: 409 }));
  await page.goto('/config/section-inputs?step=project_setup');
  const editor = page.getByRole('region', { name: 'Prompt editor' });
  await editor.locator('summary', { hasText: 'Version history' }).click();
  await editor.getByRole('button', { name: 'Version 1', exact: true }).click();
  await expect(editor.getByText('Earlier instructions')).toBeVisible();
  await editor.getByRole('button', { name: 'Copy to draft' }).click();
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save new version' }).click();
  await expect(page.getByText(/Save failed:/)).toBeVisible();
  const field = editor.getByRole('textbox', { name: 'System prompt' });
  await expect(field).toHaveValue('Earlier instructions');
  page.once('dialog', dialog => dialog.accept());
  await page.reload();
  await expect(field).toHaveValue('Earlier instructions');
  await expect(editor.getByText('Unsaved changes')).toBeVisible();
});

test('tests and saves only the selected variant, then clears its draft', async ({ page }) => {
  await page.goto('/config/section-inputs?step=project_setup');
  const editor = page.getByRole('region', { name: 'Prompt editor' });
  const assistant = editor.getByRole('combobox', { name: 'Assistant' });
  await assistant.selectOption('genie-code');
  await expect(editor.getByText('Genie instructions')).toBeVisible();
  await editor.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(editor.getByRole('textbox', { name: 'Section title' })).toBeDisabled();
  await editor.getByRole('textbox', { name: 'System prompt' }).fill('Customize for Genie');
  const expected = { section_tag: 'project_setup', coding_assistant: 'genie-code', system_prompt: 'Customize for Genie' };
  const testRequest = page.waitForRequest('**/api/test-prompt-stream');
  await editor.getByRole('button', { name: 'Test', exact: true }).click();
  expect((await testRequest).postDataJSON()).toMatchObject(expected);
  await expect(editor.getByText('Generated preview')).toBeVisible();
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  const saveRequest = page.waitForRequest('**/api/config/section-inputs');
  await page.getByRole('dialog').getByRole('button', { name: 'Save new version' }).click();
  expect((await saveRequest).postDataJSON()).toMatchObject(expected);
  await expect(editor.getByText('Unsaved changes')).toHaveCount(0);
  await assistant.selectOption('__default__');
  await expect(editor.getByText('Shared instructions')).toBeVisible();
  await assistant.selectOption('genie-code');
  await expect(editor.getByText('Customize for Genie')).toBeVisible();
  await expect(editor.getByRole('textbox', { name: 'System prompt' })).toHaveCount(0);
});

test('phone shows one pane, guards a quick bypass edit and recovers it after Back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/config/section-inputs');
  const search = page.getByRole('searchbox', { name: 'Search sections and chapters' });
  await search.fill('project_setup');
  await page.getByRole('button', { name: /Set up project/ }).click();
  await expect(search).toBeHidden();
  const editor = page.getByRole('region', { name: 'Prompt editor' });
  await editor.getByRole('button', { name: 'Input template' }).click();
  const bypass = editor.getByRole('checkbox', { name: /skip LLM/ });
  await bypass.check();
  await expect(editor.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
  await expect(editor.getByRole('button', { name: 'Test', exact: true })).toBeInViewport();
  page.once('dialog', dialog => dialog.dismiss());
  await editor.getByRole('button', { name: 'Sections' }).click();
  await expect(bypass).toBeChecked();
  await page.goBack();
  await expect(search).toHaveValue('project_setup');
  await page.getByRole('button', { name: /Unsaved: Default/ }).click();
  await expect(bypass).toBeChecked();
  page.once('dialog', dialog => dialog.accept());
  await editor.getByRole('button', { name: 'Cancel' }).click();
  await expect(bypass).not.toBeChecked();
  await editor.getByRole('button', { name: 'Sections' }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('project_setup');
});
