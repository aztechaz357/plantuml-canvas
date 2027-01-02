import {
  type GraphEdge,
  type LayoutBox,
  loopReach,
  type Point,
  type Size,
} from '@canvext-for-plantuml/core';
import { Detours } from './detour.ts';

/** 線の端。`angle` は、箱に入る向き（度）。`text` は、多重度の中心 */
export type EdgeTip = Point & { readonly angle: number; readonly text: Point };

export interface EdgePath {
  readonly path: string;
  /** 折れ線にした道筋 */
  readonly points: readonly Point[];
  readonly start: EdgeTip;
  readonly end: EdgeTip;
  /** ラベルの中心 */
  readonly middle: Point;
}

const PARALLEL_GAP = 26;
/** 角を丸める長さ */
const ROUND = 8;

const centerOf = ({ x, y, width, height }: LayoutBox): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
const lengthOf = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const toward = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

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

/** 折れ線を、始まりから `distance` だけ進んだ所。 */
function walk(points: readonly Point[], distance: number): Point {
  let rest = distance;
  for (const [i, to] of points.slice(1).entries()) {
    const from = points[i] as Point;
    const length = lengthOf(from, to);
    if (rest <= length) return length === 0 ? from : toward(from, to, rest / length);
    rest -= length;
  }
  return points.at(-1) as Point;
}
const totalOf = (points: readonly Point[]) =>
  points.slice(1).reduce((sum, p, i) => sum + lengthOf(points[i] as Point, p), 0);

const around = ({ x, y }: Point, { width, height }: Size): LayoutBox => ({
  ...{ x: x - width / 2, y: y - height / 2, width, height },
});
const overlaps = (a: LayoutBox, b: LayoutBox) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** 折れ線の角を丸めて描く。 */
function drawn(points: readonly Point[]): string {
  const [first, last] = [points[0] as Point, points.at(-1) as Point];
  const turns = points.slice(1, -1).map((p, i) => {
    const [before, after] = [points[i] as Point, points[i + 2] as Point];
    const cut = (to: Point) => toward(p, to, Math.min(0.5, ROUND / (lengthOf(p, to) || 1)));
    const [a, b] = [cut(before), cut(after)];
    return `L${a.x} ${a.y}Q${p.x} ${p.y} ${b.x} ${b.y}`;
  });
  return `M${first.x} ${first.y}${turns.join('')}L${last.x} ${last.y}`;
}

type Line = Pick<EdgePath, 'path' | 'points'> & {
  readonly angles: readonly [number, number];
  /** 自分に戻る線で、ラベルを置く所 */
  readonly side?: Point;
};

/** 自分に戻る線。箱の右の外を回る。 */
function loopLine(box: LayoutBox, control: number, side = control * 0.75): Line {
  const right = box.x + box.width;
  const [top, bottom] = [box.y + box.height * 0.3, box.y + box.height * 0.7];
  const far = right + control;
  const curve = (t: number): Point => {
    const s = 1 - t;
    return {
      x: right * (s ** 3 + t ** 3) + far * 3 * s * t,
      y:
        top * s ** 3 + (top - 20) * 3 * s * s * t + (bottom + 20) * 3 * s * t * t + bottom * t ** 3,
    };
  };
  return {
    path: `M${right} ${top}C${far} ${top - 20} ${far} ${bottom + 20} ${right} ${bottom}`,
    points: Array.from({ length: 13 }, (_, i) => curve(i / 12)),
    angles: [180, 180],
    side: { x: right + side, y: (top + bottom) / 2 },
  };
}

// @trace SPEC-MOVE-004 SPEC-MOVE-005
/** 2 つの箱を、間にある箱をよけて結ぶ。`offset` は、同じ組を結ぶ線を横へずらす長さ。 */
function directLine(
  [from, to]: readonly [LayoutBox, LayoutBox],
  offset: number,
  detour: (p: Point, q: Point) => readonly Point[],
): Line {
  const [a, b] = [centerOf(from), centerOf(to)];
  const length = lengthOf(a, b) || 1;
  const shift = { x: (-(b.y - a.y) / length) * offset, y: ((b.x - a.x) / length) * offset };
  // ずらした点が、箱の外に出ないようにする
  const inside = (box: LayoutBox, center: Point): Point => ({
    x: center.x + clamp(shift.x, box.width / 2 - 4),
    y: center.y + clamp(shift.y, box.height / 2 - 4),
  });
  const [p, q] = [inside(from, a), inside(to, b)];
  const turns = detour(p, q);
  const [next, last] = [turns[0] ?? q, turns.at(-1) ?? p];
  const points = [exitOf(from, p, next), ...turns, exitOf(to, q, last)];
  const angleOf = (s: Point, t: Point) => (Math.atan2(t.y - s.y, t.x - s.x) * 180) / Math.PI;
  return { path: drawn(points), points, angles: [angleOf(next, p), angleOf(last, q)] };
}

