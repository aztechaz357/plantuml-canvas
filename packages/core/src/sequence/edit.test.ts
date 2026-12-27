import * as fc from 'fast-check';
import { describe, expect, it, test } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { sequenceLine } from '../testing/random-sequence.ts';
import {
  arrowKindOf,
  planSequenceEdit,
  SEQUENCE_UNEXPECTED,
  type SequenceOperation,
} from './edit.ts';
import type { Message } from './ir.ts';

const uml = (lines: readonly string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
/** 書き換えた後の、`@startuml` と `@enduml` の間の行 */
function edit(lines: readonly string[], op: SequenceOperation): string[] {
  const plan = planSequenceEdit(uml(lines), op);
  if (!plan.ok) throw new Error(plan.reason.ja);
  return plan.source.split('\n').slice(1, -2);
}
function refusal(lines: readonly string[], op: SequenceOperation): string {
  const plan = planSequenceEdit(uml(lines), op);
  if (plan.ok) throw new Error(`断られない:\n${plan.source}`);
  return plan.reason.ja;
}
type Case = readonly [string, readonly string[], SequenceOperation, readonly string[]];

// @verifies SPEC-SEQ-008 SPEC-SEQ-015
describe('UT-EDITPART 参加者の書き換え', () => {
  const add: SequenceOperation = { kind: 'addParticipant', name: 'New one' };
  const rename = (id: string, name: string): SequenceOperation => ({
    ...{ kind: 'renameParticipant', id, name },
  });
  const remove = (id: string): SequenceOperation => ({ kind: 'removeParticipant', id });
  test.each<Case>([
    [
      '先に並ぶ宣言の後に足す',
      ["' 人", 'actor A', '  participant B', '', 'A -> B'],
      add,
      ["' 人", 'actor A', '  participant B', '  participant "New one"', '', 'A -> B'],
    ],
    [
      '囲みの中には足さない',
      ['box x', '  participant A', 'end box', 'A -> A'],
      add,
      ['box x', '  participant A', 'end box', 'participant "New one"', 'A -> A'],
    ],
    [
      '宣言がなければ、今の順で宣言してから足す',
      ['autonumber', "' はじめ", 'B -> A', 'A -> "C c" as C'],
      add,
      [
        ...['autonumber', 'participant B', 'participant A', 'participant "C c" as C'],
        ...['participant "New one"', "' はじめ", 'B -> A', 'A -> "C c" as C'],
      ],
    ],
    [
      '書いた名前を、すべて変える',
      [
        ...['participant A order 2', 'A->B:A に x', 'B --> A --: y', 'activate A', 'deactivate A'],
        ...['note over A,B : A', 'note left of A', 'A', 'end note', 'ref over B, A : A', '[-> A'],
      ],
      rename('A', '利用 者'),
      [
        ...['participant "利用 者" order 2', '"利用 者"->B:A に x', 'B --> "利用 者" --: y'],
        ...['activate "利用 者"', 'deactivate "利用 者"', 'note over "利用 者",B : A'],
        ...[
          'note left of "利用 者"',
          'A',
          'end note',
          'ref over B, "利用 者" : A',
          '[-> "利用 者"',
        ],
      ],
    ],
    [
      '別名があれば、表示名だけを変える',
      ['participant "長い 名前" as A', 'participant B as "b"', 'A -> B'],
      rename('B', 'バー'),
      ['participant "長い 名前" as A', 'participant B as "バー"', 'A -> B'],
    ],
    [
      '命令や矢印と間違えられる名前は、引用符で囲む',
      ['A ->B', 'B -> A'],
      rename('B', 'x'),
      ['A ->"x"', '"x" -> A'],
    ],
    [
      '種類は、宣言の語だけを変える',
      ['participant A #red', 'A -> B'],
      { kind: 'setShape', id: 'A', shape: 'database' },
      ['database A #red', 'A -> B'],
    ],
    [
      '宣言がなければ、宣言して種類を付ける',
      ['A -> B'],
      { kind: 'setShape', id: 'B', shape: 'actor' },
      ['participant A', 'actor B', 'A -> B'],
    ],
    [
      'やり取りとメモも一緒に消す',
      [
        ...['participant A', 'participant B', "' 残す", 'participant C', 'A -> B ++ : x'],
        ...[
          'note left',
          'メモ',
          'end note',
          'B -> C : 残る',
          'return y',
          'note over A : z',
          'C -> B',
        ],
      ],
      remove('A'),
      ['participant B', "' 残す", 'participant C', 'B -> C : 残る', 'C -> B'],
    ],
    [
      '消した相手とだけやり取りしていた参加者も残す',
      ['A -> B', 'B -> C', 'C -> C'],
      remove('B'),
      ['participant A', 'participant C', 'C -> C'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<readonly [string, readonly string[], SequenceOperation]>([
    ['もうあります', ['A -> B'], rename('A', 'B')],
    ['もうあります', ['A -> B'], { kind: 'addParticipant', name: ' A ' }],
    ['空には', ['A -> B'], rename('A', ' ')],
    ['引用符', ['A -> B'], rename('A', 'a"b')],
    ['何行にも', ['participant A [', 'x', ']', 'A -> B'], rename('A', 'C')],
    ['3 行目が A を指している', ['A -> B', 'A ~~ B'], rename('A', 'C')],
    ['最後の参加者', ['A -> A'], remove('A')],
    ['3 行目は、ほかの参加者にも', ['A -> B', 'note over A, B : x'], remove('A')],
    ['ほかの参加者を作っている', ['A -> B', 'A -> C **', 'B -> C'], remove('A')],
    ['活性が変わって', ['A -> B ++', 'B -> C --'], remove('C')],
  ])('%s と断る', (reason, lines, op) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

// @verifies SPEC-SEQ-013 SPEC-SEQ-014 SPEC-SEQ-015 SPEC-SEQ-016
describe('UT-EDITMESSAGE メッセージの書き換え', () => {
  const add = (before: number | null, from = 'A', to = 'B'): SequenceOperation => ({
    ...{ kind: 'addMessage', from, to, before },
  });
  const text = (messageId: string, written: string): SequenceOperation => ({
    ...{ kind: 'setMessageText', messageId, text: written },
  });
  const remove = (messageId: string): SequenceOperation => ({ kind: 'removeMessage', messageId });
  test.each<Case>([
    [
      '最後に足す',
      ['A -> B', 'alt x', '  B -> A', 'end', ''],
      add(null),
      ['A -> B', 'alt x', '  B -> A', 'end', 'A -> B', ''],
    ],
    [
      'コメントの上に、字下げをそろえて足す',
      ['A -> B', 'alt x', "  ' 返す", '  B -> A', 'end'],
      add(4),
      ['A -> B', 'alt x', '  A -> B', "  ' 返す", '  B -> A', 'end'],
    ],
    [
      '枠の仕切りと終わりの前では、中にそろえる',
      ['A -> B', 'alt x', '  B -> A', 'else', 'end'],
      add(5),
      ['A -> B', 'alt x', '  B -> A', 'else', '  A -> B', 'end'],
    ],
    [
      '参加者の順が変わるなら、先に宣言する',
      ['A -> B', 'B -> C'],
      add(1, 'C', 'A'),
      ['participant A', 'participant B', 'participant C', 'C -> A', 'A -> B', 'B -> C'],
    ],
    ['文を変える', ['A->B:  x : y  '], text('m0', 'z'), ['A->B:  z  ']],
    [
      '文を足す',
      ['A -> B #red ', 'A -> B'],
      text('m0', 'a\nb'),
      ['A -> B #red : a\\nb ', 'A -> B'],
    ],
    ['文を消す', ['A -> B ++  : x'], text('m0', ' '), ['A -> B ++']],
    ['return の文を変える', ['A -> B', 'return x'], text('m1', 'y'), ['A -> B', 'return y']],
    ['return に文を足す', ['A -> B', 'return'], text('m1', 'y'), ['A -> B', 'return y']],
    [
      '付いたメモも一緒に消し、参加者は残す',
      ['A -> B', 'note right : x', "' 残す", 'B -> C'],
      remove('m0'),
      ['participant A', 'participant B', 'participant C', "' 残す", 'B -> C'],
    ],
    [
      '次の & を外して、ほかのメッセージと並ばないようにする',
      ['A -> B', 'A -> B', '& B -> A', '& A -> A'],
      remove('m1'),
      ['A -> B', 'B -> A', '& A -> A'],
    ],
    [
      '& を外した行が、残った行と同じになってもよい',
      ['participant C', 'A -> B', 'B -> C', '& A -> B'],
      remove('m1'),
      ['participant C', 'A -> B', 'A -> B'],
    ],
    ['return を消すと、活性は続く', ['A -> B ++', 'return x'], remove('m1'), ['A -> B ++']],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each([
    ['A->B', 'lost', 'A->x B'],
    ['A<-B : x', 'lost', 'A x<-B : x'],
    ['A -[#red]> B', 'dotted', 'A -[#red]-> B'],
    ['A <--- B', 'openDotted', 'A <<-- B'],
    ['A ->o B ++', 'both', 'A <-> B ++'],
    ['A x<- B', 'solid', 'A <- B'],
    ['A <<-- B', 'both', 'A <-> B'],
    ['[-> A', 'open', '[->> A'],
  ] as const)('%s の矢印を %s にすると %s', (line, arrow, expected) => {
    const op: SequenceOperation = { kind: 'setArrow', messageId: 'm0', arrow };
    const plan = planSequenceEdit(uml([line]), op);
    if (!plan.ok) throw new Error(plan.reason.ja);
    expect(plan.source).toBe(uml([expected]));
    expect(arrowKindOf(plan.sequence.items.find((i) => i.kind === 'message') as Message)).toBe(
      arrow,
    );
  });

  test.each<readonly [string, readonly string[], SequenceOperation]>([
    ['3 行目で終えている', ['A -> B ++', 'return'], remove('m0')],
    ['2 行目の create', ['create C', 'A -> C'], remove('m0')],
    ['return の矢印', ['A -> B', 'return'], { kind: 'setArrow', messageId: 'm1', arrow: 'lost' }],
    [SEQUENCE_UNEXPECTED.ja, ['create C', 'A -> C'], add(2, 'A', 'A')],
    ['本文にありません', ['A -> B'], remove('m9')],
  ])('%s と断る', (reason, lines, op) => {
    expect(refusal(lines, op)).toContain(reason);
  });

  it('改行の種類を保つ', () => {
    const plan = planSequenceEdit('@startuml\r\nA -> B\r\n@enduml', add(null));
    expect(plan.ok && plan.source).toBe('@startuml\r\nA -> B\r\nA -> B\r\n@enduml');
  });
});

// @verifies SPEC-SEQ-009 SPEC-SEQ-018 SPEC-SEQ-019
describe('UT-EDITORDER 並べ替え', () => {
  const participant = (id: string, before: string | null): SequenceOperation => ({
    ...{ kind: 'moveParticipant', id, before },
  });
  const message = (messageId: string, before: number | null): SequenceOperation => ({
    ...{ kind: 'moveMessage', messageId, before },
  });
  const boxed = [
    'participant A',
    'box x',
    '  actor B',
    '  participant C',
    'end box',
    'participant D',
  ];
  test.each<Case>([
    [
      '宣言の行を動かす',
      ["' 人", 'actor A #red', 'participant B [', 'x', ']', 'participant C', 'A -> B'],
      participant('B', 'A'),
      ["' 人", 'participant B [', 'x', ']', 'actor A #red', 'participant C', 'A -> B'],
    ],
    [
      '宣言がなければ、新しい順で宣言する',
      ['A -> B', 'B -> C'],
      participant('A', null),
      ['participant B', 'participant C', 'participant A', 'A -> B', 'B -> C'],
    ],
    [
      '一部だけ宣言してあれば、残りを足す',
      ['actor A', 'A -> B', 'B -> C'],
      participant('C', 'A'),
      ['participant C', 'actor A', 'A -> B', 'B -> C'],
    ],
    [
      '囲みの前へ',
      boxed,
      participant('D', 'B'),
      [boxed[0], boxed[5], ...boxed.slice(1, 5)] as string[],
    ],
    ['囲みを越えて右端へ', boxed, participant('A', null), [...boxed.slice(1), 'participant A']],
    [
      '囲みの中で',
      boxed,
      participant('B', 'D'),
      ['participant A', 'box x', '  participant C', '  actor B', 'end box', 'participant D'],
    ],
    ['同じ所なら変えない', boxed, participant('A', 'B'), boxed],
    [
      '付いたメモ・活性・コメントごと動かす',
      ['A -> B', "' 二", 'B -> C', 'note left : x', 'activate C', 'deactivate C', 'C -> A', ''],
      message('m1', null),
      [
        ...['participant A', 'participant B', 'participant C'],
        ...[
          'A -> B',
          'C -> A',
          "' 二",
          'B -> C',
          'note left : x',
          'activate C',
          'deactivate C',
          '',
        ],
      ].slice(3),
    ],
    [
      '参加者の順が変わるなら、宣言して保つ',
      ["' 見出し", 'A -> B', 'B -> C'],
      message('m1', 2),
      ['participant A', 'participant B', 'participant C', "' 見出し", 'B -> C', 'A -> B'],
    ],
    [
      '& で並べたものは、まとめて動かす',
      ['A -> B : 1', 'A -> B : 2', '& B -> A : 3'],
      message('m2', 1),
      ['A -> B : 2', '& B -> A : 3', 'A -> B : 1'],
    ],
    [
      'create の行も一緒に動かす',
      ['A -> B', 'create C', 'A -> C', 'B -> A'],
      message('m1', null),
      ['A -> B', 'B -> A', 'create C', 'A -> C'],
    ],
    [
      '付いたメモの行を指しても、次に残る文の前へ動かす',
      ['A -> A', 'note left : x', 'note over A : y', 'activate A'],
      message('m0', 2),
      ['A -> A', 'note left : x', 'activate A', 'note over A : y'],
    ],
    [
      '枠を丸ごと越える',
      ['A -> B : 1', 'alt x', '  B -> A', 'end'],
      message('m0', null),
      ['participant A', 'participant B', 'alt x', '  B -> A', 'end', 'A -> B : 1'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<readonly [string, readonly string[], SequenceOperation]>([
    ['3 行目の box', boxed, participant('A', 'C')],
    ['3 行目の box', boxed, participant('B', null)],
    ['order で', ['participant A order 2', 'A -> B'], participant('A', 'B')],
    ['何か所も', ['participant A', 'participant B', 'participant A'], participant('A', 'B')],
    ['より後に宣言', ['A -> B', 'participant C'], participant('C', 'A')],
    ['3 行目からの枠', ['A -> B', 'alt x', 'B -> A', 'end'], message('m0', 4)],
    ['2 行目からの枠', ['alt x', 'B -> A', 'else', 'A -> B', 'end'], message('m0', 5)],
    ['2 行目の活性', ['A -> B ++', 'B -> C', 'B --> A --'], message('m1', null)],
    ['2 行目の活性', ['A -> B ++', 'B -> C', 'return'], message('m0', 4)],
    ['3 行目の活性', ['A -> B', 'create C', 'A -> C', 'C -> A'], message('m2', 2)],
    [SEQUENCE_UNEXPECTED.ja, ['A -> B', 'create C', 'A -> C', 'C -> A'], message('m2', 3)],
  ])('%s と断る', (reason, lines, op) => {
    expect(refusal(lines, op)).toContain(reason);
  });

  it('動かしたメッセージの、新しい番号を返す', () => {
    const plan = planSequenceEdit(uml(['A -> B', 'A -> B', 'A -> B']), message('m0', 3));
    expect(plan.ok && plan.movedTo).toBe('m1');
  });
});

/** 安全のための検査に頼らなくても、書き換えの計算そのものが正しいこと。 */
// @verifies SPEC-SAFE-001 SPEC-SAFE-002 SPEC-SEQ-008 SPEC-SEQ-013
describe('UT-SEQANYEDIT でたらめな操作', () => {
  it('続けて操作しても、触っていない行を変えず、理由の分からない断り方をほとんどしない', async () => {
    const counts = new Map<string, { ok: number; unexpected: number }>();
    // 断る割合が揺れて落ちないように、メッセージの操作を多くする
    const kind = fc.constantFrom(0, 1, 2, 3, 9, 4, 4, 4, 5, 6, 7, 7, 7, 8, 8, 8);
    const seed = fc.tuple(kind, fc.nat(), fc.nat(), fc.nat());
    const start = fc.constantFrom([], ['A -> B'], ['A -> B', 'B -> C']);
    const text = fc.constantFrom("' コメント", '  ', 'skinparam x 1');
    await fc.assert(
      fc.property(
        start,
        fc.array(fc.oneof({ weight: 8, arbitrary: sequenceLine }, text), { maxLength: 12 }),
        fc.array(seed, { minLength: 1, maxLength: 5 }),
        (messages, lines, seeds) => {
          let source = uml(['participant A', ...messages, ...lines]);
          for (const s of seeds) {
            const read = readDiagram(source);
            if (read.kind !== 'sequence') throw new Error('シーケンス図でなくなった');
            const op = operationFor(read.sequence, s);
            const plan = planSequenceEdit(source, op);
            const count = counts.get(op.kind) ?? { ok: 0, unexpected: 0 };
            counts.set(op.kind, count);
            if (!plan.ok) {
              if (plan.reason === SEQUENCE_UNEXPECTED) count.unexpected++;
              continue;
            }
            count.ok++;
            const [before, after] = [source.split('\n'), plan.source.split('\n')];
            if (op.kind === 'addMessage' || op.kind === 'addParticipant')
              expect(isInside(before, after)).toBe(true);
            else if (op.kind === 'setMessageText' || op.kind === 'setArrow')
              expect(before.filter((l, i) => l !== after[i]).length).toBeLessThanOrEqual(1);
            else if (op.kind.startsWith('move')) {
              const added = [...after];
              for (const line of before) added.splice(added.indexOf(line), 1);
              expect(added.length).toBe(after.length - before.length);
              expect(added.filter((l) => !/^(participant|actor|queue) /.test(l))).toEqual([]);
            } else if (op.kind.startsWith('remove')) {
              // 並ぶ相手を消すと、`&` が外れる。それと、足した宣言のほかは、元の行のまま残る
              const rows = (lines: readonly string[]) => lines.map((l) => l.replace(/^& /, ''));
              const kept = after.filter((l) => !l.startsWith('participant'));
              expect(isInside(rows(kept), rows(before))).toBe(true);
            }
            source = plan.source;
          }
        },
      ),
      { numRuns: 1500 },
    );
    expect(counts.size).toBe(10);
    for (const [kind, { ok, unexpected }] of counts) {
      expect(ok, kind).toBeGreaterThan(50);
      // 閉じていない囲みなどでは、理由を言い当てられないことがある
      expect(unexpected / (ok + unexpected), kind).toBeLessThan(0.2);
    }
  });
});

/** `part` の行が、順番どおりに `whole` の中にあるか */
function isInside(part: readonly string[], whole: readonly string[]) {
  let at = 0;
  for (const line of whole) if (line === part[at]) at++;
  return at === part.length;
}

type Sequence = Extract<ReturnType<typeof readDiagram>, { kind: 'sequence' }>['sequence'];
function operationFor(
  { participants, items }: Sequence,
  seed: readonly number[],
): SequenceOperation {
  const [kind = 0, a = 0, b = 0, c = 0] = seed;
  const id = participants[a % participants.length]?.id ?? '';
  const to = participants[b % participants.length]?.id ?? '';
  const name = ['New', '新しい 名前', 'x', 'end', 'A'][c % 5] ?? '';
  const messages = items.filter((i): i is Message => i.kind === 'message');
  const messageId = messages[a % Math.max(1, messages.length)]?.id;
  if (kind === 0 || (kind > 3 && kind < 9 && !messageId)) return { kind: 'addParticipant', name };
  if (kind === 1) return { kind: 'renameParticipant', id, name };
  if (kind === 2)
    return {
      kind: 'setShape',
      id,
      shape: (['actor', 'queue', 'participant'] as const)[c % 3] ?? 'actor',
    };
  if (kind === 3) return { kind: 'removeParticipant', id };
  const rows = [...items.filter((i) => i.kind !== 'life').map((i) => i.line), null];
  if (kind === 8)
    return {
      kind: 'moveMessage',
      messageId: messageId ?? '',
      before: rows[c % rows.length] ?? null,
    };
  if (kind === 9) return { kind: 'moveParticipant', id, before: c % 3 === 0 ? null : to };
  if (kind === 4) {
    return { kind: 'addMessage', from: id, to, before: rows[c % rows.length] ?? null };
  }
  if (kind === 5) {
    const arrow = (['solid', 'dotted', 'open', 'openDotted', 'lost', 'both'] as const)[c % 6];
    return { kind: 'setArrow', messageId: messageId ?? '', arrow: arrow ?? 'solid' };
  }
  if (kind === 6)
    return {
      kind: 'setMessageText',
      messageId: messageId ?? '',
      text: ['', '新しい', 'a: b'][c % 3] ?? '',
    };
  return { kind: 'removeMessage', messageId: messageId ?? '' };
}
