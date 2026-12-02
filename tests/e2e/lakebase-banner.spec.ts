import { test, expect } from '@playwright/test';

/**
 * The e2e backend runs with USE_LAKEBASE=false and no PG env, so sessions are
 * never stored. The app must say so, without covering any control.
 */
test('banner says progress cannot be saved when the session store is off', async ({ page }) => {
  await page.goto('/');
  const banner = page.getByTestId('lakebase-unavailable-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Progress can't be saved right now");

  await banner.getByRole('button', { name: 'Dismiss' }).click();
  await expect(banner).toBeHidden();
});

test('banner appears when a progress write answers success:false mid-session', async ({ page }) => {
  // The store looks healthy at bootstrap...
  await page.route('**/api/session/status/lakebase', route =>
    route.fulfill({ json: { configured: true, mode: 'lakebase', reachable: true } }));
  await page.route('**/api/session/default', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), persisted: true } });
  });
  // ...then a write is answered HTTP 200 with success:false (store went away).
  await page.route('**/api/session/update-metadata', route =>
    route.fulfill({ json: { success: false, message: 'Failed to update session metadata' } }));

  await page.goto('/');
  const banner = page.getByTestId('lakebase-unavailable-banner');
  await expect(banner).toHaveCount(0);

  await page.getByRole('button', { name: /get started/i }).click();
  await page.locator('#coding-assistant-section').getByRole('button', { name: /Genie Code/ }).first().click();

  await expect(banner).toBeVisible();
});
