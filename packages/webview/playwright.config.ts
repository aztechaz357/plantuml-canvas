import { defineConfig } from '@playwright/test';

const port = 5299;
const outDir = 'node_modules/.cache/mock';

export default defineConfig({
  timeout: 15_000,
  testDir: 'tests',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    // 入っている Chrome を使う（GitHub の ubuntu-24.04 にも入っている）
    channel: 'chrome',
    actionTimeout: 5_000,
    viewport: { width: 1280, height: 720 },
    locale: 'ja-JP',
    trace: 'retain-on-failure',
  },
  webServer: {
    // 開発用の React（警告が出る）を使い、1 つにまとめてから配信する
    command: `corepack pnpm exec vite build --mode mock && corepack pnpm exec vite preview --outDir ${outDir} --port ${port} --strictPort`,
    env: { NODE_ENV: 'development' },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  },
});
