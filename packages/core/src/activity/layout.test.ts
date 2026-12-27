import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { activityLines } from '../testing/random-activity.ts';
import { ACTIVITY_LINE, type ActivityLayout, layoutActivity } from './layout.ts';

const measure = (text: string) => [...text].length * 10;
function arrange(lines: readonly string[]): ActivityLayout {
  const diagram = readDiagram(['@startuml', ...lines, '@enduml'].join('\n'));
  if (diagram.kind !== 'activity') throw new Error('アクティビティ図とみなされない');
  return layoutActivity(diagram.activity, measure);
}
type Box = { x: number; y: number; width: number; height: number };
const center = (b: Box) => b.x + b.width / 2;
const meets = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.01 &&
  b.x < a.x + a.width - 0.01 &&
  a.y < b.y + b.height - 0.01 &&
  b.y < a.y + a.height - 0.01;
const holds = (a: Box, b: Box) =>
  a.x <= b.x && b.x + b.width <= a.x + a.width && a.y <= b.y && b.y + b.height <= a.y + a.height;
const grow = ({ x, y, width, height }: Box, by: number): Box => ({
  ...{ x: x - by, y: y - by, width: width + by * 2, height: height + by * 2 },
});
const find = ({ marks }: ActivityLayout, text: string) => {
  const mark = marks.find((m) => m.text.join('|') === text);
  if (!mark) throw new Error(`${text} がない`);
  return mark;
};
const labels = ({ wires }: ActivityLayout) =>
  wires.flatMap(({ label }) =>
    label ? [{ ...label, height: label.text.length * ACTIVITY_LINE }] : [],
  );
