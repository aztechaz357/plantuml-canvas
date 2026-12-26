import { splitLines } from '../lines.ts';
import { encodeName, nameProblem } from '../names.ts';
import { type Context, refuse } from './context.ts';
import { newName } from './node-edits.ts';
import type { GraphOperation } from './operation.ts';
import { deleteLines, indentAt, innerIndent, type TextEdit } from './text-edit.ts';

type Operation<K extends GraphOperation['kind']> = Extract<GraphOperation, { kind: K }>;

/** 宣言を今の場所から取り出す。宣言がなければ、新しく書く。行の字下げは、宣言の分だけ除く。 */
function takeOut(ctx: Context, nodeId: string): { lines: string[]; deletion: TextEdit[] } {
  const { declarations } = ctx.editableNode(nodeId);
  const [declaration, another] = declarations;
  if (another) refuse(`${nodeId} は何か所にも書いてあるので、先にコードでまとめてください`);
  if (!declaration) return { lines: [`class ${encodeName(nodeId)}`], deletion: [] };
  const note = ctx.graph.rawLines.find((r) => r.target?.nodeId === nodeId && !r.target.name);
  if (note)
    refuse(
      `${note.line + 1} 行目のメモが、ほかのものに付いてしまうので、「of ${encodeName(nodeId)}」を足してください`,
    );
  const { range } = declaration;
  const indent = indentAt(ctx.source, range.start);
  const lines = splitLines(ctx.source.slice(range.start, range.end)).map(({ text }) =>
    text.startsWith(indent) ? text.slice(indent.length) : text.trimStart(),
  );
  return { lines, deletion: [deleteLines(ctx.source, range)] };
}

// @trace SPEC-EDIT-006
export function planAddPackage(ctx: Context, op: Operation<'addPackage'>): TextEdit[] {
  const name = newName(ctx, op.name);
  const taken = [...new Set(op.nodeIds)].map((id) => takeOut(ctx, id));
  const inner = taken.flatMap((t) => t.lines).map((l) => (l === '' ? l : `  ${l}`));
  const lines = [`package ${encodeName(name)} {`, ...inner, '}'];
  // クラスは、はじめに現れた所の package に入る。後から囲めるように、どの文よりも前に置く
  const first = ctx.graph.statements[0];
  const insertion = first ? ctx.insertBefore(first.range.start, lines) : ctx.append(...lines);
  return [insertion, ...taken.flatMap((t) => t.deletion)];
}

// @trace SPEC-EDIT-006
export function planPlaceInPackage(ctx: Context, op: Operation<'placeInPackage'>): TextEdit[] {
  const { graph } = ctx;
  const nodes = [...new Set(op.nodeIds)]
    .map((id) => ctx.editableNode(id))
    .filter((n) => n.packageId !== op.packageId);
  if (nodes.length === 0) return [];
  if (op.packageId === null) {
    const byPackage = Map.groupBy(nodes, (n) => n.packageId ?? '');
    return [...byPackage].flatMap(([id, members]) => {
      const taken = members.map((n) => takeOut(ctx, n.id));
      const insertion = ctx.insertBefore(
        ctx.package(id).open.start,
        taken.flatMap((t) => t.lines),
      );
      return [insertion, ...taken.flatMap((t) => t.deletion)];
    });
  }
  const { open, close } = ctx.package(op.packageId);
  for (const { id } of nodes) {
    const early = graph.statements.find(
      (s) =>
        s.range.start < close.start &&
        s.mentions.some((m, i) => m.nodeId === id && (s.kind !== 'class' || i > 0)),
    );
    if (early) {
      const line = splitLines(ctx.source).findLast((l) => l.start <= early.range.start);
      refuse(
        `${(line?.number ?? 0) + 1} 行目で ${id} を先に使っているので、package ${op.packageId} をそれより前に書いてください`,
      );
    }
  }
  const taken = nodes.map((n) => takeOut(ctx, n.id));
  return [
    ctx.insertInside(
      open,
      close.start,
      taken.flatMap((t) => t.lines),
    ),
    ...taken.flatMap((t) => t.deletion),
  ];
}

// @trace SPEC-EDIT-006
export function planRenamePackage(ctx: Context, op: Operation<'renamePackage'>): TextEdit[] {
  const target = ctx.package(op.packageId);
  if (op.name.trim() === target.label) return [];
  if (target.hasAlias) {
    const problem = nameProblem(op.name);
    if (problem) refuse(problem);
    return [{ range: target.labelRange, insert: `"${op.name.trim()}"` }];
  }
  const name = newName(ctx, op.name);
  ctx.refuseIfReferenced(target.id);
  return [{ range: target.labelRange, insert: encodeName(name) }];
}

// @trace SPEC-EDIT-006
export function planRemovePackage(ctx: Context, op: Operation<'removePackage'>): TextEdit[] {
  const { source } = ctx;
  const { id, open, close } = ctx.package(op.packageId);
  ctx.refuseIfReferenced(id);
  const outer = indentAt(source, open.start);
  const extra = innerIndent(source, open, close.start).slice(outer.length);
  const inside = splitLines(source).filter((l) => l.start > open.end && l.end < close.start);
  const dedents = inside.flatMap(({ start, text }): TextEdit[] => {
    if (!text.startsWith(outer + extra)) return [];
    const at = start + outer.length;
    return [{ range: { start: at, end: at + extra.length }, insert: '' }];
  });
  return [deleteLines(source, open), ...dedents, deleteLines(source, close)];
}
