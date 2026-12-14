import { expect, test } from '@playwright/test';
import type { LibraryCollection, LibraryPayload, LibraryUseCase } from '../../src/api/library';

function collection(id: string, label: string, kind: LibraryCollection['kind'], enabled = true): LibraryCollection {
  return {
    collection_id: id, label, kind, is_enabled: enabled, display_order: 1,
    description: null, icon: null, color: null,
  };
}

const forecast: LibraryUseCase = {
  industry: 'retail', industry_label: 'Retail', use_case: 'forecast', use_case_label: 'Store forecast',
  is_active: true, is_certified: true, path_type: 'use_case', source: 'seed',
  prompt_template: 'Forecast sales for each store.', version: 1, version_count: 1,
  category: null, category_order: null, display_order: 1, created_by: null, updated_at: '2026-10-01',
};

const library: LibraryPayload = {
  capabilities: { tables: true, source: true },
  collections: [
    collection('retail', 'Retail', 'industry'),
    collection('travel', 'Travel', 'industry', false),
    collection('finance', 'Finance', 'function'),
  ],
  use_cases: [
    forecast,
    { ...forecast, use_case: 'draft', use_case_label: 'Draft idea', is_active: false, is_certified: false, source: 'ideate_pending' },
    { ...forecast, industry: 'travel', industry_label: 'Travel', use_case: 'fares', use_case_label: 'Fare planner' },
  ],
  members: [{
    collection_id: 'finance', home_industry: 'retail', use_case: 'forecast',
    category: null, category_order: null, display_order: 1,
  }],
};

test.beforeEach(async ({ page }) => {
  await page.route(url => url.pathname.startsWith('/api/'), route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/config/library') return route.fulfill({ json: library });
    if (path === '/api/user/current') return route.fulfill({ json: { user: 'organizer@example.test', display_name: 'Organizer' } });
    if (path === '/api/session/default') return route.fulfill({ json: { success: false } });
    if (path === '/api/session/status/lakebase') return route.fulfill({ json: { configured: true, mode: 'lakebase', reachable: true } });
    if (['/api/config/collections/travel', '/api/config/collections/order', '/api/config/use-cases/bulk'].includes(path)) {
      return route.fulfill({ json: { success: true } });
    }
    return route.fulfill({ status: 503, json: { detail: 'Offline' } });
  });
});

test('one click previews only live, attendee-visible choices and counts cross-listings once', async ({ page }) => {
  await page.goto('/library');
  await expect(page.getByText('1 use case · 2 collections · 1 certified')).toBeVisible();
  await expect(page.getByRole('button', { name: '1 idea needs review' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Search library' })).toBeVisible();
  for (const title of ['Catalog totals', 'Coverage map', 'Recently edited']) {
    await expect(page.locator('details').filter({ has: page.getByText(title, { exact: true }) })).toHaveJSProperty('open', false);
  }

  const preview = page.getByRole('button', { name: 'Preview as attendee' });
  await expect(preview).toBeInViewport();
  await preview.click();
  const dialog = page.getByRole('dialog', { name: 'Preview as attendee' });
  await expect(dialog.getByText('Store forecast')).toBeVisible();
  await expect(dialog.getByText(/Draft idea|Fare planner|Travel/)).toHaveCount(0);
  await dialog.getByRole('tab', { name: 'Business function' }).click();
  await expect(dialog.getByRole('button', { name: 'Finance' })).toBeVisible();
  await expect(dialog.getByText('Store forecast')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview).toBeFocused();
});

test('phone: Collections returns focus, separates hidden from live, and closes on navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/library');
  const trigger = page.getByRole('button', { name: 'Collections', exact: true });
  const drawer = page.getByRole('dialog', { name: 'Collections' });
  await trigger.click();
  await expect(drawer.getByRole('button', { name: 'Close collections' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await drawer.getByRole('button', { name: /Travel Hidden · 1 of 1 live/ }).press('Enter');
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/\/library\/c\/travel$/);
  await expect(page.getByRole('switch', { name: 'Enable collection for attendees' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Live: Fare planner' })).toBeChecked();
  await page.getByRole('button', { name: 'Preview as attendee' }).click();
  const preview = page.getByRole('dialog', { name: 'Preview as attendee' });
  await expect(preview.getByText('Travel is hidden from attendees.')).toBeVisible();
  await expect(preview.getByText('Fare planner')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const update = page.waitForRequest('**/api/config/collections/travel');
  await page.getByRole('switch', { name: 'Enable collection for attendees' }).click();
  expect((await update).postDataJSON()).toEqual({ is_enabled: true });
  await page.getByRole('button', { name: 'Preview as attendee' }).click();
  await expect(preview.getByText('Fare planner')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goBack();
  await expect(page.getByText('2 use cases · 3 collections · 2 certified')).toBeVisible();
});

test('coverage opens a prefilled gap or drills down to just the intersection', async ({ page }) => {
  await page.goto('/library');
  await page.getByText('Coverage map', { exact: true }).click();
  await page.getByRole('button', { name: 'Create Finance use case for Travel' }).click();
  const builder = page.getByRole('dialog', { name: 'New use case' });
  await expect(builder.getByRole('combobox', { name: 'Home collection' })).toHaveValue('travel');
  await expect(builder.getByRole('button', { name: 'Remove Finance' })).toBeVisible();
  await builder.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Retail and Finance: 1' }).click();
  await expect(page).toHaveURL(/\/library\/all\?in=retail,finance$/);
  await expect(page.getByRole('row').filter({ hasText: 'Store forecast' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: /Draft idea|Fare planner/ })).toHaveCount(0);
});

test('desktop collection drag and bulk editing keep their API targets', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/library/all');
  const nav = page.getByRole('navigation', { name: 'Library navigation' });
  const reorder = page.waitForRequest('**/api/config/collections/order');
  await nav.getByRole('button', { name: /^Travel Hidden/ }).dragTo(nav.getByRole('button', { name: /^Retail Visible/ }));
  expect((await reorder).postDataJSON()).toEqual({ ids: ['travel', 'retail'] });

  await page.getByRole('button', { name: 'Select Store forecast' }).click();
  await page.getByRole('button', { name: 'Select Fare planner' }).click();
  const bulk = page.waitForRequest('**/api/config/use-cases/bulk');
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  expect((await bulk).postDataJSON()).toEqual({
    items: [{ industry: 'retail', use_case: 'forecast' }, { industry: 'travel', use_case: 'fares' }],
    is_active: false,
  });
});
