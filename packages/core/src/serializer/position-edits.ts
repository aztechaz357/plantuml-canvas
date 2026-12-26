import type { GraphIR, Point } from '../ir/graph.ts';
import { encodeName } from '../names.ts';
import { deleteLines, insertAt, type TextEdit } from './text-edit.ts';

export const roundPoint = ({ x, y }: Point): Point => ({
  // `-0` と書かないようにする
  x: Math.round(x) + 0,
  y: Math.round(y) + 0,
});

/** 位置の行を書き換えるのに要るもの */
type Positioned = {
  readonly source: string;
  readonly graph: Pick<GraphIR, 'positions'>;
  readonly eol: string;
};

// @trace SPEC-MOVE-002
/** 座標の行があれば書き換え、なければファイルの末尾に足す。 */
export function planMoves(
  { source, graph, eol }: Positioned,
  moves: readonly { readonly nodeId: string; readonly to: Point }[],
): TextEdit[] {
  const edits: TextEdit[] = [];
  const added: string[] = [];
  for (const [nodeId, to] of new Map(moves.map((m) => [m.nodeId, m.to]))) {
    const { x, y } = roundPoint(to);
    // 同じノードの行がいくつもあれば、最後のものが効く
    const saved = graph.positions.findLast((p) => p.nodeId === nodeId);
    if (!saved) added.push(`' @canvas-pos ${encodeName(nodeId)} ${x} ${y}`);
    else if (saved.at.x !== x || saved.at.y !== y)
      edits.push({ range: saved.pointRange, insert: `${x} ${y}` });
  }
  if (added.length === 0) return edits;
  const isOnNewLine = source === '' || /[\r\n]$/.test(source);
  const written = added.join(eol);
  edits.push(insertAt(source.length, isOnNewLine ? written + eol : eol + written));
  return edits;
}

export const planResetPositions = ({ source, graph }: Omit<Positioned, 'eol'>): TextEdit[] =>
  graph.positions.map(({ line }) => deleteLines(source, line));
