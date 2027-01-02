import {
  type LayoutBox,
  layoutGraph,
  type Point,
  parse,
  type Size,
} from '@canvext-for-plantuml/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { crosses } from './detour.ts';
import { type EdgePath, edgePaths } from './edge-path.ts';
import { endSize, labelSize, nodeSize } from './node-size.ts';

const measure = (text: string) => text.length * 8;
const sizes = {
  label: (text: string) => labelSize(text, measure),
  end: (text: string) => endSize(text, measure),
};
const box = (x: number, y: number) => ({ x, y, width: 100, height: 60 });
const graphOf = (...lines: string[]) => parse(['@startuml', ...lines, '@enduml'].join('\n'));

/** `A` `B` … の順に置いた箱と、`lines` の線 */
function route(boxes: readonly LayoutBox[], ...lines: string[]): EdgePath[] {
  const names = boxes.map((_, i) => String.fromCharCode(65 + i));
  const { edges } = graphOf(...names.map((n) => `class ${n}`), ...lines);
  return [...edgePaths(edges, new Map(names.map((n, i) => [n, boxes[i] as LayoutBox])), sizes)].map(
    ([, path]) => path,
  );
}
const at = ({ x, y }: Point) => [Math.round(x), Math.round(y)];
const segments = ({ points }: EdgePath) =>
  points.slice(1).map((p, i) => [points[i] as Point, p] as const);
const hits = (path: EdgePath, other: LayoutBox) =>
  segments(path).some(([a, b]) => crosses(other, a, b, 0));

/** 自動で並べて、線と文字が、ほかの箱に重なる所を挙げる */
function faultsOf(lines: readonly string[]) {
  const graph = graphOf(...lines);
  const { nodes } = layoutGraph(
    graph,
    (id) => nodeSize(graph.nodes.find((n) => n.id === id) as never, measure),
    sizes.label,
  );
  const paths = edgePaths(graph.edges, nodes, sizes);
  return graph.edges.flatMap((edge) => {
    const path = paths.get(edge.id) as EdgePath;
    const texts: [string, Point, Size][] = [
      [edge.label, path.middle, sizes.label(edge.label)],
      [edge.fromText, path.start.text, sizes.end(edge.fromText)],
      [edge.toText, path.end.text, sizes.end(edge.toText)],
    ];
    return [...nodes].flatMap(([id, b]) => {
      const isEnd = id === edge.from || id === edge.to;
      const hidden = texts.filter(
        ([text, { x, y }, { width, height }]) =>
          text !== '' &&
          x - width / 2 < b.x + b.width &&
          x + width / 2 > b.x &&
          y - height / 2 < b.y + b.height &&
          y + height / 2 > b.y,
      );
      return [
        ...(!isEnd && hits(path, b) ? [`線 ${edge.id} が ${id} に重なる`] : []),
        ...hidden.map(([text]) => `${edge.id} の ${text} が ${id} に隠れる`),
      ];
    });
  });
}

// @verifies SPEC-MOVE-004
describe('UT-EDGEPATH 線の道筋', () => {
  it('じゃまな箱がなければ、箱の辺どうしを、まっすぐ結ぶ', () => {
    const [path] = route([box(0, 0), box(0, 200)], 'A --> B');
    expect(path).toMatchObject({
      ...{ path: 'M50 60L50 200', middle: { x: 50, y: 130 } },
      start: { x: 50, y: 60, angle: -90 },
      end: { x: 50, y: 200, angle: 90 },
    });
  });

  it('同じ組を結ぶ線は、向きが逆でも重ならず、箱の辺から出る', () => {
    const [a, b] = route([box(0, 0), box(300, 0)], 'A --> B', 'B --> A') as [EdgePath, EdgePath];
    expect(Math.abs(a.start.y - b.start.y)).toBeCloseTo(26);
    expect([a.start.x, a.end.x, b.start.x, b.end.x]).toEqual([100, 300, 300, 100]);
  });

  it('自分に戻る線は、箱の外を回り、重ならない', () => {
    const paths = route([box(0, 0)], 'A --> A : 長い長いラベルの文', 'A --> A');
    for (const { path } of paths) expect(path).toContain('C');
    const [first, second] = paths.map((p) => Math.max(...p.points.map(({ x }) => x)));
    expect(second).toBeGreaterThan((first as number) + 10);
    expect(
      (paths[0] as EdgePath).middle.x - sizes.label('長い長いラベルの文').width / 2,
    ).toBeGreaterThan(100);
  });

  it('重なった箱でも、数でない値を作らない', () => {
    for (const [x, y] of [
      [0, 0],
      [10, 10],
      [40, 0],
    ] as const)
      expect(
        JSON.stringify(route([box(0, 0), box(x, y), box(5, 5)], 'A --> B', 'B --> A')),
      ).not.toMatch(/NaN|null/);
  });
});

