import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyEdits, composeEdits, insertAt, type TextEdit } from './text-edit.ts';

/** `source` への、重ならない書き換え */
const editsOf = (source: string) =>
  fc
    .array(fc.tuple(fc.nat(source.length), fc.nat(source.length), fc.string({ maxLength: 3 })), {
      maxLength: 4,
    })
    .map((all) => {
      const edits: TextEdit[] = [];
      let last = 0;
      for (const [a, b, insert] of all.toSorted((x, y) => x[0] - y[0])) {
        const start = Math.max(a, last);
        const end = Math.max(start, Math.min(b, start + 3));
        edits.push({ range: { start, end }, insert });
        last = end + 1;
        if (last > source.length) break;
      }
      return edits;
    });

// @verifies SPEC-HIST-003
describe('UT-COMPOSE 続けた書き換えを 1 回にまとめる', () => {
  it('足した文字の中を変えると、変えた後の文字を足すだけになる', () => {
    const second = [{ range: { start: 3, end: 5 }, insert: '名前' }];
    expect(composeEdits('ab', [insertAt(1, '--仮名--')], second)).toEqual([
      insertAt(1, '--名前--'),
    ]);
  });

  it('離れた所の書き換えは、間を含めずに分けておく', () => {
    const first = [insertAt(0, 'x')];
    const second = [{ range: { start: 5, end: 6 }, insert: '' }];
    expect(composeEdits('abcdef', first, second)).toEqual([
      insertAt(0, 'x'),
      { range: { start: 4, end: 5 }, insert: '' },
    ]);
  });

  it('どんな書き換えでも、順に適用したものと同じになる', async () => {
    const all = fc
      .string({ maxLength: 12 })
      .chain((source) =>
        editsOf(source).chain((first) =>
          editsOf(applyEdits(source, first)).map((second) => ({ source, first, second })),
        ),
      );
    await fc.assert(
      fc.property(all, ({ source, first, second }) => {
        const once = applyEdits(source, composeEdits(source, first, second));
        expect(once).toBe(applyEdits(applyEdits(source, first), second));
      }),
      { numRuns: 1000 },
    );
  });
});
