import type { LayoutBox, Point } from '@plantuml-canvas/core';

/** 線の端。`angle` は、箱に入る向き（度） */
export type EdgeTip = Point & { readonly angle: number };

export interface EdgePath {
  readonly path: string;
  readonly start: EdgeTip;
  readonly end: EdgeTip;
  readonly middle: Point;
}

const centerOf = ({ x, y, width, height }: LayoutBox): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/** 箱の中の点 `from` から `to` に向かう線が、箱から出る所。 */
function exitOf(box: LayoutBox, from: Point, to: Point): Point {
  const reach = (at: number, delta: number, low: number, size: number) => {
    if (delta === 0) return Number.POSITIVE_INFINITY;
    return ((delta > 0 ? low + size : low) - at) / delta;
  };
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const t = Math.min(1, reach(from.x, dx, box.x, box.width), reach(from.y, dy, box.y, box.height));
  return { x: from.x + dx * t, y: from.y + dy * t };
}

function loopPath(box: LayoutBox, offset: number): EdgePath {
  const right = box.x + box.width;
  const [top, bottom] = [box.y + box.height * 0.3, box.y + box.height * 0.7];
  const reach = 60 + Math.abs(offset);
  const far = right + reach;
  return {
    path: `M${right} ${top}C${far} ${top - 20} ${far} ${bottom + 20} ${right} ${bottom}`,
    start: { x: right, y: top, angle: 180 },
    end: { x: right, y: bottom, angle: 180 },
    middle: { x: right + reach * 0.75, y: (top + bottom) / 2 },
  };
}

// @trace SPEC-MOVE-004
/** 2 つの箱を、まっすぐ結ぶ。`offset` は、同じ組を結ぶ線が重ならないように横へずらす長さ。 */
export function edgePath(from: LayoutBox, to: LayoutBox, offset: number): EdgePath {
  const [a, b] = [centerOf(from), centerOf(to)];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length === 0) return loopPath(from, offset);
  const shift = { x: (-(b.y - a.y) / length) * offset, y: ((b.x - a.x) / length) * offset };
  // ずらした点が、箱の外に出ないようにする
  const inside = (box: LayoutBox, center: Point): Point => ({
    x: center.x + clamp(shift.x, box.width / 2 - 4),
    y: center.y + clamp(shift.y, box.height / 2 - 4),
  });
  const [p, q] = [inside(from, a), inside(to, b)];
  const [start, end] = [exitOf(from, p, q), exitOf(to, q, p)];
  const angle = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
  return {
    path: `M${start.x} ${start.y}L${end.x} ${end.y}`,
    start: { ...start, angle: angle > 0 ? angle - 180 : angle + 180 },
    end: { ...end, angle },
    middle: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
  };
}
