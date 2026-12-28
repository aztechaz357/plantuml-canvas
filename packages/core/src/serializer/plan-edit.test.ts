import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parse.ts';
import type { GraphOperation, RelationKind } from './operation.ts';
import { planEdit } from './plan-edit.ts';
import { applyEdits } from './text-edit.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');

function edit(source: string, op: GraphOperation): string {
  const plan = planEdit(source, op);
  if (!plan.ok) throw new Error(plan.reason.ja);
  expect(applyEdits(source, plan.edits)).toBe(plan.source);
  return plan.source;
}
function refusal(source: string, op: GraphOperation): string {
  const plan = planEdit(source, op);
  if (plan.ok) throw new Error(`断られなかった:\n${plan.source}`);
  return plan.reason.ja;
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
    for (const line of ['hide User*', 'User .. N1', 'note left of X.User : x', 'unknown User'])
      expect(refusal(uml('class User', 'note "x" as N1', line), op)).toMatch(/^4 行目/);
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

// @verifies SPEC-EDIT-011
describe('UT-EDITKIND enum と abstract class の書き換え', () => {
  const setKind = (nodeKind: 'class' | 'interface' | 'abstract' | 'enum', nodeId = 'A') =>
    ({ kind: 'setNodeKind', nodeId, nodeKind }) as const;

  it.each([
    ['class', 'class X'],
    ['interface', 'interface X'],
    ['abstract', 'abstract class X'],
    ['enum', 'enum X'],
  ] as const)('%s を足す', (nodeKind, line) => {
    const op = { kind: 'addNode', name: 'X', nodeKind } as const;
    expect(edit(uml('class A'), op)).toBe(uml('class A', line));
  });

  it('enum の名前と値、abstract class の名前とメンバーを変える', () => {
    const real = uml('enum A {', '  RED', '}', 'abstract  class B <<x>>', 'B --> A');
    expect(edit(real, { kind: 'addMember', nodeId: 'A', text: 'BLUE' })).toBe(
      real.replace('  RED\n', '  RED\n  BLUE\n'),
    );
    expect(edit(real, { kind: 'editMember', nodeId: 'A', memberId: 'A#0', text: 'GREEN' })).toBe(
      real.replace('RED', 'GREEN'),
    );
    expect(edit(real, { kind: 'removeMember', nodeId: 'A', memberId: 'A#0' })).toBe(
      real.replace('  RED\n', ''),
    );
    expect(edit(real, { kind: 'renameNode', nodeId: 'A', name: '色' })).toBe(
      real.replaceAll('A', '色'),
    );
    expect(edit(real, { kind: 'renameNode', nodeId: 'B', name: 'Base' })).toBe(
      real.replaceAll('B', 'Base'),
    );
    expect(edit(real, { kind: 'addMember', nodeId: 'B', text: '{abstract} +run()' })).toBe(
      real.replace('<<x>>', '<<x>> {\n  {abstract} +run()\n}'),
    );
    expect(edit(real, remove(['A']))).toBe(uml('abstract  class B <<x>>'));
  });

  it('種類を変えると、種類を表す語だけが変わる', () => {
    const body = (keyword: string) =>
      uml(`  +${keyword} "表示 名" as A<T> <<x>> #pink extends B {`, "    ' class", '  }');
    expect(edit(body('class'), setKind('abstract'))).toBe(body('abstract class'));
    expect(edit(body('abstract   class'), setKind('interface'))).toBe(body('interface'));
    expect(edit(body('abstract'), setKind('enum'))).toBe(body('enum'));
    expect(edit(body('enum'), setKind('class'))).toBe(body('class'));
    expect(edit(body('abstract'), setKind('abstract'))).toBe(body('abstract'));
  });

  it('何か所にも宣言があれば、すべて変え、宣言がなければ足す', () => {
    expect(edit(uml('class A', 'class A {', '}'), setKind('interface'))).toBe(
      uml('interface A', 'interface A {', '}'),
    );
    expect(edit(uml('class B', '  A --> B', 'B --> B'), setKind('abstract'))).toBe(
      uml('class B', '  A --> B', '  abstract class A', 'B --> B'),
    );
  });

  it('entity などは、理由を出して断る', () => {
    expect(refusal(uml('annotation A'), setKind('class'))).toContain('abstract class・enum だけ');
  });
});

// @verifies SPEC-EDIT-004 SPEC-EDIT-005 SPEC-EDIT-010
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
    expect(edit(source, { ...connect, relation: 'dependency' })).toBe(added('A ..> "B C"'));
    // ひし形は、引き始めた側に付く
    expect(edit(source, { ...connect, relation: 'aggregation' })).toBe(added('A o-- "B C"'));
    expect(edit(source, { ...connect, relation: 'composition' })).toBe(added('A *-- "B C"'));
  });

  it.each([
    ['A --> B', 'inheritance', 'A --|> B'],
    ['A <|-- B', 'realization', 'A <|.. B'],
    ['A <|.. B', 'association', 'A <-- B'],
    ['A "1" -[#red]up-> "2" B : x', 'realization', 'A "1" .[#red]up.|> "2" B : x'],
    ['A *-- B', 'association', 'A --> B'],
    ['A <--> B', 'association', 'A --> B'],
    ['A --> B', 'dependency', 'A ..> B'],
    ['A <-- B', 'dependency', 'A <.. B'],
    ['A ..> B', 'composition', 'A *-- B'],
    ['A <|-- B', 'composition', 'A --* B'],
    ['A *--> B', 'composition', 'A *-- B'],
    ['A -- B', 'aggregation', 'A o-- B'],
    ['A-->B', 'aggregation', 'A o--B'],
    ['A<--B', 'aggregation', 'A--o B'],
    ['A "1"-->"2" B', 'aggregation', 'A "1" o--"2" B'],
    ['A "1"<--"2" B', 'aggregation', 'A "1"--o "2" B'],
    ['A "1" *-[#red]left- "2" B : x', 'aggregation', 'A "1" o-[#red]left- "2" B : x'],
    ['A "1" .[#red]up.|> "2" B : x', 'composition', 'A "1" *-[#red]up- "2" B : x'],
    ['A --o B', 'inheritance', 'A <|-- B'],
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

  it('namespace の中のクラスには、つながない', () => {
    const source = uml('namespace N {', 'class A', '}', 'class B');
    refusal(source, { kind: 'connect', from: 'A', to: 'B', relation: 'association' });
  });
});

