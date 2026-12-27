import * as fc from 'fast-check';
import { describe, expect, it, test } from 'vitest';
import { readDiagram } from '../read-diagram.ts';
import { activityLines } from '../testing/random-activity.ts';
import type { ActivityBody, ActivityIR } from './ir.ts';

const uml = (lines: readonly string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
function read(...lines: string[]): ActivityIR {
  const diagram = readDiagram(uml(lines));
  if (diagram.kind !== 'activity') throw new Error('アクティビティ図とみなされない');
  return diagram.activity;
}

/** 読んだものを、短く書き表す */
function outline({ steps, tail }: ActivityBody): string {
  const all = steps.map((s): string => {
    const arrow = s.arrow ? `-${s.arrow.text.join('|')}>` : '';
    const notes = s.notes.map((n) => `{${n.side[0]}:${n.text.join('|')}}`).join('');
    const shape = () => {
      switch (s.kind) {
        case 'action':
          return `${s.text.join('|')}${s.shape === ';' ? '' : s.shape}`;
        case 'connector':
        case 'note':
          return `${s.kind}(${s.text.join('|')})`;
        case 'if':
          return `if[${s.branches.map((b) => `${b.lead}/${b.test ?? '-'}/${b.label}: ${outline(b.body)}`).join('; ')}]`;
        case 'switch':
          return `switch(${s.test})[${s.branches.map((b) => `${b.label}: ${outline(b.body)}`).join('; ')}]`;
        case 'while':
        case 'repeat':
          return `${s.kind}(${s.test ?? '-'}/${s.yes}/${s.no}/${s.backward ?? '-'})[${outline(s.body)}]`;
        case 'fork':
        case 'split':
          return `${s.kind}${s.isMerge ? '+' : ''}(${s.label})[${s.bodies.map(outline).join('; ')}]`;
        case 'group':
          return `group(${s.label})[${outline(s.body)}]`;
        default:
          return s.kind;
      }
    };
    return arrow + shape() + notes;
  });
  return [...all, ...(tail ? [`-${tail.text.join('|')}>`] : [])].join(' ');
}

// @verifies SPEC-ACT-001
describe('UT-ACTKIND 図の見分け', () => {
  // どれも PlantUML で確かめた
  test.each([
    ['activity', 'start'],
    ['activity', ':A;'],
    ['activity', ':A\nB;'],
    ['activity', 'if (x) then (y)\nendif'],
    ['activity', '|L|\n:A;'],
    ['activity', 'fork\n:A;\nend fork'],
    ['activity', 'package P {\n:A;\n}'],
    ['activity', 'skinparam x 1\n:A;'],
    ['class', 'A : x'],
    ['class', 'package P {\nclass A\n}'],
    ['sequence', 'A -> B : :x;'],
    ['sequence', 'group g\nA -> B\nend'],
    ['state', '[*] --> A'],
  ])('%s: %s', (kind, text) => {
    expect(readDiagram(uml([text])).kind).toBe(kind);
  });

  it('ほかの図と混ざった本文は、アクティビティ図とみなさない', () => {
    for (const line of ['class B', 'A -> B', 'state B', '[C]', '(use case)'])
      expect(readDiagram(uml([':A;', line])).kind, line).not.toBe('activity');
  });

  it('書きかけの行があっても、アクティビティ図のまま', () => {
    const { undrawn, body } = read('start', ':B;', 'endif', 'if (x', ':A');
    expect(undrawn).toEqual([3, 4, 5].map((line) => ({ line, what: 'unreadable' })));
    expect(outline(body)).toBe('start B');
  });

  it('古い書き方には、理由を出す', () => {
    for (const lines of [['(*) --> "A"'], ['"A" --> B', 'B --> (*)'], ['(*top) -> A']]) {
      const diagram = readDiagram(uml(["' c", ...lines]));
      const problems = diagram.kind === 'class' ? diagram.graph.problems : [];
      expect(problems[0]?.message.ja).toContain('古い書き方');
    }
  });
});

// @verifies SPEC-ACT-002 SPEC-ACT-003 SPEC-ACT-004 SPEC-ACT-005 SPEC-ACT-007
describe('UT-ACTREAD アクティビティ図の読み取り', () => {
  // どれも PlantUML で確かめた
  test.each([
    [
      '処理と終わり方',
      ['start', ':A;', ':B', 'C|', '- D', '(X)', 'detach', 'end'],
      'start A B|C| D connector(X) kill end',
    ],
    ['色と飾り', ['#red:A;', ':**B**; <<input>>', '#blue:(C)'], 'A B connector(C)'],
    ['箱の形', [':A<', ':B>', ':C/', ':D]', ':E}'], 'A< B> C/ D] E}'],
    [
      '線の文',
      [':A;', '->x;', ':B;', '-[#red,dashed]-> y', 'z;', ':C;', '->', ':D;'],
      'A -x>B -y|z>C ->D',
    ],
    ['枝の終わりの線', ['if (a) then', ':A;', '->x;', 'endif'], 'if[/a/: A -x>]'],
    [
      '分岐',
      [
        'if (a (b)) then (c)',
        ':A;',
        '(n) elseif (d) is (e) then',
        ':B;',
        'else (f)',
        'stop',
        'end if',
      ],
      'if[/a (b)/c: A; n/d/e: B; /-/f: stop]',
    ],
    ['何行にもわたる条件', ['if (a', 'b) then (c)', 'endif'], 'if[/a,b/c: ]'],
    ['switch', ['switch (a)', 'case (1)', ':A;', 'case (2)', 'endswitch'], 'switch(a)[1: A; 2: ]'],
    [
      'while',
      ['while (a) is (b)', ':A;', 'backward:C;', 'endwhile (d)', ':B;'],
      'while(a/b/d/C)[A] B',
    ],
    [
      'repeat',
      ['repeat', ':A;', 'break', 'repeat while (a) is (b) not (c)'],
      'repeat(a/b/c/-)[A break]',
    ],
    ['始めの処理のある repeat', ['repeat :S;', ':A;', 'repeat while (a)'], 'repeat(a///-)[A]'],
    ['並行', ['fork', ':A;', 'fork again', ':B;', 'end fork {or}'], 'fork({or})[A; B]'],
    ['ひし形で合わせる並行', ['fork', 'forkagain', ':B;', 'end merge'], 'fork+()[; B]'],
    ['split', ['split', ':A;', 'split again', 'endsplit'], 'split()[A; ]'],
    [
      '囲み',
      ['partition #red "P Q" {', ':A;', '}', 'group G', ':B;', 'end group'],
      'group(P Q)[A] group(G)[B]',
    ],
    [
      'メモ',
      [
        'note right: a',
        'start',
        'note right: b',
        ':A;',
        'floating note left',
        'c',
        'd',
        'end note',
      ],
      'note(a) start{r:b} A{l:c|d}',
    ],
    ['分岐に付くメモ', ['if (a) then', 'endif', 'note: x'], 'if[/a/: ]{l:x}'],
    ['大文字', ['START', 'IF (a) then', 'ENDIF'], 'start if[/a/: ]'],
    ['閉じていない囲み', ['start', 'while (a)', 'fork', ':A;'], 'start while(a///-)[fork()[A]]'],
  ])('%s', (_, lines, expected) => {
    const { body, undrawn } = read(...lines);
    expect(outline(body)).toBe(expected);
    expect(undrawn).toEqual([]);
  });

  it('何行目から何行目までかを覚える', () => {
    const { steps } = read('start', 'if (a) then', ':A', 'B;', 'endif').body;
    expect(steps.map((s) => [s.line, s.endLine])).toEqual([
      [1, 1],
      [2, 5],
    ]);
  });

  it('正しい本文なら、どう入れ子にしても、すべての行を読む', async () => {
    await fc.assert(
      fc.property(activityLines({ hasLanes: true, hasBreaks: true }), (lines) => {
        expect(read(...lines).undrawn).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});

// @verifies SPEC-ACT-006
describe('UT-ACTLANE レーン', () => {
  it('現れた順に並べ、同じ名前なら同じレーンに戻る', () => {
    const { lanes, body } = read('|#pink|a| 客', ':A;', '|b|', ':B;', '| a |', ':C;');
    expect(lanes).toEqual([
      { name: 'a', label: ['客'] },
      { name: 'b', label: ['b'] },
    ]);
    expect(body.steps.map((s) => s.lane)).toEqual([0, 1, 0]);
  });

  it('処理の後ではじめて書いたレーンは、PlantUML と同じく読まない', () => {
    const { lanes, undrawn } = read('start', '|a|', ':A;');
    expect(lanes).toEqual([]);
    expect(undrawn).toEqual([{ line: 2, what: 'unreadable' }]);
  });
});

// @verifies SPEC-ACT-008
describe('UT-ACTUNDRAWN 図に出さない行', () => {
  it('種類と行番号で知らせる', () => {
    const { undrawn } = read(
      ...[
        'title t',
        'legend',
        'x',
        'end legend',
        "' c",
        'start',
        'label L',
        'endif',
        'else',
        'goto L',
      ],
    );
    expect(undrawn).toEqual([
      { line: 7, what: 'other' },
      { line: 8, what: 'unreadable' },
      { line: 9, what: 'unreadable' },
      { line: 10, what: 'other' },
    ]);
  });

  it('長い行でも、すぐに読み終える', () => {
    const before = process.cpuUsage();
    const long = [
      '(',
      'if (',
      ')',
      ' then (',
      '- ',
      '#a:',
      '|a',
      'note ',
      'repeat while (',
    ].flatMap((part) =>
      ['', ':', 'if (', 'while (', 'partition '].map((h) => h + part.repeat(4900 / part.length)),
    );
    readDiagram(uml(['start', ...long]));
    const { user, system } = process.cpuUsage(before);
    expect((user + system) / 1000).toBeLessThan(1000);
  });
});
