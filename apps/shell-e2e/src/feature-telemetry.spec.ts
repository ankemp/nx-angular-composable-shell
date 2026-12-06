// @nx-depends-on: feature-telemetry, feature-dashboard, shell-lifecycle, shell-nav, feature-a
import { expect, test } from '@playwright/test';

test.describe('Feature Telemetry', () => {
  test('streams live platform telemetry metrics and increases buffered event count', async ({
    page,
  }) => {
    await page.goto('/dashboard');

    const widget = page.locator('lib-telemetry-widget');
    await expect(widget).toBeVisible();

    const metrics = widget.locator('.metric');
    await expect(metrics).toHaveCount(3);
    await expect(
      metrics.filter({ hasText: 'req/s' }).locator('.metric-value'),
    ).toHaveText(/^\d{3}$/);
    await expect(
      metrics.filter({ hasText: 'Error rate' }).locator('.metric-value'),
    ).toHaveText(/^\d+(\.\d)?%$/);
    await expect(
      metrics.filter({ hasText: 'P99 latency' }).locator('.metric-value'),
    ).toHaveText(/^\d{2}ms$/);

    const buffer = widget.locator('.buffer-info');
    await expect(buffer).toHaveText(/^\d+ events buffered$/, {
      useInnerText: true,
    });

    const initialBuffered = parseInt((await buffer.textContent()) ?? '0', 10);
    await expect
      .poll(async () => parseInt((await buffer.textContent()) ?? '0', 10), {
        timeout: 5000,
      })
      .toBeGreaterThan(initialBuffered);
  });

  test('runs logout lifecycle handlers to clear sessionStorage and shows placeholder alert', async ({
    page,
  }) => {
    await page.goto('/dashboard');

    await page.evaluate(() => {
      sessionStorage.setItem('telemetry-buffer', 'seeded');
      sessionStorage.setItem('feature-a-cache', 'seeded');
    });

    const dialogPromise = page.waitForEvent('dialog');
    const clickPromise = page.getByTitle('Logout').click();
    const dialog = await dialogPromise;
    expect(dialog.type()).toBe('alert');
    expect(dialog.message()).toBe(
      'Logged out! (This is a placeholder action.)',
    );
    await dialog.accept();
    await clickPromise;

    const storage = await page.evaluate(() => ({
      telemetry: sessionStorage.getItem('telemetry-buffer'),
      featureA: sessionStorage.getItem('feature-a-cache'),
    }));
    expect(storage).toEqual({ telemetry: null, featureA: null });
  });
});