// @verifies SPEC-EDIT-012
describe('UT-PARENTEDIT 宣言に書いた線の書き換え', () => {
  const edgeTo = (source: string, to: string) =>
    parse(source).edges.find((e) => e.parent && e.to === to)?.id ?? '';
  const drop = (source: string, ...to: string[]) =>
    edit(
      source,
      remove(
        [],
        to.map((t) => edgeTo(source, t)),
      ),
    );
  const set = (to: string, relation: RelationKind, source: string) =>
    ({ kind: 'setRelation', edgeId: edgeTo(source, to), relation }) as const;
  const parents = ['class B', 'class C', 'interface D'];
  const uses = (head: string, rest = '') => uml(`  class A <<x>>${head}${rest}`, ...parents);

  it('消すと、その名前だけが宣言から消える', () => {
    for (const rest of ['', ' {}', "  /' 外 '/"]) {
      expect(drop(uses(' extends B', rest), 'B')).toBe(uses('', rest));
      const both = uses('  extends B ,  C implements  D', rest);
      expect(drop(both, 'B')).toBe(uses('  extends C implements  D', rest));
      expect(drop(both, 'C')).toBe(uses('  extends B implements  D', rest));
      expect(drop(both, 'D')).toBe(uses('  extends B ,  C', rest));
      expect(drop(both, 'B', 'C')).toBe(uses(' implements  D', rest));
    }
  });

  it('宣言のない親は、同じ種類の宣言にして残す', () => {
    const source = uml('class A extends B implements D {', '  +x', '}');
    expect(drop(source, 'B')).toBe(uml('class A implements D {', '  +x', '}', 'class B'));
    expect(drop(source, 'D')).toBe(uml('class A extends B {', '  +x', '}', 'interface D'));
    // ほかにも書いてあるが、消すと class になってしまう
    expect(drop(uml('class A implements D', 'class C', 'C --> D'), 'D')).toBe(
      uml('class A', 'interface D', 'class C', 'C --> D'),
    );
  });

  it('親のクラスを消すと、宣言からも消える', () => {
    expect(edit(uml('class A extends B, C', ...parents), remove(['B']))).toBe(
      uml('class A extends C', 'class C', 'interface D'),
    );
    expect(edit(uml('class A extends B'), remove(['B']))).toBe(uml('class A'));
    expect(edit(uml('class A extends B'), remove(['A', 'B']))).toBe(uml());
  });

  it('継承と実装を入れ替える', () => {
    const one = uses(' extends B', ' {}');
    expect(edit(one, set('B', 'realization', one))).toBe(uses(' implements B', ' {}'));
    expect(edit(one, set('B', 'inheritance', one))).toBe(one);
    const two = uses(' extends B, C');
    expect(edit(two, set('B', 'realization', two))).toBe(uses(' extends C implements B'));
    expect(edit(two, set('C', 'realization', two))).toBe(uses(' extends B implements C'));
    const all = uses(' extends B, C implements D', ' {}');
    expect(edit(all, set('C', 'realization', all))).toBe(uses(' extends B implements D, C', ' {}'));
    expect(edit(all, set('D', 'inheritance', all))).toBe(uses(' extends B, C, D', ' {}'));
    const last = uses(' implements B, D');
    expect(edit(last, set('D', 'inheritance', last))).toBe(uses(' extends D implements B'));
  });

  it('宣言に書けない変更は、理由を出して断る', () => {
    const source = uses(' extends B');
    const id = edgeTo(source, 'B');
    expect(refusal(source, { kind: 'relabelEdge', edgeId: id, label: 'x' })).toContain('ラベル');
    expect(refusal(source, set('B', 'composition', source))).toContain('継承と実装');
    const child = uml('interface A implements B');
    expect(refusal(child, set('B', 'realization', child))).toContain('いつも継承');
    const spaced = uml('class A extends "X Y" implements D');
    expect(refusal(spaced, set('X Y', 'realization', spaced))).toContain('並べて');
    const listed = uml('class A extends B, C');
    expect(refusal(listed, { kind: 'renameNode', nodeId: 'B', name: 'X Y' })).toContain('並べて');
  });

  it('線のメモが、ほかの線に付いてしまうときは断る', () => {
    const noted = uml('class A extends B, C', 'note on link : x');
    expect(refusal(noted, remove([], [edgeTo(noted, 'B')]))).toMatch(/^3 行目/);
    expect(refusal(noted, set('C', 'realization', noted))).toMatch(/^3 行目/);
    const single = uml('class A extends B', 'note on link : x');
    expect(edit(single, set('B', 'realization', single))).toBe(
      uml('class A implements B', 'note on link : x'),
    );
  });

  it('クラスの種類を interface に変えると、implements も継承になる', () => {
    const source = uml('class A implements B');
    const plan = planEdit(source, { kind: 'setNodeKind', nodeId: 'A', nodeKind: 'interface' });
    expect(plan.ok && plan.graph.edges.map((e) => e.kind)).toEqual(['inheritance']);
  });
});

