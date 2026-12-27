import { describe, expect, it } from 'vitest';
import { planEdit } from './serializer/plan-edit.ts';
import { languageOf, onLine, say, text } from './text.ts';

// @verifies SPEC-LANG-001
describe('UT-LANG 言語を選ぶ', () => {
  it.each([
    ['ja', 'ja'],
    ['ja-JP', 'ja'],
    ['JA', 'ja'],
    ['en-US', 'en'],
    ['fr', 'en'],
    ['jam', 'en'],
    ['', 'en'],
  ] as const)('表示言語 %s なら %s', (tag, language) => {
    expect(languageOf(tag)).toBe(language);
  });

  it('組から選び、名前のように 1 つしかない文は、そのまま出す', () => {
    expect(say(text('Save', '保存'), 'en')).toBe('Save');
    expect(say(text('Save', '保存'), 'ja')).toBe('保存');
    expect(say('注文', 'en')).toBe('注文');
  });

  it('行の番号は、どちらの言語でも 1 から数える', () => {
    expect(onLine(2, text('Not closed', '閉じていません'))).toEqual({
      en: 'Line 3: Not closed',
      ja: '3 行目: 閉じていません',
    });
  });

  it('操作を断る理由を、両方の言語で返す', () => {
    const plan = planEdit('@startuml\nclass A {\n@enduml\n', {
      ...{ kind: 'addNode', name: 'B', nodeKind: 'class' },
    });
    expect(plan).toEqual({
      ok: false,
      reason: { en: 'Line 2: The { of A is not closed', ja: '2 行目: A の { が、閉じていません' },
    });
  });
});
