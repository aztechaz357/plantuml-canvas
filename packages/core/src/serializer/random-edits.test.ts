import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { RawLine } from '../ir/graph.ts';
import { parse } from '../parser/parse.ts';
import { diagram, operationFor, seed } from '../testing/random-diagram.ts';
import { planEdit, UNEXPECTED } from './plan-edit.ts';

/** クラスの中と、クラスを指すメモや hide を除いた、図にしない行 */
function rawText(source: string) {
  const { rawLines } = parse(source);
  const blocks = rawLines.flatMap((r) => r.target?.block ?? []);
  const isPointing = ({ range }: RawLine) =>
    blocks.some((b) => b.start <= range.start && range.start < b.end);
  return rawLines.filter((r) => r.nodeId === null && !isPointing(r)).map((r) => r.text);
}

/** 安全のための検査に頼らなくても、書き換えの計算そのものが正しいこと。 */
// @verifies SPEC-SAFE-001 SPEC-SAFE-002
describe('UT-ANYEDIT でたらめな操作', () => {
  it('続けて操作しても、ほかの所が変わる書き換えを作らない', async () => {
    const accepted = new Map<string, number>();
    await fc.assert(
      fc.property(diagram, fc.array(seed, { minLength: 1, maxLength: 6 }), (start, seeds) => {
        let source = start;
        for (const s of seeds) {
          const op = operationFor(parse(source), s);
          const plan = planEdit(source, op);
          if (!plan.ok) {
            expect(plan.reason, `${JSON.stringify(op)}\n${source}`).not.toBe(UNEXPECTED);
            continue;
          }
          accepted.set(op.kind, (accepted.get(op.kind) ?? 0) + 1);
          // 図にしない行は、順番も含めて残る
          expect(rawText(plan.source).map((t) => t.trim())).toEqual(
            rawText(source).map((t) => t.trim()),
          );
          source = plan.source;
        }
      }),
      { numRuns: 1500 },
    );
    // どの種類の操作も、断られてばかりではないこと
    expect(accepted.size).toBe(17);
    for (const [kind, count] of accepted) expect(count, kind).toBeGreaterThan(20);
  });
});
