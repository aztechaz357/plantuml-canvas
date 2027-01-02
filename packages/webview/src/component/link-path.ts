import type { ComponentLink, LayoutBox, Point } from '@canvext-for-plantuml/core';
import { nestedPath, smooth } from '../state/route.ts';
import { headTrim } from './shapes.tsx';

type Tip = Point & { readonly angle: number };
export type LinkPath = {
  readonly path: string;
  /** 端と、そこに入る向き（度） */
  readonly left: Tip;
  readonly right: Tip;
  readonly label: Point;
  /** 線の途中の印。`angle` は、左に書いたほうから右への向き */
  readonly middle: Tip;
};

const angleOf = (from: Point, to: Point) =>
  (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;

/** 始まりを、`by` だけ先へ進める。短い線では、半分まで */
function shorten(points: readonly Point[], by: number): Point[] {
  const [first, second, ...rest] = points;
  if (!first || !second || by === 0) return [...points];
  const length = Math.hypot(second.x - first.x, second.y - first.y);
  const t = length === 0 ? 0 : Math.min(0.5, by / length);
  const start = { x: first.x + (second.x - first.x) * t, y: first.y + (second.y - first.y) * t };
  return [start, second, ...rest];
}

/** 長さを `ratio` に分ける所 */
function along(points: readonly Point[], ratio: number): Tip {
  const steps = points.slice(1).map((to, i) => {
    const from = points[i] as Point;
    return { from, to, length: Math.hypot(to.x - from.x, to.y - from.y) };
  });
  let rest = steps.reduce((sum, s) => sum + s.length, 0) * ratio;
  for (const { from, to, length } of steps) {
    if (rest <= length && length > 0) {
      const t = rest / length;
      const at = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      return { ...at, angle: angleOf(from, to) };
    }
    rest -= length;
  }
  return { ...(points[0] ?? { x: 0, y: 0 }), angle: 0 };
}

// @trace SPEC-COMP-004 SPEC-COMP-006
/** 線の道筋。囲みと、その中の部品を結ぶ線だけは、配置が道筋を決めていない。 */
export function linkPath(
  link: ComponentLink,
  route: { readonly points: readonly Point[]; readonly label: Point } | undefined,
  boxOf: (id: string) => LayoutBox | undefined,
): LinkPath | null {
  let { points, label } = route ?? {};
  if (!points) {
    const [from, to] = [boxOf(link.left), boxOf(link.right)];
    if (!from || !to) return null;
    const { start, end, label: middle } = nestedPath(from, to, 0);
    [points, label] = [[start, end], middle];
  }
  const [first, second] = points as [Point, Point];
  const [beforeLast, last] = points.slice(-2) as [Point, Point];
  const trimmed = shorten(
    shorten(points, headTrim(link.leftHead)).toReversed(),
    headTrim(link.rightHead),
  ).toReversed();
  return {
    path: smooth(trimmed),
    left: { ...first, angle: angleOf(second, first) },
    right: { ...last, angle: angleOf(beforeLast, last) },
    label: label ?? first,
    // 文があれば、重ならないように左へ寄せる
    middle: along(points, link.label.length > 0 ? 0.22 : 0.5),
  };
}
