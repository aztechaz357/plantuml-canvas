import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const { contributes, files } = JSON.parse(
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

// @verifies SPEC-VSC-002 SPEC-VSC-003
describe('UT-TITLEICON エディタ右上のボタンのアイコン', () => {
  // ファイルがなかったり、配布ファイルに入っていなかったりすると、ボタンが空白になる
  test.each(['openDiagram', 'openCode'])('%s の明暗のアイコンが、配布ファイルに入る', (name) => {
    const { icon } = contributes.commands.find(
      (c: { command: string }) => c.command === `plantumlCanvas.${name}`,
    );
    for (const path of [icon.light, icon.dark]) {
      expect(existsSync(new URL(`../${path}`, import.meta.url))).toBe(true);
      expect(files).toContain(path.split('/')[0]);
    }
  });
});
