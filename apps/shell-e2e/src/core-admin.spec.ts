// @nx-depends-on: core-admin, feature-a, feature-b
import { expect, test } from '@playwright/test';

test.describe('Core Admin and composed extensions', () => {
  test('redirects /admin to /admin/users and renders core and composed tabs in order', async ({
    page,
  }) => {
    await page.goto('/admin');

    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page).toHaveTitle('User Management');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Administration' }),
    ).toBeVisible();
    await expect(
      page.getByText('Manage users, groups, and roles for your organization'),
    ).toBeVisible();

    const tabs = page.getByRole('tablist').getByRole('tab');
    await expect(tabs).toHaveCount(5);
    await expect(tabs).toHaveText([
      /User Management/,
      /Group Management/,
      /Role Management/,
      /Feature A Settings/,
      /Feature B Settings/,
    ]);
    await expect(
      page.getByRole('tab', { name: /User Management/ }),
    ).toHaveClass(/active/);
  });

  test('switches between User, Group, and Role Management core admin views', async ({
    page,
  }) => {
    await page.goto('/admin/users');

    const rows = page.locator('tbody tr');
    const stats = page.locator('.stats-row .stat-card');

    await expect(rows).toHaveCount(7);
    await expect(stats.locator('.stat-label')).toHaveText([
      'Total Users',
      'Active',
      'Pending',
      'Inactive',
    ]);
    await expect(stats.locator('.stat-value')).toHaveText(['7', '5', '1', '1']);
    await expect(rows.filter({ hasText: 'Alice Johnson' })).toContainText(
      'alice.johnson@acme.com',
    );
    await expect(rows.filter({ hasText: 'Carol White' })).toContainText(
      'Pending',
    );
    await expect(rows.filter({ hasText: 'Frank Okafor' })).toContainText(
      'Inactive',
    );

    await page.getByRole('tab', { name: /Group Management/ }).click();
    await expect(page).toHaveURL(/\/admin\/groups$/);
    await expect(page).toHaveTitle('Group Management');
    await expect(rows).toHaveCount(7);
    await expect(stats.locator('.stat-label')).toHaveText([
      'Total Groups',
      'Total Members',
      'Departments',
      'Projects / Teams',
    ]);
    await expect(stats.locator('.stat-value')).toHaveText([
      '7',
      '70',
      '5',
      '2',
    ]);
    const engineeringRow = rows.filter({ hasText: 'Engineering' });
    await expect(engineeringRow.locator('.count-number')).toHaveText('18');
    await expect(engineeringRow.locator('.count-label')).toHaveText('members');
    await expect(rows.filter({ hasText: 'Project Phoenix' })).toBeVisible();
    await expect(rows.filter({ hasText: 'Platform Team' })).toBeVisible();

    await page.getByRole('tab', { name: /Role Management/ }).click();
    await expect(page).toHaveURL(/\/admin\/roles$/);
    await expect(page).toHaveTitle('Role Management');
    await expect(rows).toHaveCount(6);
    await expect(stats.locator('.stat-label')).toHaveText([
      'Total Roles',
      'System Roles',
      'Custom Roles',
      'Unique Permissions',
    ]);
    await expect(stats.locator('.stat-value')).toHaveText(['6', '3', '3', '9']);

    const adminRow = rows.filter({
      has: page.locator('.role-name', { hasText: /^Admin$/ }),
    });
    await expect(adminRow).toContainText('Protected');

    const billingManagerRow = rows.filter({ hasText: 'Billing Manager' });
    await expect(
      billingManagerRow.getByRole('button', { name: 'Edit' }),
    ).toBeVisible();
    await expect(
      billingManagerRow.getByRole('button', { name: 'Delete' }),
    ).toBeVisible();
  });

  test('navigates to dynamically composed Feature A and Feature B admin settings', async ({
    page,
  }) => {
    await page.goto('/admin');

    await page.getByRole('tab', { name: /Feature A Settings/ }).click();
    await expect(page).toHaveURL(/\/admin\/feature-a-settings$/);
    await expect(page).toHaveTitle('Feature A Settings');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Feature A Settings' }),
    ).toBeVisible();
    await expect(page.locator('.feature-a-admin p')).toContainText(
      'Configure Feature A specific permissions and settings',
    );

    await page.getByRole('tab', { name: /Feature B Settings/ }).click();
    await expect(page).toHaveURL(/\/admin\/feature-b-settings$/);
    await expect(page).toHaveTitle('Feature B Settings');
    await expect(
      page.getByRole('heading', { level: 2, name: 'Feature B Settings' }),
    ).toBeVisible();
    await expect(page.locator('.feature-b-admin p')).toContainText(
      'Configure Feature B specific permissions and settings',
    );
  });
});
