import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `light-dark()` を使えるもの。古いものに合わせると、React Flow のボタンが暗い配色にならない
const CSS_TARGET = 'chrome123';

// ふだんのビルドは、拡張機能に入れる画面を作る。mock は、本文を持つ側のモックを付けたページ（index.html）。サイトのブラウザ版にも使う
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  build:
    mode === 'mock'
      ? {
          cssTarget: CSS_TARGET,
          outDir: 'node_modules/.cache/mock',
          emptyOutDir: true,
          chunkSizeWarningLimit: 3000,
          license: { fileName: 'licenses.md' },
        }
      : {
          cssTarget: CSS_TARGET,
          outDir: '../vscode-extension/media',
          emptyOutDir: true,
          cssCodeSplit: false,
          chunkSizeWarningLimit: 1500,
          // 同梱するライブラリの、ライセンスの文
          license: { fileName: 'licenses.md' },
          rollupOptions: {
            input: 'src/main.tsx',
            output: { entryFileNames: 'main.js', assetFileNames: 'main[extname]' },
          },
        },
}));
