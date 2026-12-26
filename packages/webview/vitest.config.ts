import { defineConfig } from 'vitest/config';

// tests/ は Playwright で動かす
export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
