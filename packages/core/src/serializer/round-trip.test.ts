import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GraphIR } from '../ir/graph.ts';
import { parse } from '../parser/parse.ts';
import { diagram, fresh, KINDS, pick } from '../testing/random-diagram.ts';
import type { GraphOperation } from './operation.ts';
import { planEdit } from './plan-edit.ts';

// @verifies SPEC-SAFE-006
describe('UT-ROUNDTRIP 操作と逆の操作', () => {
  it('操作の後に逆の操作をすると、本文が元に戻る', async () => {
    await fc.assert(
      fc.property(diagram, fresh, fc.nat(100), (source, added, n) => {
        const graph = parse(source);
        const node = pick(graph.nodes, n);
        const edge = pick(graph.edges, n);
        const there = (op: GraphOperation, back: (after: GraphIR) => GraphOperation) => {
          const plan = planEdit(source, op);
          if (!plan.ok) return;
          const returned = planEdit(plan.source, back(plan.graph));
          if (!returned.ok) throw new Error(`${returned.reason.ja}\n${plan.source}`);
          expect(returned.source).toBe(source);
        };
        there({ kind: 'addNode', name: added, nodeKind: 'class' }, () => ({
          ...{ kind: 'remove', nodeIds: [added], edgeIds: [] },
        }));
        if (node) {
          const other = pick(graph.nodes, n + 1)?.id ?? '';
          there({ kind: 'renameNode', nodeId: node.id, name: added }, () => ({
            ...{ kind: 'renameNode', nodeId: added, name: node.id },
          }));
          // `abstract A` は `abstract class A` に戻り、宣言のないクラスには宣言が残る
          const nodeKind = pick(KINDS, n);
          const { kind, keyword, declarations } = node;
          if (nodeKind && kind !== 'other' && keyword !== 'abstract' && declarations.length > 0)
            there({ kind: 'setNodeKind', nodeId: node.id, nodeKind }, () => ({
              ...{ kind: 'setNodeKind', nodeId: node.id, nodeKind: kind },
            }));
          there(
            { kind: 'connect', from: node.id, to: other, relation: 'association' },
            (after) => ({
              kind: 'remove',
              nodeIds: [],
              edgeIds: [after.edges.at(-1)?.id ?? ''],
            }),
          );
        }
        if (edge && edge.label === '')
          there({ kind: 'relabelEdge', edgeId: edge.id, label: 'x' }, () => ({
            ...{ kind: 'relabelEdge', edgeId: edge.id, label: '' },
          }));
      }),
      { numRuns: 1000 },
    );
  });
});
