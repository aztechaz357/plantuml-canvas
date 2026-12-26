import * as fc from 'fast-check';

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
    'note left of A : x',
  ),
);
