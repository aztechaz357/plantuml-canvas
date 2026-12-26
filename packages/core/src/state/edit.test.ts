import * as fc from 'fast-check';
import { describe, expect, it, test } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { stateLine, stateOperationFor } from '../testing/random-state.ts';
import { planStateEdit, STATE_UNEXPECTED, type StateOperation } from './edit.ts';

const uml = (lines: readonly string[], eol = '\n') =>
  ['@startuml', ...lines, '@enduml', ''].join(eol);
function edit(lines: readonly string[], op: StateOperation): string[] {
  const plan = planStateEdit(uml(lines), op);
  if (!plan.ok) throw new Error(plan.reason);
  return plan.source.split('\n').slice(1, -2);
}
function refusal(lines: readonly string[], op: StateOperation): string {
  const plan = planStateEdit(uml(lines), op);
  return plan.ok ? `通った: ${plan.source}` : plan.reason;
}
type Case = readonly [string, readonly string[], StateOperation, readonly string[]];
type Refused = readonly [string, readonly string[], StateOperation];
const add = (name: string, parent: string | null = null) =>
  ({ kind: 'addState', name, parent }) as const;
const rename = (id: string, name: string) => ({ kind: 'renameState', id, name }) as const;
const remove = (id: string) => ({ kind: 'removeState', id }) as const;
const connect = (from: string | null, to: string | null) =>
  ({ kind: 'addTransition', from, to }) as const;
const cut = (transitionId: string) => ({ kind: 'removeTransition', transitionId }) as const;
const label = (transitionId: string, text: string) =>
  ({ kind: 'setTransitionText', transitionId, text }) as const;

