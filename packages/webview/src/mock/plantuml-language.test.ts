import { readFileSync } from 'node:fs';
import { classHighlighter, highlightTree } from '@lezer/highlight';
import { describe, expect, it } from 'vitest';
import { plantuml } from './plantuml-language.ts';

/** 色の付く部分を、`種類:文字` で並べる */
function colored(...lines: string[]) {
  const source = lines.join('\n');
  const found: string[] = [];
  highlightTree(plantuml.parser.parse(source), classHighlighter, (from, to, style) => {
    found.push(`${style.replace('tok-', '')}:${source.slice(from, to)}`);
  });
  return found;
}
const keywords = (...lines: string[]) =>
  colored(...lines)
    .filter((c) => c.startsWith('keyword:'))
    .map((c) => c.slice('keyword:'.length));

// @verifies SPEC-SYNC-007
describe('UT-COLOR コードの色分け', () => {
  it('キーワード・文字列・コメントを見分ける', () => {
    expect(
      colored('@startuml', "' class A", 'abstract class "顧客 台帳" as A extends B', '@enduml'),
    ).toEqual([
      'keyword:@startuml',
      "comment:' class A",
      'keyword:abstract',
      'keyword:class',
      'string:"顧客 台帳"',
      'keyword:as',
      'keyword:extends',
      'keyword:@enduml',
    ]);
  });

  it('行の途中と、何行にもわたるコメントを見分ける', () => {
    expect(colored("class A /' 途中 '/ as B", "/' class C", "class D '/", 'class E')).toEqual([
      'keyword:class',
      "comment:/' 途中 '/",
      'keyword:as',
      "comment:/' class C",
      "comment:class D '/",
      'keyword:class',
    ]);
    // 行の途中の ' は、コメントではない
    expect(colored("A -> B : it's")).toEqual([]);
  });

  it('自由に書いた文と、キーワードと同じ名前には、色を付けない', () => {
    expect(
      colored(
        ...['A -> B : start "the" class', 'start -> stop', '+note : String', 'end : int', 'stop()'],
        ...['[class] --> (if)', ':start', 'the class;', 'component C [', 'note left', ']'],
      ),
    ).toEqual(['keyword:component']);
    expect(keywords('title class A', 'alt if then', 'loop end')).toEqual(['title', 'alt', 'loop']);
  });

  it('何行にもわたるメモの中は色を付けず、終わりから元に戻す', () => {
    const body = ['class A', '', 'end'];
    expect(keywords('note left of A::b', ...body, 'end note', 'class B')).toEqual(
      words('note left of end note class'),
    );
    expect(keywords('legend right', ...body, 'endlegend', 'stop')).toEqual(
      words('legend right endlegend stop'),
    );
    for (const line of ['note right : x', 'note "x" as N'])
      expect(keywords(line, 'class A').at(-1), line).toBe('class');
    // 閉じ忘れても、図の終わりには色が付く
    expect(keywords('note left', 'class A', '@enduml')).toEqual(['note', 'left', '@enduml']);
  });

  it('図の種類ごとのキーワードを見分ける', () => {
    const cases: [string, string][] = [
      ['if (在庫が if ある？) then (はい)', 'if then'],
      ['repeat while (足りる？) is (いいえ) not (はい)', 'repeat while is not'],
      ['fork again', 'fork again'],
      ['[Web アプリ] as Web', 'as'],
      ['participant "注文 API" as Api order 2', 'participant as order'],
      ['state 判定 <<choice>>', 'state'],
      ['hide empty description', 'hide empty'],
      ['!include a.puml', '!include'],
      ['left to right direction', 'left to right direction'],
    ];
    for (const [line, expected] of cases) expect(keywords(line), line).toEqual(words(expected));
  });

  it('すべての見本で、見本のとおりに終わりまで読む', () => {
    for (const name of ['order', 'sequence', 'activity', 'state', 'component']) {
      const source = readFileSync(
        new URL(`../../../../examples/${name}.puml`, import.meta.url),
        'utf8',
      );
      const found = keywords(...source.trimEnd().split(/\r?\n/));
      expect([found[0], found.at(-1)], name).toEqual(['@startuml', '@enduml']);
    }
  });
});

function words(text: string) {
  return text.split(' ');
}
