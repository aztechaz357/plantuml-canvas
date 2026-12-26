import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parse.ts';
import type { GraphOperation } from './operation.ts';
import { planEdit } from './plan-edit.ts';
import { applyEdits } from './text-edit.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');

function edit(source: string, op: GraphOperation): string {
  const plan = planEdit(source, op);
  if (!plan.ok) throw new Error(plan.reason);
  expect(applyEdits(source, plan.edits)).toBe(plan.source);
  return plan.source;
}
function refusal(source: string, op: GraphOperation): string {
  const plan = planEdit(source, op);
  if (plan.ok) throw new Error(`断られなかった:\n${plan.source}`);
  return plan.reason;
}
const edgeId = (source: string, i = 0) => parse(source).edges[i]?.id ?? '';
const remove = (nodeIds: string[], edgeIds: string[] = []): GraphOperation => ({
  kind: 'remove',
  nodeIds,
  edgeIds,
});

/** 触っていない行が残ることを確かめる、実際にありそうな本文 */
const REAL = `@startuml domain
!include ./theme.puml
skinparam class {
  BackgroundColor  White
}
title 注文の   ドメイン

' 利用者
class User <<entity>> #pink {
  ' 内部の ID
  -id : int
  ..
  +login(password : String) : bool
}

package "注文" {
    interface Repository
    class Order {
        +total()
    }
    Order ..|> Repository
}

User "1" -right-> "0..*" Order : 発注する
note right of User
  User --> Order
end note
hide circle
@enduml

' ファイルの最後のコメント
`;

// @verifies SPEC-EDIT-001 SPEC-EDIT-002 SPEC-SAFE-003 SPEC-SAFE-004
describe('UT-EDITNODE クラスの書き換え', () => {
  it('最後の文の次に足す', () => {
    const op = { kind: 'addNode', name: 'B', nodeKind: 'interface' } as const;
    expect(edit(uml('class A', ''), op)).toBe(uml('class A', 'interface B', ''));
    expect(edit(uml(), op)).toBe(uml('interface B'));
    expect(edit('', op)).toBe(uml('interface B'));
    expect(edit('@startuml', op)).toBe('@startuml\ninterface B');
    expect(edit('class A', op)).toBe('class A\ninterface B');
  });

  it('package の中に、字下げをそろえて足す', () => {
    const op = { kind: 'addNode', name: '新 規', nodeKind: 'class', packageId: 'P' } as const;
    expect(edit(uml('package P {', '    class A', '}'), op)).toBe(
      uml('package P {', '    class A', '    class "新 規"', '}'),
    );
    expect(edit(uml('package P {', '}'), op)).toBe(uml('package P {', '  class "新 規"', '}'));
  });

  it('座標と一緒に足す', () => {
    const op = { kind: 'addNode', name: 'A', nodeKind: 'class', at: { x: 1.4, y: -0.2 } } as const;
    expect(edit('', op)).toContain('class A');
    expect(edit(uml('class B'), op)).toBe(`${uml('class B', 'class A')}' @canvas-pos A 1 0\n`);
  });

  it('同じ名前・空の名前・引用符は断る', () => {
    for (const name of ['A', ' ', 'a"b', 'a\nb'])
      refusal(uml('class A'), { kind: 'addNode', name, nodeKind: 'class' });
  });

  it('名前を、書いてあるすべての場所で変える', () => {
    const source = `${uml('class A', 'class AB extends A', 'A : +a', 'A --> AB : A')}' @canvas-pos A 1 2\n`;
    expect(edit(source, { kind: 'renameNode', nodeId: 'A', name: 'X Y' })).toBe(
      `${uml('class "X Y"', 'class AB extends "X Y"', '"X Y" : +a', '"X Y" --> AB : A')}' @canvas-pos "X Y" 1 2\n`,
    );
  });

  it('別名があれば、表示名だけを変える', () => {
    const source = uml('class "表示" as A', 'A --> B', 'note left of A : x');
    expect(edit(source, { kind: 'renameNode', nodeId: 'A', name: '新' })).toBe(
      source.replace('表示', '新'),
    );
  });

  it('図にしない行が指していれば、行番号を出して断る', () => {
    const op = { kind: 'renameNode', nodeId: 'User', name: 'X' } as const;
    expect(refusal(REAL, op)).toMatch(/^25 行目/);
    expect(refusal(uml('class User', 'hide User members'), op)).toMatch(/^3 行目/);
    // メモの文・題名・include のファイル名は、クラスを指さない
    const free = uml(
      '!include User.puml',
      'title User',
      'class User',
      'note "User" as N',
      "' User",
    );
    expect(edit(free, op)).toBe(free.replace('class User', 'class X'));
  });
});

