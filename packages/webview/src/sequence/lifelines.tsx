import type { SequenceLayout } from '@plantuml-canvas/core';
import { useReactFlow } from '@xyflow/react';
import { type PointerEvent, useEffect, useState } from 'react';
import { useEditorStore } from '../store/context.ts';

/** 縦の線をつかめる幅 */
const GRIP = 22;
/** 画面でこれより短い移動は、クリックとみなす */
const MIN_MOVE = 5;

type Pull = {
  readonly from: string;
  readonly start: { readonly x: number; readonly y: number };
  readonly x: number;
  readonly y: number;
};

/** 横の位置にいちばん近い参加者。離れすぎていれば `null` */
export function nearestTo({ participants }: SequenceLayout, x: number) {
  let nearest: SequenceLayout['participants'][number] | null = null;
  for (const p of participants)
    if (!nearest || Math.abs(p.x - x) < Math.abs(nearest.x - x)) nearest = p;
  return nearest && Math.abs(nearest.x - x) <= Math.max(GRIP, nearest.width / 2) ? nearest : null;
}

/** その高さより下にある、はじめの行。なければ `null` */
export const lineBelow = ({ rows }: SequenceLayout, y: number) =>
  rows.find((r) => r.y > y)?.line ?? null;

// @trace SPEC-SEQ-014
/** 縦の線から線へのドラッグで、その高さにメッセージを足す。 */
export function Lifelines({ layout }: { layout: SequenceLayout }) {
  const store = useEditorStore();
  const flow = useReactFlow();
  const [pull, setPull] = useState<Pull | null>(null);
  const isPulling = pull !== null;

  useEffect(() => {
    if (!isPulling) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && setPull(null);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPulling]);

  const at = (event: PointerEvent) =>
    flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }, { snapToGrid: false });
  const isMoved = ({ start, x, y }: Pull) =>
    Math.hypot(x - start.x, y - start.y) * flow.getZoom() >= MIN_MOVE;
  const onPointerUp = (event: PointerEvent) => {
    if (!pull) return;
    setPull(null);
    const point = at(event);
    const to = nearestTo(layout, point.x);
    if (!isMoved({ ...pull, ...point })) return store.getState().select(null);
    if (!to) return;
    store.getState().addMessage(pull.from, to.participant.id, lineBelow(layout, point.y));
  };

  const source = layout.participants.find((p) => p.participant.id === pull?.from);
  const target = pull && nearestTo(layout, pull.x);
  return (
    <>
      {layout.participants.map(({ participant, x, lifeTop, lifeBottom }) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: ドラッグ専用。キーでは、参加者の欄から足せる
        <rect
          key={participant.id}
          className="grip nopan"
          data-lifeline={participant.id}
          x={x - GRIP / 2}
          y={lifeTop}
          width={GRIP}
          height={Math.max(0, lifeBottom - lifeTop)}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            const start = at(event);
            setPull({ from: participant.id, start, ...start });
          }}
          onPointerMove={(event) => pull && setPull({ ...pull, ...at(event) })}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setPull(null)}
          // 離した後のクリックで、足したメッセージの選択が外れないようにする
          onClick={(event) => event.stopPropagation()}
        />
      ))}
      {pull && source && isMoved(pull) && (
        <g className="pull">
          {target && (
            <rect
              className="target"
              x={target.x - GRIP / 2}
              y={target.lifeTop}
              width={GRIP}
              height={Math.max(0, target.lifeBottom - target.lifeTop)}
            />
          )}
          <path d={`M${source.x} ${pull.y}H${target?.x ?? pull.x}`} />
          <circle cx={target?.x ?? pull.x} cy={pull.y} r={5} />
        </g>
      )}
    </>
  );
}
