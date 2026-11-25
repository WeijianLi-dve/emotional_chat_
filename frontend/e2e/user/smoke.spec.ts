import { expect, test, type Page, type Route } from '@playwright/test';

const user = {
  user_id: 'u_e2e',
  username: 'e2e-user',
  role: 'user',
  is_active: true,
  email_verified: false,
  phone_verified: false,
};

const session = {
  session_id: 'session-e2e',
  title: '今天的读书讨论',
  updated_at: '2026-11-24T08:30:00+08:00',
  created_at: '2026-11-24T08:00:00+08:00',
  pinned: false,
  folder: null,
  tags: [],
};

const history = {
  session_id: session.session_id,
  messages: [
    {
      id: 1,
      role: 'user',
      content: '许三观第一次卖血说明了什么？',
      timestamp: '2026-11-24T08:01:00+08:00',
    },
    {
      id: 2,
      role: 'assistant',
      content: '它既表现人物的成长，也开启了家庭生存压力下的卖血循环。',
      timestamp: '2026-11-24T08:01:05+08:00',
      sources: [],
    },
  ],
};

const otherSession = {
  session_id: 'session-other',
  title: '天气与出行讨论',
  updated_at: '2026-11-24T09:00:00+08:00',
  created_at: '2026-11-24T08:45:00+08:00',
  pinned: false,
  folder: null,
  tags: [],
};

const otherHistory = {
  session_id: otherSession.session_id,
  messages: [
    {
      id: 3,
      role: 'user',
      content: '今天出门需要带伞吗？',
      timestamp: '2026-11-24T09:01:00+08:00',
    },
    {
      id: 4,
      role: 'assistant',
      content: '我先帮你确认实时天气，再给出出行建议。',
      timestamp: '2026-11-24T09:01:05+08:00',
      sources: [],
    },
  ],
};

async function mockBackend(
  page: Page,
  options: { sessionsDelayMs?: number } = {},
) {
  await page.route('**/*', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    const backendPath = [
      '/auth/',
      '/chat/',
      '/memory/',
      '/care/',
      '/personal/',
      '/growth/',
      '/privacy/',
      '/api/personalization/',
    ].some((prefix) => path.startsWith(prefix));
    if (!backendPath) {
      return route.continue();
    }

    if (path === '/auth/login' && method === 'POST') {
      return route.fulfill({
        json: {
          access_token: 'test-access-token',
          refresh_token: 'test-refresh-token',
          token_type: 'bearer',
          user,
        },
      });
    }
    if (path === '/auth/refresh' && method === 'POST') {
      return route.fulfill({
        status: 401,
        json: { detail: '刷新令牌无效或已过期' },
      });
    }
    if (path === '/auth/me') return route.fulfill({ json: user });
    if (path === '/auth/sso/providers') return route.fulfill({ json: { providers: [] } });
    if (path === '/auth/mfa/status') return route.fulfill({ json: { enabled: false } });
    if (path === '/auth/password-reset/request') {
      return route.fulfill({
        json: {
          message: '如果账号存在，重置方式将发送到已绑定联系方式',
          reset_token: 'local-reset-token',
        },
      });
    }
    if (path === '/auth/password-reset/confirm') {
      return route.fulfill({ json: { message: '密码已重置，请重新登录' } });
    }
    if (path === '/auth/change-password') {
      return route.fulfill({
        json: {
          message: '登录密码已修改',
          sessions_preserved: true,
          history_preserved: true,
        },
      });
    }
    if (path === '/chat/stream') {
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream; charset=utf-8',
        body:
          'data: {"type":"token","content":"我听见了，"}\n' +
          'data: {"type":"token","content":"我们可以先慢一点。"}\n' +
          'data: {"type":"done","session_id":"session-e2e","emotion":"calm","suggestions":[],"context":{"memories_count":0,"sources":[]}}\n',
      });
    }
    if (path === `/chat/users/${user.user_id}/sessions`) {
      if (options.sessionsDelayMs) {
        await new Promise((resolve) => setTimeout(resolve, options.sessionsDelayMs));
      }
      return route.fulfill({ json: { sessions: [session, otherSession] } });
    }
    if (path.endsWith('/sessions/search')) {
      return route.fulfill({ json: { sessions: [session] } });
    }
    if (path.endsWith('/history')) {
      return route.fulfill({
        json: path.includes(otherSession.session_id) ? otherHistory : history,
      });
    }
    if (path === `/memory/users/${user.user_id}/memories/search`) {
      return route.fulfill({
        json: {
          memories: [
            {
              id: 'memory-e2e',
              content: '用户正在读《许三观卖血记》',
              summary: '正在读《许三观卖血记》',
              created_at: '2026-11-24T08:02:00+08:00',
            },
          ],
        },
      });
    }
    if (path === `/memory/users/${user.user_id}/memories`) {
      return route.fulfill({ json: { memories: [] } });
    }
    if (path === '/care/notifications') return route.fulfill({ json: { notifications: [] } });
    if (path === '/care/announcements') return route.fulfill({ json: { announcements: [] } });
    if (path === '/care/tasks') return route.fulfill({ json: { tasks: [] } });
    if (path === '/care/push/config') {
      return route.fulfill({
        json: {
          enabled: true,
          public_key: 'BEl62iUYgUivxIkv69yViEuiBIa5F8o5Y7s9Lnc4Jw1zYw8z5w7zM7x5sM7z8Q7sL4pQ2kP3vN4mK5hJ6g',
        },
      });
    }
    if (path === '/care/push/subscriptions' && method === 'POST') {
      return route.fulfill({ json: { subscription_id: 'push-e2e' } });
    }
    if (path === '/chat/models') {
      return route.fulfill({
        json: {
          default_model: 'mock-model',
          strategies: [
            { id: 'fast', label: '快速' },
            { id: 'balanced', label: '均衡' },
            { id: 'deep', label: '深度' },
          ],
        },
      });
    }
    return route.fulfill({ json: {} });
  });
}