// @verifies SPEC-EDIT-003 SPEC-SAFE-004
describe('UT-EDITMEMBER メンバーの書き換え', () => {
  const add = (text = '+x') => ({ kind: 'addMember', nodeId: 'A', text }) as const;

  it.each([
    [['class A'], ['class A {', '  +x', '}']],
    [['class A {}'], ['class A {', '  +x', '}']],
    [
      ['  class A {', '      +a', '', '  }'],
      ['  class A {', '      +a', '      +x', '', '  }'],
    ],
    [
      ['class A {', '}'],
      ['class A {', '  +x', '}'],
    ],
    [
      ['class B', 'A --> B', 'B --> C'],
      ['class B', 'A --> B', 'class A {', '  +x', '}', 'B --> C'],
    ],
  ])('%j に足す', (before, after) => {
    expect(edit(uml(...before), add())).toBe(uml(...after));
  });

  it('変える・消す', () => {
    const source = uml('class A {', '  +a  ', '  +b', '}', 'A : +c');
    expect(edit(source, { kind: 'editMember', nodeId: 'A', memberId: 'A#0', text: '-z' })).toBe(
      source.replace('+a', '-z'),
    );
    expect(edit(source, { kind: 'removeMember', nodeId: 'A', memberId: 'A#1' })).toBe(
      source.replace('  +b\n', ''),
    );
    expect(edit(source, { kind: 'editMember', nodeId: 'A', memberId: 'A#2', text: '+d' })).toBe(
      source.replace('+c', '+d'),
    );
  });

  it('A : +x にだけ現れるクラスは、メンバーを消しても残す', () => {
    const op = { kind: 'removeMember', nodeId: 'A', memberId: 'A#0' } as const;
    expect(edit(uml('A : +x'), op)).toBe(uml('class A'));
  });

  it('クラスを閉じてしまう文字や、コメントになる文字は断る', () => {
    for (const text of ['}', "' x", '', 'a\nb'])
      refusal(uml('class A {', '}', 'class B'), add(text));
  });
});

// @verifies SPEC-EDIT-004 SPEC-EDIT-005
describe('UT-EDITRELATION 関係線の書き換え', () => {
  it('種類ごとの書き方でつなぐ', () => {
    const connect = { kind: 'connect', from: 'A', to: 'B C' } as const;
    const source = uml('class A', 'class "B C"');
    const added = (line: string) => uml('class A', 'class "B C"', line);
    expect(edit(source, { ...connect, relation: 'inheritance' })).toBe(added('A --|> "B C"'));
    expect(edit(source, { ...connect, relation: 'realization' })).toBe(added('A ..|> "B C"'));
    expect(edit(source, { ...connect, relation: 'association', label: 'a\nb' })).toBe(
      added('A --> "B C" : a\\nb'),
    );
  });

  it.each([
    ['A --> B', 'inheritance', 'A --|> B'],
    ['A <|-- B', 'realization', 'A <|.. B'],
    ['A <|.. B', 'association', 'A <-- B'],
    ['A "1" -[#red]up-> "2" B : x', 'realization', 'A "1" .[#red]up.|> "2" B : x'],
    ['A *-- B', 'association', 'A --> B'],
    ['A <--> B', 'association', 'A --> B'],
  ] as const)('%s を %s にする', (before, relation, after) => {
    const source = uml('class A', before);
    expect(edit(source, { kind: 'setRelation', edgeId: edgeId(source), relation })).toBe(
      uml('class A', after),
    );
  });

  it('ラベルを足す・変える・消す', () => {
    const relabel = (line: string, label: string) => {
      const source = uml('class A', line);
      return edit(source, { kind: 'relabelEdge', edgeId: edgeId(source), label });
    };
    expect(relabel('A --> B', '使う')).toBe(uml('class A', 'A --> B : 使う'));
    expect(relabel('A --> B: x', 'y')).toBe(uml('class A', 'A --> B : y'));
    expect(relabel('A --> B : x', '')).toBe(uml('class A', 'A --> B'));
  });

  it('宣言に書いた線は断る', () => {
    const source = uml('class A extends B');
    refusal(source, { kind: 'relabelEdge', edgeId: edgeId(source), label: 'x' });
    refusal(source, remove([], [edgeId(source)]));
  });

  it('namespace の中のクラスには、つながない', () => {
    const source = uml('namespace N {', 'class A', '}', 'class B');
    refusal(source, { kind: 'connect', from: 'A', to: 'B', relation: 'association' });
  });
});