// @trace SPEC-VIEW-005 SPEC-MOVE-005
/** 多重度を、線の端のすぐ横で、箱に隠れない所に置く。 */
function tipOf(line: Line, isEnd: boolean, size: Size, boxes: readonly LayoutBox[]): EdgeTip {
  const points = isEnd ? line.points.toReversed() : line.points;
  const [at, angle] = [points[0] as Point, line.angles[isEnd ? 1 : 0]];
  // 自分に戻る線では、箱の右の、線の上と下
  if (line.side)
    return { ...at, angle, text: { x: at.x + size.width / 2 + 4, y: at.y + (isEnd ? 18 : -18) } };
  const radian = (angle * Math.PI) / 180;
  const aside = {
    x: Math.abs(Math.sin(radian)) * Math.max(18, size.width / 2 + 4),
    y: -Math.abs(Math.cos(radian)) * 18,
  };
  const spots = [16, 24, 32, 44, 56, 72, 90].flatMap((back) => {
    const { x, y } = walk(points, back);
    return [1, -1].map((side) => ({ x: x + aside.x * side, y: y + aside.y * side }));
  });
  const isFree = (p: Point) => !boxes.some((b) => overlaps(b, around(p, size)));
  return { ...at, angle, text: spots.find(isFree) ?? (spots[0] as Point) };
}

/** ラベルを、線の真ん中に近く、箱に隠れない所に置く。 */
function middleOf({ points, side }: Line, size: Size, taken: readonly LayoutBox[]): Point {
  if (side) return side;
  const total = totalOf(points);
  const steps = Math.floor(total / 2 / 6);
  const [x, y] = [size.width / 2 + 6, size.height / 2 + 6];
  // 線の上になければ、線のすぐ横に置く
  const beside = [
    [{ x: 0, y: 0 }],
    [
      { x: 0, y: -y },
      { x: 0, y },
      { x: -x, y: 0 },
      { x, y: 0 },
    ],
  ];
  for (const shifts of beside)
    for (let i = 0; i <= steps; i++)
      for (const sign of [1, -1]) {
        const at = walk(points, total / 2 + sign * i * 6);
        const spots = shifts.map((s) => ({ x: at.x + s.x, y: at.y + s.y }));
        const free = spots.find((p) => !taken.some((b) => overlaps(b, around(p, size))));
        if (free) return free;
      }
  return walk(points, total / 2);
}

// @trace SPEC-MOVE-004
/** ほかの箱をよけずに、2 つの箱を結ぶ。同じ箱なら、外を回る。 */
export function edgePath(from: LayoutBox, to: LayoutBox, offset: number) {
  const isLoop = lengthOf(centerOf(from), centerOf(to)) === 0;
  const { path, points, angles, side } = isLoop
    ? loopLine(from, 60 + Math.abs(offset))
    : directLine([from, to], offset, () => []);
  return {
    path,
    start: { ...(points[0] as Point), angle: angles[0] },
    end: { ...(points.at(-1) as Point), angle: angles[1] },
    middle: side ?? walk(points, totalOf(points) / 2),
  };
}

export interface TextSizes {
  readonly label: (text: string) => Size;
  readonly end: (text: string) => Size;
}

/** すべての線の道筋と、ラベル・多重度の位置を決める。 */
export function edgePaths(
  edges: readonly GraphEdge[],
  boxes: ReadonlyMap<string, LayoutBox>,
  sizes: TextSizes,
): Map<string, EdgePath> {
  const all = [...boxes.values()];
  const detours = new Detours([...boxes].map(([id, box]) => ({ id, box })));
  const pairOf = (e: GraphEdge) => JSON.stringify([e.from, e.to].sort());
  const pairs = Map.groupBy(edges, pairOf);
  const paths = new Map<string, EdgePath>();
  for (const edge of edges) {
    const [from, to] = [boxes.get(edge.from), boxes.get(edge.to)];
    if (!from || !to) continue;
    const same = pairs.get(pairOf(edge)) ?? [];
    const index = same.indexOf(edge);
    const offset = (index - (same.length - 1) / 2) * PARALLEL_GAP;
    const label = sizes.label(edge.label);
    const { control, middle: side } = loopReach(index, label.width);
    const line =
      edge.from === edge.to
        ? loopLine(from, control, side)
        : // 向きが逆の線では、横の向きも逆になる
          directLine([from, to], edge.from <= edge.to ? offset : -offset, (p, q) =>
            detours.between(p, q, [edge.from, edge.to]),
          );
    const texts = [sizes.end(edge.fromText), sizes.end(edge.toText)] as const;
    const start = tipOf(line, false, texts[0], all);
    const end = tipOf(line, true, texts[1], all);
    const ends = [
      ...(edge.fromText ? [around(start.text, texts[0])] : []),
      ...(edge.toText ? [around(end.text, texts[1])] : []),
    ];
    const middle = middleOf(line, label, [...all, ...ends]);
    paths.set(edge.id, { path: line.path, points: line.points, start, end, middle });
  }
  return paths;
}
