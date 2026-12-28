import type { GraphIR } from '../ir/graph.ts';
import { parse } from '../parser/parse.ts';
import { SEQUENCE } from '../parser/sequence.ts';
import { onLine, type Text, text } from '../text.ts';
import { isExpectedEdit } from './check.ts';
import { Context, Refusal } from './context.ts';
import { planConnect, planRelabelEdge, planSetRelation } from './edge-edits.ts';
import {
  planAddMember,
  planAddNode,
  planEditMember,
  planRemoveMember,
  planRenameNode,
  planSetNodeKind,
} from './node-edits.ts';
import type { GraphOperation } from './operation.ts';
import {
  planAddPackage,
  planPlaceInPackage,
  planRenamePackage,
  planUnwrapPackage,
} from './package-edits.ts';
import { planMoves, planResetPositions } from './position-edits.ts';
import { planRemove } from './remove-edits.ts';
import { composeEdits, type TextEdit } from './text-edit.ts';

export type EditPlan =
  | {
      readonly ok: true;
      readonly edits: readonly TextEdit[];
      /** 書き換えた後の本文と図 */
      readonly source: string;
      readonly graph: GraphIR;
    }
  | { readonly ok: false; readonly reason: Text };

/** 書き換えると、操作したところ以外も変わるとき。 */
export const UNEXPECTED = text(
  'This would also change other parts. Edit the code instead',
  'この操作では、ほかの所まで変わってしまうので、コードで直してください',
);

/** 宣言のあるクラスがなく、`A --> B` のような線だけになるとき。 */
const BECOMES_SEQUENCE = text(
  'After this, PlantUML would treat the code as a sequence diagram. First add class declarations for the remaining classes to the code',
  'この操作をすると、PlantUML がシーケンス図とみなしてしまいます。先に、残るクラスの class の宣言をコードに足してください',
);

function editsFor(
  ctx: Context,
  op: Exclude<GraphOperation, { kind: 'removePackage' }>,
): TextEdit[] {
  switch (op.kind) {
    case 'addNode':
      return planAddNode(ctx, op);
    case 'renameNode':
      return planRenameNode(ctx, op);
    case 'setNodeKind':
      return planSetNodeKind(ctx, op);
    case 'addMember':
      return planAddMember(ctx, op);
    case 'editMember':
      return planEditMember(ctx, op);
    case 'removeMember':
      return planRemoveMember(ctx, op);
    case 'connect':
      return planConnect(ctx, op);
    case 'setRelation':
      return planSetRelation(ctx, op);
    case 'relabelEdge':
      return planRelabelEdge(ctx, op);
    case 'addPackage':
      return planAddPackage(ctx, op);
    case 'renamePackage':
      return planRenamePackage(ctx, op);
    case 'unwrapPackage':
      return planUnwrapPackage(ctx, op);
    case 'placeInPackage':
      return planPlaceInPackage(ctx, op);
    case 'moveNodes':
      for (const { nodeId } of op.moves) ctx.node(nodeId);
      return planMoves(ctx, op.moves);
    case 'resetPositions':
      return planResetPositions(ctx);
    case 'remove':
      return planRemove(ctx, op);
  }
}

// @trace SPEC-EDIT-006
/** 中のクラスを消してから、空になった枠を消す。どちらも、ほかが変わらないことを確かめる。 */
function planRemovePackage(source: string, { packages, nodes }: GraphIR, id: string): EditPlan {
  const inner = packages.find((p) => p.parent === id && p.locked !== null);
  if (inner?.locked) return { ok: false, reason: inner.locked };
  const nodeIds = nodes.filter((n) => n.packageId === id).map((n) => n.id);
  const emptied = planEdit(source, { kind: 'remove', nodeIds, edgeIds: [] });
  if (!emptied.ok) return emptied;
  const plan = planEdit(emptied.source, { kind: 'unwrapPackage', packageId: id });
  return plan.ok ? { ...plan, edits: composeEdits(source, emptied.edits, plan.edits) } : plan;
}

// @trace SPEC-SAFE-002 SPEC-SAFE-005
/**
 * 操作を、本文の書き換えにする。`source` は今の本文。
 * 書き換えた本文を読み直し、操作したところ以外が変わっていれば断る。
 */
export function planEdit(source: string, op: GraphOperation): EditPlan {
  const before = parse(source);
  const [problem] = before.problems;
  if (problem) return { ok: false, reason: onLine(problem.line, problem.message) };
  if (op.kind === 'removePackage') return planRemovePackage(source, before, op.packageId);
  const ctx = new Context(source, before);
  try {
    const edits = editsFor(ctx, op);
    if (edits.length === 0) return { ok: true, edits, source, graph: before };
    const edited = ctx.apply(edits);
    const after = parse(edited);
    if (after.problems.some((p) => p.message === SEQUENCE))
      return { ok: false, reason: BECOMES_SEQUENCE };
    return isExpectedEdit(before, after, op)
      ? { ok: true, edits, source: edited, graph: after }
      : { ok: false, reason: UNEXPECTED };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.reason };
    throw error;
  }
}
