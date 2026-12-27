import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { sequenceLine } from '../testing/random-sequence.ts';
import {
  layoutSequence,
  messageLines,
  type PlacedFrame,
  type PlacedItem,
  type PlacedParticipant,
  type Rect,
  TEXT_LINE,
} from './layout.ts';

const measure = (text: string) => text.length * 10;
function layout(...lines: string[]) {
  const diagram = readDiagram(['@startuml', ...lines, '@enduml'].join('\n'));
  if (diagram.kind !== 'sequence') throw new Error('シーケンス図とみなされない');
  return layoutSequence(diagram.sequence, measure);
}
const isMessage = (i: PlacedItem) => i.kind === 'message';

const meets = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const holds = (a: Rect, b: Rect) =>
  a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height;

// @verifies SPEC-SEQ-006 SPEC-SEQ-007 SPEC-SEQ-010 SPEC-SEQ-011 SPEC-SEQ-012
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

  it('活性が始まってずれた文に、& で並べる文を重ねない', () => {
    const lines = ['participant A', 'C -> C ++  : a\\nb', '& A -> B : x'];
    // B の左を広げて、2 つの文を近づける
    const wider = ['alt ', 'alt ', 'note left of B : 横', '[-> A'];
    const [self, beside] = layout(...lines, ...wider).items.filter(isMessage);
    expect(beside?.y).toBeGreaterThan(self?.y ?? 0);
  });

  it('& で並べた後に始まる活性で文がずれるなら、先に重ならない高さに出す', () => {
    const { items } = layout(
      ...['participant A', 'C -> A   : x', '& A -> B : 長い長い長い文です', 'ref over C : 横'],
      ...['activate B', '== 区切り =='],
    );
    const [first, beside] = items.filter(isMessage);
    expect(beside?.y).toBeGreaterThan(first?.y ?? 0);
  });

  it('どんな図でも、重ならずに図の中に収まる', async () => {
    await fc.assert(
      fc.property(fc.array(sequenceLine, { minLength: 1, maxLength: 14 }), (lines) => {
        const { participants, items, notes, frames, boxes, bars, crosses, width, height } = layout(
          ...['participant A', ...lines],
        );
        let right = 0;
        for (const p of participants) {
          expect(p.x - p.width / 2).toBeGreaterThanOrEqual(right);
          right = p.x + p.width / 2;
          expect(p.top).toBeGreaterThanOrEqual(0);
          expect(p.lifeBottom).toBeGreaterThanOrEqual(p.lifeTop);
        }
        expect(right).toBeLessThanOrEqual(width);
        const texts = items.flatMap((item): Rect[] => {
          if (item.kind !== 'message') return [];
          const lines = messageLines(item.message);
          const size = Math.max(0, ...lines.map(measure));
          if (!item.isSelf) expect(Math.abs(item.x2 - item.x1)).toBeGreaterThanOrEqual(size);
          const x = item.isSelf ? item.textX : item.textX - size / 2;
          const tall = lines.length * TEXT_LINE;
          return size === 0 ? [] : [{ x, y: item.y - tall, width: size, height: tall }];
        });
        const all: Rect[] = [...texts, ...notes, ...frames, ...boxes, ...bars];
        for (const r of all) {
          expect(r.x).toBeGreaterThanOrEqual(0);
          expect(r.y).toBeGreaterThanOrEqual(0);
          expect(r.x + r.width).toBeLessThanOrEqual(width);
          expect(r.y + r.height).toBeLessThanOrEqual(height);
        }
        for (const c of crosses) expect(c.y).toBeLessThan(height);
        const shown = [...texts, ...notes];
        shown.forEach((a, i) => {
          for (const b of shown.slice(i + 1)) expect([a, b, meets(a, b)]).toEqual([a, b, false]);
        });
        // 枠どうしは、入れ子か、離れているかのどちらか。文やメモも、枠の線をまたがない
        for (const f of frames)
          for (const r of [...frames, ...shown])
            if (r !== f && meets(f, r)) expect(holds(f, r) || holds(r, f)).toBe(true);
      }),
      { numRuns: 1500 },
    );
  });

  it('枠は、中の参加者とメモだけを囲み、条件が長ければ広がる', () => {
    const { frames, participants, notes } = layout(
      ...['A -> B', 'B -> C', 'alt x', 'A -> B : y', 'note left : メモ', 'else z', 'A -> B', 'end'],
      ...[`opt ${'長'.repeat(80)}`, 'C -> C', 'end'],
    );
    const [first, second] = frames as [PlacedFrame, PlacedFrame];
    const [, b, c] = participants as PlacedParticipant[];
    expect(holds(first, notes[0] as Rect)).toBe(true);
    expect(first.x + first.width).toBeGreaterThan(b?.x ?? 0);
    expect(first.x + first.width).toBeLessThan(c?.x ?? 0);
    expect(first.sections).toHaveLength(1);
    expect(second.x).toBeGreaterThan(b?.x ?? 0);
    expect(second.width).toBeGreaterThan(800);
  });

  it('活性の帯は、メッセージの高さで始まって終わり、重なると右にずれる', () => {
    const { bars, items } = layout('A -> B ++', 'B -> B ++', 'return', 'B --> A --', 'A -> C ++');
    const y = items.filter(isMessage).map((m) => m.y) as [number, number, number, number, number];
    const [outer, open, inner] = bars as [Rect, Rect, Rect];
    expect([outer.y, outer.y + outer.height]).toEqual([y[0], y[3]]);
    expect(inner.x).toBeGreaterThan(outer.x);
    expect(open.y).toBe(y[4]);
    const [first] = items.filter(isMessage);
    expect(first?.x2).toBe(outer.x);
  });

  it('作った参加者は作る高さから、破棄した参加者はそこまで線を引く', () => {
    const { participants, items, crosses } = layout(
      ...['A -> B : 前', 'create C', 'A -> C : 作る', 'C -> B : x', 'destroy C', 'A -> B'],
    );
    const c = participants.find((p) => p.participant.id === 'C') as PlacedParticipant;
    const made = items.filter(isMessage)[1];
    expect(c.top).toBeLessThan(made?.y ?? 0);
    expect(c.lifeTop).toBeGreaterThan(made?.y ?? 0);
    expect(made?.x2).toBe(c.x - c.width / 2);
    expect(crosses).toEqual([{ x: c.x, y: c.lifeBottom }]);
  });

  it('破棄の印は、間にあるメモの下に出す', () => {
    const { notes, crosses } = layout('A -> B', 'note over B : x', 'destroy B');
    const note = notes[0] as Rect;
    expect(crosses[0]?.y).toBeGreaterThan(note.y + note.height);
  });

  it('囲みは、中の参加者だけの後ろに置く', () => {
    const { boxes, participants } = layout(
      ...['participant A', 'box とても長い見出しの囲みです', 'participant B', 'end box', 'A -> C'],
    );
    const [a, b, c] = participants as [PlacedParticipant, PlacedParticipant, PlacedParticipant];
    const box = boxes[0] as Rect;
    expect(box.x).toBeGreaterThan(a.x + a.width / 2);
    expect(box.x + box.width).toBeLessThan(c.x - c.width / 2);
    expect(box.width).toBeGreaterThan(140);
    expect(box.y).toBeLessThan(b.top);
  });
});
