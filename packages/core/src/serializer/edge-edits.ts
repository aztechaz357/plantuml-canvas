import type { GraphEdge } from '../ir/graph.ts';
import { encodeName } from '../names.ts';
import { text } from '../text.ts';
import { type Context, refuse } from './context.ts';
import type { GraphOperation, RelationKind } from './operation.ts';
import { planSetParent } from './parent-edits.ts';
import { insertAt, type TextEdit } from './text-edit.ts';

type Operation<K extends GraphOperation['kind']> = Extract<GraphOperation, { kind: K }>;

type Sign = {
  /** `from` の側の記号。左右のどちらに書くかで、形が変わる */
  readonly from: string;
  readonly to: { readonly left: string; readonly right: string };
  readonly stroke: '-' | '.';
};

const NONE = { left: '', right: '' };
const TIP = { left: '<', right: '>' };
const TRIANGLE = { left: '<|', right: '|>' };
/** ひし形は、線を引き始めた側（全体の側）に付ける */
const SIGNS: Readonly<Record<RelationKind, Sign>> = {
  association: { from: '', to: TIP, stroke: '-' },
  dependency: { from: '', to: TIP, stroke: '.' },
  inheritance: { from: '', to: TRIANGLE, stroke: '-' },
  realization: { from: '', to: TRIANGLE, stroke: '.' },
  aggregation: { from: 'o', to: NONE, stroke: '-' },
  composition: { from: '*', to: NONE, stroke: '-' },
};

/** 改行は、PlantUML での書き方の `\n` にする。 */
export const normalizeLabel = (label: string) => label.trim().replace(/\r\n|\r|\n/g, '\\n');

export const NO_LABEL = text(
  'Lines written with extends or implements cannot have labels',
  'extends や implements で書いた線には、ラベルを付けられません',
);

function placeOf(edge: GraphEdge) {
  return edge.place ?? refuse(NO_LABEL);
}

// @trace SPEC-EDIT-004 SPEC-EDIT-010
export function planConnect(ctx: Context, op: Operation<'connect'>): TextEdit[] {
  for (const id of [op.from, op.to])
    if (ctx.node(id).isAmbiguous)
      refuse(
        text(
          `The name ${id} alone does not say which class it is, so it cannot be connected`,
          `${id} という名前だけでは、どのクラスか決まらないので、線をつなげません`,
        ),
      );
  const label = normalizeLabel(op.label ?? '');
  const { from, to, stroke } = SIGNS[op.relation];
  const arrow = from + stroke.repeat(2) + to.right;
  const line = `${encodeName(op.from)} ${arrow} ${encodeName(op.to)}`;
  return [ctx.append(label ? `${line} : ${label}` : line)];
}

// @trace SPEC-EDIT-005 SPEC-EDIT-010 SPEC-EDIT-012
/** 線の長さ・向きの指定・色と、つなぐ向きは残して、記号だけを変える。 */
export function planSetRelation(ctx: Context, op: Operation<'setRelation'>): TextEdit[] {
  const edge = ctx.edge(op.edgeId);
  if (edge.parent) return planSetParent(ctx, edge, op.relation);
  const { arrow, strokes } = placeOf(edge);
  const [first, last] = [strokes[0], strokes.at(-1)];
  if (!first || !last) return refuse(text('That line is not in the code', '線が本文にありません'));
  const { from, to, stroke } = SIGNS[op.relation];
  const { source } = ctx;
  let left = edge.isReversed ? to.left : from;
  let right = edge.isReversed ? from : to.right;
  // `Ao--B` では、o が名前の一部になる。`--o"2"` は、PlantUML がエラーにする
  if (left === 'o' && !/\s/.test(source.charAt(arrow.start - 1))) left = ' o';
  if (right === 'o' && !/\s/.test(source.charAt(arrow.end))) right = 'o ';
  const body = strokes.map(({ start, end }) =>
    source.slice(start, end).replace(stroke === '.' ? /[-=]/g : /\./g, stroke),
  );
  const middle = strokes.length > 1 ? source.slice(first.end, last.start) : '';
  const insert = left + body.join(middle) + right;
  return insert === source.slice(arrow.start, arrow.end) ? [] : [{ range: arrow, insert }];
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
