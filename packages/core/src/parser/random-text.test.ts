import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { member, raw, relationLine } from '../testing/random-diagram.ts';
import { parse } from './parse.ts';

// @verifies SPEC-VIEW-008
describe('UT-ANYTEXT でたらめな本文', () => {
  it('どんな文字列でも、解析が止まらない', async () => {
    const piece = fc.oneof(
      raw,
      relationLine,
      member,
      fc.constantFrom('{', '}', '@enduml', '@startuml', 'class A {'),
      fc.string(),
    );
    await fc.assert(
      fc.property(fc.array(piece), (lines) => {
        const source = lines.join('\n');
        const { nodes, edges } = parse(source);
        const ids = new Set(nodes.map((n) => n.id));
        expect(edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });
});
