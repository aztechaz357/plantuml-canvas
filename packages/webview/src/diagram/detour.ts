import type { LayoutBox, Point } from '@canvext-for-plantuml/core';

/** 線と箱の間に、少なくとも空ける長さ */
const CLEARANCE = 6;
/** 曲がる所の、箱の角からの長さと、同じ角を回る線どうしの間 */
const TURN = 10;
const LANE = 6;
const LANES = 5;

export type Obstacle = { readonly id: string; readonly box: LayoutBox };

const isNear = ({ x, y, width, height }: LayoutBox, p: Point) =>
  p.x > x - CLEARANCE &&
  p.x < x + width + CLEARANCE &&
  p.y > y - CLEARANCE &&
  p.y < y + height + CLEARANCE;

/** 線分が、箱の中かすぐ近くを通るか。 */
export function crosses(box: LayoutBox, a: Point, b: Point, clearance = CLEARANCE): boolean {
  let [enter, exit] = [0, 1];
  for (const [from, delta, low, high] of [
    [a.x, b.x - a.x, box.x - clearance, box.x + box.width + clearance],
    [a.y, b.y - a.y, box.y - clearance, box.y + box.height + clearance],
  ] as const) {
    if (delta === 0) {
      if (from <= low || from >= high) return false;
      continue;
    }
    const [s, t] = [(low - from) / delta, (high - from) / delta];
    enter = Math.max(enter, Math.min(s, t));
    exit = Math.min(exit, Math.max(s, t));
  }
  return exit - enter > 1e-9;
}

const lengthOf = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

type Corner = Point & { readonly key: string };

/** `corners` を通って `from` から `to` へ行く、いちばん短い道筋。通れなければ `null` */
function shortest(
  from: Point,
  to: Point,
  corners: readonly Corner[],
  isOpen: (a: Point, b: Point) => boolean,
): readonly Corner[] | null {
  const spots: readonly Point[] = [from, ...corners, to];
  const far = spots.map((_, i) => (i === 0 ? 0 : Number.POSITIVE_INFINITY));
  const previous = spots.map(() => -1);
  const rest = new Set(spots.keys());
  const last = spots.length - 1;
  while (rest.size > 0) {
    let at = -1;
    for (const i of rest) if (at < 0 || (far[i] as number) < (far[at] as number)) at = i;
    if (far[at] === Number.POSITIVE_INFINITY) return null;
    if (at === last) break;
    rest.delete(at);
    for (const i of rest) {
      const [a, b] = [spots[at] as Point, spots[i] as Point];
      const length = (far[at] as number) + lengthOf(a, b);
      if (length >= (far[i] as number) || !isOpen(a, b)) continue;
      far[i] = length;
      previous[i] = at;
    }
  }
  const path: Corner[] = [];
  for (let at = previous[last] as number; at > 0; at = previous[at] as number)
    path.unshift(corners[at - 1] as Corner);
  return path;
}

// @trace SPEC-MOVE-005
/** 間にある箱をよける道筋を求める。同じ角を回る線は、重ならないように少しずつ外へずらす。 */
export class Detours {
  readonly boxes: readonly Obstacle[];
  readonly used = new Map<string, number>();

  constructor(boxes: readonly Obstacle[]) {
    this.boxes = boxes;
  }

  cornersOf({ id, box }: Obstacle): Corner[] {
    return [0, 1, 2, 3].map((i) => {
      const [right, low] = [i % 2 === 1, i >= 2];
      const key = `${i} ${id}`;
      const at = (lane: number): Point => {
        const by = TURN + lane * LANE;
        return {
          x: right ? box.x + box.width + by : box.x - by,
          y: low ? box.y + box.height + by : box.y - by,
        };
      };
      // 隣の箱に近すぎるときは、内側に寄せる
      let lane = (this.used.get(key) ?? 0) % LANES;
      while (lane > 0 && this.boxes.some((other) => isNear(other.box, at(lane)))) lane--;
      return { ...at(lane), key };
    });
  }

  /** `from` から `to` への線が曲がる所。まっすぐ引けるか、よけられなければ空 */
  between(from: Point, to: Point, ends: readonly string[]): readonly Point[] {
    // 動かして重ねた箱は、よけられない
    const others = this.boxes.filter(
      ({ id, box }) => !ends.includes(id) && !isNear(box, from) && !isNear(box, to),
    );
    const met: Obstacle[] = [];
    const corners: Corner[] = [];
    let path: readonly Corner[] = [];
    // ぶつかった箱だけを、順に加えて求め直す
    for (;;) {
      const spots = [from, ...path, to];
      const hit = others.filter(
        (o) =>
          !met.includes(o) &&
          spots.slice(1).some((spot, i) => crosses(o.box, spots[i] as Point, spot)),
      );
      if (hit.length === 0) break;
      met.push(...hit);
      corners.push(...hit.flatMap((o) => this.cornersOf(o)));
      const next = shortest(from, to, corners, (a, b) => !met.some((o) => crosses(o.box, a, b)));
      if (!next) return [];
      path = next;
    }
    for (const { key } of path) this.used.set(key, (this.used.get(key) ?? 0) + 1);
    return path.map(({ x, y }) => ({ x, y }));
  }
}
