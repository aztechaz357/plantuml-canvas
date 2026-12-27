import { useReactFlow } from '@xyflow/react';
import { useEffect, useRef } from 'react';
import { useEditor } from '../store/context.ts';

/** 上の欄に隠れる高さ */
const TOP = 60;
/** これだけ見えていれば、図を動かさない */
const ENOUGH = 40;

// @trace SPEC-SYNC-006
/** コードのカーソルの所にあるものが図の外なら、見える所まで図を動かす。 */
export function PointedView() {
  const pointed = useEditor((s) => (s.isPointed ? JSON.stringify(s.selection) : null));
  const flow = useReactFlow();
  const own = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = () => {
      const pane = own.current?.closest('.react-flow');
      const drawn = pane?.querySelector('.selected');
      if (!pane || !drawn) return;
      const [view, box] = [pane.getBoundingClientRect(), drawn.getBoundingClientRect()];
      const isShown = (from: number, to: number, start: number, end: number) =>
        Math.min(to, end) - Math.max(from, start) >= Math.min(ENOUGH, end - start, to - from);
      const top = view.top + TOP;
      if (
        isShown(view.left, view.right, box.left, box.right) &&
        isShown(top, view.bottom, box.top, box.bottom)
      )
        return;
      const { x, y, zoom } = flow.getViewport();
      void flow.setViewport({
        x: x + (view.left + view.right - box.left - box.right) / 2,
        y: y + (top + view.bottom - box.top - box.bottom) / 2,
        zoom,
      });
    };
    if (!pointed) return;
    // React Flow は、少し遅れて描き直す
    const frame = requestAnimationFrame(show);
    return () => cancelAnimationFrame(frame);
  }, [pointed, flow]);
  return <span ref={own} hidden />;
}
