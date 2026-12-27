import { describe, expect, test } from 'vitest';
import { planEdit } from '../serializer/plan-edit.ts';
import { parse } from './parse.ts';

const uml = (body: string) => `@startuml\n${body}\n@enduml\n`;

// @verifies SPEC-VIEW-010 SPEC-SAFE-005
describe('UT-SEQUENCE シーケンス図との見分け', () => {
  // どちらの表も、PlantUML のサーバーに描かせて、図の種類を確かめたもの（2026-12-26）
  test.each([
    'A -> B',
    'A --> B',
    'A --> B : x',
    'A <- B',
    'A <-- B',
    'A -[#red]> B',
    'A ->> B',
    'A ->x B',
    'A ->o B',
    'A <-> B',
    'A <--> B',
    'A ---> B',
    'A -> A',
    'A.x --> B',
    '"A b" -> B',
    'A -[hidden]-> B',
    'A --> B #red',
    'A -> B\nhide empty members',
    'hide circle\nA --> B',
    'A --> B\nnote left of A : x',
    'A --> B\nskinparam classFontSize 10',
    'A --> B\n!pragma layout smetana',
  ])('シーケンス図とみなす: %j', (body) => {
    const { nodes, edges, problems } = parse(uml(body));
    expect(nodes).toEqual([]);
    expect(edges).toEqual([]);
    expect(problems[0]?.message.ja).toContain('シーケンス図');
  });

  test.each([
    'A ..> B',
    'A "1" --> "n" B',
    'A -- B',
    'A - B',
    'A -right-> B',
    'A --o B',
    'A *-- B',
    'A => B',
    'A --{ B',
    'A --# B',
    'A --> B\nleft to right direction',
    'package P {\nA --> B\n}',
    'A -> B\nA : +x',
    'A ..> B\nA -> C',
    'A -> B\nclass C',
    'A --> B\nremove @unlinked',
  ])('クラス図とみなす: %j', (body) => {
    const { edges, problems } = parse(uml(body));
    expect(problems).toEqual([]);
    expect(edges.length).toBeGreaterThan(0);
  });

  test('呼び出しの中身や、区切りのあるシーケンス図も見分け、その行を指す', () => {
    const body = [
      "' メモ",
      '== 準備 ==',
      'alt 成功',
      'Alice -> Bob ++ : 頼む',
      'Bob --> Alice : 返す',
      'else : 失敗',
      '[-> Alice',
      'end',
      'return : ok',
    ].join('\n');
    expect(parse(uml(body)).problems).toEqual([
      {
        line: 4,
        message: expect.objectContaining({ ja: expect.stringContaining('シーケンス図') }),
        diagram: 'sequence',
      },
    ]);
  });

  test('線のない書きかけや、メモの中の矢印では、断らない', () => {
    expect(parse(uml('')).problems).toEqual([]);
    expect(parse(uml('note "A -> B" as N')).problems).toEqual([]);
    expect(parse(uml("' A -> B")).problems).toEqual([]);
  });

  test('シーケンス図になってしまう操作は、理由を出して断る', () => {
    const plan = planEdit(uml('class A\nB --> C'), { kind: 'remove', nodeIds: ['A'], edgeIds: [] });
    expect(plan).toEqual({
      ok: false,
      reason: expect.objectContaining({ ja: expect.stringContaining('シーケンス図') }),
    });
  });
});
