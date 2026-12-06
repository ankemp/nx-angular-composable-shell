// @nx-depends-on: feature-a, feature-dashboard, shell-nav
import { expect, test } from '@playwright/test';
import {
  FEATURE_A_BATCH_MAX,
  FEATURE_A_BATCH_MIN,
  FEATURE_A_VERSION,
} from '@nacs/feature-a/constants';

test.describe('Feature A', () => {
  test('renders Feature A details and stat blocks', async ({ page }) => {
    await page.goto('/feature-a');

    await expect(
      page.getByRole('heading', { level: 2, name: 'Feature A' }),
    ).toBeVisible();
    await expect(page.locator('.feature-version')).toHaveText(
      FEATURE_A_VERSION,
    );
    await expect(page.locator('.feature-badge')).toHaveText('A');
    await expect(page.locator('.feature-description')).toContainText(
      'standalone micro-frontend module',
    );

    const stats = page.locator('.feature-stats .stat');
    await expect(stats).toHaveCount(3);
    await expect(stats.locator('.stat-label')).toHaveText([
      'Records Processed',
      'Success Rate',
      'Last Sync',
    ]);
    await expect(
      stats.filter({ hasText: 'Records Processed' }).locator('.stat-value'),
    ).toHaveText(/^\d+$/);
    await expect(
      stats.filter({ hasText: 'Success Rate' }).locator('.stat-value'),
    ).toHaveText(/^\d+%$/);
    await expect(
      stats.filter({ hasText: 'Last Sync' }).locator('.stat-value'),
    ).not.toBeEmpty();

    await expect(
      page.getByRole('button', { name: /Process Records/ }),
    ).toBeVisible();
  });

  test('increments records processed and nav badge synchronously and shares state with Dashboard widget', async ({
    page,
  }) => {
    await page.goto('/feature-a');

    const navBadge = page.locator('lib-feature-a-nav-badge .badge');
    await expect(navBadge).toBeVisible();

    const recordsValue = page
      .locator('.stat', { hasText: 'Records Processed' })
      .locator('.stat-value');
    await expect(recordsValue).toHaveText(/^\d+$/);

    const beforeRecords = parseInt(
      (await recordsValue.textContent()) ?? '0',
      10,
    );
    const beforeBadge = parseInt((await navBadge.textContent()) ?? '0', 10);

    await page.getByRole('button', { name: /Process Records/ }).click();

    await expect
      .poll(async () => parseInt((await recordsValue.textContent()) ?? '0', 10))
      .toBeGreaterThan(beforeRecords);

    const afterRecords = parseInt(
      (await recordsValue.textContent()) ?? '0',
      10,
    );
    const afterBadge = parseInt((await navBadge.textContent()) ?? '0', 10);
    const delta = afterRecords - beforeRecords;

    expect(delta).toBeGreaterThanOrEqual(FEATURE_A_BATCH_MIN);
    expect(delta).toBeLessThanOrEqual(FEATURE_A_BATCH_MAX);
    expect(afterBadge - beforeBadge).toBe(delta);

    await page.getByRole('link', { name: /Dashboard/ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    const widget = page.locator('lib-feature-a-widget');
    await expect(widget).toBeVisible();
    const recordsMetric = widget.locator('.metric', {
      hasText: 'Records processed',
    });
    await expect(recordsMetric.locator('.metric-value')).toHaveText(
      String(afterRecords),
    );
    await expect(recordsMetric.locator('.metric-label')).toHaveText(
      'Records processed',
    );
  });
});