async function installPushStubs(page: Page) {
  await page.addInitScript(() => {
    const subscription = {
      endpoint: 'https://push.example.test/e2e',
      toJSON: () => ({
        endpoint: 'https://push.example.test/e2e',
        keys: { p256dh: 'test-key', auth: 'test-auth' },
      }),
      unsubscribe: async () => true,
    };
    const registration = {
      pushManager: {
        getSubscription: async () => null,
        subscribe: async () => subscription,
      },
    };
    Object.defineProperty(window, 'PushManager', { value: function PushManager() {} });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: async () => registration,
        register: async () => registration,
        ready: Promise.resolve(registration),
      },
    });
  });
}

async function signIn(
  page: Page,
  options: { sessionsDelayMs?: number } = {},
) {
  await mockBackend(page, options);
  await page.goto('/');
  await page.getByLabel('用户名').fill('e2e-user');
  await page.getByLabel('密码').fill('Strong-Test-Password-123!');
  await page.locator('form').getByRole('button', { name: /登录/ }).click();
  await expect(
    page.getByPlaceholder('发消息或输入 / 选择技能，可粘贴图片'),
  ).toBeVisible();
  const later = page.getByRole('button', { name: '稍后设置' }).first();
  const onboardingVisible = await later
    .waitFor({ state: 'visible', timeout: 2500 })
    .then(() => true)
    .catch(() => false);
  if (onboardingVisible) {
    await later.click({ force: true });
    await expect(later).toBeHidden();
  }
}

test('登录后历史列表先显示骨架屏再展示真实数据', async ({ page }) => {
  await signIn(page, { sessionsDelayMs: 1500 });

  const skeleton = page.getByLabel('正在加载历史对话');
  await expect(skeleton).toBeVisible();
  await page.screenshot({
    path: 'test-results/history-skeleton-visual.png',
    fullPage: true,
  });
  await expect(skeleton).toBeHidden({ timeout: 5000 });
  await expect(page.getByText('今天的读书讨论', { exact: true })).toBeVisible();
});

test('忘记密码可以请求重置并设置新密码', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/');
  await page.getByRole('button', { name: '忘记密码？' }).click();
  await page.getByLabel('用户名、邮箱或手机').fill('e2e-user');
  await page.getByRole('button', { name: '获取重置方式' }).click();
  await expect(page.getByText('如果账号存在，重置方式将发送到已绑定联系方式')).toBeVisible();
  await expect(page.getByLabel('重置令牌')).toHaveValue('local-reset-token');
  await page.getByLabel('新密码', { exact: true }).fill('New-Password-123!');
  await page.getByLabel('确认新密码', { exact: true }).fill('New-Password-123!');
  await page.getByRole('button', { name: '设置新密码' }).click();
  await expect(page.getByText('密码已更新，现在可以使用新密码登录。')).toBeVisible();
});

