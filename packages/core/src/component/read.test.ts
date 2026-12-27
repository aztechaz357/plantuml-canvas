import * as fc from 'fast-check';
import { describe, expect, it, test } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { componentLine } from '../testing/random-component.ts';
import type { ComponentIR } from './ir.ts';

const uml = (lines: readonly string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
function read(...lines: string[]): ComponentIR {
  const diagram = readDiagram(uml(lines));
  if (diagram.kind !== 'component') throw new Error('コンポーネント図とみなされない');
  return diagram.component;
}
/** `親/名前:種類:表示名` の形 */
const shapes = ({ elements }: ComponentIR) =>
  elements.map((e) => `${e.parent ?? ''}/${e.id}:${e.kind}:${e.label.join('|')}`);

// @verifies SPEC-COMP-001
describe('UT-COMPKIND 図の見分け', () => {
  // どれも PlantUML で確かめた
  test.each([
    ['component', '[A]'],
    ['component', 'A --> B\nB --> [C]'],
    ['component', 'component A'],
    ['component', 'interface I\n[A]\nA - I'],
    ['component', 'node N {\ndatabase D\n}'],
    ['component', '(使う) --> :客:'],
    ['component', 'actor a\nusecase b\na --> b'],
    ['component', 'package P\n[A]'],
    ['component', 'skinparam x 1\nnote "x" as N\n[A] .. N'],
    ['sequence', 'database D\nD --> E'],
    ['sequence', 'actor a\nactor b\na --> b'],
    ['class', 'interface I\nI -- J'],
    ['class', 'package P {\nclass A\n}'],
    ['class', 'interface I {\n+run()\n}'],
    ['class', 'interface I\nI -> B\nleft to right direction'],
    ['class', 'entity A\nA --> B\nleft to right direction'],
    ['component', 'actor A\nA --> B\nleft to right direction'],
    ['component', 'A --> [H]'],
    ['activity', 'partition P {\n:A;\n}'],
    ['state', 'state A\nA --> B'],
  ])('%s: %s', (kind, text) => {
    expect(readDiagram(uml([text])).kind).toBe(kind);
  });

  it('クラスや状態と混ざった本文は、コンポーネント図とみなさない', () => {
    for (const line of ['class C', 'participant P', 'state S', 'enum E'])
      expect(readDiagram(uml(['[A]', line])).kind).not.toBe('component');
  });

  // @verifies SPEC-COMP-008
  it('書きかけの行があってもコンポーネント図のままで、出していない行を知らせる', () => {
    const { undrawn } = read(
      ...['[A]', 'A --', 'component "x', 'hide stereotype', 'hide A', 'json J {', '"a": 1', '}'],
      ...['rnote left: x', 'node N {'],
    );
    expect(undrawn).toEqual([
      ...[
        { line: 2, what: 'unreadable' },
        { line: 3, what: 'unreadable' },
      ],
      ...[
        { line: 5, what: 'other' },
        { line: 6, what: 'other' },
      ],
      ...[
        { line: 9, what: 'note' },
        { line: 10, what: 'unreadable' },
      ],
    ]);
  });
});

// @verifies SPEC-COMP-002 SPEC-COMP-003 SPEC-COMP-004 SPEC-COMP-007
describe('UT-COMPREAD コンポーネント図の読み取り', () => {
  // どれも PlantUML で確かめた
  test.each([
    ['[A b]', 'A b:component:A b'],
    ['[A] as B', 'B:component:A'],
    ['[A] as "b c"', 'A:component:b c'],
    ['component a as [b]', 'a:component:b'],
    ['component [c] as [b]', 'b:component:c'],
    ['component "長い\\n名前" as A <<s>> #red', 'A:component:長い|名前'],
    ['component "x" <<s>> as y', 'y:component:x'],
    ['node x as "y z"', 'x:node:y z'],
    ['() "a b" as x', 'x:interface:a b'],
    ['interface [x]', 'x:interface:x'],
    ['circle x', 'x:interface:x'],
    [':x y: as "z"', 'x y:actor:z'],
    ['(x) as (y)', 'y:usecase:x'],
    ['usecase/ x', 'x:usecase:x'],
    ['Database "D" [[http://x.com y]]', 'D:database:D'],
    ['component x [\n一\n--\n二\n]', 'x:component:一|--|二'],
    ['component x [一\n二]', 'x:component:一|二'],
    ['usecase x as "一\n二"', 'x:usecase:一|二'],
    ['archimate #Technology "x" as y', 'y:rectangle:x'],
  ])('%s', (text, expected) => {
    expect(shapes(read('card Q', text)).at(-1)).toBe(`/${expected}`);
  });

  it('入れ子とポートを読み、はじめに現れた所に入れる', () => {
    const component = read(
      ...['X --> [Y]', 'package "囲み" as P {', '[Y]', 'node N {', '[Z]', '}', 'port p', '}'],
      ...[
        'cloud {',
        '[V]',
        '}',
        'together {',
        '[W]',
        '}',
        'component P {',
        '[Q]',
        'portout o',
        '}',
      ],
    );
    expect(shapes(component)).toEqual([
      ...['/X:interface:X', '/Y:component:Y', '/P:component:囲み', 'P/N:node:N', 'N/Z:component:Z'],
      ...['P/p:port:p', '/\n9:cloud:', '\n9/V:component:V', '/W:component:W'],
      ...['P/Q:component:Q', 'P/o:portout:o'],
    ]);
    expect(component.undrawn).toEqual([]);
  });

  it('先に線に書いた名前は、後で囲みとして宣言しても、はじめの表示名のままにする', () => {
    const component = read('[A] --> C', 'node "囲み" as C {', '[B]', '}');
    expect(shapes(component)).toContain('/C:node:C');
  });

  it('線の端にだけ書いた名前は、アクターかユースケースがあればアクターにする', () => {
    expect(shapes(read('[A] --> B')).at(-1)).toBe('/B:interface:B');
    expect(shapes(read('[A] --> B', '(u)'))[1]).toBe('/B:actor:B');
  });

  const plain = { isTurned: false, isLevel: false, length: 1, stroke: 'solid', isHidden: false };
  test.each([
    ['A --> B', { ...plain, leftHead: 'none', rightHead: 'arrow', middle: null }],
    ['A -> B', { isLevel: true, isTurned: false }],
    ['A .left.> B : x', { isLevel: true, isTurned: true, stroke: 'dashed', label: ['x'] }],
    ['A -u-> B', { isLevel: false, isTurned: true }],
    ['A -[#red,dashed]down-> B', { isLevel: false, stroke: 'dashed' }],
    ['A -le[bold]-> B', { isTurned: true, isLevel: true, stroke: 'thick' }],
    ['A ----> B', { length: 3 }],
    ['A -[hidden]- B', { isHidden: true, isLevel: false }],
    [
      'A "1" *-- "0..*" B : 持つ >',
      { leftHead: 'filledDiamond', leftText: '1', rightText: '0..*' },
    ],
    ['A <|..|> B', { leftHead: 'triangle', rightHead: 'triangle' }],
    ['A -(0)- B', { middle: { left: true, right: true } }],
    ['A -0)- B', { middle: { left: false, right: true } }],
    ['A --(0 B', { rightHead: 'circleSocket', middle: null }],
    ['A 0)-- B', { leftHead: 'circleSocket' }],
    ['A --( B', { rightHead: 'socket' }],
    ['A --oB', { right: 'oB', rightHead: 'none' }],
    ['A --o B', { right: 'B', rightHead: 'diamond' }],
    ['A --> B #line:red;line.bold : "文\\n二"', { label: ['文', '二'] }],
    ['() "x y" - A', { left: 'x y', isLevel: true }],
  ])('%s', (line, expected) => {
    const { links, undrawn } = read('[A]', '[B]', line);
    expect(links).toMatchObject([expected]);
    expect(undrawn).toEqual([]);
  });

  it('メモを、部品・線・浮いたものに分けて読む', () => {
    const { notes, links } = read(
      ...['[A] --> [B]', 'note on link : 線', 'note left of [A] : 一\\n二', 'note right', '続き'],
      ...['end note', 'note "浮く" as N', 'N .. A', 'node P {', 'note as M', 'x', 'end note', '}'],
    );
    expect(
      notes.map((n) => [
        n.target?.id ?? n.name,
        n.side,
        n.text,
        n.links.map((l) => l.element),
        n.parent,
      ]),
    ).toEqual([
      ...[
        ['l0', 'right', ['線'], [], null],
        ['A', 'left', ['一', '二'], [], null],
      ],
      ...[
        ['B', 'right', ['続き'], [], null],
        ['N', 'right', ['浮く'], ['A'], null],
        ['M', 'right', ['x'], [], 'P'],
      ],
    ]);
    expect(links).toHaveLength(1);
  });

  it('途方もなく長い行も、すぐに読む', () => {
    const blank = ' '.repeat(4800);
    const lines = [
      ...[`[A]${blank}x`, `A${blank}->${blank}!`, `A "${blank}" -->${blank}B${blank}?`],
      ...[`A ${'-'.repeat(4900)}`, `A ${'-'.repeat(4900)} "`, `component ${'a.'.repeat(2400)}`],
      ...[
        `[A] ${'<<a '.repeat(1200)}`,
        `[A] ${'<<a>> '.repeat(800)}?`,
        `[A] ${'#a '.repeat(1600)}?`,
      ],
      ...[`${'('.repeat(4900)}`, `A --> B ${'#a:'.repeat(1600)}`, `[A] as ${'"'.repeat(4900)}`],
      ...[`component A [${blank}] x`, `component A as "${blank}`, `note left of A${blank}x`],
    ];
    const start = process.cpuUsage();
    for (const line of lines) read('[Q]', line);
    const { user, system } = process.cpuUsage(start);
    expect((user + system) / 1000).toBeLessThan(1000);
  });

  it('どう並べても、囲みは中の部品より先に並び、線の端は部品を指す', async () => {
    await fc.assert(
      fc.property(fc.array(componentLine, { maxLength: 20 }), (lines) => {
        const { elements, links } = read('[A]', ...lines);
        const at = new Map(elements.map((e, i) => [e.id, i]));
        const isOrdered = elements.every(
          (e, i) => e.parent === null || (at.get(e.parent) ?? i) < i,
        );
        expect(isOrdered).toBe(true);
        expect(links.every((l) => at.has(l.left) && at.has(l.right))).toBe(true);
      }),
      { numRuns: 500 },
    );
  });
});
