import { describe, expect, it } from 'vitest';
import { parse } from './parse.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
const node = (source: string, id: string) => parse(source).nodes.find((n) => n.id === id);

// @verifies SPEC-VIEW-001 SPEC-VIEW-004
describe('UT-NODE クラスの読み取り', () => {
  it('class と interface を、メンバーと一緒に読む', () => {
    const source = uml(
      'class User {',
      '  +name: String',
      '  --',
      '  +login(): void',
      '}',
      'interface Repo',
    );
    const { nodes, problems } = parse(source);
    expect(problems).toEqual([]);
    expect(nodes.map((n) => [n.id, n.kind])).toEqual([
      ['User', 'class'],
      ['Repo', 'interface'],
    ]);
    expect(nodes[0]?.members.map((m) => [m.kind, m.text])).toEqual([
      ['field', '+name: String'],
      ['separator', '--'],
      ['method', '+login(): void'],
    ]);
  });

  it.each([
    ['class "ユーザー 情報" as User', 'User', 'ユーザー 情報'],
    ['class User as "ユーザー 情報"', 'User', 'ユーザー 情報'],
    ['class "User Info"', 'User Info', 'User Info'],
    ['class 利用者 {}', '利用者', '利用者'],
    ['class Box<T extends Item> <<entity>> #pink {', 'Box', 'Box'],
    ['class my-class', 'my-class', 'my-class'],
  ])('%s', (line, id, label) => {
    const source = line.endsWith('{') ? uml(line, '}') : uml(line);
    expect(parse(source).nodes.map((n) => [n.id, n.label])).toEqual([[id, label]]);
  });

  it('線や Foo : +x にだけ現れるクラスも読む', () => {
    const { nodes } = parse(uml('A --> B', 'C : +x'));
    expect(nodes.map((n) => [n.id, n.declarations.length])).toEqual([
      ['A', 0],
      ['B', 0],
      ['C', 0],
    ]);
    expect(nodes[2]?.members.map((m) => m.text)).toEqual(['+x']);
  });

  it('extends と implements を、線として読む', () => {
    const { edges, nodes } = parse(uml('class A extends B<T> implements C, D {', '}'));
    expect(edges.map((e) => [e.from, e.to, e.kind])).toEqual([
      ['A', 'B', 'inheritance'],
      ['A', 'C', 'realization'],
      ['A', 'D', 'realization'],
    ]);
    expect(nodes.map((n) => n.id)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('宣言のない親の種類は、はじめに書いた所で決まる', () => {
    const kindsOf = (...lines: string[]) =>
      parse(uml(...lines)).nodes.find((n) => n.id === 'B')?.kind;
    expect(kindsOf('class A implements B')).toBe('interface');
    expect(kindsOf('interface A extends B')).toBe('interface');
    expect(kindsOf('class A extends B', 'class C implements B')).toBe('class');
    expect(kindsOf('class X', 'X --> B', 'class A implements B')).toBe('class');
    expect(kindsOf('class A implements B', 'class B')).toBe('class');
  });

  it('interface からの implements は、継承として読む', () => {
    const [edge] = parse(uml('interface A implements B')).edges;
    expect([edge?.kind, edge?.dotted]).toEqual(['inheritance', false]);
  });

  it('種類を見分け、class・interface・abstract class・enum のほかは表示だけにする', () => {
    const source = uml(
      'enum Color {',
      'RED',
      '}',
      'abstract class Base',
      'abstract Other',
      'entity E',
    );
    expect(parse(source).nodes.map((n) => [n.kind, n.locked !== null])).toEqual([
      ['enum', false],
      ['abstract', false],
      ['abstract', false],
      ['other', true],
    ]);
  });
});

// @verifies SPEC-VIEW-002
describe('UT-RELATION 関係線の読み取り', () => {
  it.each([
    ['A --|> B', 'A', 'B', 'inheritance'],
    ['A <|-- B', 'B', 'A', 'inheritance'],
    ['A<|--B', 'B', 'A', 'inheritance'],
    ['A ..|> B', 'A', 'B', 'realization'],
    ['A --> B', 'A', 'B', 'association'],
    ['A <-- B', 'B', 'A', 'association'],
    ['A ..> B', 'A', 'B', 'dependency'],
    ['A *-- B', 'A', 'B', 'composition'],
    ['A --* B', 'B', 'A', 'composition'],
    ['A o-- B', 'A', 'B', 'aggregation'],
    ['A --o B', 'B', 'A', 'aggregation'],
    ['A -- B', 'A', 'B', 'link'],
    ['A -up-> B', 'A', 'B', 'association'],
    ['A -[#red,dashed]-> B', 'A', 'B', 'association'],
    ['A -> B #line:red;line.bold : x', 'A', 'B', 'association'],
    ['"A" --> "B"', 'A', 'B', 'association'],
  ])('%s', (line, from, to, kind) => {
    // 線だけでは、シーケンス図とみなされるものがある
    const { edges, rawLines } = parse(uml('class A', line));
    expect(rawLines).toEqual([]);
    expect(edges.map((e) => [e.from, e.to, e.kind])).toEqual([[from, to, kind]]);
  });

  it('多重度とラベルを、向きに合わせて読む', () => {
    const [edge] = parse(uml('Order "1" *-- "0..*" Item : 含む > ')).edges;
    expect(edge).toMatchObject({ from: 'Order', fromText: '1', toText: '0..*', label: '含む >' });
    const [reversed] = parse(uml('A "1" <|-- "2" B')).edges;
    expect(reversed).toMatchObject({ from: 'B', fromText: '2', toText: '1' });
  });

  it('o や x で終わる名前を、記号と取り違えない', () => {
    const { edges } = parse(uml('foo -- box', 'A -- o'));
    expect(edges.map((e) => [e.from, e.to])).toEqual([
      ['foo', 'box'],
      ['A', 'o'],
    ]);
  });
});

// @verifies SPEC-VIEW-003 SPEC-VIEW-004
describe('UT-PACKAGE package の読み取り', () => {
  it('中のクラスと、名前を読む', () => {
    const { packages, nodes } = parse(
      uml('package "注文 管理" as P #eee {', '  class A', '}', 'class B'),
    );
    expect(packages).toMatchObject([{ id: 'P', label: '注文 管理', nodeIds: ['A'], locked: null }]);
    expect(nodes.map((n) => n.packageId)).toEqual(['P', null]);
  });

  it('2 階層目と namespace は、表示だけにする', () => {
    const source = uml(
      'package P {',
      'package Q {',
      'class A',
      '}',
      '}',
      'namespace N {',
      'class B',
      '}',
    );
    const { packages, nodes } = parse(source);
    expect(packages.map((p) => [p.id, p.parent, p.locked !== null])).toEqual([
      ['P', null, false],
      ['Q', 'P', true],
      ['N', null, true],
    ]);
    expect(nodes.map((n) => n.locked !== null)).toEqual([true, true]);
  });

  it('together の中のクラスも読む', () => {
    const { nodes, packages } = parse(uml('together {', 'class A', '}'));
    expect([nodes.map((n) => n.id), packages]).toEqual([['A'], []]);
  });
});

// @verifies SPEC-VIEW-006 SPEC-VIEW-009
describe('UT-RAW 図にしない行と、ほかの図', () => {
  it('中身を、クラスや線と取り違えない', () => {
    const source = uml(
      "' class Hidden",
      "/' class Hidden",
      "A --> B '/",
      'skinparam class {',
      '  BackgroundColor<<x>> red',
      '}',
      '<style>',
      'classDiagram { class { FontSize 1 } }',
      '</style>',
      '!include ./common.puml',
      'title',
      'X --> Y',
      'end title',
      'legend right',
      'X --> Y',
      'end legend',
      'class User',
      'note right of User',
      'X --> Y',
      'end note',
      'note left of User : X --> Y',
      'note "X --> Y" as N',
      'N .. User',
      'hide empty members',
      '!procedure $p()',
      'class Hidden',
      '!endprocedure',
      'node Server {',
      'class Hidden',
      '}',
    );
    const { nodes, edges, rawLines, problems } = parse(source);
    expect(problems).toEqual([]);
    expect(nodes.map((n) => n.id)).toEqual(['User']);
    expect(edges).toEqual([]);
    expect(rawLines).toHaveLength(source.split('\n').length - 4);
  });

  it('ほかの種類の図は、クラス図として扱わない', () => {
    for (const source of [
      uml('actor Bob', 'Bob -> Alice : hi'),
      uml('start', ':hello;', 'stop'),
      uml('[*] --> Active'),
      '@startmindmap\n* A\n@endmindmap\n',
    ]) {
      const { nodes, problems } = parse(source);
      expect(nodes).toEqual([]);
      expect(problems).toHaveLength(1);
    }
  });

  it('1 つのファイルに図がいくつもあれば、はじめの図だけを読む', () => {
    const source = uml('class A') + uml('class B');
    expect(parse(source).nodes.map((n) => n.id)).toEqual(['A']);
  });
});

// @verifies SPEC-MOVE-002
describe('UT-POSITION 座標の読み取り', () => {
  it('@enduml の後の座標を読む', () => {
    const source = `${uml('class A', 'class "B C"')}' @canvas-pos A 120 240\n' @canvas-pos "B C" -5 1.5\n`;
    expect(parse(source).positions.map((p) => [p.nodeId, p.at])).toEqual([
      ['A', { x: 120, y: 240 }],
      ['B C', { x: -5, y: 1.5 }],
    ]);
  });
});

// @verifies SPEC-VIEW-007 SPEC-VIEW-008
describe('UT-DRAFT 書きかけの本文', () => {
  it.each([
    '',
    '@startuml',
    '@startuml\nclass A {\n  +x',
    '@startuml\nclass \nA --\n@enduml',
    '@startuml\npackage P {\nclass A\n@enduml',
    '@startuml\n}\n@enduml',
    '@startuml\nnote left of A\nabc',
  ])('%j でも止まらない', (source) => {
    expect(() => parse(source)).not.toThrow();
  });

  it('閉じていない { を知らせる', () => {
    expect(parse('@startuml\nclass A {\n +x').problems.map((p) => p.line)).toEqual([1]);
  });

  it('長い行でも、すぐに終わる', () => {
    const lines = [
      `class A${' <<a'.repeat(1200)}`,
      `A ${'-'.repeat(4900)}`,
      `class A${'<'.repeat(4900)}`,
      `A : a${' '.repeat(4800)}b`,
      `${'a'.repeat(4900)} -`,
      `class A extends ${'B, '.repeat(1500)}`,
      'A'.repeat(100000),
    ];
    const start = Date.now();
    parse(uml(...lines));
    expect(Date.now() - start).toBeLessThan(1000);
  });
});

// @verifies SPEC-SAFE-001
describe('UT-EOL 改行コード', () => {
  it('CRLF でも、位置がずれない', () => {
    const source = uml('class A {', '  +x', '}', 'A --> B : 使う').replaceAll('\n', '\r\n');
    const { edges } = parse(source);
    const member = node(source, 'A')?.members[0];
    expect(source.slice(member?.range.start, member?.range.end)).toBe('+x');
    const arrow = edges[0]?.place?.arrow;
    expect(source.slice(arrow?.start, arrow?.end)).toBe('-->');
  });
});

// @verifies SPEC-VIEW-013 SPEC-VIEW-014
describe('UT-SAMENAME 同じ名前のクラス', () => {
  const read = (...lines: string[]) => {
    const { nodes, edges } = parse(uml(...lines));
    return { ids: nodes.map((n) => n.id).sort(), edges: edges.map((e) => `${e.from} ${e.to}`) };
  };
  const inP = (...lines: string[]) => ['package P {', ...lines, '}'];

  it('宣言と extends は、書いた package の中を指す', () => {
    const [ids, edges] = [['A', 'B', 'P.B'], ['A P.B']];
    expect(read(...inP('class A extends B'), 'class B')).toEqual({ ids, edges });
    expect(read('class B', ...inP('class A extends B'))).toEqual({ ids, edges });
    expect(read(...inP('class B'), 'class A extends B')).toEqual({ ids, edges: ['A B'] });
  });

  it('線は、その行までにある、同じ package のもの、1 つだけのものの順に指す', () => {
    expect(read('class B', ...inP('class A', 'A --> B'))).toEqual({
      ids: ['A', 'B'],
      edges: ['A B'],
    });
    expect(read(...inP('class A', 'A --> B'), 'class B').edges).toEqual(['A P.B']);
    expect(read('class B', ...inP('class B', 'B --> C')).edges).toEqual(['P.B C']);
    const both = [...inP('class B'), 'package Q {', 'class B', '}'];
    expect(read(...both, 'B --> C')).toEqual({ ids: ['B', 'C', 'P.B', 'Q.B'], edges: ['B C'] });
  });

  it('メンバーは、指すクラスに入る', () => {
    const { nodes } = parse(uml(...inP('class B'), 'class B', 'B : +x'));
    expect(nodes.map((n) => [n.id, n.members.length])).toEqual([
      ['P.B', 0],
      ['B', 1],
    ]);
  });

  it('package の名前を付けて書いたものは、その package の中を指す', () => {
    expect(read(...inP('class B'), 'class B', 'P.B --> C').edges).toEqual(['P.B C']);
    expect(read(...inP('class B'), 'class A extends P.B')).toEqual({
      ids: ['A', 'B'],
      edges: ['A B'],
    });
  });

  it('入れ子の package では、外側の名前も付ける', () => {
    const nested = ['package P {', 'package Q {', 'class B', '}', 'class B', '}'];
    expect(read(...nested).ids).toEqual(['P.B', 'P.Q.B']);
  });

  it('図からは変えられず、位置は別々に残る', () => {
    const { nodes, positions } = parse(
      `${uml(...inP('class B'), 'class B', 'class C')}' @canvas-pos P.B 1 2\n' @canvas-pos B 3 4\n`,
    );
    expect(nodes.map((n) => [n.id, n.locked !== null, n.isAmbiguous])).toEqual([
      ['P.B', true, true],
      ['B', true, true],
      ['C', false, false],
    ]);
    expect(positions.map((p) => p.nodeId)).toEqual(['P.B', 'B']);
  });
});
