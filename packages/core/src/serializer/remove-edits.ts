import type { GraphEdge, Mention, Statement } from '../ir/graph.ts';
import { encodeName } from '../names.ts';
import { NOTE_ON_LAST, NOTE_ON_LINK } from '../parser/patterns.ts';
import { text } from '../text.ts';
import { type Context, refuse } from './context.ts';
import type { GraphOperation } from './operation.ts';
import { dropParents, refuseIfParentNoted } from './parent-edits.ts';
import { deleteLines, indentAt, insertAt, type TextEdit } from './text-edit.ts';

// @trace SPEC-SAFE-003
/** 線のメモと、`of` のないメモは、すぐ前のものに付く。それを消すと、ほかのものに付いてしまう。 */
function refuseIfNoted({ graph }: Context, removed: ReadonlySet<Statement>) {
  for (const { kind, text: written, line, range, target } of graph.rawLines) {
    if (kind !== 'statement' || target) continue;
    const isOnLink = NOTE_ON_LINK.test(written);
    if (!isOnLink && !NOTE_ON_LAST.test(written)) continue;
    const anchor = graph.statements.findLast(
      (s) =>
        s.range.start < range.start &&
        // `class A extends B` も線を作る
        (isOnLink
          ? s.kind === 'relation' || (s.kind === 'class' && s.mentions.length > 1)
          : s.kind !== 'member'),
    );
    if (anchor && removed.has(anchor))
      refuse(
        text(
          `The note on line ${line + 1} would move to something else. Edit the code first`,
          `${line + 1} 行目のメモが、ほかのものに付いてしまうので、先にコードで直してください`,
        ),
      );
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
  /** 残る宣言から消す、`extends B` など */
  const dropped = new Set<GraphEdge>();
  for (const id of gone) {
    ctx.editableNode(id);
    ctx.refuseIfReferenced(id);
  }
  for (const id of op.edgeIds) {
    const edge = ctx.edge(id);
    if (edge.place) lines.add(edge.place.statement.start);
    else dropped.add(edge);
  }
  for (const edge of graph.edges) {
    if (gone.has(edge.from)) dropped.delete(edge);
    else if (edge.parent && gone.has(edge.to)) dropped.add(edge);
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
  refuseIfNoted(ctx, new Set(removed));
  refuseIfParentNoted(ctx, dropped);

  // 消す文にだけ現れるノードは、宣言に置き換えて残す
  const isDropped = ({ range }: Mention) =>
    [...dropped].some(({ parent }) => parent?.item.start === range.start);
  const written = new Set(
    kept.flatMap((s) => s.mentions.flatMap((m) => (isDropped(m) ? [] : m.nodeId))),
  );
  // 宣言のないクラスの種類と package は、はじめに書いた所で決まる。そこが消えて変わるなら、宣言を残す
  for (const { id, name, kind, packageId, declarations } of graph.nodes) {
    if (declarations.length > 0) continue;
    const places = graph.statements.flatMap((s) =>
      s.mentions
        .filter((m) => m.nodeId === id)
        .map((m) => ({
          isGone: removed.includes(s) || isDropped(m),
          isParent: s.kind === 'class',
          packageId: s.packageId,
        })),
    );
    const next = places.find((p) => !p.isGone);
    // ほかにも同じ名前があると、残った線がそちらにつながる
    const hasTwin = graph.nodes.some((n) => n.name === name && n.id !== id);
    const isSame = !hasTwin && next && !next.isParent && next.packageId === packageId;
    if (places[0]?.isGone && (kind === 'interface' || !isSame)) written.delete(id);
  }
  const declare = (id: string) => `${ctx.node(id).keyword} ${encodeName(ctx.node(id).name)}`;
  const edits = removed.map((s): TextEdit => {
    const orphans = [...new Set(s.mentions.map((m) => m.nodeId))].filter(
      (id) => !gone.has(id) && !written.has(id),
    );
    if (orphans.length === 0) return deleteLines(source, s.range);
    for (const id of orphans) written.add(id);
    const indent = indentAt(source, s.range.start);
    const insert = orphans.map((id) => indent + declare(id)).join(ctx.eol);
    return { range: s.range, insert };
  });
  for (const s of kept)
    for (const m of s.mentions) {
      if (!isDropped(m) || gone.has(m.nodeId) || written.has(m.nodeId)) continue;
      written.add(m.nodeId);
      const line = indentAt(source, s.range.start) + declare(m.nodeId);
      edits.push(insertAt(s.range.end, ctx.eol + line));
    }
  const positions = graph.positions.filter((p) => gone.has(p.nodeId));
  const targets = graph.rawLines.flatMap(({ target }) =>
    target && gone.has(target.nodeId) ? target.block : [],
  );
  return mergeDeletions([
    ...edits,
    ...dropParents(ctx, dropped),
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
