import * as fc from 'fast-check';
import { describe, expect, it, test } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { activityLines, activityOperationFor } from '../testing/random-activity.ts';
import {
  ACTIVITY_UNEXPECTED,
  type ActivityOperation,
  type NewStep,
  planActivityEdit,
} from './edit.ts';
import { layoutActivity } from './layout.ts';
import { activityText } from './parts.ts';

const uml = (lines: readonly string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
function edit(lines: readonly string[], op: ActivityOperation): string[] {
  const plan = planActivityEdit(uml(lines), op);
  if (!plan.ok) throw new Error(plan.reason.ja);
  return plan.source.split('\n').slice(1, -2);
}
function refusal(lines: readonly string[], op: ActivityOperation): string {
  const plan = planActivityEdit(uml(lines), op);
  return plan.ok ? `通った: ${plan.source}` : plan.reason.ja;
}
type Case = readonly [string, readonly string[], ActivityOperation, readonly string[]];
type Refused = readonly [string, readonly string[], ActivityOperation, string];
const add = (at: string | null, stepKind: NewStep = 'action', text = '新') =>
  ({ kind: 'addStep', at, stepKind, text }) as const;
const write = (id: string, text: string) => ({ kind: 'setText', id, text }) as const;
const remove = (step: number) => ({ kind: 'removeStep', step }) as const;
const unwrap = (step: number) => ({ kind: 'unwrapStep', step }) as const;
const branch = (step: number, text = '新') => ({ kind: 'addBranch', step, text }) as const;
const cut = (step: number, n: number) => ({ kind: 'removeBranch', step, branch: n }) as const;

// @verifies SPEC-ACT-010
describe('UT-ACTADD 処理を足す', () => {
  test.each<Case>([
    [
      '処理の次に、付いたメモの後へ足す',
      ['start', ':A;', 'note right : x', '-> 文;', ':B;'],
      add('a1'),
      ['start', ':A;', 'note right : x', ':新;', '-> 文;', ':B;'],
    ],
    [
      '終わりの印の前に足す',
      ['start', "' コメント", ':A;', 'stop'],
      add(null),
      ['start', "' コメント", ':A;', ':新;', 'stop'],
    ],
    [
      '枝の始まりに、中の字下げに合わせて足す',
      ['if (a) then (b)', '    :A;', 'endif'],
      add('b0.0'),
      ['if (a) then (b)', '    :新;', '    :A;', 'endif'],
    ],
    [
      '空の枝では、字下げする',
      ['start', 'if (a) then (b)', 'else (c)', 'endif'],
      add('b1.1'),
      ['start', 'if (a) then (b)', 'else (c)', '  :新;', 'endif'],
    ],
    [
      'まとまりの次に足す',
      ['while (a)', ':A;', 'endwhile'],
      add('a0'),
      ['while (a)', ':A;', 'endwhile', ':新;'],
    ],
    [
      'レーンは、選んだ所に合わせる',
      ['|a|', ':A;', '|b|', ':B;'],
      add('a0'),
      ['|a|', ':A;', ':新;', '|b|', ':B;'],
    ],
    [
      '分岐を足す',
      ['  :A;'],
      add('a0', 'if'),
      ['  :A;', '  if (新) then (yes)', '  else (no)', '  endif'],
    ],
    [
      '繰り返しを足す',
      [':A;'],
      add('a0', 'while'),
      [':A;', 'while (新) is (yes)', 'endwhile (no)'],
    ],
    ['並行を足す', [':A;'], add('a0', 'fork'), [':A;', 'fork', '  :新;', 'fork again', 'end fork']],
    [
      '枝の終わりで終了する',
      ['if (a) then', ':A;', 'endif'],
      add('a1', 'stop'),
      ['if (a) then', ':A;', 'stop', 'endif'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['流れが終わった次', ['start', 'stop'], add('a1'), 'stop で流れが終わる'],
    ['途中での終了', [':A;', ':B;'], add('a0', 'stop'), '後に処理が続く'],
    ['閉じていないまとまり', ['start', 'fork', ':A;'], add('a1'), '3 行目から始まる'],
    ['空の文', [':A;'], add('a0', 'action', ' '), '文を入れて'],
    ['ない所', [':A;'], add('a9'), '足す所が'],
  ])('断る: %s', (_, lines, op, reason) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

// @verifies SPEC-ACT-011
describe('UT-ACTTEXT 文を変える', () => {
  const branches = ['if (a) then (b)', '(c) elseif (d) then (e)', 'else (f)', 'endif'];
  const at = (n: number, line: string) => branches.map((l, i) => (i === n ? line : l));
  test.each<Case>([
    ['処理の文', [': A  ;'], write('0.text', 'x;y'), [': x;y  ;']],
    ['色や形は残す', ['#red:A|'], write('0.text', 'x'), ['#red:x|']],
    [
      '何行もの文は、行と字下げを残す',
      [':一', '  二', '  三;'],
      write('0.text', '一\\n二\\n四\\n五'),
      [':一', '  二', '  四', '  五;'],
    ],
    ['分岐の条件', branches, write('0.test0', 'x (y)'), at(0, 'if (x (y)) then (b)')],
    ['分岐の文', branches, write('0.label0', 'x'), at(0, 'if (a) then (x)')],
    ['分岐の文を消す', branches, write('0.label0', ''), at(0, 'if (a) then')],
    ['elseif の条件', branches, write('0.test1', 'x'), at(1, '(c) elseif (x) then (e)')],
    ['elseif へ来る線の文', branches, write('0.lead1', 'x'), at(1, '(x) elseif (d) then (e)')],
    ['elseif へ来る線の文を消す', branches, write('0.lead1', ''), at(1, 'elseif (d) then (e)')],
    ['else の文を消す', branches, write('0.label2', ''), at(2, 'else')],
    [
      'まだない分岐の文',
      ['if (a) then', 'elseif (b)', 'else', 'endif'],
      write('0.label0', 'x'),
      ['if (a) then (x)', 'elseif (b)', 'else', 'endif'],
    ],
    [
      'then のない条件',
      ['if (a) then', 'elseif (b)', 'else', 'endif'],
      write('0.label1', 'x'),
      ['if (a) then', 'elseif (b) then (x)', 'else', 'endif'],
    ],
    [
      'switch と case',
      ['switch (a)', 'case (b)', ':A;', 'endswitch'],
      write('0.label0', 'x'),
      ['switch (a)', 'case (x)', ':A;', 'endswitch'],
    ],
    [
      'while を抜ける線',
      ['while (a) is (b)', ':A;', 'endwhile'],
      write('0.no', 'x'),
      ['while (a) is (b)', ':A;', 'endwhile (x)'],
    ],
    [
      'repeat の条件',
      ['repeat', ':A;', 'repeat while (a) is (b) not (c)'],
      write('0.test', 'x'),
      ['repeat', ':A;', 'repeat while (x) is (b) not (c)'],
    ],
    [
      'repeat の戻る線を足す',
      ['repeat', ':A;', 'repeat while (a) not (c)'],
      write('0.yes', 'x'),
      ['repeat', ':A;', 'repeat while (a) is (x) not (c)'],
    ],
    ['線の文を変える', [':A;', '-> x ;', ':B;'], write('a0', 'y'), [':A;', '-> y ;', ':B;']],
    ['線の文を足す', [':A;', ':B;'], write('a0', 'y'), [':A;', '-> y;', ':B;']],
    ['線の文を消す', [':A;', '-> x;', ':B;'], write('a0', ''), [':A;', ':B;']],
    [
      '線の形は残す',
      [':A;', '-[dashed]-> x;', ':B;'],
      write('a0', ''),
      [':A;', '-[dashed]->', ':B;'],
    ],
    [
      '囲みの見出し',
      ['partition 囲み {', ':A;', '}'],
      write('0.text', 'x-y'),
      ['partition "x-y" {', ':A;', '}'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['処理の文を空にする', [':A;'], write('0.text', ''), '文を入れて'],
    ['何行にも書いた条件', ['if (a', 'b) then', ':A;', 'endif'], write('0.test0', 'x'), '何行にも'],
    ['記号と重なる文', branches, write('0.lead1', 'f(x)'), '書き方の記号'],
    ['次の処理がない線', ['start', ':A;'], write('a1', 'x'), 'ここから先に処理がない'],
  ])('断る: %s', (_, lines, op, reason) => {
    expect(refusal(lines, op)).toContain(reason);
  });

  it('図の線と箱の名前から、本文の文を引ける', () => {
    const read = readDiagram(uml(['start', ...branches, '-> g;', ':h;']));
    if (read.kind !== 'activity') throw new Error('アクティビティ図とみなされない');
    const { marks, wires } = layoutActivity(read.activity, (t) => t.length * 8);
    const textOf = (id: string | null | undefined) =>
      id ? (activityText(read.activity, id)?.written ?? null) : null;
    const tests = marks.filter((m) => m.mark === 'test' || m.mark === 'action');
    expect(tests.map((m) => textOf(m.part?.text))).toEqual(['a', 'd', 'h']);
    // 分かれる線の文は、図では角括弧で囲む
    for (const { label, flow } of wires)
      if (label) expect([`[${textOf(flow?.text)}]`, textOf(flow?.text)]).toContain(label.text[0]);
    // 本文に当たる所がないのは、elseif の枝を合わせた後の線だけ
    expect(wires.filter((w) => !w.flow)).toHaveLength(1);
  });
});

// @verifies SPEC-ACT-012
describe('UT-ACTBRANCH 枝を足し、消す', () => {
  const lines = ['if (a) then (b)', ':A;', 'elseif (c) then (d)', ':B;', 'else (e)', 'endif'];
  test.each<Case>([
    [
      'else がなければ足す',
      ['if (a) then (b)', ':A;', 'endif'],
      branch(0),
      ['if (a) then (b)', ':A;', 'else (no)', 'endif'],
    ],
    [
      'else があれば、その前に elseif を足す',
      lines,
      branch(0),
      [...lines.slice(0, 4), 'elseif (新) then (yes)', ...lines.slice(4)],
    ],
    [
      'case を足す',
      ['switch (a)', '  case (b)', ':A;', 'endswitch'],
      branch(0),
      ['switch (a)', '  case (b)', ':A;', '  case (新)', 'endswitch'],
    ],
    [
      '並行の枝を足す',
      ['split', ':A;', 'end split'],
      branch(0),
      ['split', ':A;', 'split again', 'end split'],
    ],
    ['途中の枝を消す', lines, cut(0, 1), [...lines.slice(0, 2), ...lines.slice(4)]],
    ['else を消す', lines, cut(0, 2), [...lines.slice(0, 4), 'endif']],
    [
      '並行の、はじめの枝を消す',
      ['fork', ':A;', 'fork again', ':B;', 'end fork'],
      cut(0, 0),
      ['fork', ':B;', 'end fork'],
    ],
    [
      '消した枝で切り替えたレーンは、後のために残す',
      ['|a|', 'if (x) then', ':A;', 'else', '|b|', ':B;', 'endif', ':C;'],
      cut(0, 1),
      ['|a|', 'if (x) then', ':A;', '|b|', 'endif', ':C;'],
    ],
  ])('%s', (_, before, op, expected) => {
    expect(edit(before, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['if のはじめの枝', lines, cut(0, 0), 'はじめの枝だけ'],
    ['最後の枝', ['fork', ':A;', 'end fork'], cut(0, 0), '最後の枝'],
    ['分岐でない処理', [':A;'], branch(0), '分岐と並行だけ'],
  ])('断る: %s', (_, before, op, reason) => {
    expect(refusal(before, op)).toContain(reason);
  });
});

// @verifies SPEC-ACT-013
describe('UT-ACTREMOVE 処理と分岐を消す', () => {
  test.each<Case>([
    [
      '線の文と、付いたメモも消す',
      ['start', '-> x;', ':A;', 'note right', 'y', 'end note', "' 残す", ':B;'],
      remove(1),
      ['start', "' 残す", ':B;'],
    ],
    [
      '分岐は、中ごと消す',
      ['start', 'if (a) then', ':A;', 'else', ':B;', 'endif', 'stop'],
      remove(1),
      ['start', 'stop'],
    ],
    [
      '流れの終わり方（kill や break）も消す',
      ['while (a)', ':A;', ':B;', 'break', 'endwhile'],
      remove(2),
      ['while (a)', ':A;', 'endwhile'],
    ],
    [
      '後の処理のレーンを変えない',
      ['|a|', ':A;', 'if (x) then', '|b|', ':B;', 'endif', ':C;'],
      remove(1),
      ['|a|', ':A;', '|b|', ':C;'],
    ],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['最後の処理', ['start'], remove(0), 'アクティビティ図とみなさなくなる'],
    ['閉じていないまとまり', ['start', 'fork', ':A;'], remove(1), '3 行目から始まる'],
    [
      '中に、図に出していないもの',
      ['start', 'fork', 'label x', ':A;', 'end fork'],
      remove(1),
      '4 行目に',
    ],
  ])('断る: %s', (_, lines, op, reason) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

// @verifies SPEC-ACT-015
describe('UT-ACTUNWRAP 囲みだけを消す', () => {
  test.each<Case>([
    [
      '中の処理を残し、字下げを直す',
      [
        'start',
        '-> 文;',
        'partition "囲み" {',
        '  :A;',
        '  if (a) then',
        '    :B;',
        '  endif',
        '}',
        'stop',
      ],
      unwrap(1),
      ['start', '-> 文;', ':A;', 'if (a) then', '  :B;', 'endif', 'stop'],
    ],
    [
      '囲みの終わりから出る線は、次の処理に入る線になる',
      ['partition P {', '  :A;', '  -> 文;', '}', ':B;'],
      unwrap(0),
      [':A;', '-> 文;', ':B;'],
    ],
    ['group と end group', ['group G', ':A;', 'end group', ':B;'], unwrap(0), [':A;', ':B;']],
    ['中が空なら、ただ消す', [':A;', 'partition P {', '}'], unwrap(1), [':A;']],
  ])('%s', (_, lines, op, expected) => {
    expect(edit(lines, op)).toEqual(expected);
  });

  test.each<Refused>([
    ['分岐', ['if (a) then', ':A;', 'endif'], unwrap(0), 'partition などの囲みだけ'],
    ['閉じていない囲み', [':A;', 'partition P {', ':B;'], unwrap(1), '3 行目から始まる'],
  ])('断る: %s', (_, lines, op, reason) => {
    expect(refusal(lines, op)).toContain(reason);
  });
});

const trimmed = (lines: readonly string[]) => lines.map((l) => l.trim());

/** `part` の行が、順番どおりに `whole` の中にあるか */
function isInside(part: readonly string[], whole: readonly string[]) {
  let at = 0;
  for (const line of whole) if (line === part[at]) at++;
  return at === part.length;
}

/** 安全のための検査に頼らなくても、書き換えの計算そのものが正しいこと。 */
// @verifies SPEC-SAFE-001 SPEC-SAFE-002 SPEC-ACT-010 SPEC-ACT-011 SPEC-ACT-012 SPEC-ACT-013
describe('UT-ACTANYEDIT でたらめな操作', () => {
  it('続けて操作しても、触っていない行を変えず、理由の分からない断り方をほとんどしない', async () => {
    const counts = new Map<string, { ok: number; unexpected: number }>();
    const wrong: string[] = [];
    const seed = fc.tuple(fc.nat(7), fc.nat(), fc.nat(), fc.nat());
    await fc.assert(
      fc.property(
        fc.boolean().chain((hasLanes) => activityLines({ hasLanes, hasBreaks: true })),
        fc.array(seed, { minLength: 1, maxLength: 4 }),
        (lines, seeds) => {
          let source = uml(lines);
          for (const s of seeds) {
            const read = readDiagram(source);
            if (read.kind !== 'activity') throw new Error('アクティビティ図でなくなった');
            const op = activityOperationFor(read.activity, s);
            const plan = planActivityEdit(source, op);
            const count = counts.get(op.kind) ?? { ok: 0, unexpected: 0 };
            counts.set(op.kind, count);
            if (!plan.ok) {
              if (plan.reason === ACTIVITY_UNEXPECTED) count.unexpected++;
              continue;
            }
            count.ok++;
            const [before, after] = [source.split('\n'), plan.source.split('\n')];
            const isRight =
              op.kind === 'setText'
                ? Math.abs(after.length - before.length) <= 2
                : op.kind.startsWith('add')
                  ? isInside(before, after)
                  : op.kind === 'unwrapStep'
                    ? isInside(trimmed(after), trimmed(before))
                    : isInside(after, before);
            if (!isRight) wrong.push(`${JSON.stringify(op)}\n${source}\n→\n${plan.source}`);
            source = plan.source;
          }
        },
      ),
      { numRuns: 800 },
    );
    expect(wrong[0]).toBeUndefined();
    expect(counts.size).toBe(6);
    for (const [kind, { ok, unexpected }] of counts) {
      expect(ok, kind).toBeGreaterThan(40);
      expect(unexpected / (ok + unexpected), kind).toBeLessThan(0.05);
    }
  });
});
