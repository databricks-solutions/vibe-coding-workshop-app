import { test, expect, type Page } from '@playwright/test';

/**
 * Unified Workshop Path & Architecture picker:
 * - Classic shows a track chooser with Build Forward / Reverse ETL at the top.
 * - Genie Accelerator is the recommended offline default.
 */

async function openPathSection(page: Page) {
  // The expandable Path & Architecture section belongs to the Classic wizard.
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { detail: 'Offline' } }));
  await page.goto('/?layout=classic');
  const section = page.locator('#path-architecture-section');
  await section.getByRole('button', { name: /Workshop Path & Architecture/ }).click();
  await expect(section.getByTestId('other-paths')).toBeVisible();
  return section;
}

test.describe('Unified Workshop Path selector', () => {
  test('selecting Genie Accelerator reveals its path and allows returning to other tracks', async ({ page }) => {
    const section = await openPathSection(page);
    const genieCard = section.getByTestId('genie-recommended-card');

    await expect(section.getByRole('button', { name: /Reverse ETL/ })).toBeVisible();
    await expect(genieCard).toBeVisible();
    await expect(section.getByTestId('genie-recommended-badge')).toContainText('Recommended');

    // The offline default already selects Genie. Start the round trip on a different track.
    await expect(genieCard).toHaveAttribute('data-selected', 'true');
    await section.getByTestId('see-other-tracks-btn').click();
    await expect(genieCard).toHaveAttribute('data-selected', 'false');
    await genieCard.locator('button[aria-pressed]').click();
    await expect(genieCard).toHaveAttribute('data-selected', 'true');
    await expect(section.getByText('Your Genie Accelerator Path')).toBeVisible();

    // Click See other tracks to return to the persona columns
    await section.getByTestId('see-other-tracks-btn').click();
    await expect(genieCard).toHaveAttribute('data-selected', 'false');
    await expect(section.getByText('Application Developers', { exact: true })).toBeVisible();
  });

  test('Reverse ETL hides the Accelerators column until Build Forward is clicked', async ({ page }) => {
    const section = await openPathSection(page);

    await section.getByRole('button', { name: /Reverse ETL/ }).click();
    await expect(section.getByTestId('genie-recommended-card')).toHaveCount(0);

    await section.getByRole('button', { name: /Build Forward/ }).first().click();
    await expect(section.getByTestId('genie-recommended-card')).toBeVisible();
  });
});