// @verifies SPEC-STATE-008
describe('UT-STATEADD 状態を足す', () => {
  test.each<Case>([
    ['最後に足す', ['[*] --> A', "' 終わり"], add('B'), ['[*] --> A', "' 終わり", 'state B']],
    [
      '囲みの、最後の領域の終わりに足す',
      ['state X {', '    state A', '    --', '    state B', '', '}'],
      add('C', 'X'),
      ['state X {', '    state A', '    --', '    state B', '    state C', '', '}'],
    ],
    [
      '空の囲みでは、字下げする',
      ['  state X {', '  }'],
      add('A', 'X'),
      ['  state X {', '    state A', '  }'],
    ],
    [
      '囲みのない宣言に、囲みを付ける',
      ['state "x" as X #red', 'X --> Y'],
      add('A', 'X'),
      ['state "x" as X #red {', '  state A', '}', 'X --> Y'],
    ],
    [
      '宣言がないか、説明の付いた宣言なら、囲みを後に書く',
      ['[*] --> X : x', 'state Y : 文'],
      add('A', 'X'),
      ['[*] --> X : x', 'state X {', '  state A', '}', 'state Y : 文'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['もうあります', ['state A'], add('A')],
    ['空にはできません', ['state A'], add(' ')],
    ['2 行目が B を', ['json B {', '}', 'state A'], add('B')],
    ['状態を足せません', ['state c <<choice>>'], add('A', 'c')],
    [STATE_UNEXPECTED, ['state X {', 'state A'], add('B')],
  ])('%s と断る', (reason, lines, op) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

// @verifies SPEC-STATE-010
describe('UT-STATENAME 状態の名前を変える', () => {
  test.each<Case>([
    [
      '本文のすべての名前を変える',
      [
        '[*]-->A : A へ',
        'state A {',
        'A.C -> B',
        '}',
        'A : A の説明',
        'B --> A[H] #red',
        'AA --> A',
      ],
      rename('A', '新'),
      [
        '[*]-->新 : A へ',
        'state 新 {',
        '新.C -> B',
        '}',
        '新 : A の説明',
        'B --> 新[H] #red',
        'AA --> 新',
      ],
    ],
    [
      '表示名があれば、それだけを変える',
      ['state "古い" as A', 'A --> B'],
      rename('A', 'A と B'),
      ['state "A と B" as A', 'A --> B'],
    ],
    [
      '線に書けない名前は、表示名にする',
      ['[*] --> A', 'state A #red'],
      rename('A', '新しい 名前'),
      ['[*] --> A', 'state "新しい 名前" as A #red'],
    ],
    [
      '宣言がなければ、はじめに現れた所の前で宣言する',
      ['state X {', '  [*] --> A', '}'],
      rename('A', '新しい 名前'),
      ['state X {', '  state "新しい 名前" as A', '  [*] --> A', '}'],
    ],
    ['命令と同じ語は、表示名にする', ['state A'], rename('A', 'remove'), ['state "remove" as A']],
    ['引用符の付いた名前', ['state "a b"'], rename('a b', 'c d'), ['state "c d"']],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['もうあります', ['A --> B', 'state A'], rename('A', 'B')],
    ['3 行目が A を', ['state A', 'note left of A : x'], rename('A', 'B')],
    ['引用符と改行', ['state A'], rename('A', 'a"b')],
    ['X の中を', ['X.A --> B', 'state B'], rename('X', 'a b')],
    ['名前を図に出さない', ['state c <<choice>>'], rename('c', 'd')],
  ])('%s と断る', (reason, lines, op) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

const nested = ['state X {', '  state A', '  --', '  state B', '}', 'state C'];

// @verifies SPEC-STATE-011
describe('UT-STATELINK 遷移を足す', () => {
  test.each<Case>([
    ['いちばん外側', ['state A', 'state B'], connect('B', 'A'), ['state A', 'state B', 'B --> A']],
    ['自分へ', ['state A'], connect('A', 'A'), ['state A', 'A --> A']],
    ['開始から', ['state A'], connect(null, 'A'), ['state A', '[*] --> A']],
    [
      '終了へは、同じ領域の中に書く',
      nested,
      connect('A', null),
      ['state X {', '  state A', '  A --> [*]', '  --', '  state B', '}', 'state C'],
    ],
    [
      '図にある終了へ',
      ['state X {', 'A --> [*]', 'state B', '}'],
      connect('B', 'X#0#end'),
      ['state X {', 'A --> [*]', 'state B', 'B --> [*]', '}'],
    ],
    [
      '2 つ目の領域の状態とは、その中でつなぐ',
      ['state C', ...nested.slice(0, 5)],
      connect('B', 'C'),
      ['state C', 'state X {', '  state A', '  --', '  state B', '  B --> C', '}'],
    ],
    ['はじめの領域の状態は、外からつなげる', nested, connect('C', 'A'), [...nested, 'C --> A']],
    [
      '同じ名前が別にあれば、点でつないで書く',
      ['state B', 'state X.B', 'state C'],
      connect('X.B', 'C'),
      ['state B', 'state X.B', 'state C', 'X.B --> C'],
    ],
    [
      '履歴へ',
      ['state X {', 'state A', '}', 'C --> X[H]', 'state D'],
      connect('D', 'X#0#history'),
      ['state X {', 'state A', '}', 'C --> X[H]', 'state D', 'D --> X[H]'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['別の領域', nested, connect('A', 'B')],
    ['別の領域', nested, connect('C', 'B')],
    ['別の領域', nested, connect('X', 'B')],
    ['X の中を', ['state X', 'state X.A', 'state B'], connect('X.A', 'B')],
    ['X の中を', ['state X.A'], connect('X', 'X.A')],
    ['終了から出る', ['A --> [*]'], connect('#0#end', 'A')],
    ['開始に入る', ['[*] --> A'], connect('A', '#0#start')],
    ['2 行目の状態には別名', ['state "a b"', 'state C'], connect('C', 'a b')],
  ])('%s と断る', (reason, lines, op) => {
    expect(refusal(lines, op)).toContain(reason);
  });

  it('足した遷移の番号を返す', () => {
    const lines = ['state X {', 'A --> B', '}', 'X --> C'];
    const plan = planStateEdit(uml(lines), connect('B', 'A'));
    expect(plan.ok && plan.target).toBe('t1');
  });
});

// @verifies SPEC-STATE-012
describe('UT-STATETEXT 遷移の文を変える', () => {
  test.each<Case>([
    ['足す', ['[*]-->A  '], label('t0', ' 新 '), ['[*]-->A : 新  ']],
    ['変える', ['[*] --> A #red :古い : 文 '], label('t0', '新'), ['[*] --> A #red :新 ']],
    ['改行', ['[*] --> A : x'], label('t0', 'a\nb'), ['[*] --> A : a\\nb']],
    ['消す', ['[*] --> A : x'], label('t0', ''), ['[*] --> A']],
    ['空の文に書く', ['[*] --> A :'], label('t0', 'x'), ['[*] --> A : x']],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });
});

// @verifies SPEC-STATE-013
describe('UT-STATEREMOVE 状態と遷移を消す', () => {
  test.each<Case>([
    [
      '遷移だけを消す',
      ['state A', "' c", 'A --> B', 'B --> A'],
      cut('t0'),
      ['state A', "' c", 'B --> A'],
    ],
    [
      '遷移にだけ現れる状態は、宣言して残す',
      ['state X {', '  A --> B : x', '}', '[*] --> X'],
      cut('t0'),
      ['state X {', '  state A', '  state B', '}', '[*] --> X'],
    ],
    [
      '囲みの外にあった状態を、外に残す',
      ['[*] --> A', 'state X {', 'A --> B', '}'],
      cut('t0'),
      ['state A', 'state X {', 'A --> B', '}'],
    ],
    [
      '状態を、説明・遷移・中の状態ごと消す',
      ['state X {', '  [*] --> A', '}', 'X : 文', 'C --> X', 'A --> D', 'C --> D', 'state X #red'],
      remove('X'),
      ['state C', 'C --> D'],
    ],
    ['つないだ相手は残す', ['[*] --> A', 'A --> B'], remove('A'), ['state B']],
    ['開始を、出ていく遷移ごと消す', ['[*] --> A', 'A --> [*]'], remove('#0#start'), ['A --> [*]']],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['最後の状態', ['[*] --> A'], remove('A')],
    ['3 行目が A を', ['A --> B', 'note left of A', 'x', 'end note', 'state A'], remove('A')],
    ['4 行目のメモ', ['state B', 'state A', 'note right : x'], remove('A')],
    ['4 行目のメモ', ['state B', 'A --> B', 'note on link : x'], cut('t0')],
    ['4 行目に、ほかの状態', ['state C', 'state X {', 'C : 文', '}'], remove('X')],
    ['4 行目に、ほかの状態', ['state C', 'state X {', '???', '}'], remove('X')],
    ['3 行目の囲み', ['state C', 'state X {', 'state A'], remove('X')],
  ])('%s と断る', (reason, lines, op) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

/** `part` の行が、順番どおりに `whole` の中にあるか */
function isInside(part: readonly string[], whole: readonly string[]) {
  let at = 0;
  for (const line of whole) if (line === part[at]) at++;
  return at === part.length;
}

/** 安全のための検査に頼らなくても、書き換えの計算そのものが正しいこと。 */
// @verifies SPEC-SAFE-001 SPEC-SAFE-002 SPEC-STATE-008 SPEC-STATE-013
describe('UT-STATEANYEDIT でたらめな操作', () => {
  it('続けて操作しても、触っていない行を変えず、理由の分からない断り方をほとんどしない', async () => {
    const counts = new Map<string, { ok: number; unexpected: number }>();
    const seed = fc.tuple(fc.nat(9), fc.nat(), fc.nat(), fc.nat());
    const text = fc.constantFrom(
      "' コメント",
      '  ',
      'skinparam x 1',
      'note left : x',
      'note on link : x',
    );
    await fc.assert(
      fc.property(
        fc.array(fc.oneof({ weight: 10, arbitrary: stateLine }, text), { maxLength: 12 }),
        fc.array(seed, { minLength: 1, maxLength: 5 }),
        (lines, seeds) => {
          let source = uml(['state A', ...lines]);
          // 閉じていない囲みは、断り方の数に入れない
          const isOpen =
            lines.filter((l) => l.endsWith('{')).length > lines.filter((l) => l === '}').length;
          for (const s of seeds) {
            const read = readDiagram(source);
            if (read.kind !== 'state') throw new Error('状態遷移図でなくなった');
            const op = stateOperationFor(read.state, s);
            const plan = planStateEdit(source, op);
            const count = counts.get(op.kind) ?? { ok: 0, unexpected: 0 };
            counts.set(op.kind, count);
            if (!plan.ok) {
              if (plan.reason === STATE_UNEXPECTED && !isOpen) count.unexpected++;
              continue;
            }
            count.ok++;
            const [before, after] = [source.split('\n'), plan.source.split('\n')];
            if (op.kind === 'addTransition')
              expect(isInside(before, after) || after.length > before.length + 1).toBe(true);
            else if (op.kind === 'setTransitionText')
              expect(before.filter((l, i) => l !== after[i]).length).toBeLessThanOrEqual(1);
            else if (op.kind.startsWith('remove')) {
              const added = after.filter((l) => !before.includes(l));
              expect(added.filter((l) => !/^state [\p{L}\p{N}.]+$/u.test(l))).toEqual([]);
            }
            source = plan.source;
          }
        },
      ),
      { numRuns: 1500 },
    );
    expect(counts.size).toBe(6);
    for (const [kind, { ok, unexpected }] of counts) {
      expect(ok, kind).toBeGreaterThan(50);
      expect(unexpected / (ok + unexpected), kind).toBeLessThan(0.1);
    }
  });
});
