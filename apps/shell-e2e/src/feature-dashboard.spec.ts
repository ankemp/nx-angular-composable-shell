// @nx-depends-on: feature-dashboard, feature-a, feature-b, feature-telemetry
import { expect, test } from '@playwright/test';

test.describe('Feature Dashboard', () => {
  test('renders the four static KPI stat cards', async ({ page }) => {
    await page.goto('/dashboard');

    const cards = page.locator('.stats-grid .stat-card');
    await expect(cards).toHaveCount(4);

    const expectedCards = [
      { label: 'Total Users', value: '12,480', delta: '+8.2%' },
      { label: 'Revenue', value: '$48,320', delta: '+14.5%' },
      { label: 'Active Projects', value: '3,241', delta: '-2.1%' },
      { label: 'Uptime', value: '98.4%', delta: '+0.3%' },
    ];

    for (const [index, expected] of expectedCards.entries()) {
      const card = cards.nth(index);
      await expect(card.locator('.stat-label')).toHaveText(expected.label);
      await expect(card.locator('.stat-value')).toHaveText(expected.value);
      await expect(card.locator('.stat-change')).toHaveText(expected.delta);
    }
  });

  test('loads all composed dashboard widgets in client-dev order', async ({
    page,
  }) => {
    await page.goto('/dashboard');

    const headers = page.locator('.widget-grid .widget-header');
    await expect(headers).toHaveCount(3);
    await expect(headers).toHaveText([
      /Feature A Summary/,
      /Feature B Summary/,
      /Platform Telemetry/,
    ]);

    await expect(page.locator('lib-feature-a-widget')).toBeVisible();
    await expect(page.locator('lib-feature-b-widget')).toBeVisible();
    await expect(page.locator('lib-telemetry-widget')).toBeVisible();
  });

  test('renders recent activity, quick actions, and system status sections', async ({
    page,
  }) => {
    await page.goto('/dashboard');

    const activityItems = page.locator('.activity-list li');
    await expect(activityItems).toHaveCount(5);
    await expect(activityItems).toContainText([
      'Alice',
      'Bob',
      'Carol',
      'Dave',
      'Eve',
    ]);

    const quickActions = page.locator('.qa-btn');
    await expect(quickActions).toHaveCount(4);
    await expect(quickActions).toHaveText([
      /New Project/,
      /Invite User/,
      /Export Data/,
      /API Keys/,
    ]);

    const statusItems = page.locator('.status-item');
    await expect(statusItems).toHaveCount(4);

    const expectedStatuses = [
      { name: 'API Gateway', status: 'Operational' },
      { name: 'Database', status: 'Operational' },
      { name: 'CDN', status: 'Operational' },
      { name: 'Email Service', status: 'Degraded' },
    ];

    for (const [index, expected] of expectedStatuses.entries()) {
      const item = statusItems.nth(index);
      await expect(item).toContainText(expected.name);
      await expect(item.locator('.status-badge')).toHaveText(expected.status);
    }
  });
});
