import { defineConfig, devices } from '@playwright/test';

// CI では Playwright の Chromium、手元の Windows では最初から入っている Edge を使う（ダウンロード不要）
const browserChannel = process.env.CI ? undefined : process.env.PW_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined);

// 本番と同じビルド（Service Worker つき）を preview で配信して確かめる
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1400, height: 900 },
    locale: 'ja-JP',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 }, channel: browserChannel } }],
  webServer: {
    command: 'npm run build && npm run preview -- --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
