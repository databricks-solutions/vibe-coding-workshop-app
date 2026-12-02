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
