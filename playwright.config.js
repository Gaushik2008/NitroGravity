import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 180000,
  expect: { timeout: 30000 },
  reporter: [['line'], ['html', { open: 'never' }]],
  outputDir: '.artifacts/playwright',
  use: {
    baseURL: 'http://127.0.0.1:43173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      timeout: 180000,
      expect: { timeout: 30000 },
    },
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 5'] },
      timeout: 180000,
      expect: { timeout: 30000 },
    },
    {
      name: 'mobile-safari',
      use: { ...devices['iPhone 12'] },
      timeout: 180000,
      expect: { timeout: 30000 },
    },
  ],
  webServer: {
    command: 'npm run serve:e2e',
    cwd: '.',
    url: 'http://127.0.0.1:43173/',
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 120000,
  },
});