// @verifies SPEC-EDIT-007 SPEC-SAFE-003
describe('UT-REMOVE クラスと線を消す', () => {
  it('ノードと一緒に、つながる線・A : +x・座標を消す', () => {
    const source = `${uml('class A {', "' memo", '+x', '}', 'class B', 'A --> B', 'A : +y')}' @canvas-pos A 1 2`;
    expect(edit(source, remove(['A']))).toBe(uml('class B').trimEnd());
  });

  it('線にだけ現れるノードは、宣言にして残す', () => {
    const source = uml('A ..> B', 'B --> C');
    expect(edit(source, remove([], [edgeId(source)]))).toBe(uml('class A', 'B --> C'));
    expect(edit(source, remove(['B']))).toBe(uml('class A', 'class C'));
    expect(edit(uml('class A extends B'), remove(['A']))).toBe(uml('class B'));
  });

  it('ほかの宣言や、図にしない行が指していれば断る', () => {
    refusal(uml('class A extends B', 'class B'), remove(['B']));
    refusal(uml('class A', 'note left of A : x'), remove(['A']));
    const noted = uml('class A', 'class B', 'A --> B', 'note on link : x');
    expect(refusal(noted, remove([], [edgeId(noted)]))).toMatch(/^5 行目/);
  });
});

// @verifies SPEC-EDIT-006
describe('UT-EDITPACKAGE package の書き換え', () => {
  it('選んだクラスを囲む', () => {
    const source = uml('hide circle', "' A の説明", 'class A {', '  +x', '}', 'class B', 'A --> C');
    const op = { kind: 'addPackage', name: 'P', nodeIds: ['A', 'C'] } as const;
    expect(edit(source, op)).toBe(
      uml(
        ...['hide circle', 'package P {', '  class A {', '    +x', '  }', '  class C', '}'],
        ...["' A の説明", 'class B', 'A --> C'],
      ),
    );
  });

  it('空の package を足した後でも、つないだクラスを入れられる', () => {
    let source = uml('class A', 'class B', 'A --> B');
    source = edit(source, { kind: 'addPackage', name: 'P Q', nodeIds: [] });
    source = edit(source, { kind: 'placeInPackage', nodeIds: ['A'], packageId: 'P Q' });
    expect(source).toBe(uml('package "P Q" {', '  class A', '}', 'class B', 'A --> B'));
    source = edit(source, { kind: 'placeInPackage', nodeIds: ['A'], packageId: null });
    expect(source).toBe(uml('class A', 'package "P Q" {', '}', 'class B', 'A --> B'));
  });

  it('クラスを先に使っていれば、入れずに断る', () => {
    const source = uml('class A', 'A --> B', 'package P {', '}');
    const op = { kind: 'placeInPackage', nodeIds: ['A'], packageId: 'P' } as const;
    expect(refusal(source, op)).toMatch(/^3 行目/);
  });

  it('名前を変え、枠を外す', () => {
    const source = uml(
      'package "P" {',
      '  class A {',
      '    +x',
      '  }',
      '}',
      'package "表示" as Q {',
      '}',
    );
    expect(edit(source, { kind: 'renamePackage', packageId: 'P', name: 'a b' })).toBe(
      source.replace('"P"', '"a b"'),
    );
    expect(edit(source, { kind: 'renamePackage', packageId: 'Q', name: '新' })).toBe(
      source.replace('表示', '新'),
    );
    expect(edit(source, { kind: 'removePackage', packageId: 'P' })).toBe(
      uml('class A {', '  +x', '}', 'package "表示" as Q {', '}'),
    );
  });
});

