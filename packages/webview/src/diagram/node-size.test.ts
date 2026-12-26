import { parse } from '@plantuml-canvas/core';
import { describe, expect, it } from 'vitest';
import { HEADER_HEIGHT, nodeSize, ROW_HEIGHT, STEREOTYPE_HEIGHT } from './node-size.ts';

const measure = (text: string) => text.length * 8;
const sizeOf = (...lines: string[]) => {
  const node = parse(['@startuml', ...lines, '@enduml'].join('\n')).nodes[0];
  if (!node) throw new Error('ノードがない');
  return nodeSize(node, measure);
};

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
