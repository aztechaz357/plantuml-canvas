import * as fc from 'fast-check';

const name = fc.constantFrom('A', 'B', 'C', 'D');
const text = fc.constantFrom('', ' : x', ' : 長い長い長い文です', ' : a\\nb');
const join = (...parts: fc.Arbitrary<string>[]) => fc.tuple(...parts).map((t) => t.join(' '));
/** シーケンス図の 1 行 */
export const sequenceLine = fc.oneof(
  join(
    ...[name, fc.constantFrom('->', '-->', '<-', '<->'), name],
    ...[fc.constantFrom('', '', '++', '--', '--++', '**', '!!'), text],
  ),
  fc
    .tuple(fc.constantFrom('[-> A', 'B ->]', '?-> C', 'D ->?', '& A -> B'), text)
    .map((t) => t.join('')),
  join(
    fc.constantFrom('alt', 'loop', 'else', 'group'),
    fc.constantFrom('', 'x', '長い条件の文です'),
  ),
  fc.constant('end'),
  join(fc.constantFrom('activate', 'deactivate', 'destroy', 'create'), name),
  join(fc.constantFrom('note', 'hnote', '/ note', '/ rnote'), fc.constant('over'), name, text),
  fc.tuple(name, name).map(([a, b]) => `note over ${a}, ${b} : 2 人にかかるメモ`),
  join(fc.constantFrom('note left', 'note right', 'note across'), fc.constant(': 長めのメモです')),
  join(fc.constantFrom('note left of', 'note right of', 'ref over'), name, fc.constant(': 横')),
  fc.constantFrom('== 区切り ==', '...', '|||', 'autonumber', 'actor "人 の\\n名前" as D'),
  fc.constantFrom('box 囲み', 'end box', 'participant E', 'participant B'),
);
