import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LayoutBox } from '../layout/layout.ts';
import { readDiagram } from '../read-diagram.ts';
import { componentLine } from '../testing/random-component.ts';
import { type ComponentLayout, layoutComponent, tabHeight } from './layout.ts';

function arrange(lines: readonly string[], positions: readonly string[] = []) {
  const saved = positions.map((p) => `' @canvas-pos ${p}`);
  const diagram = readDiagram(['@startuml', ...lines, '@enduml', ...saved].join('\n'));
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

type Arranged = ReturnType<typeof arrange>;
const parentOf = ({ ir }: Arranged, id: string) => ir.elements.find((e) => e.id === id)?.parent;
function isInside(all: Arranged, id: string, group: string) {
  for (let at = parentOf(all, id); at; at = parentOf(all, at)) if (at === group) return true;
  return false;
}
/** 縁に置くポートのほか */
const solidOf = ({ ir, layout }: Arranged) =>
  ir.elements.filter((e) => layout.groups.has(e.id) || !/^port/.test(e.kind)).map((e) => e.id);
/** 重なっている組。囲みと、その中の部品は数えない */
const overlaps = (all: Arranged) =>
  solidOf(all).flatMap((a, i, ids) =>
    ids
      .slice(i + 1)
      .filter((b) => !isInside(all, a, b) && !isInside(all, b, a))
      .filter((b) => meets(box(all.layout, a), box(all.layout, b)))
      .map((b) => `${a} ${b}`),
  );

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

  // @verifies SPEC-COMP-015
  it('package は、名前を書いたタブの下に、中の部品とポートと線の端を置く', () => {
    const { ir, layout } = arrange([
      ...[
        'package "名前" as P <<型>> {',
        'portin i',
        '[A]',
        '}',
        '[X] --> i',
        '[Y] --> P',
        'i --> A',
      ],
    ]);
    const group = ir.elements.find((e) => e.id === 'P');
    if (!group) throw new Error('P がない');
    const top = box(layout, 'P').y + tabHeight(group, true);
    expect(tabHeight(group, true)).toBeGreaterThan(18 * 2);
    expect(tabHeight(group, false)).toBeLessThan(18);
    expect(box(layout, 'A').y).toBeGreaterThanOrEqual(top);
    expect(middle(box(layout, 'i'))).toBeCloseTo(top);
    expect(layout.routes.get('l1')?.points.at(-1)?.y).toBeCloseTo(top);
    // ポートの名前を書く所を空け、中への線はタブを通らない
    expect(box(layout, 'A').y).toBeGreaterThanOrEqual(top + 18 + 6);
    for (const p of layout.routes.get('l2')?.points ?? []) expect(p.y).toBeGreaterThanOrEqual(top);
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

  it.each<readonly [string, readonly string[]]>([
    [
      '囲みの中にポートだけがあるとき',
      [
        ...['package "囲み A" as A {', 'E -> B', 'P2 --> A', 'Y --> B'],
        ...['package "囲み B" as B {', 'portin C', 'portout P2'],
      ],
    ],
    [
      '端だけが重なるとき',
      [
        ...['node "囲み Y" as Y {', 'folder "囲み X" as X {', 'component B', '}'],
        ...['cloud "囲み P2" as P2 {', 'portout E', 'X -> E : x', 'D -down- C'],
        'Y == C : 長い長い長い文です',
      ],
    ],
  ])('外の部品が囲みに重ならない: %s', (_, lines) => {
    expect(overlaps(arrange(['[A]', ...lines]))).toEqual([]);
  });

  it('どんな図でも、箱が重ならず、中の部品が囲みに収まり、線がすべて引ける', async () => {
    await fc.assert(
      fc.property(fc.array(componentLine, { maxLength: 16 }), (lines) => {
        const all = arrange(['[A]', ...lines]);
        const { ir, layout } = all;
        expect(overlaps(all)).toEqual([]);
        const out = solidOf(all).filter((id) => {
          const parent = parentOf(all, id);
          return parent && !holds(box(layout, parent), box(layout, id));
        });
        expect(out).toEqual([]);
        const missing = ir.links.filter(
          (l) =>
            !layout.routes.has(l.id) &&
            !isInside(all, l.left, l.right) &&
            !isInside(all, l.right, l.left),
        );
        expect(missing).toEqual([]);
      }),
      { numRuns: 500 },
    );
  });
});

// @verifies SPEC-COMP-014
describe('UT-COMPMOVED 動かした部品の配置', () => {
  const lines = ['node N {', '[A] --> [B]', 'note right of A : x', 'portin p', '}', 'N --> [C]'];
  const shift = (a: LayoutBox, b: LayoutBox) => [b.x - a.x, b.y - a.y].map(Math.round);

  it('残した所に置き、囲みは中の部品とメモと一緒に動かす', () => {
    const auto = arrange(lines).layout;
    const { x, y } = box(auto, 'N');
    const { layout } = arrange(lines, [`N ${Math.round(x) + 50} ${Math.round(y) - 70}`]);
    const by = ['N', 'A', 'B', 'p', 'C'].map((id) => shift(box(auto, id), box(layout, id)));
    const moved = shift(box(auto, 'N'), box(layout, 'N'));
    expect(by).toEqual([moved, moved, moved, moved, [0, 0]]);
    expect(box(layout, 'N')).toMatchObject({ x: Math.round(x) + 50, y: Math.round(y) - 70 });
    const [was, now] = [auto, layout].map((l) => [...l.notes.values()][0] as LayoutBox) as [
      ...[LayoutBox, LayoutBox],
    ];
    expect(shift(was, now)).toEqual(moved);
  });

  it('中の部品は囲みから出さず、囲みを広げ、ポートは縁の上だけを動かす', () => {
    const { layout } = arrange(lines, ['A 500 400', 'B -90 -90', 'p 9000 300']);
    const [n, a, b, p] = ['N', 'A', 'B', 'p'].map((id) => box(layout, id)) as [
      ...[LayoutBox, LayoutBox, LayoutBox, LayoutBox],
    ];
    expect([a.x - n.x, a.y - n.y]).toEqual([500, 400]);
    expect([holds(n, a), holds(n, b)]).toEqual([true, true]);
    expect(middle(p)).toBeCloseTo(n.y);
    expect(p.x + p.width / 2).toBeLessThan(right(n));
  });

  it('動かした部品との線は、まっすぐ引き直し、同じ 2 つを結ぶ線はずらす', () => {
    const { layout } = arrange(['[A] --> [B] : x', 'A --> B : y', '[C] --> [D]'], ['B 400 300']);
    const [x, y] = ['l0', 'l1'].map((id) => layout.routes.get(id)?.label);
    expect(x).not.toEqual(y);
    expect(layout.routes.size).toBe(3);
  });

  it('自動の配置でも、動かしても、囲みの外に中の部品を残さない', () => {
    const source = [
      ...[
        '[A]',
        'A --> A',
        'package "囲み A" as A {',
        'C -> E : 長い長い長い文です',
        'X --> A',
        '}',
      ],
      ...['package "囲み P2" as P2 {', 'D -> X : x', '}'],
    ];
    for (const positions of [[], ['A 0 0']]) {
      const { ir, layout } = arrange(source, positions);
      const out = ir.elements.filter(
        ({ id, parent }) => parent !== null && !holds(box(layout, parent), box(layout, id)),
      );
      expect(out).toEqual([]);
    }
  });

  it('どこへ動かしても、中の部品が囲みに収まり、線が欠けない', async () => {
    const at = fc.integer({ min: -100, max: 500 });
    await fc.assert(
      fc.property(
        fc.array(componentLine, { maxLength: 12 }),
        fc.array(fc.tuple(fc.nat(), at, at), { minLength: 1, maxLength: 3 }),
        (random, seeds) => {
          const { ir, layout: auto } = arrange(['[A]', ...random]);
          const positions = seeds.flatMap(([n, x, y]) => {
            const { id } = ir.elements[n % ir.elements.length] ?? { id: '\n' };
            return id.startsWith('\n') ? [] : [`"${id}" ${x} ${y}`];
          });
          const { layout } = arrange(['[A]', ...random], positions);
          const out = ir.elements.filter(
            ({ id, kind, parent }) =>
              parent !== null &&
              (layout.groups.has(id) || !/^port/.test(kind)) &&
              !holds(box(layout, parent), box(layout, id)),
          );
          expect(out).toEqual([]);
          expect([...layout.routes.keys()].sort()).toEqual([...auto.routes.keys()].sort());
        },
      ),
      { numRuns: 300 },
    );
  });
});
