import * as fc from 'fast-check';
import { describe, expect, it, test } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { componentLine, componentOperationFor } from '../testing/random-component.ts';
import {
  COMPONENT_UNEXPECTED,
  type ComponentOperation,
  type LinkKind,
  linkKindOf,
  planComponentEdit,
} from './edit.ts';
import type { ComponentKind } from './ir.ts';

const uml = (lines: readonly string[], eol = '\n') =>
  ['@startuml', ...lines, '@enduml', ''].join(eol);
function edit(lines: readonly string[], op: ComponentOperation): string[] {
  const plan = planComponentEdit(uml(lines), op);
  if (!plan.ok) throw new Error(plan.reason.ja);
  return plan.source.split('\n').slice(1, -2);
}
function refusal(lines: readonly string[], op: ComponentOperation): string {
  const plan = planComponentEdit(uml(lines), op);
  return plan.ok ? `通った: ${plan.source}` : plan.reason.ja;
}
type Case = readonly [string, readonly string[], ComponentOperation, readonly string[]];
type Refused = readonly [string, readonly string[], ComponentOperation, string];
const add = (elementKind: ComponentKind, name: string, parent: string | null = null) =>
  ({ kind: 'addElement', elementKind, name, parent }) as const;
const rename = (id: string, name: string) => ({ kind: 'renameElement', id, name }) as const;
const remove = (id: string) => ({ kind: 'removeElement', id }) as const;
const unwrap = (id: string) => ({ kind: 'unwrapElement', id, by: { x: 10, y: 20 } }) as const;
const connect = (from: string, to: string) => ({ kind: 'addLink', from, to }) as const;
const label = (linkId: string, text: string) => ({ kind: 'setLinkText', linkId, text }) as const;
const turn = (linkId: string, linkKind: LinkKind) =>
  ({ kind: 'setLinkKind', linkId, linkKind }) as const;
const reverse = (linkId: string) => ({ kind: 'reverseLink', linkId }) as const;
const cut = (linkId: string) => ({ kind: 'removeLink', linkId }) as const;

