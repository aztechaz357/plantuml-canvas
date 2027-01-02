import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const manifest = read('package.json');
const { contributes, files } = JSON.parse(manifest);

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
      .filter((m) => (m as { command: string }).command === 'canvextPlantuml.openDiagram')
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
      (c: { command: string }) => c.command === `canvextPlantuml.${name}`,
    );
    for (const path of [icon.light, icon.dark]) {
      expect(existsSync(new URL(`../${path}`, import.meta.url))).toBe(true);
      expect(files).toContain(path.split('/')[0]);
    }
  });
});

// @verifies SPEC-VSC-008
describe('UT-LANGUAGE 説明の言語', () => {
  const JAPANESE = /[ぁ-んァ-ヶ一-龠]/;
  const used = [...manifest.matchAll(/"%([\w.]+)%"/g)].map(([, key]) => key).sort();

  // 抜けがあると、設定の画面に %theme% のような記号がそのまま出る
  test.each(['package.nls.json', 'package.nls.ja.json'])(
    '%s に説明がそろい、配布ファイルに入る',
    (file) => {
      expect(Object.keys(JSON.parse(read(file))).sort()).toEqual(used);
      expect(files).toContain(file);
    },
  );

  test('ふだんは英語、表示言語が日本語なら日本語になる', () => {
    expect(manifest).not.toMatch(JAPANESE);
    expect(read('package.nls.json')).not.toMatch(JAPANESE);
    for (const text of Object.values(JSON.parse(read('package.nls.ja.json'))))
      expect(text).toMatch(JAPANESE);
  });

  test.each(['README', 'CHANGELOG'])('%s の冒頭から、もう一方の言語へ移れる', (name) => {
    const top = (file: string) => read(file).split('\n').slice(0, 4).join('\n');
    expect(top(`${name}.md`)).toContain(`/packages/vscode-extension/${name}.ja.md)`);
    expect(top(`${name}.ja.md`)).toContain(`/packages/vscode-extension/${name}.md)`);
  });

  test('変更履歴は、英語と日本語で同じ版がそろう', () => {
    const versions = (file: string) => read(file).match(/^## .+$/gm);
    expect(versions('CHANGELOG.md')).toEqual(versions('CHANGELOG.ja.md'));
  });
});
