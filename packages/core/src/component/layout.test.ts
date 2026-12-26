import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LayoutBox } from '../layout/layout.ts';
import { readDiagram } from '../read-diagram.ts';
import { componentLine } from '../testing/random-component.ts';
import { type ComponentLayout, layoutComponent } from './layout.ts';

function arrange(lines: readonly string[]) {
  const diagram = readDiagram(['@startuml', ...lines, '@enduml'].join('\n'));
  if (diagram.kind !== 'component') throw new Error('コンポーネント図とみなされない');
  return {
    ir: diagram.component,
    layout: layoutComponent(diagram.component, (text) => text.length * 10),
  };
}
const box = ({ elements }: ComponentLayout, id: string) => elements.get(id) as LayoutBox;
const right = (b: LayoutBox) => b.x + b.width;
const bottom = (b: LayoutBox) => b.y + b.height;
const middle = (b: LayoutBox) => b.y + b.height / 2;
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

// @verifies SPEC-COMP-005 SPEC-COMP-006 SPEC-COMP-007
describe('UT-COMPLAYOUT コンポーネント図の配置', () => {
  it('--> は縦、-> は横に並べ、向きの指定に従う', () => {
    const { layout } = arrange(['[A] --> [B]', 'A -> [C]', 'A -left-> [D]', 'A -up-> [E]']);
    const [a, b, c, d, e] = ['A', 'B', 'C', 'D', 'E'].map((id) => box(layout, id)) as [
      ...[LayoutBox, LayoutBox, LayoutBox, LayoutBox, LayoutBox],
    ];
    expect(b.y).toBeGreaterThan(bottom(a));
    expect(bottom(e)).toBeLessThan(a.y);
    expect(c.x).toBeGreaterThan(right(a));
    expect(right(d)).toBeLessThan(a.x);
    expect([middle(c), middle(d)]).toEqual([middle(a), middle(a)]);
  });

  it('left to right direction なら、--> を右、-> を下に並べる', () => {
    const { layout } = arrange(['left to right direction', '[A] --> [B]', 'A -> [C]']);
    expect(box(layout, 'B').x).toBeGreaterThan(right(box(layout, 'A')));
    expect(box(layout, 'C').y).toBeGreaterThan(bottom(box(layout, 'A')));
  });

  it('長い線は、その分だけ離す', () => {
    const { layout } = arrange(['[A] --> [B]', '[C] ----> [D]']);
    const gap = (a: string, b: string) => box(layout, b).y - bottom(box(layout, a));
    expect(gap('C', 'D')).toBeGreaterThan(gap('A', 'B') * 2);
  });

  it('線の付いていない部品は、書いた順に、正方形に近い形に並べる', () => {
    const { layout } = arrange(['[A]', '[B]', '[C]', '[D]']);
    const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((id) => box(layout, id)) as [
      ...[LayoutBox, LayoutBox, LayoutBox, LayoutBox],
    ];
    expect([a.y < c.y, b.y < d.y, a.x < b.x, c.x < d.x]).toEqual([true, true, true, true]);
  });

  it('囲みに見出しが収まり、ポートを縁に置く', () => {
    const title = 'とても長い見出しの付いた囲みの名前';
    const { layout } = arrange([
      ...[`component "${title}" as P {`, 'portin i', 'portout o', '[A]', '}', '[X] --> i'],
    ]);
    const group = box(layout, 'P');
    expect(group.width).toBeGreaterThan(title.length * 10);
    expect(box(layout, 'A').y).toBeGreaterThan(group.y + 18);
    expect(middle(box(layout, 'i'))).toBeCloseTo(group.y);
    expect(middle(box(layout, 'o'))).toBeCloseTo(bottom(group));
    expect(layout.routes.get('l0')?.points.at(-1)?.y).toBeLessThan(group.y);
  });

  it('間に部品のある横の線は、その上を通る', () => {
    const { layout } = arrange(['[A] -> [B]', 'B -> [C]', 'A -> C']);
    const top = Math.min(...(layout.routes.get('l2')?.points ?? []).map((p) => p.y));
    expect(top).toBeLessThan(box(layout, 'B').y);
  });

  it('メモを、書いた側に置く', () => {
    const { layout } = arrange([
      ...['[A] --> [B] : 文', 'note on link : 線', 'note left of A : 左', 'note bottom of B : 下'],
    ]);
    const [link, left, below] = [2, 3, 4].map((line) => layout.notes.get(line)) as [
      ...[LayoutBox, LayoutBox, LayoutBox],
    ];
    expect(right(left)).toBeLessThan(box(layout, 'A').x);
    expect(below.y).toBeGreaterThan(bottom(box(layout, 'B')));
    expect(link.x).toBeGreaterThan(layout.routes.get('l0')?.label.x ?? 0);
  });

  it('囲みをまたぐ線が多くても、並べられる', () => {
    const groups = Array.from({ length: 10 }, (_, g) => [
      ...[`node N${g} {`, ...Array.from({ length: 8 }, (_, i) => `[c${g * 8 + i}]`), '}'],
    ]);
    const links = Array.from(
      { length: 100 },
      (_, i) => `c${(i * 7) % 80} --> c${(i * 11 + 3) % 80}`,
    );
    const { layout } = arrange([...groups.flat(), ...links]);
    const all = [...layout.elements.values()].flatMap((b) => [b.x, b.y, b.width, b.height]);
    expect(all.every(Number.isFinite)).toBe(true);
  });

  it('どんな図でも、箱が重ならず、中の部品が囲みに収まり、線がすべて引ける', async () => {
    await fc.assert(
      fc.property(fc.array(componentLine, { maxLength: 16 }), (lines) => {
        const { ir, layout } = arrange(['[A]', ...lines]);
        const parents = new Map(ir.elements.map((e) => [e.id, e.parent]));
        const isInside = (id: string, group: string) => {
          for (let at = parents.get(id); at; at = parents.get(at)) if (at === group) return true;
          return false;
        };
        const isPort = (id: string) =>
          !layout.groups.has(id) && ir.elements.some((e) => e.id === id && /^port/.test(e.kind));
        const solid = ir.elements.map((e) => e.id).filter((id) => !isPort(id));
        const met = solid.flatMap((a, i) =>
          solid
            .slice(i + 1)
            .filter((b) => !isInside(a, b) && !isInside(b, a))
            .filter((b) => meets(box(layout, a), box(layout, b)))
            .map((b) => `${a} ${b}`),
        );
        expect(met).toEqual([]);
        const out = solid.filter((id) => {
          const parent = parents.get(id);
          return parent && !holds(box(layout, parent), box(layout, id));
        });
        expect(out).toEqual([]);
        const missing = ir.links.filter(
          (l) =>
            !layout.routes.has(l.id) && !isInside(l.left, l.right) && !isInside(l.right, l.left),
        );
        expect(missing).toEqual([]);
      }),
      { numRuns: 500 },
    );
  });
});
