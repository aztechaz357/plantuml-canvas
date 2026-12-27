import * as fc from 'fast-check';
import { describe, expect, it, test } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { stateLine } from '../testing/random-state.ts';
import type { StateIR } from './ir.ts';

const uml = (lines: readonly string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
function read(...lines: string[]): StateIR {
  const diagram = readDiagram(uml(lines));
  if (diagram.kind !== 'state') throw new Error('状態遷移図とみなされない');
  return diagram.state;
}
/** `親/名前:種類` の形 */
const shapes = ({ states }: StateIR) =>
  states.map((s) => `${s.parent ?? ''}/${s.label.join('|') || '-'}:${s.kind}`);
const arrows = ({ transitions }: StateIR) => transitions.map((t) => `${t.from}>${t.to}`);

// @verifies SPEC-STATE-001
describe('UT-STATEKIND 図の見分け', () => {
  // どれも PlantUML で確かめた
  test.each([
    ['state', 'state A'],
    ['state', '[*] --> A'],
    ['state', 'state A\nA --> [H]'],
    ['state', 'state A\nA -> B'],
    ['state', 'left to right direction\nstate A'],
    ['state', 'json J {\n"a":1\n}\nstate A'],
    ['sequence', 'A --> B'],
    ['sequence', 'participant state\nstate -> B'],
    ['class', 'A --> B\nB : x'],
  ])('%s: %s', (kind, text) => {
    expect(readDiagram(uml([text])).kind).toBe(kind);
  });

  it('クラスや参加者と混ざった本文は、状態遷移図とみなさない', () => {
    for (const line of ['class B', 'participant B', 'usecase U'])
      expect(readDiagram(uml(['[*] --> A', line])).kind).not.toBe('state');
  });

  it('書きかけの行があっても、状態遷移図のまま', () => {
    const state = read('[*] --> A', 'A --', 'state "x');
    expect(state.undrawn).toEqual([
      { line: 2, what: 'unreadable' },
      { line: 3, what: 'unreadable' },
    ]);
  });
});

// @verifies SPEC-STATE-002 SPEC-STATE-003 SPEC-STATE-004 SPEC-STATE-005 SPEC-STATE-006
describe('UT-STATEREAD 状態遷移図の読み取り', () => {
  it('名前の付け方と説明を読む', () => {
    const { states } = read(
      ...['state "長い\\n名前" as A #red;line:blue : 一', 'A : 二\\n三', 'state B as "b"'],
      ...['state "引用 だけ"', 'state C <<foo>> ##[dashed]red [[http://x]]', 'state "a" as A2'],
    );
    expect(states.map((s) => [s.id, s.label, s.descriptions])).toEqual([
      ['A', ['長い', '名前'], ['一', '二', '三']],
      ['B', ['b'], []],
      ['引用 だけ', ['引用 だけ'], []],
      ['C', ['C'], []],
      ['A2', ['a'], []],
    ]);
  });

  it('[*] は、線の元なら開始、先なら終了。囲みと領域ごとに分ける', () => {
    const state = read(
      ...['[*] --> A', 'A --> [*]', '[*] <-- A', 'state A {', '[*] --> B', '--', '[*] -> C', '}'],
    );
    expect(shapes(state)).toEqual([
      ...['/-:start', '/A:state', '/-:end', 'A/-:start', 'A/B:state', 'A/-:start', 'A/C:state'],
    ]);
    expect(state.states.map((s) => s.region)).toEqual([0, 0, 0, 0, 0, 1, 1]);
    expect(arrows(state)).toEqual([
      ...['#0#start>A', 'A>#0#end', 'A>#0#end', 'A#0#start>B', 'A#1#start>C'],
    ]);
  });

  test.each([
    ['A -up-> B : 文\\n二', { from: 'A', to: 'B', isUpward: true, label: ['文', '二'] }],
    ['A -[#red]up-> B', { from: 'A', to: 'B', isUpward: true }],
    ['A -le[bold]-> B', { from: 'A', to: 'B', isUpward: true }],
    ['A <-- B', { from: 'B', to: 'A', isUpward: true }],
    ['A <-u- B', { from: 'B', to: 'A', isUpward: false }],
    ['A-[#red,dashed]->B #blue', { from: 'A', to: 'B', dotted: true, isUpward: false }],
    ['A -[hidden]-> B', { isHidden: true, dotted: false }],
    ['A x-->o B', { fromMark: 'cross', toMark: 'circle' }],
    ['A <--x B', { from: 'B', to: 'A', fromMark: 'cross', toMark: 'none' }],
    ['A o <-- B', { from: 'B', to: 'A', fromMark: 'none', toMark: 'circle' }],
  ])('%s', (line, expected) => {
    expect(read('state A', line).transitions).toMatchObject([expected]);
  });

  it('状態は、はじめに現れた所に属し、入れ子は end state でも閉じる', () => {
    const state = read(
      ...[
        'B --> C',
        'state X {',
        'state B',
        'state D begin',
        'E --> C',
        'end state',
        '}',
        'E --> F',
      ],
    );
    expect(shapes(state)).toEqual([
      ...['/B:state', '/C:state', '/X:state', 'X/D:state', 'D/E:state', '/F:state'],
    ]);
    expect(state.undrawn).toEqual([]);
  });

  it('点の付いた名前を、入れ子とみなす', () => {
    expect(shapes(read('state A {', 'state B', '}', '[*] --> A.B', 'A.C --> D.E'))).toEqual([
      ...['/A:state', 'A/B:state', '/-:start', 'A/C:state', '/D:state', 'D/E:state'],
    ]);
    expect(shapes(read('set separator none', 'state A.B'))).toEqual(['/A.B:state']);
  });

  it('種類と、履歴を読む', () => {
    const state = read(
      ...['state c <<choice>>', 'state f <<fork>> #red', 'state j <<join>>', 'state e <<end>>'],
      ...['state X {', 'state i <<entryPoint>>', 'state o <<exitPoint>>', '[H] --> i', '}'],
      ...['c --> X[H*]', 'c --> X[H]'],
    );
    expect(shapes(state)).toEqual([
      ...['/c:choice', '/f:fork', '/j:join', '/e:end', '/X:state', 'X/i:entry', 'X/o:exit'],
      ...['X/-:history', 'X/-:deepHistory'],
    ]);
  });

  it('図に出さない行を、種類と行番号で知らせる', () => {
    const state = read(
      ...['state A', 'note right of A', 'state Z', 'end note', 'note on link : x', 'skinparam x {'],
      ...['a b', '}', 'hide empty description', 'remove A', 'json J {', '"a":1', '}', "' コメント"],
      ...['title x', '???', 'state B {'],
    );
    expect(shapes(state)).toEqual(['/A:state', '/B:state']);
    expect(state.undrawn).toEqual([
      ...[
        { line: 5, what: 'note' },
        { line: 10, what: 'other' },
        { line: 11, what: 'other' },
      ],
      ...[
        { line: 16, what: 'unreadable' },
        { line: 17, what: 'unreadable' },
      ],
    ]);
  });

  it('途方もなく長い行も、すぐに読む', () => {
    const blank = ' '.repeat(4900);
    const start = process.cpuUsage();
    for (const line of [
      ...[`state A${blank}x`, `A${blank}->${blank}`, `A -->${blank}B${blank}?`, `state "${blank}`],
      ...[`${'A.'.repeat(2400)}`, `A ${'-'.repeat(4900)}`, `state A ${'<<a>> '.repeat(800)}?`],
    ])
      read('state Z', line);
    const { user, system } = process.cpuUsage(start);
    expect((user + system) / 1000).toBeLessThan(1000);
  });

  it('どんな行の並びでも、線の両端と親が必ずある', async () => {
    await fc.assert(
      fc.property(fc.array(stateLine, { maxLength: 14 }), (lines) => {
        const { states, transitions } = read('state A', ...lines);
        const order = states.map((s) => s.id);
        expect(new Set(order).size).toBe(order.length);
        for (const { id, parent } of states)
          if (parent !== null) {
            expect(order).toContain(parent);
            expect(parent).not.toBe(id);
          }
        for (const t of transitions) expect(order).toEqual(expect.arrayContaining([t.from, t.to]));
      }),
      { numRuns: 500 },
    );
  });
});

// @verifies SPEC-STATE-009
describe('UT-STATENOTE メモの読み取り', () => {
  const notesOf = (...lines: string[]) =>
    read(...lines).notes.map((n) => [n.target?.id ?? null, n.side, n.text, n.line, n.endLine]);

  it('状態に付くメモ、遷移に付くメモ、浮いたメモを読む', () => {
    expect(
      notesOf(
        ...[
          'state A',
          'A --> B',
          'note left of A #red : a\\nb',
          'note right of B',
          ' x',
          ' y',
          'end note',
        ],
        ...['note on link : l', 'note left on link #red', 'm', 'endnote', 'note "f\\ng" as N1'],
        ...['note as N2 #red', 'z', 'end note', 'note top of A {', 'w', '}'],
      ),
    ).toEqual([
      ...[
        ['A', 'left', ['a', 'b'], 3, 3],
        ['B', 'right', ['x', 'y'], 4, 7],
        ['t0', 'right', ['l'], 8, 8],
        ['t0', 'left', ['m'], 9, 11],
      ],
      ...[
        [null, 'right', ['f', 'g'], 12, 12],
        [null, 'right', ['z'], 13, 15],
        ['A', 'top', ['w'], 16, 18],
      ],
    ]);
  });

  // どれも PlantUML で確かめた
  test.each([
    ['B', ['state A', 'state B', 'A : t']],
    ['#0#end', ['A --> [*]']],
    ['A', ['state X {', 'state A', '}']],
  ])('相手を書かないメモは、最後に作った状態 %s に付く', (id, lines) => {
    expect(notesOf(...lines, 'note right : x')[0]?.[0]).toBe(id);
  });

  it('浮いたメモとつなぐ線は、遷移にしない', () => {
    const state = read('state A', 'note "f" as N1', 'A --> N1', 'N1 --> B');
    expect(state.transitions).toEqual([]);
    expect(state.states.map((s) => s.id)).toEqual(['A', 'B']);
    expect(state.notes[0]?.links).toEqual([
      { state: 'A', line: 3 },
      { state: 'B', line: 4 },
    ]);
  });

  it('付く相手のないメモは、行番号で知らせる', () => {
    const state = read('state A', 'note left of Q : x', 'note on link : x', 'floating note : x');
    expect(state.undrawn.map((u) => u.line)).toEqual([2, 3, 4]);
    expect(state.states).toHaveLength(1);
  });
});