// @verifies SPEC-COMP-009
describe('UT-COMPADD 部品を足す', () => {
  test.each<Case>([
    ['最後に足す', ['[A]', "' 終わり"], add('component', '注文'), ['[A]', "' 終わり", '[注文]']],
    ['種類の名前で書く', ['[A]'], add('database', 'DB'), ['[A]', 'database DB']],
    ['空白のある名前は引用符で囲む', ['[A]'], add('node', 'x y'), ['[A]', 'node "x y"']],
    [
      '[ ] に書けない名前は、引用符で囲む',
      ['[A]'],
      add('component', 'a[0]'),
      ['[A]', 'component "a[0]"'],
    ],
    [
      '囲みの終わりに、字下げを合わせて足す',
      ['node N {', '    [A]', '', '}'],
      add('component', 'B', 'N'),
      ['node N {', '    [A]', '    [B]', '', '}'],
    ],
    ['ポートを足す', ['node N {', '}'], add('port', 'p', 'N'), ['node N {', '  portin p', '}']],
    [
      '囲みのない宣言に、囲みを付ける',
      ['node "x" as N #red', '[A] --> N'],
      add('actor', 'B', 'N'),
      ['node "x" as N #red {', '  actor B', '}', '[A] --> N'],
    ],
    [
      '[ ] で書いた部品には、囲みを後に書く',
      ['[A] --> [B]'],
      add('component', 'C', 'A'),
      ['[A] --> [B]', 'component A {', '  [C]', '}'],
    ],
    [
      'アクターを足して、線にだけある部品の種類が変わるなら、もとの種類で宣言する',
      ['[A] --> B'],
      add('actor', 'C'),
      ['interface B', '[A] --> B', 'actor C'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['もうある名前', ['[A]'], add('component', 'A'), 'もうあります'],
    ['空の名前', ['[A]'], add('component', ' '), '名前'],
    ['メモの名前', ['[A]', 'note "x" as N'], add('node', 'N'), 'メモの名前'],
    ['中に書けない部品', ['[A]', 'actor B'], add('node', 'N', 'B'), '中には'],
    ['囲みの外のポート', ['[A]'], add('port', 'p'), '囲みの中にだけ'],
    ['閉じていない囲み', ['node N {', '[A]'], add('node', 'B', 'N'), '閉じていない'],
    ['何行にも書いた部品', ['component A [', 'x', ']'], add('node', 'B', 'A'), '何行にも'],
  ])('断る: %s', (_, lines, op, reason) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

// @verifies SPEC-COMP-010
describe('UT-COMPRENAME 名前を変える', () => {
  test.each<Case>([
    [
      '宣言・線・メモの名前を、すべて変える',
      ['[A] #red', 'A --> B : A を呼ぶ', 'note right of A : A', '[A] ..> C'],
      rename('A', '注文 API'),
      [
        ...['[注文 API] #red', '"注文 API" --> B : A を呼ぶ', 'note right of "注文 API" : A'],
        '[注文 API] ..> C',
      ],
    ],
    [
      '表示名があれば、それだけを変える',
      ['component "x" as A', 'A --> [B]'],
      rename('A', 'y z'),
      ['component "y z" as A', 'A --> [B]'],
    ],
    ['[ ] の表示名', ['[x] as A', 'A --> B'], rename('A', 'y'), ['[y] as A', 'A --> B']],
    ['ユースケースとアクター', [':u: --> (v)'], rename('v', 'x y'), [':u: --> (x y)']],
    [
      '名前のない囲みに、名前を付ける',
      ['node {', '[A]', '}'],
      rename('\n1', '本番'),
      ['node 本番 {', '[A]', '}'],
    ],
    ['書けない記号があれば引用符', ['[A]'], rename('A', 'a[0]'), ['component "a[0]"']],
    ['同じ名前なら変えない', ['[A]'], rename('A', 'A'), ['[A]']],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['もうある名前', ['[A]', '[B]'], rename('A', 'B'), 'もうあります'],
    ['引用符のある名前', ['[A]'], rename('A', 'a"b'), '引用符'],
    ['何行にも書いた文', ['component A [', 'x', ']'], rename('A', 'B'), '何行にも'],
    ['図に出していない行', ['[A]', 'hide A'], rename('A', 'B'), '3 行目が A を'],
    ['表示名に書けない記号', ['[x] as A'], rename('A', 'a[0]'), 'その記号'],
  ])('断る: %s', (_, lines, op, reason) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

// @verifies SPEC-COMP-011
describe('UT-COMPLINK 線をつなぐ', () => {
  test.each<Case>([
    ['最後に足す', ['[A]', '[B]'], connect('A', 'B'), ['[A]', '[B]', 'A --> B']],
    ['自分にもつなげる', ['[A]'], connect('A', 'A'), ['[A]', 'A --> A']],
    [
      '空白のある名前は、種類の記号か引用符で囲む',
      ['[x y]', 'database "D B"'],
      connect('x y', 'D B'),
      ['[x y]', 'database "D B"', '[x y] --> "D B"'],
    ],
    [
      '囲みとつなぐ',
      ['node N {', '(u v)', '}'],
      connect('u v', 'N'),
      ['node N {', '(u v)', '}', '(u v) --> N'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  it('断る: 名前のない囲み', () => {
    expect(refusal(['node {', '[A]', '}'], connect('A', '\n1'))).toContain('先に名前を');
  });
});

// @verifies SPEC-COMP-012
describe('UT-COMPARROW 線の文と種類を変える', () => {
  test.each<Case>([
    ['文を足す', ['[A] --> [B]'], label('l0', 'x : y'), ['[A] --> [B] : x : y']],
    ['文を変える', ['[A] --> [B]  :  x'], label('l0', 'y'), ['[A] --> [B]  :  y']],
    ['文を消す', ['[A] --> [B] : x'], label('l0', ' '), ['[A] --> [B]']],
    ['改行は \\n で書く', ['[A] --> [B]'], label('l0', 'x\ny'), ['[A] --> [B] : x\\ny']],
    ['種類を変える', ['[A] --> [B] : x'], turn('l0', 'realization'), ['[A] ..|> [B] : x']],
    [
      '長さ・色・向きを残す',
      ['[A] -[#red]down--> [B]'],
      turn('l0', 'required'),
      ['[A] -[#red]down--( [B]'],
    ],
    ['左の印は、左のまま', ['[A] <-- [B]'], turn('l0', 'composition'), ['[A] *-- [B]']],
    ['名前と続くなら空ける', ['A-->B', '[C]'], turn('l0', 'aggregation'), ['A--o B', '[C]']],
    ['提供と要求をつなぐ', ['[A] --> [B] : x'], turn('l0', 'assembly'), ['[A] -(0- [B] : x']],
    ['つなぐ: 長い線', ['[A] ...> [B]'], turn('l0', 'assembly'), ['[A] -(0-- [B]']],
    [
      'つなぐ: 色と向きを残す',
      ['[A] -[#red]down-> [B]'],
      turn('l0', 'assembly'),
      ['[A] -[#red]down(0- [B]'],
    ],
    ['つなぐ: 1 本の線は、横のまま', ['[A] -> [B]'], turn('l0', 'assembly'), ['[A] -right(0- [B]']],
    ['つなぐ: 左の印は、左が提供', ['[A] )-- [B]'], turn('l0', 'assembly'), ['[A] -0)- [B]']],
    ['つなぐのをやめる', ['[A] -(0- [B]'], turn('l0', 'required'), ['[A] --( [B]']],
    ['つなぐのをやめる: 左が提供', ['[A] -0)- [B]'], turn('l0', 'arrow'), ['[A] <-- [B]']],
    ['印をなくす', ['[A] ..> [B]'], turn('l0', 'line'), ['[A] -- [B]']],
    ['同じ種類なら変えない', ['[A] --> [B]'], turn('l0', 'arrow'), ['[A] --> [B]']],
    ['向きを逆にする', ['[A] -left-( [B]'], reverse('l0'), ['[A] )-left- [B]']],
    ['両端の印を入れ替える', ['[A] <|--* [B]'], reverse('l0'), ['[A] *--|> [B]']],
    ['途中の印も逆にする', ['[A] -0)- [B]'], reverse('l0'), ['[A] -(0- [B]']],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  it('断る: [ ] の中に線の種類を書いている', () => {
    expect(refusal(['[A] -[dashed]-> [B]'], turn('l0', 'arrow'))).toContain('[ ] の中');
  });

  it('選べる種類のどれに当たるかを見分ける', () => {
    const kindOf = (line: string) => {
      const read = readDiagram(uml(['[A]', line]));
      if (read.kind !== 'component') throw new Error(line);
      return read.component.links.map(linkKindOf)[0];
    };
    expect(
      [
        'A --> B',
        'A <.. B',
        'A -- B',
        'A <--> B',
        'A -(0- B',
        'A -0)- B',
        'A -(0)- B',
        'A .(0. B',
      ].map(kindOf),
    ).toEqual([...['arrow', 'dependency', 'line', null, 'assembly', 'assembly', null, null]]);
  });
});

// @verifies SPEC-COMP-013
describe('UT-COMPREMOVE 部品と線を消す', () => {
  test.each<Case>([
    [
      '線と、付いたメモも消す',
      ["' 先頭", '[A] --> [B]', 'note right of A : x', '[C]', '', '[A]'],
      remove('A'),
      ["' 先頭", 'component B', '[C]', ''],
    ],
    [
      '囲みは、中ごと消す',
      ['node N {', "' 中", '[A]', '}', '[B] --> A', '[C]'],
      remove('N'),
      ['component B', '[C]'],
    ],
    [
      '線にだけある部品は、もとの囲みの中に宣言して残す',
      ['node N {', '  [A] --> B', '}', '[C]'],
      remove('A'),
      ['node N {', '  interface B', '}', '[C]'],
    ],
    [
      '線を消しても、両端の部品は残す',
      ['[A] --> B : x', 'note on link : y', '[C]'],
      cut('l0'),
      ['component A', 'interface B', '[C]'],
    ],
    [
      'ほかの行に書いてあれば、線の行だけを消す',
      ['[A]', '[B]', 'A --> B'],
      cut('l0'),
      ['[A]', '[B]'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['最後の部品', ['[A]'], remove('A'), '最後の部品'],
    ['閉じていない囲み', ['[A]', 'node N {', '[B]'], remove('N'), '3 行目の囲み'],
    [
      '囲みの中に、ほかの部品の線',
      ['[A]', '[B]', 'node N {', '[C]', 'A --> B', '}'],
      remove('N'),
      '6 行目に',
    ],
    ['図に出していない行が指す', ['[A]', '[B]', 'hide A'], remove('A'), '4 行目が A を'],
    [
      '残りがコンポーネント図でなくなる',
      ['[A] --> B', 'B --> C'],
      remove('A'),
      'コンポーネント図とみなさなくなる',
    ],
    [
      '相手を書いていないメモが移る',
      ['[A] --> [B]', '[C]', '[C] --> [B]', 'note right : x'],
      cut('l0'),
      '5 行目のメモ',
    ],
  ])('断る: %s', (_, lines, op, reason) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

// @verifies SPEC-COMP-017
describe('UT-COMPUNWRAP 囲みだけを消す', () => {
  test.each<Case>([
    [
      '中の部品と線を残し、字下げを直す',
      [
        'package "層" as P {',
        '  [A]',
        '  node N {',
        '    [B]',
        '  }',
        '  A --> B',
        '}',
        'A --> [C]',
      ],
      unwrap('P'),
      ['[A]', 'node N {', '  [B]', '}', 'A --> B', 'A --> [C]'],
    ],
    [
      '入れ子なら、1 つ外側の囲みに入る',
      ['node N {', '  folder F {', '    [A]', '  }', '}'],
      unwrap('F'),
      ['node N {', '  [A]', '}'],
    ],
    [
      '何度かに分けて書いた囲みも、宣言ごと消す',
      ['node N', 'node N {', '  [A]', '}', '[B]', 'node N {', '  [C]', '}'],
      unwrap('N'),
      ['[A]', '[B]', '[C]'],
    ],
    ['名前のない囲み', ['node {', '  [A]', '}'], unwrap('\n1'), ['[A]']],
    ['中が空なら、ただ消す', ['node N {', '}', '[A]'], unwrap('N'), ['[A]']],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['囲みにつながる線', ['node N {', '[A]', '}', '[B] --> N'], unwrap('N'), '5 行目の線'],
    ['囲みに付くメモ', ['node N {', '[A]', '}', 'note left of N : x'], unwrap('N'), '5 行目のメモ'],
    ['ポート', ['node N {', '[A]', 'portin p', '}'], unwrap('N'), 'ポート'],
    ['閉じていない囲み', ['[B]', 'node N {', '[A]'], unwrap('N'), '3 行目の囲み'],
  ])('断る: %s', (_, lines, op, reason) => {
    expect(refusal(lines, op)).toContain(reason);
  });

  it('中の部品の位置を、外側から数え直す', () => {
    const pos = (...lines: string[]) => lines.map((l) => `' @canvas-pos ${l}\n`).join('');
    const inner = ['node M {', '[B]', '}'];
    const source = uml(['node N {', '[A]', ...inner, '}', '[C]']);
    const plan = planComponentEdit(source + pos('N 1 2', 'A 3 4', 'B 5 6', 'C 7 8'), unwrap('N'));
    expect(plan.ok && plan.source).toBe(
      uml(['[A]', ...inner, '[C]']) + pos('A 13 24', 'B 5 6', 'C 7 8'),
    );
  });
});

// @verifies SPEC-COMP-014
describe('UT-COMPPOS 部品の位置', () => {
  const pos = (...lines: string[]) => lines.map((l) => `' @canvas-pos ${l}\n`).join('');
  const move = (id: string, x: number, y: number) =>
    ({ kind: 'moveElement', id, to: { x, y } }) as const;
  const source = uml(['node N {', '[A]', '}', '[x y]']);
  const after = (text: string, op: ComponentOperation) => {
    const plan = planComponentEdit(text, op);
    return plan.ok ? plan.source : plan.reason.ja;
  };

  it('動かした位置を @enduml の後ろに書き、2 度目からは数だけを変える', () => {
    const once = after(source, move('x y', 10.4, -20));
    expect(once).toBe(source + pos('"x y" 10 -20'));
    expect(after(once, move('x y', 3, 4))).toBe(source + pos('"x y" 3 4'));
    expect(after(uml(['node {', '[A]', '}']), move('\n1', 1, 2))).toContain('先に名前を');
  });

  it('名前を変えると位置の行も変え、消すと一緒に消し、ほかは残す', () => {
    const saved = source + pos('N 1 2', 'A 3 4', 'Z 5 6');
    expect(after(saved, rename('A', 'B'))).toBe(
      uml(['node N {', '[B]', '}', '[x y]']) + pos('N 1 2', 'B 3 4', 'Z 5 6'),
    );
    expect(after(saved, remove('N'))).toBe(uml(['[x y]']) + pos('Z 5 6'));
  });

  it('前に消えた部品と同じ名前で足しても、古い位置に出さない', () => {
    expect(after(uml(['[A]']) + pos('B 1 2'), add('component', 'B'))).toBe(uml(['[A]', '[B]']));
  });

  it('自動の配置に戻す', () => {
    expect(after(source + pos('N 1 2', 'A 3 4'), { kind: 'resetElementPositions' })).toBe(source);
  });
});

/** `part` の行が、順番どおりに `whole` の中にあるか */
function isInside(part: readonly string[], whole: readonly string[]) {
  let at = 0;
  for (const line of whole) if (line === part[at]) at++;
  return at === part.length;
}

/** 安全のための検査に頼らなくても、書き換えの計算そのものが正しいこと。 */
// @verifies SPEC-SAFE-001 SPEC-SAFE-002 SPEC-COMP-009 SPEC-COMP-010 SPEC-COMP-012 SPEC-COMP-013
describe('UT-COMPANYEDIT でたらめな操作', () => {
  it('続けて操作しても、触っていない行を変えず、理由の分からない断り方をほとんどしない', async () => {
    const linesOf = (text: string) => text.split('\n');
    const counts = new Map<string, { ok: number; unexpected: number }>();
    const wrong: string[] = [];
    const seed = fc.tuple(fc.nat(11), fc.nat(), fc.nat(), fc.nat());
    const text = fc.constantFrom("' コメント", '  ', 'skinparam x 1');
    // 閉じた囲みは、1 行ずつの乱数ではめったにできない
    const closed = fc.constantFrom(
      'package "囲み G" as G {\n  [G1]\n  G1 --> A\n}',
      'node H {\n  folder I {\n    [H1] --> H2\n  }\n}',
    );
    await fc.assert(
      fc.property(
        fc.array(fc.oneof({ weight: 10, arbitrary: componentLine }, text, closed), {
          maxLength: 10,
        }),
        fc.array(seed, { minLength: 1, maxLength: 4 }),
        (lines, seeds) => {
          let source = uml(['[A]', ...lines]);
          for (const s of seeds) {
            const read = readDiagram(source);
            if (read.kind !== 'component') throw new Error('コンポーネント図でなくなった');
            const op = componentOperationFor(read.component, s);
            const plan = planComponentEdit(source, op);
            const count = counts.get(op.kind) ?? { ok: 0, unexpected: 0 };
            counts.set(op.kind, count);
            if (!plan.ok) {
              if (plan.reason === COMPONENT_UNEXPECTED) count.unexpected++;
              continue;
            }
            count.ok++;
            const [before, after] = [linesOf(source), linesOf(plan.source)];
            const isRight = {
              addElement: () => isInside(before, after) || after.length > before.length + 1,
              addLink: () => isInside(before, after),
              moveElement: () => isInside(before.slice(0, before.indexOf('@enduml')), after),
              removeElement: () => after.filter((l) => !before.includes(l)).every(isDeclaration),
              unwrapElement: () => after.length < before.length,
              removeLink: () => after.filter((l) => !before.includes(l)).every(isDeclaration),
              setLinkText: () => before.filter((l, i) => l !== after[i]).length <= 1,
              setLinkKind: () => before.filter((l, i) => l !== after[i]).length <= 1,
              reverseLink: () => before.filter((l, i) => l !== after[i]).length <= 1,
              renameElement: () => true,
              resetElementPositions: () => true,
            }[op.kind]();
            if (!isRight) wrong.push(`${JSON.stringify(op)}\n${source}\n→\n${plan.source}`);
            source = plan.source;
          }
        },
      ),
      { numRuns: 1200 },
    );
    expect(wrong[0]).toBeUndefined();
    expect(counts.size).toBe(10);
    for (const [kind, { ok, unexpected }] of counts) {
      expect(ok, kind).toBeGreaterThan(40);
      expect(unexpected / (ok + unexpected), kind).toBeLessThan(0.05);
    }
  });
});
/** 残す部品のために書いた宣言か */
const isDeclaration = (line: string) => /^\s*[a-z]+ (?:"[^"]+"|[\p{L}\p{N}_.]+)$/u.test(line);
