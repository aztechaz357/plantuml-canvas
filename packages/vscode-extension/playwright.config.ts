import { defineConfig } from '@playwright/test';

// 本物の VS Code を起動し、拡張機能を操作する
const isImages = process.env.npm_lifecycle_event === 'images';

export default defineConfig({
  testDir: 'tests',
  testMatch: isImages ? '*.capture.ts' : '*.spec.ts',
  outputDir: 'test-results',
  globalSetup: './tests/get-vscode.ts',
  timeout: isImages ? 180_000 : 90_000,
  expect: { timeout: 10_000 },
  // VS Code は重いので、同時に開く数を抑える
  fullyParallel: true,
  // 画像を撮るときは、カーソルを取り合わないように 1 つずつ開く
  workers: isImages ? 1 : process.env.CI ? 2 : 4,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { actionTimeout: 10_000 },
});
