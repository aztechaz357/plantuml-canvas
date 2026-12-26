import { defineConfig } from 'vitest/config';

// ランダムテストは、数百から千数百通りを試すので時間がかかる
export default defineConfig({ test: { testTimeout: 60_000 } });
