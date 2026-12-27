import type { GraphIR, GraphNode } from '../ir/graph.ts';
import { splitLines } from '../lines.ts';
import { encodeName, nameProblem, unquote } from '../names.ts';
import { text } from '../text.ts';
import { type Context, refuse } from './context.ts';
import { newName } from './node-edits.ts';
import type { GraphOperation } from './operation.ts';
import { deleteLines, indentAt, innerIndent, type TextEdit } from './text-edit.ts';

/** package の名前を変えた後の、クラスの ID。同じ名前のものがほかにもあるときだけ変わる。 */
export function idAfterRename(
  nodes: readonly GraphNode[],
  id: string,
  packageId: string,
  name: string,
): string {
  const node = nodes.find((n) => n.id === id);
  const isLong = node && node.id !== node.name && id.startsWith(`${packageId}.`);
  return isLong ? name + id.slice(packageId.length) : id;
}

type Operation<K extends GraphOperation['kind']> = Extract<GraphOperation, { kind: K }>;

/** 宣言を今の場所から取り出す。宣言がなければ、新しく書く。行の字下げは、宣言の分だけ除く。 */
function takeOut(ctx: Context, nodeId: string): { lines: string[]; deletion: TextEdit[] } {
  const { declarations, keyword } = ctx.editableNode(nodeId);
  const [declaration, another] = declarations;
  if (another)
    refuse(
      text(
        `${nodeId} is written in several places. Combine them in the code first`,
        `${nodeId} は何か所にも書いてあるので、先にコードでまとめてください`,
      ),
    );
  if (!declaration) return { lines: [`${keyword} ${encodeName(nodeId)}`], deletion: [] };
  const note = ctx.graph.rawLines.find((r) => r.target?.nodeId === nodeId && !r.target.name);
  if (note)
    refuse(
      text(
        `The note on line ${note.line + 1} would move to something else. Add "of ${encodeName(nodeId)}" to it`,
        `${note.line + 1} 行目のメモが、ほかのものに付いてしまうので、「of ${encodeName(nodeId)}」を足してください`,
      ),
    );
  const { range } = declaration;
  const indent = indentAt(ctx.source, range.start);
  const lines = splitLines(ctx.source.slice(range.start, range.end)).map(({ text }) =>
    text.startsWith(indent) ? text.slice(indent.length) : text.trimStart(),
  );
  return { lines, deletion: [deleteLines(ctx.source, range)] };
}

// @trace SPEC-EDIT-006 SPEC-SAFE-003
/** 宣言の `extends B` は、同じ package の B を指す。親と分かれると、B が 2 つになる。 */
function refuseIfParted({ graph }: Context, nodeIds: readonly string[], packageId: string | null) {
  const moved = new Set(nodeIds);
  const placeOf = (id: string) =>
    moved.has(id) ? packageId : graph.nodes.find((n) => n.id === id)?.packageId;
  for (const { from, to, parent } of graph.edges)
    if (parent && (moved.has(from) || moved.has(to)) && placeOf(from) !== placeOf(to))
      refuse(
        text(
          `The declaration of ${from} refers to ${to} with ${parent.word}. Put both in the same package`,
          `${from} の宣言が ${parent.word} で ${to} を指しているので、両方を同じ package に入れてください`,
        ),
      );
}

// @trace SPEC-EDIT-006
export function planAddPackage(ctx: Context, op: Operation<'addPackage'>): TextEdit[] {
  const name = newName(ctx, op.name);
  refuseIfParted(ctx, op.nodeIds, name);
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
  refuseIfParted(ctx, op.nodeIds, op.packageId);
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
        text(
          `Line ${(line?.number ?? 0) + 1} uses ${id} first. Write the package ${op.packageId} before that line`,
          `${(line?.number ?? 0) + 1} 行目で ${id} を先に使っているので、package ${op.packageId} をそれより前に書いてください`,
        ),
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

/** `P.Foo` のような書き方は、package の名前や場所を変えると、ほかのものを指す。 */
function refuseIfQualified({ graph, source }: Context, packageId: string) {
  for (const { mentions } of graph.statements)
    for (const { nodeId, range } of mentions) {
      const node = graph.nodes.find((n) => n.id === nodeId);
      const written = source.slice(range.start, range.end);
      if (node && unquote(written) !== node.name && isWithin(graph, node.packageId, packageId))
        refuse(
          text(
            `The code contains ${written}. Edit the code first`,
            `${written} と書いた所があるので、先にコードで直してください`,
          ),
        );
    }
}

function isWithin(graph: GraphIR, id: string | null, outer: string): boolean {
  if (id === null || id === outer) return id === outer;
  return isWithin(graph, graph.packages.find((p) => p.id === id)?.parent ?? null, outer);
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
  refuseIfQualified(ctx, target.id);
  // 同じ名前のクラスがいくつもあると、保存した位置に package の名前が付いている
  const saved = ctx.graph.positions.flatMap(({ nodeId, range }): TextEdit[] => {
    const id = idAfterRename(ctx.graph.nodes, nodeId, target.id, name);
    return id === nodeId ? [] : [{ range, insert: encodeName(id) }];
  });
  return [{ range: target.labelRange, insert: encodeName(name) }, ...saved];
}

// @trace SPEC-EDIT-006
export function planRemovePackage(ctx: Context, op: Operation<'removePackage'>): TextEdit[] {
  const { source } = ctx;
  const { id, open, close } = ctx.package(op.packageId);
  ctx.refuseIfReferenced(id);
  refuseIfQualified(ctx, id);
  const twin = ctx.graph.nodes.find((n) => n.packageId === id && n.id !== n.name);
  if (twin)
    refuse(
      text(
        `Another class is also named ${twin.name}. Rename one of them in the code first`,
        `同じ名前の ${twin.name} がほかの所にもあるので、先にコードで名前を変えてください`,
      ),
    );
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
