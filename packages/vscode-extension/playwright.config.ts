import { defineConfig } from '@playwright/test';

// 本物の VS Code を起動し、拡張機能を操作する
export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results',
  globalSetup: './tests/get-vscode.ts',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  // VS Code は重いので、同時に開く数を抑える
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { actionTimeout: 10_000 },
});
