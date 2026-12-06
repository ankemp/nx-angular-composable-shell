// @nx-depends-on: feature-b, feature-dashboard
import { expect, test } from '@playwright/test';

test.describe('Feature B', () => {
  test('renders Feature B details and static module stats', async ({
    page,
  }) => {
    await page.goto('/feature-b');

    await expect(
      page.getByRole('heading', { level: 2, name: 'Feature B' }),
    ).toBeVisible();
    await expect(page.locator('.feature-version')).toHaveText('v1.0.0');
    await expect(page.locator('.feature-badge')).toHaveText('B');
    await expect(page.locator('.feature-description')).toContainText(
      'standalone micro-frontend module',
    );

    const stats = page.locator('.feature-stats .stat');
    await expect(stats).toHaveCount(3);

    const expectedStats = [
      { value: '1', label: 'Module' },
      { value: '100%', label: 'Lazy Loaded' },
      { value: 'B+', label: 'Grade' },
    ];

    for (const [index, expected] of expectedStats.entries()) {
      const stat = stats.nth(index);
      await expect(stat.locator('.stat-value')).toHaveText(expected.value);
      await expect(stat.locator('.stat-label')).toHaveText(expected.label);
    }
  });

  test('renders Feature B summary widget on Dashboard', async ({ page }) => {
    await page.goto('/dashboard');

    const widget = page.locator('lib-feature-b-widget');
    await expect(widget).toBeVisible();
    await expect(widget.locator('.widget-header')).toContainText(
      'Feature B Summary',
    );

    const metrics = widget.locator('.metric');
    await expect(metrics).toHaveCount(2);

    const expectedMetrics = [
      { value: '42', label: 'Open threads' },
      { value: '7', label: 'Unread mentions' },
    ];

    for (const [index, expected] of expectedMetrics.entries()) {
      const metric = metrics.nth(index);
      await expect(metric.locator('.metric-value')).toHaveText(expected.value);
      await expect(metric.locator('.metric-label')).toHaveText(expected.label);
    }

    await expect(widget.locator('.widget-status')).toHaveText(
      '3 messages in the last hour',
    );
  });
});