// @verifies SPEC-VIEW-014 SPEC-SAFE-003
describe('UT-TWINEDIT 同じ名前のクラスがあるときの書き換え', () => {
  const inP = (...lines: string[]) => ['package P {', ...lines, '}'];

  it('package の名前を変えると、保存した位置の名前も変わる', () => {
    const pos = (id: string) => `' @canvas-pos ${id} 1 2\n' @canvas-pos B 3 4\n`;
    const source = uml(...inP('class B'), 'class B') + pos('P.B');
    const op = { kind: 'renamePackage', packageId: 'P', name: 'Q R' } as const;
    expect(edit(source, op)).toBe(
      uml('package "Q R" {', 'class B', '}', 'class B') + pos('"Q R.B"'),
    );
  });

  it('枠を外すと 1 つになるときと、package の名前で指しているときは断る', () => {
    const twins = uml(...inP('class B'), 'class B');
    expect(refusal(twins, { kind: 'unwrapPackage', packageId: 'P' })).toContain('同じ名前の B');
    const named = uml(...inP('class B'), 'class A extends P.B');
    expect(refusal(named, { kind: 'unwrapPackage', packageId: 'P' })).toContain('P.B');
    expect(refusal(named, { kind: 'renamePackage', packageId: 'P', name: 'X' })).toContain('P.B');
  });

  it('線を消すと指す先が変わるクラスは、宣言して残す', () => {
    const source = uml(...inP('class B'), 'class A extends B', 'A --> B');
    expect(edit(source, remove([], [edgeId(source)]))).toBe(
      uml(...inP('class B'), 'class A', 'class B', 'A --> B'),
    );
  });
});

