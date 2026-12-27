import * as fc from 'fast-check';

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
