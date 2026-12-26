import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LayoutBox } from '../layout/layout.ts';
import { readDiagram } from '../read-diagram.ts';
import { stateLine } from '../testing/random-state.ts';
import { layoutState, type StateLayout } from './layout.ts';

function arrange(lines: readonly string[]) {
  const diagram = readDiagram(['@startuml', ...lines, '@enduml'].join('\n'));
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
});
