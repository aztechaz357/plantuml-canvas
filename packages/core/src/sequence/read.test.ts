import { describe, expect, it, test } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import type { Message, MessageEnd } from './ir.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
function read(...lines: string[]) {
  const diagram = readDiagram(uml(...lines));
  if (diagram.kind !== 'sequence') throw new Error('シーケンス図とみなされない');
  return diagram.sequence;
}
const messages = (...lines: string[]) =>
  read(...lines).items.filter((i): i is Message => i.kind === 'message');
const end = (e: MessageEnd) => (e.kind === 'participant' ? e.id : e.kind);
/** `A none--arrow B` のような形 */
const shapeOf = (m: Message | undefined) =>
  m && `${end(m.left)} ${m.leftHead}${m.dotted ? '..' : '--'}${m.rightHead} ${end(m.right)}`;

// @verifies SPEC-SEQ-001
describe('UT-SEQKIND 図の種類の見分け', () => {
  // どちらの表も、PlantUML 1.2024.3 の -syntax の答え
  test.each([
    ['entity A', 'A -> B'],
    ['entity A', 'entity B'],
    ['actor A', 'actor B'],
    ['database D', 'actor A'],
    ['A -> B', 'ref over A, B : x'],
    ['A -> B', 'hide circle', 'hide members'],
    ['participant X [', '=T', '----', 'x', ']', 'X -> Y'],
    ['A -> B', 'skinparam sequence {', '}'],
    ['A.b -> 注文 : x'],
    ['A@c -> B'],
    ['?-> A', 'A ->?'],
    ['A -> B', 'alt x', 'else y', 'end'],
    ['!pragma teoz true', 'A -> B'],
    ['participant A'],
  ])('シーケンス図とみなす: %s', (...lines) => {
    const { undrawn } = read(...lines);
    expect(undrawn.filter((u) => u.what === '読めない行')).toEqual([]);
  });

  test.each([
    ['entity A {', '}', 'A -> B'],
    ['entity A', 'A --> B', 'A ..> B'],
    ['A -> B', 'A : +x'],
    ['A -> B', 'left to right direction'],
    ['actor A', 'A --> (use)'],
    ['usecase X', 'A -> X'],
    ['database D', 'A -> D : x', 'left to right direction'],
    ['class A', 'A -> B'],
    [''],
  ])('シーケンス図とみなさない: %s', (...lines) => {
    expect(readDiagram(uml(...lines)).kind).toBe('class');
  });

  it('書きかけの行があっても、シーケンス図のまま読む', () => {
    for (const lines of [
      ['A -> B', 'A -> '],
      ['participant A', 'Ali'],
      ['entity A', 'A -> B', 'A -'],
    ])
      expect(read(...lines).undrawn.at(-1)).toEqual({ line: lines.length, what: '読めない行' });
  });

  it('ほかの図では、理由を出す', () => {
    const diagram = readDiagram('@startmindmap\n* A\n@endmindmap\n');
    expect(diagram.kind === 'class' && diagram.graph.problems[0]?.message).toContain(
      'クラス図とシーケンス図だけ',
    );
  });
});

// @verifies SPEC-SEQ-002
describe('UT-SEQPART 参加者', () => {
  it('宣言か、はじめに現れた順に並べ、order があればそれに従う', () => {
    const { participants } = read(
      ...['participant X order 5', 'participant Y', 'Z -> X', 'participant W order -1'],
      ...['A -> "Bob X" as B : k', 'B -> A'],
    );
    expect(participants.map((p) => p.id)).toEqual(['W', 'Y', 'Z', 'A', 'B', 'X']);
  });

  it('種類と、別名の付いた表示名を読む', () => {
    const { participants } = read(
      ...['actor "利用 者" as U', 'participant T as "長い\\n名前" <<st>> #red', 'queue "Q 1"'],
      ...['participant V [', '=Title', '----', '""sub""', ']'],
    );
    expect(participants).toEqual([
      { id: 'U', label: ['利用 者'], shape: 'actor' },
      { id: 'T', label: ['長い', '名前'], shape: 'participant' },
      { id: 'Q 1', label: ['Q 1'], shape: 'queue' },
      { id: 'V', label: ['Title', 'sub'], shape: 'participant' },
    ]);
  });
});

