import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const { contributes } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);

// @verifies SPEC-VSC-001
describe('UT-MANIFEST 対応する拡張子', () => {
  // VS Code の設定は正規表現を使い回せないので、書き漏らしがないかを調べる
  test.each(['.puml', '.plantuml', '.pu', '.iuml', '.wsd'])('%s を図で開ける', (extension) => {
    expect(contributes.languages[0].extensions).toContain(extension);
    expect(contributes.customEditors[0].selector).toContainEqual({
      filenamePattern: `*${extension}`,
    });
    const conditions = Object.values(contributes.menus)
      .flat()
      .filter((m) => (m as { command: string }).command === 'plantumlCanvas.openDiagram')
      .map((m) => /resourceExtname =~ \/(.*)\/i/.exec((m as { when: string }).when)?.[1] ?? '');
    expect(conditions).toHaveLength(2);
    for (const condition of conditions) expect(extension).toMatch(new RegExp(condition, 'i'));
  });
});
