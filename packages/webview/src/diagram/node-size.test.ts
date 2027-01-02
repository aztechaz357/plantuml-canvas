import { parse } from '@canvext-for-plantuml/core';
import { describe, expect, it } from 'vitest';
import {
  captionOf,
  compartmentsOf,
  HEADER_HEIGHT,
  memberView,
  nodeSize,
  ROW_HEIGHT,
  STEREOTYPE_HEIGHT,
} from './node-size.ts';

const measure = (text: string) => text.length * 8;
const nodeOf = (...lines: string[]) => {
  const node = parse(['@startuml', ...lines, '@enduml'].join('\n')).nodes[0];
  if (!node) throw new Error('ノードがない');
  return node;
};
const sizeOf = (...lines: string[]) => nodeSize(nodeOf(...lines), measure);

// @verifies SPEC-VIEW-005
describe('UT-NODESIZE 箱の大きさ', () => {
  it('いちばん長い文字に合わせて広がる', () => {
    const long = sizeOf('class A {', '  +veryLongMethodName(argument : String) : void', '}');
    expect(long.width).toBeGreaterThan(sizeOf('class A').width);
    expect(long.width).toBeGreaterThan(45 * 8);
  });

  it('メンバーと、種類の行の分だけ高くなる', () => {
    const empty = sizeOf('class A').height;
    expect(sizeOf('class A {', '+a', '+b', '}').height).toBe(empty + ROW_HEIGHT);
    expect(sizeOf('interface A').height).toBe(empty + STEREOTYPE_HEIGHT);
    expect(empty).toBeGreaterThan(HEADER_HEIGHT);
  });
});

// @verifies SPEC-VIEW-018
describe('UT-CLASSUML UML 2.5.1 の表記', () => {
  it('種類の語を、UML の語にする。抽象クラスには付けない', () => {
    const wordsOf = (line: string) => captionOf(nodeOf(line)).stereotypes;
    expect(wordsOf('enum A')).toBe('«enumeration»');
    expect(wordsOf('interface A <<API>>')).toBe('«interface» «API»');
    expect(wordsOf('abstract class A')).toBe('');
    expect(wordsOf('abstract A <<型>>')).toBe('«型»');
    expect(wordsOf('annotation A')).toBe('«annotation»');
  });

  it('属性と操作を分ける。区切りの線があれば、書いた順のままにする', () => {
    const textsOf = (...members: string[]) =>
      compartmentsOf(nodeOf('class A {', ...members, '}')).map((c) => c.map((m) => m.text));
    expect(textsOf('+run()', '-id', '+stop()')).toEqual([['-id'], ['+run()', '+stop()']]);
    expect(textsOf('-id')).toEqual([['-id']]);
    expect(textsOf()).toEqual([[]]);
    expect(textsOf('+run()', '--', '-id')).toEqual([['+run()', '--', '-id']]);
    expect(sizeOf('class A {', '-id', '+run()', '}').height).toBeGreaterThan(
      sizeOf('class A {', '-id', '-no', '}').height,
    );
  });

  it('{static} などを、文字のまま出さない', () => {
    const viewOf = (member: string) => {
      const [first] = nodeOf('class A {', member, '}').members;
      if (!first) throw new Error('メンバーがない');
      const { visibility, name, rest, isStatic, isAbstract } = memberView(first);
      return [visibility, name, rest, isStatic, isAbstract];
    };
    expect(viewOf('+{static} count : int')).toEqual(['+', 'count', ' : int', true, false]);
    expect(viewOf('{static} +of(a : int) : A')).toEqual(['+', 'of', '(a : int) : A', true, false]);
    expect(viewOf('{abstract} +run()')).toEqual(['+', 'run', '() {abstract}', false, true]);
    expect(viewOf('{field} f(x)')).toEqual(['', 'f', '(x)', false, false]);
    expect(viewOf('+id : int {readOnly}')).toEqual(['+', 'id', ' : int {readOnly}', false, false]);
    expect(viewOf('-- 名前 --')).toEqual(['', '名前', '', false, false]);
    expect(viewOf('..')).toEqual(['', '', '', false, false]);
  });
});
