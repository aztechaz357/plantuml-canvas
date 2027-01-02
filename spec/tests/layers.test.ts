import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** 使ってよい、外の部品。テストと、画面を試すためのモックは除く。 */
const ALLOWED = {
  core: ['@dagrejs/dagre'],
  webview: [
    '@canvext-for-plantuml/core',
    '@plantuml/core',
    '@xyflow/react',
    'react',
    'react-dom',
    'zustand',
  ],
  'vscode-extension': ['@canvext-for-plantuml/core', 'vscode'],
};

const packageOf = (specifier: string) =>
  specifier.split('/', specifier.startsWith('@') ? 2 : 1).join('/');

const importsOf = (code: string) =>
  [...code.matchAll(/(?:\bfrom\s+|^\s*import\s+|\bimport\()['"]([^'"\n]+)['"]/gm)]
    .map((m) => m[1] ?? '')
    .filter((name) => !name.startsWith('.'))
    .map(packageOf);

// @verifies SPEC-ARCH-001
describe('SA-LAYER パッケージの依存の向き', () => {
  it('いろいろな書き方の import を見つける', () => {
    const code = [
      "import a from 'react-dom/client';",
      "import type { B } from '@xyflow/react/x';",
      "import {\n  c,\n} from 'vscode';",
      "import 'd';",
      "export * from 'e';",
      "const f = await import('f');",
      "import g from './g.ts';",
    ].join('\n');
    expect(importsOf(code)).toEqual(['react-dom', '@xyflow/react', 'vscode', 'd', 'e', 'f']);
  });

  it.each(Object.entries(ALLOWED))('%s は、決めた部品だけを使う', (name, allowed) => {
    const files = globSync(`packages/${name}/src/**/*.{ts,tsx}`).filter(
      (file) => !/\.test\.ts$|[\\/](testing|mock)[\\/]/.test(file),
    );
    expect(files.length).toBeGreaterThan(0);
    const used = files.flatMap((file) =>
      importsOf(readFileSync(file, 'utf8')).map((specifier) => ({ file, specifier })),
    );
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter(({ specifier }) => !allowed.includes(specifier))).toEqual([]);
  });

  it('拡張機能に入れる画面は、ブラウザ版だけの部品（mock）を読み込まない', () => {
    const files = globSync('packages/webview/src/**/*.{ts,tsx}').filter(
      (file) => !/\.test\.ts$|[\\/]mock[\\/]/.test(file),
    );
    expect(files).toContainEqual(expect.stringMatching(/src[\\/]main\.tsx$/));
    expect(files.filter((file) => /['"][^'"]*\/mock\//.test(readFileSync(file, 'utf8')))).toEqual(
      [],
    );
  });
});
