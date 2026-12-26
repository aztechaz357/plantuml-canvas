import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      'packages/*/vitest.config.ts',
      { test: { name: 'spec', include: ['spec/tests/*.test.ts'] } },
    ],
    coverage: {
      // 画面と、VS Code につなぐ部分は、ブラウザと VS Code のテストで確かめる
      include: [
        'packages/core/src/**/*.ts',
        'packages/webview/src/store/*.ts',
        'packages/webview/src/diagram/*.ts',
        'packages/vscode-extension/src/document-sync.ts',
      ],
      exclude: ['**/testing/**', '**/*.test.ts'],
      reporter: ['text-summary', 'html', 'json-summary'],
    },
  },
});
