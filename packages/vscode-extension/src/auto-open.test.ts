import { describe, expect, test } from 'vitest';
import { opensAutomatically } from './auto-open.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
const file = { path: '/work/a.puml', isWritable: true, isEnabled: true, text: uml('class A') };

// @verifies SPEC-VSC-006 SPEC-VSC-007
describe('UT-AUTOOPEN 図を自動で開くファイル', () => {
  test.each([
    ['クラス図', {}],
    ['シーケンス図', { text: uml('A -> B') }],
    ['アクティビティ図', { text: uml('start', ':A;') }],
    ['コンポーネント図', { text: uml('[A] --> [B]') }],
    ['状態遷移図', { text: uml('[*] --> A') }],
    ['大文字の拡張子', { path: '/work/A.PU' }],
    ['書きかけのクラス図', { text: '@startuml\nclass A {\n' }],
    ['package だけの図', { text: uml('package P {', '}') }],
    ['空のファイル', { text: '' }],
    ['中身のない図', { text: uml() }],
  ])('%s では開く', (_name, part) => {
    expect(opensAutomatically({ ...file, ...part })).toBe(true);
  });

  test.each([
    ['設定で止めたとき', { isEnabled: false }],
    ['書き換えられないファイル', { isWritable: false }],
    ['ほかの種類のファイル', { path: '/work/a.md' }],
    ['マインドマップ', { text: '@startmindmap\n* A\n@endmindmap\n' }],
    ['設定だけのファイル', { text: 'skinparam shadowing false\n' }],
  ])('%s では開かない', (_name, part) => {
    expect(opensAutomatically({ ...file, ...part })).toBe(false);
  });
});