// @verifies SPEC-MOVE-002
describe('UT-MOVE 位置の書き換え', () => {
  const move = (x: number, y: number) =>
    ({ kind: 'moveNodes', moves: [{ nodeId: 'A', to: { x, y } }] }) as const;

  it('ファイルの末尾に足し、次からは書き換える', () => {
    const source = uml('class A');
    const moved = edit(source, move(10.6, 20));
    expect(moved).toBe(`${source}' @canvas-pos A 11 20\n`);
    expect(edit(moved, move(-3, 4))).toBe(`${source}' @canvas-pos A -3 4\n`);
    expect(edit(moved, { kind: 'resetPositions' })).toBe(source);
  });

  it('表示だけのノードも動かせる', () => {
    expect(edit(uml('enum A'), move(1, 2))).toContain("' @canvas-pos A 1 2");
  });

  it('@enduml がなければ、文は座標より前に足す', () => {
    const source = "@startuml\nclass A\n\n' @canvas-pos A 1 2\n";
    expect(edit(source, { kind: 'addNode', name: 'B', nodeKind: 'class' })).toBe(
      "@startuml\nclass A\nclass B\n\n' @canvas-pos A 1 2\n",
    );
  });
});

// @verifies SPEC-SAFE-001
describe('UT-UNTOUCHED 触っていない行', () => {
  const order: GraphOperation[] = [
    { kind: 'addNode', name: 'New', nodeKind: 'class', packageId: '注文' },
    { kind: 'addMember', nodeId: 'User', text: '+logout()' },
    { kind: 'editMember', nodeId: 'User', memberId: 'User#0', text: '-id : long' },
    { kind: 'renameNode', nodeId: 'Order', name: '注文書' },
    { kind: 'connect', from: 'User', to: 'Repository', relation: 'association' },
    { kind: 'relabelEdge', edgeId: 'User->Order#0', label: '頼む' },
    { kind: 'moveNodes', moves: [{ nodeId: 'User', to: { x: 1, y: 2 } }] },
    remove(['Order']),
  ];
  it.each(order.map((op) => [op.kind, op] as const))('%s で、1 文字も変わらない', (_, op) => {
    for (const source of [REAL, REAL.replaceAll('\n', '\r\n')]) {
      const edited = edit(source, op);
      if (source !== REAL) expect(edited).not.toMatch(/[^\r]\n/);
      const touched = /Order|-id|User#0/;
      const kept = source.split('\n').filter((l) => !touched.test(l) && !/total|^\s*\}/.test(l));
      const lines = edited.split('\n');
      let at = 0;
      for (const line of kept) {
        at = lines.indexOf(line, at) + 1;
        expect(at, `残っていない行: ${line}`).toBeGreaterThan(0);
      }
    }
  });

  it('書きかけの本文と、ほかの種類の図は変えない', () => {
    const op = { kind: 'addNode', name: 'B', nodeKind: 'class' } as const;
    refusal('@startuml\nclass A {\n', op);
    refusal(uml('actor Bob', 'Bob -> Alice'), op);
  });

  it('2 つ目の図は変えない', () => {
    const second = uml('class A', 'A --> B');
    const op = { kind: 'renameNode', nodeId: 'A', name: 'X' } as const;
    expect(edit(uml('class A') + second, op)).toBe(uml('class X') + second);
  });
});
