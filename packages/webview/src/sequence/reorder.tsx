import type { SequenceLayout } from '@canvext-for-plantuml/core';
import { useReactFlow } from '@xyflow/react';
import { type PointerEvent, useCallback, useEffect, useState } from 'react';
import { useEditorStore } from '../store/context.ts';
import { rowOf, type SequencePart } from '../store/editor-store.ts';

/** 画面でこれより短い移動は、クリックとみなす */
export const MIN_MOVE = 5;
/** 目印を、上の行からどれだけ下に出すか */
const MARK_GAP = 10;

type Point = { readonly x: number; readonly y: number };
type Move = { readonly part: SequencePart; readonly start: Point; readonly now: Point };
/** 落とすと入る所。`mark` は目印の線 */
type Place = { readonly before: string | number | null; readonly mark: string };

/** 動かした先。今と同じ所なら `null` */
export function placeAt(layout: SequenceLayout, part: SequencePart, { x, y }: Point): Place | null {
  const { participants, rows, width, height } = layout;
  if (part.kind === 'participant') {
    const own = participants.findIndex((p) => p.participant.id === part.id);
    const found = participants.findIndex((p) => p.x > x);
    const at = found < 0 ? participants.length : found;
    if (own < 0 || at === own || at === own + 1) return null;
    const [left, right] = [participants[at - 1], participants[at]];
    const from = left ? left.x + left.width / 2 : 0;
    const middle = (from + (right ? right.x - right.width / 2 : width)) / 2;
    return { before: right?.participant.id ?? null, mark: `M${middle} 0V${height}` };
  }
  const own = rowOf(layout, part.id);
  const found = rows.findIndex((r) => r.y > y);
  const at = found < 0 ? rows.length : found;
  if (own < 0 || at === own || at === own + 1) return null;
  const [above, below] = [rows[at - 1], rows[at]];
  const markY = above ? above.y + MARK_GAP : (below?.y ?? 0) - MARK_GAP;
  return { before: below?.line ?? null, mark: `M0 ${markY}H${width}` };
}

/** ドラッグの後のクリックで、選んだものが変わらないようにする。 */
function swallowClick() {
  const onClick = (event: Event) => event.stopPropagation();
  window.addEventListener('click', onClick, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', onClick, { capture: true }), 0);
}

// @trace SPEC-SEQ-009 SPEC-SEQ-018
/** 参加者は左右、メッセージは上下のドラッグで並べ替える。 */
export function useReorder(layout: SequenceLayout) {
  const store = useEditorStore();
  const flow = useReactFlow();
  const [move, setMove] = useState<Move | null>(null);

  const distance = ({ part, start, now }: Move) =>
    Math.abs(part.kind === 'participant' ? now.x - start.x : now.y - start.y) * flow.getZoom();
  const isMoving = move !== null && distance(move) >= MIN_MOVE;
  const place = isMoving ? placeAt(layout, move.part, move.now) : null;

  useEffect(() => {
    if (!move) return;
    const at = (event: globalThis.PointerEvent) =>
      flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }, { snapToGrid: false });
    const cancel = () => setMove(null);
    const onMove = (event: globalThis.PointerEvent) => setMove({ ...move, now: at(event) });
    const onUp = (event: globalThis.PointerEvent) => {
      setMove(null);
      const last = { ...move, now: at(event) };
      if (distance(last) < MIN_MOVE) return;
      swallowClick();
      const target = placeAt(layout, last.part, last.now);
      if (target) store.getState().movePart(last.part, target.before);
    };
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && cancel();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  const grab = useCallback(
    (part: SequencePart, event: PointerEvent) => {
      if (event.button !== 0) return;
      const { clientX: x, clientY: y } = event;
      const start = flow.screenToFlowPosition({ x, y }, { snapToGrid: false });
      setMove({ part, start, now: start });
    },
    [flow],
  );
  return { grab, moving: isMoving ? move.part : null, mark: place?.mark ?? null };
}
