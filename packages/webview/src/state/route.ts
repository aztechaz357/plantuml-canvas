import type { LayoutBox, Point, StateRoute, Transition } from '@canvext-for-plantuml/core';
import { edgePath } from '../diagram/edge-path.ts';

export type StatePath = {
  readonly path: string;
  /** 端と、そこに入る向き（度） */
  readonly start: Point & { readonly angle: number };
  readonly end: Point & { readonly angle: number };
  readonly label: Point;
};

/** 同じ組を結ぶ線の間隔 */
const PARALLEL_GAP = 26;

const angleOf = (from: Point, to: Point) =>
  (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
const middleOf = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** 折れ目を丸めた線 */
export function smooth(points: readonly Point[]): string {
  const [first, ...rest] = points;
  if (!first) return '';
  const parts = [`M${first.x} ${first.y}`];
  rest.forEach((point, i) => {
    const next = rest[i + 1];
    if (!next) parts.push(`L${point.x} ${point.y}`);
    else {
      const from = i === 0 ? middleOf(first, point) : middleOf(rest[i - 1] as Point, point);
      const to = middleOf(point, next);
      parts.push(`L${from.x} ${from.y}Q${point.x} ${point.y} ${to.x} ${to.y}`);
    }
  });
  return parts.join('');
}

const contains = (a: LayoutBox, b: LayoutBox) =>
  a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height;

/** 中の状態と、囲む状態の近いほうの縁を、横にまっすぐ結ぶ。 */
export function nestedPath(from: LayoutBox, to: LayoutBox, offset: number): StatePath {
  const isOutward = contains(to, from);
  const [inner, outer] = isOutward ? [from, to] : [to, from];
  const y = inner.y + inner.height / 2 + Math.max(-1, Math.min(1, offset / PARALLEL_GAP)) * 8;
  const right = outer.x + outer.width - (inner.x + inner.width);
  const isLeft = inner.x - outer.x <= right;
  const [near, far] = [
    { x: isLeft ? inner.x : inner.x + inner.width, y },
    { x: isLeft ? outer.x : outer.x + outer.width, y },
  ];
  // 端の向きは、箱に入る向き
  const [intoInner, intoOuter] = isLeft ? [0, 180] : [180, 0];
  const [start, end] = isOutward ? [near, far] : [far, near];
  return {
    path: `M${start.x} ${start.y}L${end.x} ${end.y}`,
    start: { ...start, angle: isOutward ? intoInner : intoOuter },
    end: { ...end, angle: isOutward ? intoOuter : intoInner },
    label: middleOf(start, end),
  };
}

// @trace SPEC-STATE-003 SPEC-STATE-007
/** 遷移の線。配置が道筋を決めていなければ、箱から箱へまっすぐ引く。 */
export function statePath(
  transition: Transition,
  route: StateRoute | undefined,
  boxOf: (id: string) => LayoutBox | undefined,
  siblings: readonly Transition[],
): StatePath | null {
  const [from, to] = [boxOf(transition.from), boxOf(transition.to)];
  if (!from || !to) return null;
  if (route) {
    const { points } = route;
    const [first, second] = points as [Point, Point];
    const [beforeLast, last] = points.slice(-2) as [Point, Point];
    return {
      path: smooth(points),
      start: { ...first, angle: angleOf(second, first) },
      end: { ...last, angle: angleOf(beforeLast, last) },
      label: route.label,
    };
  }
  const index = siblings.indexOf(transition) - (siblings.length - 1) / 2;
  // 向きが逆の線では、横の向きも逆になる
  const offset = index * PARALLEL_GAP * (transition.from <= transition.to ? 1 : -1);
  if (from !== to && (contains(from, to) || contains(to, from)))
    return nestedPath(from, to, index * PARALLEL_GAP);
  const { path, start, end, middle } = edgePath(from, to, offset);
  return { path, start, end, label: middle };
}