test('登录后修改密码会要求重新登录', async ({ page }) => {
  await signIn(page);
  await page.evaluate(() => {
    window.location.hash = 'security';
  });
  const securityDialog = page.getByRole('dialog', { name: '个人安全与联系人' });
  await expect(securityDialog).toBeVisible();
  await securityDialog.getByRole('tab', { name: '登录密码' }).click();
  await securityDialog.getByLabel('当前密码').fill('Current-Password-123!');
  await securityDialog.getByLabel('新密码', { exact: true }).fill('Changed-Password-456!');
  await securityDialog.getByLabel('确认新密码', { exact: true }).fill('Changed-Password-456!');
  await securityDialog.getByRole('button', { name: '修改登录密码' }).click();
  await expect(
    page.getByText('登录密码已修改，请重新登录；历史对话和个人配置保持不变。'),
  ).toBeVisible();
  await expect(
    page.locator('form').getByRole('button', { name: '登录' }),
  ).toBeVisible();
});

test('登录后可以新建会话并通过 SSE 收流式回复', async ({ page }) => {
  await signIn(page);

  const input = page.getByPlaceholder('发消息或输入 / 选择技能，可粘贴图片');
  await input.fill('今天有点累，想聊聊。');
  await page.getByTitle('发送消息').click();

  await expect(page.getByText('我听见了，我们可以先慢一点。')).toBeVisible();
  await expect(page.getByText('今天有点累，想聊聊。')).toBeVisible();

  await page.getByRole('button', { name: '新对话' }).click();
  await expect(input).toHaveValue('');
  await expect(page.getByText('今天有点累，想聊聊。')).toHaveCount(0);
});

test('历史恢复并展示当前会话相关记忆', async ({ page }) => {
  await signIn(page);

  await page.getByText('今天的读书讨论', { exact: true }).click();
  await expect(page.getByText('许三观第一次卖血说明了什么？')).toBeVisible();
  await expect(
    page.getByText('它既表现人物的成长，也开启了家庭生存压力下的卖血循环。'),
  ).toBeVisible();

  const memoryCard = page.getByLabel('当前会话相关记忆');
  const expand = memoryCard.getByRole('button', { name: /展开/ });
  await expect(expand).toBeVisible();
  await expand.click();
  await page.getByPlaceholder('搜索真实记忆').fill('许三观');
  await memoryCard.getByRole('button', { name: '搜索记忆' }).click();
  await expect(memoryCard.getByText('正在读《许三观卖血记》')).toBeVisible();
});

test('切换历史对话时正文不会串到其他会话', async ({ page }) => {
  await signIn(page);

  await page.getByText('今天的读书讨论', { exact: true }).click();
  await expect(page.getByText('许三观第一次卖血说明了什么？')).toBeVisible();

  await page.getByText('天气与出行讨论', { exact: true }).click();
  await expect(page.getByText('今天出门需要带伞吗？')).toBeVisible();
  await expect(page.getByText('许三观第一次卖血说明了什么？')).toHaveCount(0);

  await page.getByText('今天的读书讨论', { exact: true }).click();
  await expect(page.getByText('许三观第一次卖血说明了什么？')).toBeVisible();
  await expect(page.getByText('今天出门需要带伞吗？')).toHaveCount(0);
});

test('通知授权从点击到订阅保存能够完成', async ({ context, page }) => {
  await context.grantPermissions(['notifications'], {
    origin: 'http://127.0.0.1:3000',
  });
  await installPushStubs(page);
  await signIn(page);

  await page.getByRole('button', { name: /通知中心/ }).click();
  const dialog = page.getByRole('dialog', { name: '通知中心' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '开启系统通知' }).click();
  await expect(page.getByText('已开启浏览器系统通知。')).toBeVisible();
});

test('390px 窄屏使用移动导航且不遮住输入框', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);

  const navigation = page.getByLabel('移动导航');
  await expect(navigation).toBeVisible();
  await expect(navigation.getByRole('button', { name: '今日首页' })).toBeVisible();
  await expect(page.getByPlaceholder('发消息或输入 / 选择技能，可粘贴图片')).toBeVisible();

  const navigationBox = await navigation.boundingBox();
  const inputBox = await page
    .getByPlaceholder('发消息或输入 / 选择技能，可粘贴图片')
    .boundingBox();
  expect(navigationBox).not.toBeNull();
  expect(inputBox).not.toBeNull();
  expect(inputBox!.y + inputBox!.height).toBeLessThanOrEqual(navigationBox!.y + 2);
});
