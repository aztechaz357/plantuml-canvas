import * as fc from 'fast-check';
import type { StateOperation } from '../state/edit.ts';
import type { StateIR } from '../state/ir.ts';

const name = fc.constantFrom('A', 'B', 'C', 'D', 'X', 'A.B', 'X.C');
const end = fc.oneof(
  { weight: 5, arbitrary: name },
  fc.constantFrom('[*]', '[H]', 'X[H]', 'A[H*]'),
);
const arrow = fc.constantFrom('-->', '->', '<--', '-up->', '-left->', '-[dashed]->', 'x-->');
const text = fc.constantFrom('', ' : x', ' : 長い長い長い文です', ' : a\\nb');
const kind = fc.constantFrom('', ' <<choice>>', ' <<fork>>', ' <<end>>', ' <<entryPoint>>');

/** 状態遷移図の 1 行 */
export const stateLine = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.tuple(end, arrow, end, text).map(([a, b, c, d]) => `${a} ${b} ${c}${d}`),
  },
  { weight: 2, arbitrary: fc.tuple(name, kind).map(([a, b]) => `state ${a}${b}`) },
  { weight: 3, arbitrary: name.map((a) => `state ${a} {`) },
  { weight: 3, arbitrary: fc.constant('}') },
  { weight: 2, arbitrary: fc.constantFrom('--', '||') },
  fc.tuple(name, text).map(([a, b]) => `${a} : y${b}`),
  fc.constantFrom(
    'left to right direction',
    'state "とても長い\\n名前" as D',
    ...[
      'note left of A : x',
      'note right of A : 長いメモの文です',
      'note top of A : x',
      'note bottom of A : a\\nb',
    ],
    ...['note "f" as N1', 'N1 --> A', 'note on link : x', 'note right : x'],
  ),
);

/** 数の組から決まる、図に合った操作 */
export function stateOperationFor(
  { states, transitions }: StateIR,
  [kind, a, b, c]: readonly number[],
): StateOperation {
  const pick = <T>(all: readonly T[], n = 0) => all[n % all.length] as T;
  const id = pick(states, a).id;
  const name = pick(['新しい', '長い 名前', 'note', 'remove', 'A', 'Z.Z', 'x', 'B2'], c);
  const transitionId = pick(transitions, a)?.id;
  const ends = [...states.map((s) => s.id), null];
  // 囲みだけを消せるのは、閉じていて、線の付いていないもの
  const groups = states.filter(
    (s) =>
      states.some((c) => c.parent === s.id) &&
      s.place.blocks.every((k) => k.to !== null) &&
      !transitions.some((t) => t.from === s.id || t.to === s.id),
  );
  switch ((kind ?? 0) % 10) {
    case 9:
      if (groups.length > 0)
        return { kind: 'unwrapState', id: pick(groups, a).id, by: { x: 10, y: 20 } };
      break;
    case 0:
      return { kind: 'addState', name, parent: pick([null, id], b) };
    case 1:
      return { kind: 'renameState', id, name };
    case 2:
      return { kind: 'removeState', id };
    case 3:
      if (transitionId) return { kind: 'removeTransition', transitionId };
      break;
    case 4:
      if (transitionId)
        return { kind: 'setTransitionText', transitionId, text: pick(['', 'x : y', '二\n行'], c) };
      break;
    case 5:
      return { kind: 'moveState', id, to: { x: (b ?? 0) % 300, y: (c ?? 0) % 300 } };
  }
  return { kind: 'addTransition', from: pick(ends, a), to: pick(ends, b) };
}
