import type { EdgeHead, EdgeKind, GraphEdge } from '../ir/graph.ts';

function headOf(sign: string | undefined): EdgeHead {
  if (!sign) return 'none';
  if (sign === '*') return 'diamond';
  if (sign === 'o') return 'hollowDiamond';
  if (sign === '<' || sign === '>') return 'arrow';
  return sign === '^' || /^(?:<\|{1,2}:?|:?\|{1,2}>)$/.test(sign) ? 'triangle' : 'other';
}

const isTip = (head: EdgeHead) => head === 'triangle' || head === 'arrow';
const isWhole = (head: EdgeHead) => head === 'diamond' || head === 'hollowDiamond';

function kindOf(from: EdgeHead, to: EdgeHead, dotted: boolean): EdgeKind {
  if (from === 'diamond') return 'composition';
  if (from === 'hollowDiamond') return 'aggregation';
  if (to === 'triangle') return dotted ? 'realization' : 'inheritance';
  if (to === 'arrow') return dotted ? 'dependency' : 'association';
  return 'link';
}

// @trace SPEC-VIEW-002
/** 線の両端の記号から、種類と向きを決める。矢印は先へ、ひし形は全体の側から向くとみなす。 */
export function readArrow(
  leftSign: string | undefined,
  rightSign: string | undefined,
  strokes: string,
): Pick<GraphEdge, 'kind' | 'fromHead' | 'toHead' | 'dotted' | 'isReversed'> {
  const [left, right] = [headOf(leftSign), headOf(rightSign)];
  const dotted = strokes.includes('.');
  const isReversed = isWhole(right) ? !isWhole(left) : isTip(left) && !isTip(right);
  const [fromHead, toHead] = isReversed ? [right, left] : [left, right];
  return { kind: kindOf(fromHead, toHead, dotted), fromHead, toHead, dotted, isReversed };
}

export function readDirection(written: string | undefined): GraphEdge['direction'] {
  const all = { l: 'left', r: 'right', u: 'up', d: 'down' } as const;
  return all[(written ?? '')[0] as keyof typeof all] ?? null;
}
