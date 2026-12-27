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
    expect(undrawn.filter((u) => u.what === 'unreadable')).toEqual([]);
  });

  test.each([
    ['class', 'entity A {', '}', 'A -> B'],
    ['class', 'entity A', 'A --> B', 'A ..> B'],
    ['class', 'A -> B', 'A : +x'],
    ['class', 'A -> B', 'left to right direction'],
    ['component', 'actor A', 'A --> (use)'],
    ['component', 'usecase X', 'A -> X'],
    ['component', 'database D', 'A -> D : x', 'left to right direction'],
    ['class', 'class A', 'A -> B'],
    ['class', ''],
  ])('シーケンス図ではなく %s とみなす: %s', (kind, ...lines) => {
    expect(readDiagram(uml(...lines)).kind).toBe(kind);
  });

  it('書きかけの行があっても、シーケンス図のまま読む', () => {
    for (const lines of [
      ['A -> B', 'A -> '],
      ['participant A', 'Ali'],
      ['entity A', 'A -> B', 'A -'],
    ])
      expect(read(...lines).undrawn.at(-1)).toEqual({ line: lines.length, what: 'unreadable' });
  });

  it('ほかの図では、理由を出す', () => {
    const diagram = readDiagram('@startmindmap\n* A\n@endmindmap\n');
    expect(diagram.kind === 'class' && diagram.graph.problems[0]?.message.ja).toContain(
      '状態遷移図・コンポーネント図だけ',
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
    expect(participants).toMatchObject([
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

  it('まだ図に出していない行と、読めない行を知らせる', () => {
    const { undrawn, items } = read(
      ...['note left : 付く先がない', 'A -> B', 'newpage', 'note over A, B', 'A -> C', 'end note'],
      ...['...', 'activate B'],
    );
    expect(undrawn).toEqual([
      { line: 1, what: 'note' },
      { line: 3, what: 'other' },
      { line: 8, what: 'unreadable' },
    ]);
    expect(items.filter((i) => i.kind === 'message')).toHaveLength(1);
  });

  it('長い行でも、すぐに終わる', () => {
    // パソコンが混んでいて待たされた時間は、数えない
    const start = process.cpuUsage();
    for (const line of [
      `A -> B : ${'**a'.repeat(1500)}`,
      `participant A${' <<a'.repeat(1200)}`,
      `A${' '.repeat(4800)}x`,
      `A -${'-'.repeat(4800)}`,
      `A -> B ${'++--'.repeat(1200)}x`,
      `note over ${'A,'.repeat(2400)}`,
      `== ${'= '.repeat(2400)}`,
      `alt${'#a'.repeat(2400)} [`,
      `ref over ${'A,'.repeat(2400)}`,
      `note over A${' '.repeat(4800)}x`,
      `A -> B${' '.repeat(4800)}x`,
      `ref over A${' '.repeat(4800)}x`,
      `participant A${' '.repeat(4800)}x`,
      `group ${'['.repeat(4800)}`,
      `box ${'<<'.repeat(2400)}`,
      'A'.repeat(100000),
    ])
      readDiagram(uml('A -> B', line));
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(1000);
  });
});

const lives = (...lines: string[]) =>
  read(...lines).items.flatMap((i) => (i.kind === 'life' ? `${i.line} ${i.change} ${i.id}` : []));

// @verifies SPEC-SEQ-007
describe('UT-SEQLIFE 活性・作成・破棄', () => {
  it('矢印に付けた印を、向きに合わせて読む', () => {
    expect(lives('A -> B ++', 'A <- B ++', 'B -> A --', 'A -> B --++')).toEqual([
      ...['1 activate B', '2 activate A', '3 deactivate B', '4 deactivate A', '4 activate B'],
    ]);
    expect(lives('A -> B **', 'A -> B !!')).toEqual(['1 create B', '2 destroy B']);
  });

  it('単独の行と return を読む', () => {
    expect(
      lives('A -> B', 'activate B #red', 'return', 'create actor C', 'A -> C', 'destroy C'),
    ).toEqual(['2 activate B', '3 deactivate B', '4 create C', '6 destroy C']);
  });

  it('autoactivate の間は、実線の矢印だけが活性にする', () => {
    expect(
      lives(
        ...['autoactivate on', 'A -> B', 'B ->> C', 'return', 'B --> A', 'A ->x B', 'B <- A'],
        ...['autoactivate off', 'A -> B'],
      ),
    ).toEqual(['2 activate B', '3 activate C', '4 deactivate C', '7 activate B']);
  });
});

// @verifies SPEC-SEQ-010
describe('UT-SEQFRAME 枠', () => {
  it('入れ子の枠と、条件・仕切り・色を読む', () => {
    const { items, undrawn } = read(
      ...['alt#Gold #LightBlue 在庫が ある', 'A -> B', 'loop [10 回]', 'A -> B', 'end loop'],
      ...['else #Pink ない', 'A -> B', 'else', 'end', 'group 名前 [補足]', 'A -> B', 'end'],
      ...['group', 'A -> B', 'end'],
    );
    expect(undrawn).toEqual([]);
    expect(
      items.flatMap((i): (string | string[])[] => {
        if (i.kind === 'frame') return [[i.label, ...i.text]];
        return i.kind === 'else' ? [['-', ...i.text]] : i.kind === 'end' ? ['end'] : [];
      }),
    ).toEqual([
      ...[['alt', '在庫が ある'], ['loop', '10 回'], 'end', ['-', 'ない'], ['-'], 'end'],
      ...[['名前', '補足'], 'end', ['group'], 'end'],
    ]);
  });

  // PlantUML もエラーにする
  test.each([['else x'], ['end'], ['end box'], ['end note']])(
    '始まりのない %s は、読めない行にする',
    (line) => {
      expect(read('A -> B', 'participant A', line).undrawn).toEqual([
        { line: 3, what: 'unreadable' },
      ]);
    },
  );
});

// @verifies SPEC-SEQ-011
describe('UT-SEQNOTE メモと ref', () => {
  test.each([
    ['note left : x', 'left', []],
    ['note right #aqua : x', 'right', []],
    ['note right of A : x', 'right', ['A']],
    ['note over A, B : x', 'over', ['A', 'B']],
    ['note over Z #pink: x', 'over', ['Z']],
    ['note across : x', 'across', []],
  ])('%s を読む', (line, place, ids) => {
    const { items, undrawn } = read('A -> B', line);
    expect(undrawn).toEqual([]);
    expect(items.at(-1)).toMatchObject({ kind: 'note', shape: 'note', place, ids, text: ['x'] });
  });

  it('いくつもの行のメモと ref を読む', () => {
    const { items } = read(
      ...['A -> B', 'hnote over A', '== 題 ==', '', ' 1 行\\n2 行', 'endhnote'],
      ...['/ rnote over B : y', 'ref over A, B, C', 'l1', 'l2', 'end ref', 'A -> B'],
    );
    expect(items.slice(1, 4)).toMatchObject([
      { shape: 'hnote', text: ['題 ==', '1 行', '2 行'], isParallel: false },
      { shape: 'rnote', text: ['y'], isParallel: true },
      { kind: 'ref', ids: ['A', 'B', 'C'], text: ['l1', 'l2'] },
    ]);
    expect(items).toHaveLength(5);
  });
});

// @verifies SPEC-SEQ-012
describe('UT-SEQBOX 囲み', () => {
  it('中で宣言したか、はじめに現れた参加者を囲む', () => {
    const { boxes } = read(
      ...['participant A', 'box "題 名" #LightBlue', 'participant B', 'A -> C', 'end box'],
      ...['box', 'participant D', 'end box', 'box 空 #red', 'end box'],
    );
    expect(boxes).toEqual([
      { line: 2, label: ['題 名'], ids: ['B', 'C'] },
      { line: 6, label: [], ids: ['D'] },
    ]);
  });

  it('もう一度宣言した参加者は、名前を変えずに、いちばん後ろの囲みへ移す', () => {
    const { participants, boxes } = read(
      ...[
        'box p',
        'participant A',
        'participant B',
        'end box',
        'box q',
        'actor "x" as A',
        'end box',
      ],
    );
    expect(participants.map((p) => [p.id, p.label[0], p.shape])).toEqual([
      ['B', 'B', 'participant'],
      ['A', 'A', 'participant'],
    ]);
    expect(boxes.map((b) => b.ids)).toEqual([['B'], ['A']]);
  });
});
