import type { EditableKind, GraphNode } from '../ir/graph.ts';
import { encodeName, nameProblem } from '../names.ts';
import { text } from '../text.ts';
import { type Context, refuse } from './context.ts';
import type { GraphOperation } from './operation.ts';
import { refuseIfListed } from './parent-edits.ts';
import { planMoves } from './position-edits.ts';
import { deleteLines, indentAt, insertAt, type TextEdit } from './text-edit.ts';

type Operation<K extends GraphOperation['kind']> = Extract<GraphOperation, { kind: K }>;

/** 新しい名前として使えるか確かめ、前後の空白を除いて返す。 */
export function newName({ graph }: Context, written: string): string {
  const name = written.trim();
  const problem = nameProblem(name);
  if (problem) refuse(problem);
  if (
    graph.nodes.some((n) => n.name === name || n.id === name) ||
    graph.packages.some((p) => p.id === name)
  )
    refuse(text(`${name} is already used`, `${name} は、もう使われています`));
  return name;
}

export const keywordOf = (kind: EditableKind) => (kind === 'abstract' ? 'abstract class' : kind);

// @trace SPEC-EDIT-001 SPEC-EDIT-011
export function planAddNode(ctx: Context, op: Operation<'addNode'>): TextEdit[] {
  const name = newName(ctx, op.name);
  const line = `${keywordOf(op.nodeKind)} ${encodeName(name)}`;
  const edits: TextEdit[] = [];
  if (op.packageId != null) {
    const { open, close } = ctx.package(op.packageId);
    edits.push(ctx.insertInside(open, close.start, [line]));
  } else edits.push(ctx.append(line));
  if (op.at) edits.push(...planMoves(ctx, [{ nodeId: name, to: op.at }]));
  return edits;
}

// @trace SPEC-EDIT-002 SPEC-SAFE-003
export function planRenameNode(ctx: Context, op: Operation<'renameNode'>): TextEdit[] {
  const node = ctx.editableNode(op.nodeId);
  const labels = node.declarations.flatMap((d) => d.labelRange ?? []);
  if (labels.length > 0) {
    const label = op.name.trim();
    const problem = nameProblem(label);
    if (problem) refuse(problem);
    return label === node.label ? [] : labels.map((range) => ({ range, insert: `"${label}"` }));
  }
  if (op.name.trim() === node.id) return [];
  const name = newName(ctx, op.name);
  ctx.refuseIfReferenced(node.id);
  if (encodeName(name) !== name)
    for (const edge of ctx.graph.edges) if (edge.to === node.id) refuseIfListed(ctx, edge);
  return [
    ...[...ctx.graph.statements.flatMap((s) => s.mentions), ...ctx.graph.positions]
      .filter((m) => m.nodeId === node.id)
      .map(({ range }) => ({ range, insert: encodeName(name) })),
    ...renameTargets(ctx, node.id, name),
  ];
}

// @trace SPEC-EDIT-009
/** クラスを指すメモや hide の行の名前も変える。 */
function renameTargets({ graph }: Context, nodeId: string, name: string): TextEdit[] {
  return graph.rawLines.flatMap(({ line, target }) => {
    if (target?.nodeId !== nodeId || !target.name) return [];
    // メモでは、`n::X` を n のメンバー X と読む
    const written = name.includes('::') ? `"${name}"` : encodeName(name);
    if (written !== name && !target.canQuote)
      refuse(
        text(
          `The syntax on line ${line + 1} does not allow a name that needs quotation marks. Edit the code first`,
          `${line + 1} 行目の書き方では、引用符の要る名前を使えないので、先にコードで直してください`,
        ),
      );
    return { range: target.name, insert: written };
  });
}

/** 線などにだけ現れるクラスの宣言を、その文の次に足す。 */
function declareNode({ graph, source, eol }: Context, node: GraphNode, lines: readonly string[]) {
  const first = graph.statements.find((s) => s.mentions.some((m) => m.nodeId === node.id));
  if (!first) return refuse(text(`${node.id} is not in the code`, `${node.id} が本文にありません`));
  const indent = indentAt(source, first.range.start);
  return insertAt(first.range.end, lines.map((l) => eol + indent + l).join(''));
}

// @trace SPEC-EDIT-011
/** 宣言の、種類を表す語だけを書き換える。 */
export function planSetNodeKind(ctx: Context, op: Operation<'setNodeKind'>): TextEdit[] {
  const node = ctx.editableNode(op.nodeId);
  if (node.kind === op.nodeKind) return [];
  const insert = keywordOf(op.nodeKind);
  if (node.declarations.length === 0)
    return [declareNode(ctx, node, [`${insert} ${encodeName(node.id)}`])];
  return node.declarations.map(({ keyword }) => ({ range: keyword, insert }));
}

// @trace SPEC-SAFE-004
function memberText(written: string): string {
  const member = written.trim();
  if (member === '') refuse(text('The member cannot be empty', 'メンバーを空にはできません'));
  if (/[\r\n]/.test(member))
    refuse(text('Write the member on one line', 'メンバーは 1 行で書いてください'));
  return member;
}

// @trace SPEC-EDIT-003
export function planAddMember(ctx: Context, op: Operation<'addMember'>): TextEdit[] {
  const node = ctx.editableNode(op.nodeId);
  const text = memberText(op.text);
  const { source, eol } = ctx;
  const target =
    node.declarations.find((d) => d.body.kind === 'block') ?? node.declarations.at(-1) ?? null;
  if (!target)
    return [declareNode(ctx, node, [`${node.keyword} ${encodeName(node.id)} {`, `  ${text}`, '}'])];
  const { body, range, headEnd } = target;
  const open = { start: range.start, end: headEnd };
  if (body.kind === 'block') return [ctx.insertInside(open, body.closeLine, [text])];
  const outer = indentAt(source, range.start);
  const block = `{${eol}${outer}  ${text}${eol}${outer}}`;
  if (body.kind === 'inline') return [{ range: body.range, insert: block }];
  const at = range.start + source.slice(range.start, headEnd).trimEnd().length;
  return [insertAt(at, ` ${block}`)];
}

function memberOf(ctx: Context, nodeId: string, memberId: string) {
  const member = ctx.editableNode(nodeId).members.find((m) => m.id === memberId);
  return member ?? refuse(text('That member is not in the code', 'メンバーが本文にありません'));
}

// @trace SPEC-EDIT-003
export function planEditMember(ctx: Context, op: Operation<'editMember'>): TextEdit[] {
  const member = memberOf(ctx, op.nodeId, op.memberId);
  const insert = memberText(op.text);
  return insert === member.text ? [] : [{ range: member.range, insert }];
}

// @trace SPEC-EDIT-003
export function planRemoveMember(ctx: Context, op: Operation<'removeMember'>): TextEdit[] {
  const { line } = memberOf(ctx, op.nodeId, op.memberId);
  const node = ctx.node(op.nodeId);
  // `Foo : +x` にだけ現れるクラスは、宣言に置き換えて残す
  const mentions = ctx.graph.statements.filter((s) => s.mentions.some((m) => m.nodeId === node.id));
  if (mentions.length > 1 || node.declarations.length > 0) return [deleteLines(ctx.source, line)];
  const insert = `${indentAt(ctx.source, line.start)}${node.keyword} ${encodeName(node.id)}`;
  return [{ range: line, insert }];
}
