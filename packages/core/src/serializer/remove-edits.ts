import type { Statement } from '../ir/graph.ts';
import { encodeName } from '../names.ts';
import { NOTE_ON_LAST, NOTE_ON_LINK } from '../parser/patterns.ts';
import { type Context, refuse } from './context.ts';
import type { GraphOperation } from './operation.ts';
import { deleteLines, indentAt, type TextEdit } from './text-edit.ts';

// @trace SPEC-SAFE-003
/** 線のメモと、`of` のないメモは、すぐ前のものに付く。それを消すと、ほかのものに付いてしまう。 */
function refuseIfNoted({ graph }: Context, removed: ReadonlySet<Statement>) {
  for (const { kind, text, line, range, target } of graph.rawLines) {
    if (kind !== 'statement' || target) continue;
    const isOnLink = NOTE_ON_LINK.test(text);
    if (!isOnLink && !NOTE_ON_LAST.test(text)) continue;
    const anchor = graph.statements.findLast(
      (s) =>
        s.range.start < range.start &&
        // `class A extends B` も線を作る
        (isOnLink
          ? s.kind === 'relation' || (s.kind === 'class' && s.mentions.length > 1)
          : s.kind !== 'member'),
    );
    if (anchor && removed.has(anchor))
      refuse(`${line + 1} 行目のメモが、ほかのものに付いてしまうので、先にコードで直してください`);
  }
}

// @trace SPEC-EDIT-007 SPEC-EDIT-013
export function planRemove(
  ctx: Context,
  op: Extract<GraphOperation, { kind: 'remove' }>,
): TextEdit[] {
  const { graph, source } = ctx;
  const gone = new Set(op.nodeIds);
  const lines = new Set<number>();
  for (const id of gone) {
    ctx.editableNode(id);
    ctx.refuseIfReferenced(id);
  }
  for (const id of op.edgeIds) {
    const edge = ctx.edge(id);
    if (edge.place) lines.add(edge.place.statement.start);
    else if (!gone.has(edge.from))
      refuse('extends や implements で書いた線は、コードで消してください');
  }
  const removed: Statement[] = [];
  const kept: Statement[] = [];
  for (const s of graph.statements) {
    const isGone =
      s.kind === 'class'
        ? gone.has(s.mentions[0]?.nodeId ?? '')
        : lines.has(s.range.start) || s.mentions.some((m) => gone.has(m.nodeId));
    (isGone ? removed : kept).push(s);
  }
  for (const s of kept)
    for (const { nodeId } of s.mentions)
      if (gone.has(nodeId))
        refuse(
          `${s.mentions[0]?.nodeId} の宣言が ${nodeId} を指しているので、先にコードで直してください`,
        );
  refuseIfNoted(ctx, new Set(removed));

  // 消す文にだけ現れるノードは、宣言に置き換えて残す
  const written = new Set(kept.flatMap((s) => s.mentions.map((m) => m.nodeId)));
  const edits = removed.map((s): TextEdit => {
    const orphans = [...new Set(s.mentions.map((m) => m.nodeId))].filter(
      (id) => !gone.has(id) && !written.has(id),
    );
    if (orphans.length === 0) return deleteLines(source, s.range);
    for (const id of orphans) written.add(id);
    const indent = indentAt(source, s.range.start);
    const insert = orphans.map((id) => `${indent}class ${encodeName(id)}`).join(ctx.eol);
    return { range: s.range, insert };
  });
  const positions = graph.positions.filter((p) => gone.has(p.nodeId));
  const targets = graph.rawLines.flatMap(({ target }) =>
    target && gone.has(target.nodeId) ? target.block : [],
  );
  return mergeDeletions([
    ...edits,
    ...[...positions.map((p) => p.line), ...targets].map((range) => deleteLines(source, range)),
  ]);
}

/** 末尾の行を消すと前の改行も消すので、続けて消す行と範囲が重なる。1 つにまとめる。 */
function mergeDeletions(edits: readonly TextEdit[]): TextEdit[] {
  const merged: TextEdit[] = [];
  for (const edit of [...edits].sort((a, b) => a.range.start - b.range.start)) {
    const last = merged.at(-1);
    if (last && edit.range.start < last.range.end)
      merged[merged.length - 1] = {
        range: { start: last.range.start, end: Math.max(last.range.end, edit.range.end) },
        insert: last.insert + edit.insert,
      };
    else merged.push(edit);
  }
  return merged;
}