/** 線の、横か縦の 1 本ずつ */
const segments = ({ wires }: ActivityLayout): Box[] =>
  wires.flatMap(({ points }) =>
    points.slice(1).map((b, i) => {
      const a = points[i] ?? b;
      const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
      return { x, y, width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
    }),
  );

// @verifies SPEC-ACT-009
describe('UT-ACTLAYOUT アクティビティ図の配置', () => {
  it('上から順に、中央をそろえて並べる', () => {
    const layout = arrange(['start', ':長い長い処理;', ':B;', 'stop']);
    const { marks, wires } = layout;
    expect(new Set(marks.map(center)).size).toBe(1);
    for (const [i, m] of marks.slice(1).entries())
      expect(m.y).toBeGreaterThan((marks[i]?.y ?? 0) + (marks[i]?.height ?? 0));
    expect(wires.map((w) => w.points.length)).toEqual([2, 2, 2]);
  });

  it('枝を左から順に横へ並べ、下で合わせる', () => {
    const layout = arrange(['if (q) then (y)', ':A;', 'else (n)', ':B;', 'endif', ':C;']);
    const at = (text: string) => center(find(layout, text));
    expect(at('A')).toBeLessThan(at('q'));
    expect(at('B')).toBeGreaterThan(at('q'));
    expect(at('C')).toBe(at('q'));
    expect(layout.marks.filter((m) => m.mark === 'merge')).toHaveLength(1);
  });

  // @verifies SPEC-ACT-014
  it('分かれる線の文だけを角括弧で囲み、囲んであれば重ねない', () => {
    const texts = (...lines: string[]) =>
      labels(arrange(lines))
        .map((l) => l.text.join('|'))
        .sort();
    expect(
      texts(
        'if (q) then (y)',
        ':A;',
        '(e) elseif (r) then ([z])',
        'else (n)',
        'endif',
        '-> 次;',
        ':B;',
      ),
    ).toEqual(['[e]', '[n]', '[y]', '[z]', '次']);
    expect(texts('while (q) is (y)', ':A;', 'endwhile (n)')).toEqual(['[n]', '[y]']);
    expect(texts('repeat', ':A;', 'repeat while (q) is (y\\nz) not (n)')).toEqual(['[n]', '[y|z]']);
    expect(texts('switch (q)', 'case (1)', ':A;', 'case (2)', ':B;', 'endswitch')).toEqual([
      '[1]',
      '[2]',
    ]);
  });

  // @verifies SPEC-ACT-014
  it('条件の文の四隅が、ひし形の内側に入る', () => {
    for (const q of ['q', '長い条件の文です？', '1 行目\\n2 行目\\n3 行目']) {
      const layout = arrange([`if (${q}) then (y)`, ':A;', 'endif']);
      const mark = layout.marks.find((m) => m.mark === 'test');
      if (!mark) throw new Error('条件がない');
      const width = Math.max(...mark.text.map(measure));
      const height = mark.text.length * ACTIVITY_LINE;
      expect(width / mark.width + height / mark.height).toBeLessThan(1);
    }
  });

  it('終わった枝からは、線を出さない', () => {
    const layout = arrange(['if (q) then (y)', 'stop', 'else (n)', ':B;', 'endif', ':C;']);
    expect(layout.marks.some((m) => m.mark === 'merge')).toBe(false);
    // ひし形から 2 本、B から C へ
    const heads = layout.wires.filter((w) => w.hasHead);
    expect(heads).toHaveLength(3);
    expect(arrange(['start', 'stop', ':A;']).wires).toHaveLength(1);
  });

  it('繰り返しは、下から条件へ戻る線を引く', () => {
    const layout = arrange(['while (q) is (y)', ':A;', 'endwhile (n)', ':B;']);
    const q = find(layout, 'q');
    const back = layout.wires.find((w) => w.points.at(-1)?.y === q.y + q.height / 2);
    expect(back?.points[0]?.y).toBeGreaterThan(find(layout, 'A').y);
    expect(find(layout, 'B').y).toBeGreaterThan(back?.points[1]?.y ?? 0);
  });

  it('並行は、帯の間に横に並べる', () => {
    const layout = arrange(['fork', ':A;', 'fork again', ':B;', 'end fork']);
    const [top, bottom] = layout.bars;
    for (const m of layout.marks) {
      expect(m.y).toBeGreaterThan(top?.y ?? 0);
      expect(m.y + m.height).toBeLessThan(bottom?.y ?? 0);
      expect(center(m)).toBeGreaterThan(top?.x ?? 0);
      expect(center(m)).toBeLessThan((top?.x ?? 0) + (top?.width ?? 0));
    }
  });

  // @verifies SPEC-ACT-006
  it('レーンが 1 つだけなら、PlantUML と同じく、分けずに描く', () => {
    expect(arrange(['|a|', ':A;']).lanes).toEqual([]);
  });

  // @verifies SPEC-ACT-006
  it('レーンごとに列を分け、それぞれの処理が自分の列に収まる', async () => {
    await fc.assert(
      fc.property(activityLines({ hasLanes: true, hasBreaks: true }), (lines) => {
        const { marks, lanes, width, height } = arrange(lines);
        if (lanes.length === 0) return;
        const [first, ...rest] = lanes;
        expect(first?.x).toBe(0);
        for (const [i, lane] of rest.entries())
          expect(lane.x).toBeCloseTo((lanes[i]?.x ?? 0) + (lanes[i]?.width ?? 0));
        const columns = lanes.map((l) => ({ ...l, y: 0, height }));
        expect(marks.filter((m) => !columns.some((c) => holds(c, m)))).toEqual([]);
        expect(Math.max(...marks.map((m) => m.x + m.width))).toBeLessThanOrEqual(width);
        expect(marks.some((a, i) => marks.slice(i + 1).some((b) => meets(a, b)))).toBe(false);
      }),
      { numRuns: 500 },
    );
  });

  it('どう入れ子にしても、箱と文が重ならず、線が箱を横切らず、図からはみ出さない', async () => {
    await fc.assert(
      fc.property(activityLines({ hasLanes: false, hasBreaks: false }), (lines) => {
        const layout = arrange(lines);
        const { marks, bars, width, height } = layout;
        const boxes: Box[] = [...marks, ...labels(layout), ...bars];
        const sheet = { x: 0, y: 0, width, height };
        expect(boxes.filter((b) => !holds(sheet, b))).toEqual([]);
        const isHit = boxes.some((a, i) => boxes.slice(i + 1).some((b) => meets(a, b)));
        expect(isHit).toBe(false);
        // 触れるだけなら、横切ったとみなさない
        const inner = [...marks, ...labels(layout)].map((b) => grow(b, -1));
        const crossed = segments(layout).filter((s) => inner.some((b) => meets(grow(s, 0.1), b)));
        expect(crossed).toEqual([]);
        const cut = layout.groups.filter((g) => marks.some((m) => meets(g, m) && !holds(g, m)));
        expect(cut).toEqual([]);
      }),
      { numRuns: 1000 },
    );
  });
});
