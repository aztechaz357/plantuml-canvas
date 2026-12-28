import * as fc from 'fast-check';
import type { EditableKind, GraphIR } from '../ir/graph.ts';
import { encodeName } from '../names.ts';
import type { GraphOperation, RelationKind } from '../serializer/operation.ts';

const NAMES = ['A', 'B', 'AB', '注文', 'my class', 'note', 'a.b', 'o'];
const name = fc.constantFrom(...NAMES);
export const fresh = fc.constantFrom('New', '新しい 名前', 'x', 'title', 'class', 'c.d', 'my-id');
export const member = fc.constantFrom(
  '+x : int',
  '-run(a : B)',
  '--',
  '{static} y',
  'A --> B',
  'x = "}"',
);
const relation = fc.constantFrom<RelationKind>(
  ...(['inheritance', 'realization', 'association'] as const),
  ...(['dependency', 'aggregation', 'composition'] as const),
);
export const raw = fc.constantFrom(
  "' コメント  A",
  'skinparam monochrome  true',
  '!include A.puml',
  'title  A と B',
  'hide circle',
  'note "A --> B" as N1',
  'legend\n  class A {\nend legend',
  "/' A --> B\n class B '/",
  'skinparam class {\n  FontColor red\n}',
  '',
  '   ',
  'some unknown  syntax',
  'note left of A : A --> B',
  'note right of 注文 #pink\n  class B\nend note',
  'hide B members',
  'remove AB',
);
const arrow = fc.constantFrom(
  '-->',
  '<|--',
  '..|>',
  '*--',
  '--o',
  '-up->',
  '<.[#red].',
  '--',
  '<-->',
);
export const relationLine = fc
  .tuple(name, arrow, name, fc.constantFrom('', ' : 使う', ': x : y'))
  .map(([l, a, r, label]) => `${encodeName(l)} ${a} ${encodeName(r)}${label}`);

/** 名前ごとに 1 回だけ宣言した、package のある図 */
export const diagram = fc
  .record({
    classes: fc.uniqueArray(
      fc.record({
        name,
        keyword: fc.constantFrom(
          'class',
          'interface',
          'enum',
          'abstract class',
          'abstract',
          'entity',
        ),
        style: fc.constantFrom('', ' <<e>>', ' #pink'),
        // 多いと、同じ名前のクラスばかりになり、ほとんどの操作が断られる
        parents: fc.oneof(
          { weight: 5, arbitrary: fc.constant('') },
          fc.constantFrom(
            ...[' extends B', ' implements A, AB', ' extends 注文, o implements B'],
            ' extends "my class"  implements  o , Z',
          ),
        ),
        members: fc.option(
          fc.array(fc.oneof(member, fc.constant("' 中のコメント")), { maxLength: 3 }),
        ),
        place: fc.constantFrom('', 'P', 'Q R'),
      }),
      { selector: (c) => c.name, maxLength: 5 },
    ),
    inner: fc.oneof(
      { weight: 3, arbitrary: fc.constant<string[]>([]) },
      fc.array(relationLine, { maxLength: 2 }),
    ),
    others: fc.array(fc.oneof(relationLine, raw), { maxLength: 8 }),
    before: fc.array(raw, { maxLength: 3 }),
    eol: fc.constantFrom('\n', '\r\n'),
    hasEnd: fc.boolean(),
    moved: fc.uniqueArray(name, { maxLength: 3 }),
  })
  .map(({ classes, inner, others, before, eol, hasEnd, moved }) => {
    const write = (c: (typeof classes)[number], indent: string) => {
      const head = `${indent}${c.keyword} ${encodeName(c.name)}${c.style}${c.parents}`;
      if (!c.members) return [head];
      return [`${head} {`, ...c.members.map((m) => `${indent}  ${m}`), `${indent}}`];
    };
    const inside = (place: string, indent: string) =>
      classes.filter((c) => c.place === place).flatMap((c) => write(c, indent));
    const lines = [
      '@startuml',
      ...before,
      ...['package P {', ...inside('P', '  '), ...inner.map((l) => `  ${l}`), '}'],
      ...['package "Q R" #eee {', ...inside('Q R', '\t'), '}'],
      ...inside('', ''),
      ...others,
      ...(hasEnd ? ['@enduml'] : []),
      ...moved.map((n) => `' @canvas-pos ${encodeName(n)} 10 20`),
    ];
    return lines.join('\n').replaceAll('\n', eol) + eol;
  });

export const KINDS: readonly EditableKind[] = ['class', 'interface', 'abstract', 'enum'];

export const pick = <T>(items: readonly T[], n: number) => items[n % items.length];

/** その図でできそうな操作を、乱数から 1 つ作る。 */
export function operationFor(
  graph: GraphIR,
  [kind, n, m, text, added, rel]: readonly [number, number, number, string, string, RelationKind],
): GraphOperation {
  const node = pick(graph.nodes, n);
  const nodeKind = pick(KINDS, m >> 1) as EditableKind;
  const other = pick(graph.nodes, m);
  const edge = pick(graph.edges, n);
  const target = pick(graph.packages, m);
  const nodeId = node?.id ?? '';
  const memberId = pick(node?.members ?? [], m)?.id ?? '';
  const operations: GraphOperation[] = [
    { kind: 'addNode', name: added, nodeKind, packageId: m % 2 ? 'P' : null },
    { kind: 'renameNode', nodeId, name: added },
    { kind: 'setNodeKind', nodeId, nodeKind },
    { kind: 'addMember', nodeId, text },
    { kind: 'editMember', nodeId, memberId, text },
    { kind: 'removeMember', nodeId, memberId },
    { kind: 'connect', from: nodeId, to: other?.id ?? '', relation: rel, label: text },
    { kind: 'setRelation', edgeId: edge?.id ?? '', relation: rel },
    { kind: 'relabelEdge', edgeId: edge?.id ?? '', label: m % 3 ? text : '' },
    { kind: 'addPackage', name: added, nodeIds: m % 2 ? [nodeId] : [] },
    { kind: 'renamePackage', packageId: target?.id ?? '', name: added },
    { kind: 'unwrapPackage', packageId: target?.id ?? '' },
    { kind: 'removePackage', packageId: target?.id ?? '' },
    { kind: 'placeInPackage', nodeIds: [nodeId], packageId: m % 2 ? (target?.id ?? null) : null },
    { kind: 'moveNodes', moves: [{ nodeId, to: { x: n - 50, y: m / 3 } }] },
    { kind: 'resetPositions' },
    { kind: 'remove', nodeIds: [nodeId], edgeIds: [] },
    { kind: 'remove', nodeIds: [], edgeIds: edge ? [edge.id] : [] },
  ];
  return pick(operations, kind) as GraphOperation;
}
export const seed = fc.tuple(fc.nat(17), fc.nat(100), fc.nat(100), member, fresh, relation);
