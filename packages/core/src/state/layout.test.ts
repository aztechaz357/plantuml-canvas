import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LayoutBox } from '../layout/layout.ts';
import { readDiagram } from '../read-diagram.ts';
import { stateLine } from '../testing/random-state.ts';
import { layoutState, type StateLayout } from './layout.ts';

function arrange(lines: readonly string[], positions: readonly string[] = []) {
  const saved = positions.map((p) => `' @canvas-pos ${p}`);
  const diagram = readDiagram(['@startuml', ...lines, '@enduml', ...saved].join('\n'));
  if (diagram.kind !== 'state') throw new Error('状態遷移図とみなされない');
  return { ir: diagram.state, layout: layoutState(diagram.state, (text) => text.length * 10) };
}
const box = ({ states }: StateLayout, id: string) => states.get(id) as LayoutBox;
const right = (b: LayoutBox) => b.x + b.width;
const bottom = (b: LayoutBox) => b.y + b.height;
const meets = (a: LayoutBox, b: LayoutBox) =>
  a.x < right(b) - 0.01 &&
  b.x < right(a) - 0.01 &&
  a.y < bottom(b) - 0.01 &&
  b.y < bottom(a) - 0.01;
const holds = (a: LayoutBox, b: LayoutBox) =>
  a.x <= b.x + 0.01 &&
  a.y <= b.y + 0.01 &&
  right(a) >= right(b) - 0.01 &&
  bottom(a) >= bottom(b) - 0.01;

