import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { layoutSequence, messageLines, type PlacedItem } from './layout.ts';

const measure = (text: string) => text.length * 10;
function layout(...lines: string[]) {
  const diagram = readDiagram(['@startuml', ...lines, '@enduml'].join('\n'));
  if (diagram.kind !== 'sequence') throw new Error('シーケンス図とみなされない');
  return layoutSequence(diagram.sequence, measure);
}
const isMessage = (i: PlacedItem) => i.kind === 'message';

// @verifies SPEC-SEQ-006
describe('UT-SEQLAYOUT シーケンス図の配置', () => {
  it('長い文が入るように、参加者の間を広げる', () => {
    const long = 'x'.repeat(60);
    const { participants, items, width } = layout(
      `A -> C : ${long}`,
      'B -> B : self',
      'C ->] : 外へ',
    );
    const [a, c, b] = participants.map((p) => p.x) as [number, number, number];
    expect(c - a).toBeGreaterThanOrEqual(600);
    expect(b).toBeGreaterThan(c);
    const [first, self, out] = items.filter(isMessage);
    expect([first?.x1, first?.x2]).toEqual([a, c]);
    expect(self).toMatchObject({ isSelf: true, x1: b, x2: b });
    expect(out).toMatchObject({ x1: c, x2: width });
  });

  it('& の付くメッセージは、前と同じ高さに出す', () => {
    const [a, b, c] = layout('A -> B', '& B -> C', 'C -> A').items;
    expect(b?.y).toBe(a?.y);
    expect(c?.y).toBeGreaterThan(b?.y ?? 0);
  });

  it('どんな図でも、重ならずに図の中に収まる', () => {
    const name = fc.constantFrom('A', 'B', 'C', 'D');
    const text = fc.constantFrom('', ' : x', ' : 長い長い長い文です', ' : a\\nb');
    const line = fc.oneof(
      fc.tuple(name, fc.constantFrom('->', '-->', '<-', '<->'), name, text).map((t) => t.join(' ')),
      fc.tuple(fc.constantFrom('[-> A', 'B ->]', '?-> C', 'D ->?'), text).map((t) => t.join('')),
      fc.constantFrom('== 区切り ==', '...', '|||', 'autonumber', 'actor "人 の\\n名前" as D'),
    );
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 12 }), (lines) => {
        const { participants, items, width, height, headBottom } = layout(
          'participant A',
          ...lines,
        );
        let right = 0;
        for (const p of participants) {
          expect(p.x - p.width / 2).toBeGreaterThanOrEqual(right);
          right = p.x + p.width / 2;
          expect(p.top).toBeGreaterThanOrEqual(0);
        }
        expect(right).toBeLessThanOrEqual(width);
        let y = headBottom;
        for (const item of items) {
          expect(item.y).toBeGreaterThan(y);
          y = item.y;
          if (item.kind !== 'message') continue;
          const size = Math.max(0, ...messageLines(item.message).map(measure));
          const left = item.isSelf ? item.textX : item.textX - size / 2;
          expect(left).toBeGreaterThanOrEqual(0);
          expect(left + size).toBeLessThanOrEqual(width);
          if (!item.isSelf) expect(Math.abs(item.x2 - item.x1)).toBeGreaterThanOrEqual(size);
        }
        expect(y).toBeLessThan(height);
      }),
      { numRuns: 500 },
    );
  });
});
