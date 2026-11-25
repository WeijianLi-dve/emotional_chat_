import { expect, test } from '@playwright/test';

test('后台可创建并查看 A/B 实验', async ({ page }) => {
  let experiments: any[] = [];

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
          user_id: 'admin-e2e',
          username: 'admin-e2e',
          role: 'super_admin',
          is_active: true,
        },
      });
    }
    if (path === '/auth/sso/providers') {
      return route.fulfill({ json: { providers: [] } });
    }
    if (path === '/ab-testing/experiments' && request.method() === 'GET') {
      return route.fulfill({ json: experiments });
    }
    if (path === '/ab-testing/experiments' && request.method() === 'POST') {
      const payload = request.postDataJSON();
      experiments = [
        {
          ...payload,
          experiment_id: payload.experiment_id,
          name: payload.name,
          enabled: true,
          groups: ['A', 'B'],
          weights: [0.5, 0.5],
          start_date: new Date().toISOString(),
        },
      ];
      return route.fulfill({ json: experiments[0] });
    }
    return route.fulfill({ json: {} });
  });

  await page.goto('/experiments');
  await expect(page.getByRole('heading', { name: 'A/B 实验' })).toBeVisible();
  await page.getByRole('button', { name: '创建实验' }).click();
  await page.getByLabel('实验 ID').fill('e2e_prompt_tone');
  await page.getByLabel('实验名称').fill('E2E 语气实验');
  await page.locator('.ant-modal-footer .ant-btn-primary').click();
  await expect(page.locator('.ant-modal')).toBeHidden();

  await expect(page.getByText('E2E 语气实验')).toBeVisible();
  await expect(page.getByText('运行中')).toBeVisible();
  await page.screenshot({
    path: 'test-results/admin-experiment-visual.png',
    fullPage: true,
  });
});
