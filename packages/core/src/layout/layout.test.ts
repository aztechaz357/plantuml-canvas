import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parse.ts';
import { type LayoutBox, layoutGraph } from './layout.ts';

const layoutOf = (...lines: string[]) =>
  layoutGraph(parse(['@startuml', ...lines, '@enduml'].join('\n')), () => ({
    width: 100,
    height: 60,
  }));
const get = (boxes: ReadonlyMap<string, LayoutBox>, id: string) => {
  const box = boxes.get(id);
  if (!box) throw new Error(id);
  return box;
};
const overlaps = (a: LayoutBox, b: LayoutBox) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// @verifies SPEC-MOVE-001 SPEC-MOVE-002 SPEC-VIEW-003
describe('UT-LAYOUT 自動配置', () => {
  it('重ならないように、左に書いたほうを上に置く', () => {
    const { nodes } = layoutOf('A <|-- B', 'A <|-- C', 'D -up-> C', 'E --> E');
    const all = [...nodes.values()];
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
    });
    expect(get(nodes, 'A').y).toBeLessThan(get(nodes, 'B').y);
    expect(get(nodes, 'C').y).toBeLessThan(get(nodes, 'D').y);
  });

  it('left to right direction なら、横に並べる', () => {
    const { nodes } = layoutOf('left to right direction', 'A --> B');
    expect(get(nodes, 'A').x + 100).toBeLessThan(get(nodes, 'B').x);
  });

  it('package の枠は、中身を囲む', () => {
    const { nodes, packages } = layoutOf(
      ...['package P {', 'class A', 'package Q {', 'class B', '}', '}', 'package Empty {', '}'],
      ...['class C', 'A --> B', 'B --> C'],
    );
    const contains = (outer: LayoutBox, inner: LayoutBox) =>
      outer.x < inner.x &&
      outer.y < inner.y &&
      inner.x + inner.width < outer.x + outer.width &&
      inner.y + inner.height < outer.y + outer.height;
    expect(contains(get(packages, 'P'), get(nodes, 'A'))).toBe(true);
    expect(contains(get(packages, 'P'), get(packages, 'Q'))).toBe(true);
    expect(contains(get(packages, 'Q'), get(nodes, 'B'))).toBe(true);
    expect(overlaps(get(packages, 'P'), get(nodes, 'C'))).toBe(false);
    expect(get(packages, 'Empty').width).toBeGreaterThan(0);
  });

  it('package をまたぐ線が多くても、並べられる', () => {
    const packages = Array.from({ length: 10 }, (_, p) => [
      ...[`package P${p} {`, ...Array.from({ length: 5 }, (_, i) => `class c${p * 5 + i}`), '}'],
    ]);
    // 線の付け方によって、dagre が並べ損ねたり、並べられたりする
    const isPlaced = [0, 1, 2, 3, 4, 5].map((seed) => {
      const line = (i: number) => `c${(i * 7 + seed) % 50} --> c${(i * 11 + 3) % 50}`;
      const { nodes } = layoutOf(
        ...packages.flat(),
        ...Array.from({ length: 70 }, (_, i) => line(i)),
      );
      return [...nodes.values()].every((b) => Number.isFinite(b.x + b.y));
    });
    expect(isPlaced).toEqual([true, true, true, true, true, true]);
  });

  it('保存した座標に置く', () => {
    const { nodes, packages } = layoutOf('package P {', 'class A', '}', "' @canvas-pos A 500 -40");
    expect(nodes.get('A')).toEqual({ x: 500, y: -40, width: 100, height: 60 });
    expect(get(packages, 'P').x).toBeLessThan(500);
  });
});
