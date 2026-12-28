import * as fc from 'fast-check';
import { describe, expect, it, test } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { stateLine, stateOperationFor } from '../testing/random-state.ts';
import { planStateEdit, STATE_UNEXPECTED, type StateOperation } from './edit.ts';

const uml = (lines: readonly string[], eol = '\n') =>
  ['@startuml', ...lines, '@enduml', ''].join(eol);
function edit(lines: readonly string[], op: StateOperation): string[] {
  const plan = planStateEdit(uml(lines), op);
  if (!plan.ok) throw new Error(plan.reason.ja);
  return plan.source.split('\n').slice(1, -2);
}
function refusal(lines: readonly string[], op: StateOperation): string {
  const plan = planStateEdit(uml(lines), op);
  return plan.ok ? `通った: ${plan.source}` : plan.reason.ja;
}
type Case = readonly [string, readonly string[], StateOperation, readonly string[]];
type Refused = readonly [string, readonly string[], StateOperation];
const add = (name: string, parent: string | null = null) =>
  ({ kind: 'addState', name, parent }) as const;
const rename = (id: string, name: string) => ({ kind: 'renameState', id, name }) as const;
const remove = (id: string) => ({ kind: 'removeState', id }) as const;
const unwrap = (id: string) => ({ kind: 'unwrapState', id, by: { x: 10, y: 20 } }) as const;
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
    ['4 行目のメモは', ['state X {', '}', 'note right : x'], add('A', 'X')],
    ['状態を足せません', ['state c <<choice>>'], add('A', 'c')],
    ['2 行目の囲み', ['state X {', 'state A'], add('B')],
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
    ['3 行目が A を', ['state A', 'remove A'], rename('A', 'B')],
    ['メモの名前', ['state A', 'note "x" as N'], rename('A', 'N')],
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
    [
      '付いたメモも消す',
      ['state B', 'A --> B', 'note on link : x', 'note left of A', 'y', 'end note', "' 残す"],
      remove('A'),
      ['state B', "' 残す"],
    ],
    [
      '遷移に付いたメモも消す',
      ['state A', 'A --> A', 'note on link', 'x', 'end note', 'note right of A : y'],
      cut('t0'),
      ['state A', 'note right of A : y'],
    ],
    [
      '浮いたメモは残し、つなぐ線は消す',
      ['state B', 'note "x" as N', 'N --> A', 'B --> N'],
      remove('A'),
      ['state B', 'note "x" as N', 'B --> N'],
    ],
    [
      '残す状態がいくつもあれば、どれも宣言する',
      ['state A', 'C : 文', 'A.B --> D'],
      remove('A'),
      ['state C', 'C : 文', 'state D'],
    ],
    ['つないだ相手は残す', ['[*] --> A', 'A --> B'], remove('A'), ['state B']],
    ['開始を、出ていく遷移ごと消す', ['[*] --> A', 'A --> [*]'], remove('#0#start'), ['A --> [*]']],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['最後の状態', ['[*] --> A'], remove('A')],
    ['3 行目が A を', ['A --> B', 'remove A', 'state A'], remove('A')],
    ['4 行目のメモは', ['state B', 'C --> A', 'note right : x', 'state A'], remove('C')],
    ['4 行目に、ほかの状態', ['state C', 'state X {', 'C : 文', '}'], remove('X')],
    ['4 行目に、ほかの状態', ['state C', 'state X {', '???', '}'], remove('X')],
    ['3 行目の囲み', ['state C', 'state X {', 'state A'], remove('X')],
  ])('%s と断る', (reason, lines, op) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

const move = (id: string, x: number, y: number) =>
  ({ kind: 'moveState', id, to: { x, y } }) as const;
const pos = (...lines: readonly string[]) => lines.map((l) => `' @canvas-pos ${l}\n`).join('');
function after(source: string, op: StateOperation) {
  const plan = planStateEdit(source, op);
  return plan.ok ? plan.source : plan.reason.ja;
}

// @verifies SPEC-STATE-016
describe('UT-STATEUNWRAP 囲む状態だけを消す', () => {
  test.each<Case>([
    [
      '中の状態と遷移を残し、説明は消す',
      ['state X {', '  [*] --> A', '  A --> B : x', '}', 'X : 説明', 'B --> C'],
      unwrap('X'),
      ['[*] --> A', 'A --> B : x', 'B --> C'],
    ],
    [
      '入れ子なら、1 つ外側に入る',
      ['state X {', '  state Y {', '    state A', '  }', '}'],
      unwrap('Y'),
      ['state X {', '  state A', '}'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each([
    ['つながる遷移', ['state X {', 'state A', '}', 'B --> X'], '5 行目の線'],
    ['付いたメモ', ['state X {', 'state A', '}', 'note left of X : x'], '5 行目のメモ'],
    ['領域', ['state X {', 'state A', '--', 'state B', '}'], '領域に分けている'],
    ['外側にもある開始', ['[*] --> B', 'state X {', '[*] --> A', '}'], '1 つになってしまう'],
    ['外から指した履歴', ['state X {', 'state A', '}', 'B --> X[H]'], '5 行目が、中の状態を X[…'],
    ['点の書き方', ['state X {', 'state A', '}', 'B --> X.A'], '5 行目が、中の状態を X.…'],
    ['出入り口', ['state X {', 'state A', 'state e <<entryPoint>>', '}'], '出入り口'],
  ])('断る: %s', (_, lines, reason) => {
    expect(refusal(lines, unwrap('X'))).toContain(reason);
  });

  it('中の状態の位置を、外側から数え直す', () => {
    const pos = (...lines: string[]) => lines.map((l) => `' @canvas-pos ${l}\n`).join('');
    const source = uml(['state X {', '[*] --> A', '}']) + pos('X 1 2', 'A 3 4', '"X#0#start" 5 6');
    const plan = planStateEdit(source, unwrap('X'));
    expect(plan.ok && plan.source).toBe(uml(['[*] --> A']) + pos('A 13 24', '"#0#start" 15 26'));
  });
});

// @verifies SPEC-STATE-014
describe('UT-STATEMOVE 状態の位置', () => {
  const source = uml(['state X {', '[*] --> A', '}']);

  it('末尾にコメントで残し、もう一度動かすと書き換える', () => {
    const first = after(source, move('A', 20.4, -0.2));
    expect(first).toBe(source + pos('A 20 0'));
    expect(after(first, move('A', 1, 2))).toBe(source + pos('A 1 2'));
    expect(after(first, move('X#0#start', 5, 6))).toBe(source + pos('A 20 0', '"X#0#start" 5 6'));
  });

  it('末尾に改行がなければ足し、改行コードをそろえる', () => {
    const crlf = uml(['state A'], '\r\n').trimEnd();
    expect(after(crlf, move('A', 1, 2))).toBe(`${crlf}\r\n' @canvas-pos A 1 2`);
  });

  it('名前を変えると位置の行も変え、消すと一緒に消し、ほかは残す', () => {
    const saved = source + pos('A 1 2', 'X 3 4', '"X#0#start" 5 6', 'Y 7 8');
    expect(after(saved, rename('X', 'Z'))).toBe(
      uml(['state Z {', '[*] --> A', '}']) + pos('A 1 2', 'Z 3 4', '"Z#0#start" 5 6', 'Y 7 8'),
    );
    expect(after(saved, cut('t0'))).toBe(
      uml(['state X {', 'state A', '}']) + pos('A 1 2', 'X 3 4', 'Y 7 8'),
    );
    expect(after(saved, remove('A'))).toBe(uml(['state X {', '}']) + pos('X 3 4', 'Y 7 8'));
  });

  it('前に消えた状態と同じ名前にしても、古い位置に出さない', () => {
    expect(after(uml(['state A']) + pos('B 1 2'), rename('A', 'B'))).toBe(uml(['state B']));
  });

  it('自動の配置に戻す', () => {
    expect(after(source + pos('A 1 2', 'X 3 4'), { kind: 'resetStatePositions' })).toBe(source);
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
    // 操作で呼び名の変わる状態があるので、位置の行は、名前を除いて比べる
    const linesOf = (text: string) =>
      text.split('\n').map((l) => l.replace(/^(' @canvas-pos ).* (?=-?\d+ -?\d+$)/, '$1'));
    const counts = new Map<string, { ok: number; unexpected: number }>();
    const seed = fc.tuple(fc.nat(9), fc.nat(), fc.nat(), fc.nat());
    const text = fc.constantFrom(
      "' コメント",
      '  ',
      'skinparam x 1',
      'note left : x',
      'note on link : x',
    );
    // 閉じた囲みは、1 行ずつの乱数ではめったにできない
    const closed = fc.constantFrom(
      'state G {\n  state G1\n  G1 --> G2 : x\n}\nG : 説明',
      'state H {\n  state I {\n    [*] --> H1\n  }\n}',
    );
    await fc.assert(
      fc.property(
        fc.array(fc.oneof({ weight: 10, arbitrary: stateLine }, text, closed), { maxLength: 12 }),
        fc.array(seed, { minLength: 1, maxLength: 5 }),
        (lines, seeds) => {
          let source = uml(['state A', ...lines]);
          for (const s of seeds) {
            const read = readDiagram(source);
            if (read.kind !== 'state') throw new Error('状態遷移図でなくなった');
            const op = stateOperationFor(read.state, s);
            const plan = planStateEdit(source, op);
            const count = counts.get(op.kind) ?? { ok: 0, unexpected: 0 };
            counts.set(op.kind, count);
            if (!plan.ok) {
              if (plan.reason === STATE_UNEXPECTED) count.unexpected++;
              continue;
            }
            count.ok++;
            const [before, after] = [linesOf(source), linesOf(plan.source)];
            if (op.kind === 'addTransition')
              expect(isInside(before, after) || after.length > before.length + 1).toBe(true);
            else if (op.kind === 'setTransitionText')
              expect(before.filter((l, i) => l !== after[i]).length).toBeLessThanOrEqual(1);
            else if (op.kind.startsWith('remove')) {
              const added = after.filter((l) => !before.includes(l));
              expect(added.filter((l) => !/^\s*state [\p{L}\p{N}.]+$/u.test(l))).toEqual([]);
            }
            source = plan.source;
          }
        },
      ),
      { numRuns: 1500 },
    );
    expect(counts.size).toBe(8);
    for (const [kind, { ok, unexpected }] of counts) {
      expect(ok, kind).toBeGreaterThan(50);
      expect(unexpected / (ok + unexpected), kind).toBeLessThan(0.1);
    }
  });
});
