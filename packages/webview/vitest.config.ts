import { defineConfig } from 'vitest/config';

// tests/ は Playwright で動かす。ランダムテストは、数百通りを試すので時間がかかる
export default defineConfig({
  test: { include: ['src/**/*.test.ts'], testTimeout: 60_000 },
});
