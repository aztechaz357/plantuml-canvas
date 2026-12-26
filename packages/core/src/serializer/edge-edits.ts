import type { GraphEdge } from '../ir/graph.ts';
import { encodeName } from '../names.ts';
import { type Context, refuse } from './context.ts';
import type { GraphOperation, RelationKind } from './operation.ts';
import { insertAt, type TextEdit } from './text-edit.ts';

type Operation<K extends GraphOperation['kind']> = Extract<GraphOperation, { kind: K }>;

const ARROWS: Readonly<Record<RelationKind, string>> = {
  inheritance: '--|>',
  realization: '..|>',
  association: '-->',
};

/** 改行は、PlantUML での書き方の `\n` にする。 */
export const normalizeLabel = (label: string) => label.trim().replace(/\r\n|\r|\n/g, '\\n');

function placeOf(edge: GraphEdge) {
  return edge.place ?? refuse('extends や implements で書いた線は、コードで直してください');
}

// @trace SPEC-EDIT-004
export function planConnect(ctx: Context, op: Operation<'connect'>): TextEdit[] {
  for (const id of [op.from, op.to])
    if (ctx.node(id).isAmbiguous)
      refuse(`${id} という名前だけでは、どのクラスか決まらないので、線をつなげません`);
  const label = normalizeLabel(op.label ?? '');
  const line = `${encodeName(op.from)} ${ARROWS[op.relation]} ${encodeName(op.to)}`;
  return [ctx.append(label ? `${line} : ${label}` : line)];
}

// @trace SPEC-EDIT-005
/** 線の長さ・向きの指定・色と、つなぐ向きは残して、記号だけを変える。 */
export function planSetRelation(ctx: Context, op: Operation<'setRelation'>): TextEdit[] {
  const edge = ctx.edge(op.edgeId);
  const { arrow, strokes } = placeOf(edge);
  if (edge.kind === op.relation && edge.fromHead === 'none') return [];
  const [first, last] = [strokes[0], strokes.at(-1)];
  if (!first || !last) return refuse('線が本文にありません');
  const stroke = (written: string) =>
    op.relation === 'realization' ? written.replace(/[-=]/g, '.') : written.replace(/\./g, '-');
  const isTriangle = op.relation !== 'association';
  const left = edge.isReversed ? (isTriangle ? '<|' : '<') : '';
  const right = edge.isReversed ? '' : isTriangle ? '|>' : '>';
  const body = strokes.map((s) => stroke(ctx.source.slice(s.start, s.end)));
  const middle = strokes.length > 1 ? ctx.source.slice(first.end, last.start) : '';
  return [{ range: arrow, insert: left + body.join(middle) + right }];
}

// @trace SPEC-EDIT-005
export function planRelabelEdge(ctx: Context, op: Operation<'relabelEdge'>): TextEdit[] {
  const edge = ctx.edge(op.edgeId);
  const place = placeOf(edge);
  const label = normalizeLabel(op.label);
  if (label === edge.label) return [];
  if (place.label) return [{ range: place.label, insert: label && ` : ${label}` }];
  const { start, end } = place.statement;
  return [insertAt(start + ctx.source.slice(start, end).trimEnd().length, ` : ${label}`)];
}