// @verifies SPEC-EDIT-006 SPEC-SAFE-003
describe('UT-PARTED 親と子の package', () => {
  const source = uml('class A extends B', 'class B');

  it('親と分かれるなら断り、一緒なら囲む', () => {
    for (const id of ['A', 'B'])
      expect(refusal(source, { kind: 'addPackage', name: 'P', nodeIds: [id] })).toContain('同じ');
    expect(edit(source, { kind: 'addPackage', name: 'P', nodeIds: ['A', 'B'] })).toBe(
      uml('package P {', '  class A extends B', '  class B', '}'),
    );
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
    refusal(uml('class A', 'hide A*'), remove(['A']));
    const noted = uml('class A', 'class B', 'A --> B', 'note on link : x');
    expect(refusal(noted, remove([], [edgeId(noted)]))).toMatch(/^5 行目/);
  });
});

// @verifies SPEC-EDIT-009 SPEC-EDIT-013 SPEC-SAFE-003
describe('UT-POINTED クラスを指すメモと hide', () => {
  const rename = (name: string) => ({ kind: 'renameNode', nodeId: 'A', name }) as const;

  it.each([
    ['note left of A : A と B', 'note left of X : A と B', 'note left of "X Y" : A と B'],
    ['hnote right of "A" #A : x', 'hnote right of X #A : x', 'hnote right of "X Y" #A : x'],
    ['note top of A <<A>> {\n  A\n}', 'note top of X <<A>> {\n  A\n}', null],
    ['note bottom of A\n  A --> B\nend note', 'note bottom of X\n  A --> B\nend note', null],
    ['hide A members', 'hide X members', 'hide "X Y" members'],
    ['  show  A  empty fields', '  show  X  empty fields', '  show  "X Y"  empty fields'],
    ['remove A', 'remove X', undefined],
    ['note left of A::run\nx\nend note', 'note left of X::run\nx\nend note', undefined],
  ])('%j の名前も変え、クラスと一緒に消す', (line, renamed, quoted) => {
    const source = uml('class A', 'class B', line, 'B : +A');
    expect(edit(source, rename('X'))).toBe(uml('class X', 'class B', renamed, 'B : +A'));
    if (quoted) expect(edit(source, rename('X Y'))).toContain(`\n${quoted}\n`);
    // 引用符で囲んだ名前を書けない所では断る
    if (quoted === undefined) expect(refusal(source, rename('X Y'))).toMatch(/^4 行目/);
    expect(edit(source, remove(['A']))).toBe(uml('class B', 'B : +A'));
    // 指していないクラスを変えても、残る
    expect(edit(source, remove(['B']))).toBe(uml('class A', line));
  });

  it('クラスの種類や要素を表す語は、クラスの名前とみなさない', () => {
    const source = uml('class A', 'hide class members', 'hide empty members', 'hide circle');
    expect(edit(source, rename('X'))).toBe(source.replace('A', 'X'));
    const named = uml('class "class"', 'class A', 'hide class members');
    expect(refusal(named, remove(['class']))).toMatch(/^4 行目/);
  });

  it(':: の入った名前は、メンバーと取り違えないように引用符で囲む', () => {
    expect(edit(uml('class A', 'note left of A : x'), rename('n::X'))).toBe(
      uml('class n::X', 'note left of "n::X" : x'),
    );
  });

  it('of のないメモは、すぐ前のクラスやメモと一緒に消す', () => {
    const own = uml('class B', 'class A', "' c", 'note left : x', 'note right', 'y', 'end note');
    expect(edit(own, remove(['A']))).toBe(uml('class B', "' c"));
    expect(edit(own, remove(['B']))).toBe(own.replace('class B\n', ''));
    const chained = uml('class A', 'class B', 'note left of A : x', 'note left : y');
    expect(edit(chained, remove(['A']))).toBe(uml('class B'));
    expect(edit(chained, remove(['B']))).toBe(chained.replace('class B\n', ''));
  });

  it('of のないメモの付く先が変わるときは断る', () => {
    const related = uml('class A', 'class B', 'A --> B', 'note left : x');
    expect(refusal(related, remove(['A']))).toMatch(/^5 行目/);
    expect(refusal(related, remove([], [edgeId(related)]))).toMatch(/^5 行目/);
    const own = uml('class B', 'class A', 'note left : x');
    const wrap = { kind: 'addPackage', name: 'P', nodeIds: ['A'] } as const;
    expect(refusal(own, wrap)).toMatch(/^4 行目/);
  });

  it('線のメモは、間にほかのメモがあっても見つける', () => {
    const source = uml('class A', 'class B', 'A --> B', 'note left of B : x', 'note on link : y');
    expect(refusal(source, remove(['A']))).toMatch(/^6 行目/);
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
    expect(edit(source, { kind: 'unwrapPackage', packageId: 'P' })).toBe(
      uml('class A {', '  +x', '}', 'package "表示" as Q {', '}'),
    );
  });

  it('中のクラスと、つながる線と、位置も一緒に消す', () => {
    const pos = (name: string) => `' @canvas-pos ${name} 1 2\n`;
    const source =
      uml('package P {', '  class A', '  class B', '  A --> B', '}', 'class C', 'A --> C') +
      pos('A') +
      pos('C');
    const op = { kind: 'removePackage', packageId: 'P' } as const;
    expect(edit(source, op)).toBe(uml('class C') + pos('C'));
    expect(edit(uml('package P {', '}', 'class C'), op)).toBe(uml('class C'));
    expect(refusal(uml('package P {', 'class A', '}', 'hide A*'), op)).toContain('5 行目が A を');
    const nested = uml('package P {', 'package Q {', 'class A', '}', '}', 'class C');
    expect(refusal(nested, op)).toContain('package');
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
    expect(edit(uml('annotation A'), move(1, 2))).toContain("' @canvas-pos A 1 2");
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

  it('メモの付いたクラスを変え、消しても、ほかの行は変わらない', () => {
    for (const source of [REAL, REAL.replaceAll('\n', '\r\n')]) {
      const renamed = edit(source, { kind: 'renameNode', nodeId: 'User', name: '利用者' });
      const text = source
        .replace('class User', 'class 利用者')
        .replace('User "1"', '利用者 "1"')
        .replace('of User', 'of 利用者');
      expect(renamed).toBe(text);
      const eol = source === REAL ? '\n' : '\r\n';
      const cut = (from: string, to: string, text: string) =>
        text.slice(0, text.indexOf(from)) + text.slice(text.indexOf(to) + to.length + eol.length);
      const withoutClass = cut('class User', `: bool${eol}}`, source);
      expect(edit(source, remove(['User']))).toBe(cut('User "1"', 'end note', withoutClass));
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
