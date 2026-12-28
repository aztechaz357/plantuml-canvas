import type { Point, Range, SavedPosition } from '../ir/graph.ts';
import { splitLines } from '../lines.ts';
import { text } from '../text.ts';
import { refuse } from './context.ts';
import { planMoves, roundPoint } from './position-edits.ts';
import { deleteLines, indentAt, innerIndent, type TextEdit } from './text-edit.ts';

// @trace SPEC-EDIT-006 SPEC-COMP-017 SPEC-STATE-016 SPEC-ACT-015
/** 囲みの、始まりと終わりの行を消し、中の行の字下げを 1 段浅くする。どの図でも同じ。 */
export function unwrapLines(source: string, open: Range, close: Range): TextEdit[] {
  const outer = indentAt(source, open.start);
  const extra = innerIndent(source, open, close.start).slice(outer.length);
  const inside = splitLines(source).filter((l) => l.start > open.end && l.end < close.start);
  // 続いた行を別々に消すと、範囲が重なることがある
  if (inside.length === 0) return [deleteLines(source, { start: open.start, end: close.end })];
  const dedents = inside.flatMap(({ start, text }): TextEdit[] => {
    if (!text.startsWith(outer + extra)) return [];
    const at = start + outer.length;
    return [{ range: { start: at, end: at + extra.length }, insert: '' }];
  });
  return [deleteLines(source, open), ...dedents, deleteLines(source, close)];
}

/** 囲みそのものに付いたものは、囲みだけを消すと行き場がない。`line` と `note` は、それを書いた行 */
export function refuseIfAttached({ line, note }: { line?: number; note?: number }) {
  if (line !== undefined)
    refuse(
      text(
        `The connection on line ${line + 1} is attached to the container itself. Delete or reconnect it first`,
        `${line + 1} 行目の線が、囲みそのものにつながっています。先に線を消すか、つなぎ直してください`,
      ),
    );
  if (note !== undefined)
    refuse(
      text(
        `The note on line ${note + 1} is attached to the container itself. Delete it or attach it to something else in the code first`,
        `${note + 1} 行目のメモが、囲みそのものに付いています。先にコードで消すか、ほかのものに付けてください`,
      ),
    );
}

/** 囲みの左上から数えていた位置を、1 つ外側から数えたものにする。 */
export function shiftPositions<T extends SavedPosition>(
  source: { readonly source: string; readonly eol: string },
  positions: readonly T[],
  isMoved: (id: string) => boolean,
  by: Point,
) {
  const shifted = positions.map((p) =>
    isMoved(p.nodeId) ? { ...p, at: roundPoint({ x: p.at.x + by.x, y: p.at.y + by.y }) } : p,
  );
  const moves = shifted
    .filter((p) => isMoved(p.nodeId))
    .map((p) => ({ nodeId: p.nodeId, to: p.at }));
  return { positions: shifted, edits: planMoves({ ...source, graph: { positions } }, moves) };
}
