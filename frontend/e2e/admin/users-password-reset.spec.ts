import { expect, test } from '@playwright/test';

test('超级管理员可以重置并再次查看临时密码', async ({ page }) => {
  const temporaryPassword = 'Temp-Reset-Password-8x!';
  let hasTemporaryPassword = false;

  await page.addInitScript(() => {
    localStorage.setItem('xinyu_admin_access_token', 'admin-e2e-token');
    localStorage.setItem('xinyu_admin_refresh_token', 'admin-e2e-refresh');
  });

  await page.route('**/api-proxy/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api-proxy', '');
    if (path === '/auth/me') {
      return route.fulfill({
        json: {
          user_id: 'superAdmin',
          username: 'superAdmin',
          role: 'super_admin',
          is_active: true,
        },
      });
    }
    if (path === '/admin/users' && request.method() === 'GET') {
      return route.fulfill({
        json: {
          users: [
            {
              user_id: 'user-reset-e2e',
              username: 'reset-user',
              role: 'user',
              is_active: true,
              session_count: 1,
              message_count: 2,
              email_verified: false,
              phone_verified: false,
              has_temporary_password: hasTemporaryPassword,
            },
          ],
          total: 1,
          next_cursor: null,
          has_more: false,
          page_size: 20,
        },
      });
    }
    if (
      path === '/admin/users/user-reset-e2e/reset-password'
      && request.method() === 'POST'
    ) {
      hasTemporaryPassword = true;
      return route.fulfill({
        json: {
          user_id: 'user-reset-e2e',
          username: 'reset-user',
          temporary_password: temporaryPassword,
          reset_at: '2026-11-24T09:00:00',
          reset_by: 'superAdmin',
        },
      });
    }
    if (
      path === '/admin/users/user-reset-e2e/reset-password'
      && request.method() === 'GET'
    ) {
      return route.fulfill({
        json: {
          user_id: 'user-reset-e2e',
          username: 'reset-user',
          pending: true,
          temporary_password: temporaryPassword,
          reset_at: '2026-11-24T09:00:00',
          reset_by: 'superAdmin',
        },
      });
    }
    return route.fulfill({ json: {} });
  });

  await page.goto('/users');
  await expect(page.getByRole('heading', { name: '用户管理' })).toBeVisible();
  await page.getByRole('button', { name: '重置密码' }).click();
  await page.locator('.ant-modal-confirm .ant-btn-primary').click();

  const passwordDialog = page.locator('.ant-modal').filter({
    hasText: '管理员重置密码',
  });
  await expect(passwordDialog).toBeVisible();
  await expect(passwordDialog.locator('input[readonly]')).toHaveValue(
    temporaryPassword,
  );
  await passwordDialog.locator('.ant-modal-footer button').first().click();

  await page.getByRole('button', { name: '查看密码' }).click();
  await expect(passwordDialog).toBeVisible();
  await expect(passwordDialog.locator('input[readonly]')).toHaveValue(
    temporaryPassword,
  );
});
