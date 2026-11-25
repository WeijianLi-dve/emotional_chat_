import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['line']] : 'list',
  use: {
    channel: 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'user',
      testDir: './e2e/user',
      use: { baseURL: 'http://127.0.0.1:3000' },
    },
    {
      name: 'admin',
      testDir: './e2e/admin',
      use: { baseURL: 'http://127.0.0.1:3001' },
    },
  ],
  webServer: [
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 3000',
      url: 'http://127.0.0.1:3000',
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 3001',
      cwd: '../manage_frontend',
      url: 'http://127.0.0.1:3001',
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