// @verifies SPEC-STATE-007
describe('UT-STATELAYOUT 状態遷移図の配置', () => {
  it('遷移の先を下に置き、-up-> なら上、左から右の図では右に置く', () => {
    const down = arrange(['state A', 'A --> B', 'A -up-> C']).layout;
    expect(box(down, 'B').y).toBeGreaterThan(bottom(box(down, 'A')));
    expect(bottom(box(down, 'C'))).toBeLessThan(box(down, 'A').y);
    const sideways = arrange(['left to right direction', 'state A', 'A --> B']).layout;
    expect(box(sideways, 'B').x).toBeGreaterThan(right(box(sideways, 'A')));
  });

  it('領域を、-- なら上下、|| なら左右に並べる', () => {
    const lines = (split: string) => ['state X {', 'state A', split, 'state B', '}'];
    const stacked = arrange(lines('--')).layout;
    const [line] = stacked.splits;
    expect(bottom(box(stacked, 'A'))).toBeLessThan(line?.from.y ?? 0);
    expect(box(stacked, 'B').y).toBeGreaterThan(line?.from.y ?? 0);
    const sideways = arrange(lines('||')).layout;
    expect(right(box(sideways, 'A'))).toBeLessThan(sideways.splits[0]?.from.x ?? 0);
    expect(box(sideways, 'B').x).toBeGreaterThan(sideways.splits[0]?.from.x ?? 0);
  });

  it('線の端を、開始の丸の縁に合わせる', () => {
    const { layout } = arrange(['[*] --> A']);
    const start = box(layout, '#0#start');
    const [first] = layout.routes.get('t0')?.points ?? [];
    const center = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
    expect(Math.hypot((first?.x ?? 0) - center.x, (first?.y ?? 0) - center.y)).toBeCloseTo(10);
  });

  it('どんな図でも、箱が重ならず、中の状態が囲みに収まる', async () => {
    await fc.assert(
      fc.property(fc.array(stateLine, { maxLength: 16 }), (lines) => {
        const { ir, layout } = arrange(['state A', ...lines]);
        const all = { x: 0, y: 0, width: layout.width, height: layout.height };
        expect(layout.states.size).toBe(ir.states.length);
        for (const [i, a] of ir.states.entries()) {
          const own = box(layout, a.id);
          const outer = a.parent === null ? all : box(layout, a.parent);
          const header = a.parent === null ? 0 : (layout.headers.get(a.parent) ?? 0);
          expect(holds({ ...outer, y: outer.y + header, height: outer.height - header }, own)).toBe(
            true,
          );
          for (const b of ir.states.slice(i + 1))
            if (a.parent === b.parent) expect(meets(own, box(layout, b.id))).toBe(false);
        }
        for (const [id, { points }] of layout.routes) {
          expect(points.length).toBeGreaterThan(1);
          const t = ir.transitions.find((x) => x.id === id);
          expect(points.every((p) => Number.isFinite(p.x + p.y))).toBe(true);
          const [first, last] = [points[0], points.at(-1)];
          for (const [p, end] of [
            [first, t?.from],
            [last, t?.to],
          ] as const) {
            const near = box(layout, end ?? '');
            if (p) expect(holds(near, { ...p, width: 0, height: 0 })).toBe(true);
          }
        }
      }),
      { numRuns: 500 },
    );
  });

  // @verifies SPEC-STATE-009
  it('メモを相手の横に置き、どの状態とも、ほかのメモとも重ねない', () => {
    for (const direction of ['top to bottom', 'left to right']) {
      const { ir, layout } = arrange([
        ...[`${direction} direction`, 'A --> B : 文', 'A --> C', 'state C', 'note left of A : 左'],
        ...[
          'note right of A : 右',
          'note right of A : 右 2',
          'note top of B : 上',
          'note bottom of B : 下',
        ],
        ...['note "浮いた" as N', 'N --> C'],
      ]);
      const side = (n: number) => layout.notes.get(n) as LayoutBox;
      expect(right(side(5))).toBeLessThan(box(layout, 'A').x);
      expect(side(6).x).toBeGreaterThan(right(box(layout, 'A')));
      expect(bottom(side(8))).toBeLessThan(box(layout, 'B').y);
      expect(side(9).y).toBeGreaterThan(bottom(box(layout, 'B')));
      const all = [...layout.states.values(), ...layout.notes.values()];
      expect(all).toHaveLength(ir.states.length + 6);
      for (const [i, a] of all.entries())
        for (const b of all.slice(i + 1)) expect(meets(a, b)).toBe(false);
    }
  });

  // @verifies SPEC-STATE-014
  it('動かした状態だけを残した位置に置き、中の状態とメモも一緒に動かす', () => {
    const lines = ['state X {', 'A --> B', 'note right of A : メモ', '}', 'X --> C', 'C --> D'];
    const before = arrange(lines).layout;
    const moved = arrange(lines, ['X 200 -50']).layout;
    expect(box(moved, 'X')).toMatchObject({ x: 200, y: -50 });
    const by = { x: 200 - box(before, 'X').x, y: -50 - box(before, 'X').y };
    expect(box(moved, 'B').x - box(before, 'B').x).toBeCloseTo(by.x);
    expect((moved.notes.get(3)?.y ?? 0) - (before.notes.get(3)?.y ?? 0)).toBeCloseTo(by.y);
    for (const id of ['C', 'D']) expect(box(moved, id)).toEqual(box(before, id));
    // 動かした状態とつなぐ線は、道筋を決めずにまっすぐ引く
    expect([...moved.routes.keys()]).toEqual(['t0', 't2']);
  });

  // @verifies SPEC-STATE-014
  it('中の状態を動かすと、囲みを右と下へ広げ、左と上にははみ出さない', () => {
    const lines = ['state X {', 'state A', 'state B', '--', 'state C', '}'];
    const before = arrange(lines).layout;
    const { layout } = arrange(lines, ['A 300 200', 'B -90 -90']);
    const origin = layout.origins.get('A') ?? { x: 0, y: 0 };
    expect(origin).toEqual(before.origins.get('A'));
    expect(box(layout, 'A')).toMatchObject({ x: origin.x + 300, y: origin.y + 200 });
    expect(box(layout, 'B')).toMatchObject({ x: origin.x + 16, y: origin.y + 16 });
    for (const id of ['A', 'B', 'C']) expect(holds(box(layout, 'X'), box(layout, id))).toBe(true);
    expect(layout.splits[0]?.from.y).toBeGreaterThan(bottom(box(layout, 'A')));
  });
});