// @verifies SPEC-SEQ-003
describe('UT-SEQMSG メッセージ', () => {
  test.each([
    ['A -> B', 'A none--arrow B'],
    ['A->B:x', 'A none--arrow B'],
    ['A --> B', 'A none..arrow B'],
    ['A <- B', 'A arrow--none B'],
    ['A <-> B', 'A arrow--arrow B'],
    ['A ->> B', 'A none--open B'],
    ['A <<-- B', 'A open..none B'],
    ['A ->x B', 'A none--cross B'],
    ['A x<- B', 'A cross--none B'],
    ['A o->o B', 'A circle--arrowCircle B'],
    ['A -\\ B', 'A none--upper B'],
    ['A -// B', 'A none--lower B'],
    ['A -[#red,dashed]> B', 'A none--arrow B'],
    ['A -[#red]-> B', 'A none..arrow B'],
    ['A ->oB', 'A none--arrow oB'],
    ['[-> A', 'edge none--arrow A'],
    ['[o-> A', 'edge circle--arrow A'],
    ['A ->]', 'A none--arrow edge'],
    ['A <-?', 'A arrow--none near'],
    ['A -> A', 'A none--arrow A'],
    ['A -> B --++ #red : x', 'A none--arrow B'],
    ['{start} A -> B', 'A none--arrow B'],
  ])('%s を読む', (line, shape) => {
    expect(shapeOf(messages(line)[0])).toBe(shape);
  });

  it('文の \\n で行を分け、飾りの印を除く', () => {
    const [m] = messages('A -> B : x\\ny <b>太</b> **字** http://a//b');
    expect(m?.text).toEqual(['x', 'y 太 字 http://a//b']);
  });

  it('return は、活性にした相手に返す', () => {
    const all = messages(
      ...['A -> B ++ : r1', 'B -> C : r2', 'return y', 'A -> C : z', 'activate C'],
      ...['C -> B : w', 'return v'],
    );
    expect(shapeOf(all[2])).toBe('B none..arrow A');
    expect(shapeOf(all.at(-1))).toBe('C none..arrow A');
    expect(shapeOf(messages('A -> B', 'return x')[1])).toBe('B none..arrow A');
  });

  it('autonumber の番号を、PlantUML と同じに付ける', () => {
    const numbers = messages(
      ...['autonumber 5', 'A -> B', 'autonumber stop', 'A -> B', 'autonumber resume 10', 'A -> B'],
      ...['autonumber resume', 'A -> B', 'autonumber 1.1', 'A -> B', 'autonumber inc B', 'A -> B'],
      ...['A -> B', 'autonumber 7 "(<u>##</u>)"', 'A -> B', 'return x'],
      ...['autonumber 10 5 "<b>[000]"', 'A -> B', 'A -> B'],
    ).map((m) => m.number);
    expect(numbers).toEqual([
      ...['5', null, '6', '16', '1.1', '1.3', '1.4', '(7)', '(8)', '[010]', '[015]'],
    ]);
  });
});

// @verifies SPEC-SEQ-004 SPEC-SEQ-005
describe('UT-SEQOTHER 区切りと、まだ出していない行', () => {
  it('区切り・時間の経過・すき間を読む', () => {
    const { items } = read('A -> B', '== 準 備 ==', '...', '... 5 分 ...', '|||', '||45||');
    expect(items.slice(1)).toEqual([
      { kind: 'divider', line: 2, text: ['準 備'] },
      { kind: 'delay', line: 3, text: [] },
      { kind: 'delay', line: 4, text: ['5 分'] },
      { kind: 'space', line: 5, height: null },
      { kind: 'space', line: 6, height: 45 },
    ]);
  });

  it('まだ図に出していない行を、種類と一緒に知らせる', () => {
    const { undrawn, items } = read(
      ...["' A -> B", 'title X -> Y', 'A -> B ++', 'alt x', 'A -> B', 'end'],
      ...['note over A, B', 'A -> C', 'end note', 'note left : A -> C', 'ref over A : z'],
      ...['box "x" #blue', 'participant D', 'end box', 'newpage', 'deactivate B'],
    );
    expect(undrawn.map((u) => [u.line, u.what])).toEqual([
      ...[
        [3, '活性'],
        [4, '枠'],
        [6, '枠'],
        [7, 'メモ'],
        [10, 'メモ'],
        [11, '参照'],
      ],
      ...[
        [12, '囲み'],
        [14, '囲み'],
        [15, 'そのほか'],
        [16, '活性'],
      ],
    ]);
    expect(items).toHaveLength(2);
  });

  it('長い行でも、すぐに終わる', () => {
    const start = performance.now();
    for (const line of [
      `A -> B : ${'**a'.repeat(1500)}`,
      `participant A${' <<a'.repeat(1200)}`,
      `A${' '.repeat(4800)}x`,
      `A -${'-'.repeat(4800)}`,
      `A -> B ${'++--'.repeat(1200)}x`,
      `note over ${'A,'.repeat(2400)}`,
      `== ${'= '.repeat(2400)}`,
      'A'.repeat(100000),
    ])
      readDiagram(uml('A -> B', line));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
