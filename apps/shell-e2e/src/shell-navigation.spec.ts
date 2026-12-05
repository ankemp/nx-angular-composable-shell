import { expect, test } from '@playwright/test';

test.describe('Shell navigation and chrome', () => {
  test('redirects root and unknown routes to /dashboard and renders shell chrome', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page).toHaveTitle('Dashboard');
    await expect(page.locator('.topbar-title')).toHaveText('Dashboard');
    await expect(page.locator('.logo-text')).toHaveText('AcmeSaaS');
    await expect(page.locator('lib-sidebar')).toContainText('John Doe');

    const nav = page.locator('lib-sidebar nav');
    await expect(nav.getByRole('link', { name: /Dashboard/ })).toBeVisible();
    await expect(nav.getByRole('link', { name: /Feature A/ })).toBeVisible();
    await expect(nav.getByRole('link', { name: /Feature B/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Admin/ })).toBeVisible();

    await page.goto('/does-not-exist');

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page).toHaveTitle('Dashboard');
  });

  test('toggles sidebar collapsed and expanded state', async ({ page }) => {
    await page.goto('/dashboard');

    const sidebar = page.locator('lib-sidebar');
    const collapseBtn = page.getByRole('button', { name: 'Collapse sidebar' });
    const expandBtn = page.getByRole('button', { name: 'Expand sidebar' });

    await expect(sidebar).not.toHaveClass(/collapsed/);

    await collapseBtn.click();
    await expect(sidebar).toHaveClass(/collapsed/);
    await expect(expandBtn).toBeVisible();

    await expandBtn.click();
    await expect(sidebar).not.toHaveClass(/collapsed/);
    await expect(collapseBtn).toBeVisible();
  });

  test('navigates across composed routes via sidebar links', async ({
    page,
  }) => {
    await page.goto('/dashboard');

    const nav = page.locator('lib-sidebar nav');
    const topbarTitle = page.locator('.topbar-title');

    await nav.getByRole('link', { name: /Feature A/ }).click();
    await expect(page).toHaveURL(/\/feature-a$/);
    await expect(page).toHaveTitle('Feature A');
    await expect(topbarTitle).toHaveText('Feature A');

    await nav.getByRole('link', { name: /Feature B/ }).click();
    await expect(page).toHaveURL(/\/feature-b$/);
    await expect(page).toHaveTitle('Feature B');
    await expect(topbarTitle).toHaveText('Feature B');

    await page.getByRole('link', { name: /Admin/ }).click();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page).toHaveTitle('User Management');
    await expect(topbarTitle).toHaveText('User Management');

    await nav.getByRole('link', { name: /Dashboard/ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page).toHaveTitle('Dashboard');
    await expect(topbarTitle).toHaveText('Dashboard');
  });
});
