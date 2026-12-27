import { describe, expect, test } from 'vitest';
import { layoutActivity } from './activity/layout.ts';
import { itemAt, placesOf } from './places.ts';
import { readDiagram } from './read-diagram.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');

/** `lines` は図のものから行へ、`at` は行から図のものへ。どちらの行も、`@startuml` を 0 行目とする */
function read(...lines: string[]) {
  const source = uml(...lines);
  const diagram = readDiagram(source);
  const places = placesOf(
    diagram.kind === 'activity'
      ? {
          kind: 'activity',
          activity: {
            ...diagram.activity,
            layout: layoutActivity(diagram.activity, (t) => t.length * 8),
          },
        }
      : diagram,
    source,
  );
  const name = (item: { kind: string; id: string } | null) => item && `${item.kind} ${item.id}`;
  return {
    kind: diagram.kind,
    lines: (wanted: string) =>
      places
        .filter((p) => name(p.item) === wanted)
        .flatMap((p) => p.lines.map(({ from, to }) => (from === to ? `${from}` : `${from}-${to}`))),
    at: (line: number) => name(itemAt(places, line)),
  };
}

// @verifies SPEC-SYNC-005 SPEC-SYNC-006
describe('UT-PLACES 図にあるものと、それを書いた行', () => {
  test('クラス図', () => {
    const { lines, at } = read(
      'package P {', // 1
      '  class A extends C {',
      '    +x', // 3
      '  }',
      '', // 5
      '  class B',
      '}', // 7
      'A --> B : 使う',
      'A : +y', // 9
      'note left of B',
      '  メモ', // 11
      'end note',
      'B --> D', // 13
      "' ただのコメント",
      "' @canvas-pos B 10 20", // 15
    );
    expect(lines('node A')).toEqual(['2-4', '9']);
    expect(lines('package P')).toEqual(['1']);
    expect(lines('edge A->B#0')).toEqual(['8']);
    // 宣言に書いた線は、その行。宣言のないクラスは、はじめに現れた行
    expect(lines('edge A->C#0')).toEqual(['2']);
    expect(lines('node D')).toEqual(['13']);
    expect([1, 2, 3, 4, 5, 6, 7].map(at)).toEqual([
      ...['package P', 'node A', 'node A', 'node A'],
      ...['package P', 'node B', 'package P'],
    ]);
    expect([8, 9, 11, 13, 14, 15].map(at)).toEqual([
      ...['edge A->B#0', 'node A', 'node B', 'edge B->D#0', null, 'node B'],
    ]);
  });

  test('シーケンス図', () => {
    const { kind, lines, at } = read(
      'participant A', // 1
      'A -> B : 頼む',
      'activate B', // 3
      '== 区切り ==',
      'B --> A : 返す', // 5
    );
    expect(kind).toBe('sequence');
    expect(lines('participant A')).toEqual(['1']);
    expect(lines('participant B')).toEqual(['2']);
    expect(lines('message m1')).toEqual(['5']);
    expect([1, 2, 3, 4, 5].map(at)).toEqual([
      ...['participant A', 'message m0', 'participant B', null, 'message m1'],
    ]);
  });

  test('状態遷移図', () => {
    const { kind, lines, at } = read(
      'state 親 {', // 1
      '  [*] --> 子',
      '  子 : 説明', // 3
      '',
      '}', // 5
      '親 --> 次',
      'note right of 親', // 7
      '  メモ',
      'end note', // 9
    );
    expect(kind).toBe('state');
    expect(lines('state 親')).toEqual(['1']);
    expect(lines('state 次')).toEqual(['6']);
    expect(lines('transition t1')).toEqual(['6']);
    expect([1, 2, 3, 4, 5, 6, 8].map((l) => at(l)?.replace(/^state .*(親|子)$/, '$1'))).toEqual([
      ...['親', 'transition t0', '子', '親', '親', 'transition t1', '親'],
    ]);
  });

  test('コンポーネント図', () => {
    const { kind, lines, at } = read(
      'node サーバー {', // 1
      '  [画面]',
      '', // 3
      '}',
      '[画面] --> DB : 読む', // 5
      'component 部品 [', // 6
      '  何行もの',
      ']', // 8
    );
    expect(kind).toBe('component');
    expect(lines('element サーバー')).toEqual(['1']);
    expect(lines('element 画面')).toEqual(['2']);
    expect(lines('element 部品')).toEqual(['6-8']);
    expect(lines('link l0')).toEqual(['5']);
    expect([1, 2, 3, 5, 7].map(at)).toEqual([
      ...['element サーバー', 'element 画面', 'element サーバー', 'link l0', 'element 部品'],
    ]);
  });

  test('アクティビティ図', () => {
    const { kind, lines, at } = read(
      'start', // 1
      ':長い',
      '処理;', // 3
      '-> 次へ;',
      'if (条件) then (はい)', // 5
      '  :甲;',
      'elseif (別) then (はい)', // 7
      '  :乙;',
      'else (いいえ)', // 9
      'endif',
      'fork', // 11
      '  :丙;',
      'fork again', // 13
      '  :丁;',
      'end fork', // 15
      'stop',
    );
    expect(kind).toBe('activity');
    expect(lines('step 1.text')).toEqual(['2-3']);
    expect(lines('flow a1')).toEqual(['4']);
    expect(lines('step 2.test0')).toEqual(['5']);
    expect(lines('step 5')).toEqual(['11', '13']);
    expect([1, 2, 3, 4, 5, 6, 7, 9, 10].map(at)).toEqual([
      ...['step 0', 'step 1.text', 'step 1.text', 'flow a1', 'step 2.test0', 'step 3.text'],
      ...['step 2.test1', 'flow 2.label2', 'step 2.test0'],
    ]);
    expect([11, 12, 13, 15, 16].map(at)).toEqual([
      ...['step 5', 'step 6.text', 'step 5', 'step 5', 'step 8'],
    ]);
  });

  test('図にしない線は、どちらからも指さない', () => {
    const { lines, at } = read('class A', 'class B', 'A -[hidden]-> B');
    expect(lines('edge A->B#0')).toEqual([]);
    expect(at(3)).toBeNull();
  });
});