// @verifies SPEC-MOVE-005 SPEC-VIEW-005
describe('UT-DETOUR 間のクラスをよける線', () => {
  it('間の箱の角を回り、はじめと終わりの箱には、辺から入る', () => {
    const middle = box(20, 200);
    const [path] = route([box(0, 0), middle, box(0, 400)], 'A --> C : x') as [EdgePath];
    expect(path.points).toHaveLength(4);
    expect(hits(path, middle)).toBe(false);
    expect([path.start.y, path.end.y]).toEqual([60, 400]);
    // 短いほうの、左を回る
    expect(path.points.slice(1, -1).map(at)).toEqual([
      [10, 190],
      [10, 270],
    ]);
  });

  it('同じ角を回る線は、重ならない', () => {
    const boxes = [box(0, 0), box(20, 200), box(0, 400), box(-150, 400)];
    const [a, b] = route(boxes, 'A --> C', 'C --> A') as [EdgePath, EdgePath];
    expect(a.points[1]?.x).not.toBe(b.points.at(-2)?.x);
  });

  it('いくつも続く箱を、まとめてよける', () => {
    const walls = [0, 1, 2, 3].map((i) => box(i * 40 - 60, 150 + i * 90));
    const [path] = route([box(0, 0), box(0, 600), ...walls], 'A --> B') as [EdgePath];
    for (const wall of walls) expect(hits(path, wall)).toBe(false);
  });

  it('動かしている間、線は少しずつ変わる', () => {
    const lengthAt = (x: number) => {
      const [path] = route([box(x, 0), box(20, 200), box(0, 400)], 'A --> C') as [EdgePath];
      return segments(path).reduce((sum, [a, b]) => sum + Math.hypot(b.x - a.x, b.y - a.y), 0);
    };
    for (let x = -300; x < 300; x += 2)
      expect(Math.abs(lengthAt(x + 2) - lengthAt(x))).toBeLessThan(6);
  });

  it('自動で並べた図では、線も文字も、ほかの箱に隠れない', async () => {
    expect(
      faultsOf(['A --> B', 'B --> C', 'A --> C : 飛び越える', 'A "1" --> "0..*" D', 'class A']),
    ).toEqual([]);
    const name = fc.constantFrom('A', 'B', 'C', 'D', 'E', 'とても長い名前のクラス', 'G', 'H');
    const text = fc.constantFrom(
      '',
      '',
      ' : 使う',
      ' : とても長い長い長いラベルの文',
      ' : a\\nb\\nc\\nd',
    );
    const arrow = fc.constantFrom('-->', '<|--', '"1" --> "0..*"', '-up->', '"名前" o-- "1..100"');
    const line = fc.tuple(name, arrow, name, text).map(([a, b, c, d]) => `${a} ${b} ${c}${d}`);
    await fc.assert(
      fc.property(
        fc.array(line, { maxLength: 14 }),
        fc.uniqueArray(name, { maxLength: 4 }),
        fc.boolean(),
        fc.array(fc.tuple(name, fc.constantFrom('+x : int', '+run(a : String) : void')), {
          maxLength: 8,
        }),
        (lines, inside, isLR, members) => {
          const source = [
            ...(isLR ? ['left to right direction'] : []),
            ...['package P {', ...inside.map((n) => `class ${n}`), '}', 'class A2'],
            ...[...lines, ...members.map(([n, m]) => `${n} : ${m}`)],
          ];
          expect(faultsOf(source)).toEqual([]);
        },
      ),
      { numRuns: 400 },
    );
  });
});
