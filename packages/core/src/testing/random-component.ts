import * as fc from 'fast-check';
import type { ComponentOperation, LinkKind } from '../component/edit.ts';
import type { ComponentIR, ComponentKind } from '../component/ir.ts';

const name = fc.constantFrom('A', 'B', 'C', 'D', 'E', 'X', 'Y', 'P1', 'P2');
const arrow = fc.constantFrom(
  ...['-->', '->', '<--', '..>', '-left->', '-up->', '-right-', '-down-', '--->', '<->'],
  ...['-(0)-', '--(', '-0)-', '-[#red,dashed]->', '-[hidden]-', '==', '--*', '<|--'],
);
const text = fc.constantFrom('', '', ' : x', ' : 長い長い長い文です', ' : a\\nb');
const keyword = fc.constantFrom(
  ...['component', 'interface', 'database', 'node', 'cloud', 'actor', 'usecase', 'queue'],
  ...['rectangle', 'person', 'artifact', 'card', 'label', 'boundary'],
);
const group = fc.constantFrom('package', 'node', 'component', 'database', 'folder', 'cloud');

/** コンポーネント図の 1 行 */
export const componentLine = fc.oneof(
  {
    weight: 7,
    arbitrary: fc.tuple(name, arrow, name, text).map(([a, b, c, d]) => `${a} ${b} ${c}${d}`),
  },
  { weight: 3, arbitrary: fc.tuple(keyword, name).map(([k, a]) => `${k} ${a}`) },
  { weight: 3, arbitrary: fc.tuple(group, name).map(([k, a]) => `${k} "囲み ${a}" as ${a} {`) },
  { weight: 4, arbitrary: fc.constant('}') },
  {
    weight: 1,
    arbitrary: fc.tuple(fc.constantFrom('portin', 'portout'), name).map(([k, a]) => `${k} ${a}`),
  },
  fc.constantFrom(
    ...['left to right direction', 'component "とても長い\\n名前の部品" as D <<型>>'],
    ...['note left of A : x', 'note right of A : 長いメモの文です', 'note top of A : x'],
    ...[
      'note bottom of A : a\\nb',
      'note "f" as N1',
      'N1 .. A',
      'note on link : x',
      'note right : x',
    ],
  ),
);

const LINK_KINDS: readonly LinkKind[] = [
  ...(['arrow', 'dependency', 'line', 'dashed', 'required', 'assembly', 'inheritance'] as const),
  ...(['realization', 'aggregation', 'composition'] as const),
];
const ELEMENT_KINDS: readonly ComponentKind[] = [
  ...(['component', 'interface', 'actor', 'usecase', 'database', 'node', 'package'] as const),
  ...(['cloud', 'port', 'portout'] as const),
];

/** 数の組から決まる、図に合った操作 */
export function componentOperationFor(
  { elements, links }: ComponentIR,
  [kind, a, b, c]: readonly number[],
): ComponentOperation {
  const pick = <T>(all: readonly T[], n = 0) => all[n % all.length] as T;
  const id = pick(elements, a).id;
  const name = pick(
    ['新しい', '長い 名前', 'note', 'node', 'A', 'a[0]', 'f(x)', 'Z.Z', 'x', 'B2'],
    c,
  );
  const linkId = pick(links, a)?.id;
  // 囲みだけを消せるのは、閉じていて、線の付いていないもの
  const groups = elements.filter(
    (e) =>
      elements.some((c) => c.parent === e.id) &&
      e.place.blocks.every((k) => k.to !== null) &&
      !links.some((l) => l.left === e.id || l.right === e.id),
  );
  switch ((kind ?? 0) % 12) {
    case 10:
    case 11:
      if (groups.length > 0)
        return { kind: 'unwrapElement', id: pick(groups, a).id, by: { x: 10, y: 20 } };
      break;
    case 0:
      return {
        ...{ kind: 'addElement', name, elementKind: pick(ELEMENT_KINDS, a) },
        parent: pick([null, id], b),
      };
    case 1:
    case 2:
      return { kind: 'renameElement', id, name };
    case 3:
      return { kind: 'removeElement', id };
    case 4:
      return { kind: 'moveElement', id, to: { x: (b ?? 0) % 300, y: (c ?? 0) % 300 } };
  }
  if (linkId)
    switch ((kind ?? 0) % 12) {
      case 5:
        return { kind: 'removeLink', linkId };
      case 6:
        return { kind: 'setLinkText', linkId, text: pick(['', 'x : y', '二\n行', '"x" <'], c) };
      case 7:
        return { kind: 'setLinkKind', linkId, linkKind: pick(LINK_KINDS, c) };
      case 8:
        return { kind: 'reverseLink', linkId };
    }
  return { kind: 'addLink', from: id, to: pick(elements, b).id };
}
