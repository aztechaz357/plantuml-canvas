export type Box = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

/** 避けるものとの間 */
const GAP = 8;

// @trace SPEC-VIEW-005 SPEC-COMP-016
/**
 * 欄をずらす量。`area` からはみ出さず、`marks` に重ならない所のうち、いちばん近い所に置く。
 * そのような所がなければ、重なっても `area` の中に置く。
 */
export function barShift(bar: Box, area: Box, marks: readonly Box[]): { x: number; y: number } {
  const inside = (x: number, y: number) => ({
    x: Math.max(area.left - bar.left, Math.min(x, area.right - bar.right)),
    y: Math.max(area.top - bar.top, Math.min(y, area.bottom - bar.bottom)),
  });
  const xs = [0, ...marks.flatMap((m) => [m.left - GAP - bar.right, m.right + GAP - bar.left])];
  const ys = [0, ...marks.flatMap((m) => [m.top - GAP - bar.bottom, m.bottom + GAP - bar.top])];
  const isClear = ({ x, y }: { x: number; y: number }) =>
    marks.every(
      (m) =>
        bar.right + x <= m.left ||
        bar.left + x >= m.right ||
        bar.bottom + y <= m.top ||
        bar.top + y >= m.bottom,
    );
  const [nearest] = xs
    .flatMap((x) => ys.map((y) => inside(x, y)))
    .filter(isClear)
    .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  return nearest ?? inside(0, 0);
}
