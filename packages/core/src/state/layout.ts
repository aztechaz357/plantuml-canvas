import { Graph, layout } from '@dagrejs/dagre';
import type { Point } from '../ir/graph.ts';
import type { LayoutBox, Size } from '../layout/layout.ts';
import type { StateIR, StateNode, Transition } from './ir.ts';

/** 14px の文字の幅 */
type Measure = (text: string, isBold?: boolean) => number;

/** 遷移の線。`points` は 2 つ以上 */
export interface StateRoute {
  readonly points: readonly Point[];
  /** 文の中心 */
  readonly label: Point;
}

export interface StateLayout extends Size {
  readonly states: ReadonlyMap<string, LayoutBox>;
  /** 入れ子の状態の、見出しの高さ。中に状態がなければ入らない */
  readonly headers: ReadonlyMap<string, number>;
  /** 領域を分ける線 */
  readonly splits: readonly { readonly id: string; readonly from: Point; readonly to: Point }[];
  /** 別の枠や領域へ渡る遷移は入らない。箱から箱へまっすぐ引く */
  readonly routes: ReadonlyMap<string, StateRoute>;
}

export const STATE_LINE = 18;
/** 名前の上下の余白 */
export const STATE_PADDING = 9;
const SIDE = 14;
const MIN_WIDTH = 64;
const MARGIN = 16;
const NODE_GAP = 44;
const RANK_GAP = 48;
/** 自分への遷移の輪が、箱から離れる長さ */
const LOOP = 24;
const BAR = { long: 96, short: 8 };
const EMPTY_REGION: Size = { width: 40, height: 24 };
const SIZES: Partial<Record<StateNode['kind'], number>> = {
  ...{ start: 20, end: 24, choice: 30, history: 28, deepHistory: 28, entry: 18, exit: 18 },
};

const headHeight = ({ label }: StateNode) => label.length * STATE_LINE + STATE_PADDING * 2;
const bodyHeight = ({ descriptions }: StateNode) =>
  descriptions.length > 0 ? descriptions.length * STATE_LINE + STATE_PADDING : 0;
const widest = (lines: readonly string[], measure: Measure, isBold: boolean) =>
  Math.max(0, ...lines.map((l) => Math.ceil(measure(l, isBold))));

/** 遷移の文の大きさ。文がなければ 0 */
export const labelSize = ({ label }: Transition, measure: Measure): Size => ({
  width: label.length > 0 ? widest(label, measure, false) + 12 : 0,
  height: label.length > 0 ? label.length * STATE_LINE + 4 : 0,
});

type Part = Size & {
  readonly states: Map<string, LayoutBox>;
  readonly headers: Map<string, number>;
  readonly splits: { id: string; from: Point; to: Point }[];
  readonly routes: Map<string, StateRoute>;
};
const emptyPart = (size: Size): Part => ({
  ...size,
  ...{ states: new Map(), headers: new Map(), splits: [], routes: new Map() },
});

/** `part` の中身を、`by` だけずらして `into` に入れる。 */
function place(into: Part, part: Part, by: Point) {
  const move = (p: Point): Point => ({ x: p.x + by.x, y: p.y + by.y });
  for (const [id, box] of part.states) into.states.set(id, { ...box, ...move(box) });
  for (const [id, height] of part.headers) into.headers.set(id, height);
  for (const { id, from, to } of part.splits)
    into.splits.push({ id, from: move(from), to: move(to) });
  for (const [id, { points, label }] of part.routes)
    into.routes.set(id, { points: points.map(move), label: move(label) });
}

/** 線の端を、四角ではない形の縁に合わせる。 */
function trim(end: Point, next: Point, box: LayoutBox, kind: StateNode['kind']): Point {
  if (!SIZES[kind]) return end;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const [dx, dy] = [next.x - center.x, next.y - center.y];
  const length = kind === 'choice' ? Math.abs(dx) + Math.abs(dy) : Math.hypot(dx, dy);
  if (length === 0) return end;
  const reach = box.width / 2 / length;
  return { x: center.x + dx * reach, y: center.y + dy * reach };
}

/** 自分への遷移。縦に並べる図では右、横に並べる図では下に、`label` を通る輪を出す。 */
function loopOf(box: LayoutBox, label: Point, direction: StateIR['direction']): StateRoute {
  const isSideways = direction === 'LR';
  const [edge, center, half] = isSideways
    ? [box.y + box.height, box.x + box.width / 2, box.width / 2]
    : [box.x + box.width, box.y + box.height / 2, box.height / 2];
  const far = Math.max(edge + LOOP, isSideways ? label.y : label.x);
  const near = Math.min(12, half * 0.6);
  const at = (along: number, across: number): Point =>
    isSideways ? { x: along, y: across } : { x: across, y: along };
  return {
    points: [
      ...[at(center - near, edge), at(center - near, far)],
      ...[at(center + near, far), at(center + near, edge)],
    ],
    label: at(center, far),
  };
}

class Arranger {
  readonly ir: StateIR;
  readonly measure: Measure;
  readonly byId: ReadonlyMap<string, StateNode>;
  readonly children: ReadonlyMap<string | null, readonly StateNode[]>;

  constructor(ir: StateIR, measure: Measure) {
    this.ir = ir;
    this.measure = measure;
    this.byId = new Map(ir.states.map((s) => [s.id, s]));
    this.children = Map.groupBy(ir.states, (s) => s.parent);
  }

  leafSize(state: StateNode): Size {
    const { kind, label, descriptions } = state;
    if (kind === 'fork' || kind === 'join')
      return this.ir.direction === 'LR'
        ? { width: BAR.short, height: BAR.long }
        : { width: BAR.long, height: BAR.short };
    const size = SIZES[kind];
    if (size) return { width: size, height: size };
    const text = Math.max(
      widest(label, this.measure, true),
      widest(descriptions, this.measure, false),
    );
    return {
      width: Math.max(MIN_WIDTH, text + SIDE * 2),
      height: headHeight(state) + bodyHeight(state),
    };
  }

  /** `id` から外へ順に、`(親, 領域)` ごとの、その中での代表 */
  pathOf(id: string): Map<string, string> {
    const path = new Map<string, string>();
    for (let s = this.byId.get(id); s; s = s.parent === null ? undefined : this.byId.get(s.parent))
      path.set(JSON.stringify([s.parent, s.region]), s.id);
    return path;
  }

  /** 遷移を、両端を含むいちばん内側の領域ごとに分ける。 */
  transitionsByRegion() {
    const groups = new Map<string, { transition: Transition; from: string; to: string }[]>();
    for (const transition of this.ir.transitions) {
      const target = this.pathOf(transition.to);
      for (const [key, from] of this.pathOf(transition.from)) {
        const to = target.get(key);
        if (to === undefined) continue;
        groups.set(key, [...(groups.get(key) ?? []), { transition, from, to }]);
        break;
      }
    }
    return groups;
  }

  arrange(): Part {
    const groups = this.transitionsByRegion();
    const arrangeState = (state: StateNode): Part => {
      const children = this.children.get(state.id) ?? [];
      if (children.length === 0) return emptyPart(this.leafSize(state));
      const regions = Array.from({ length: state.regions }, (_, region) =>
        arrangeRegion(
          state.id,
          region,
          children.filter((c) => c.region === region),
        ),
      );
      const header = headHeight(state) + bodyHeight(state);
      const isSideways = state.isSplitSideways;
      const longest = (key: 'width' | 'height') => Math.max(...regions.map((r) => r[key]));
      const total = (key: 'width' | 'height') => regions.reduce((sum, r) => sum + r[key], 0);
      const inner = {
        width: Math.max(this.leafSize(state).width, isSideways ? total('width') : longest('width')),
        height: isSideways ? longest('height') : total('height'),
      };
      const part = emptyPart({ width: inner.width, height: header + inner.height });
      part.headers.set(state.id, header);
      let along = isSideways ? (inner.width - total('width')) / 2 : header;
      for (const [i, region] of regions.entries()) {
        const at = isSideways
          ? { x: along, y: header + (inner.height - region.height) / 2 }
          : { x: (inner.width - region.width) / 2, y: along };
        if (i > 0)
          part.splits.push({
            id: `${state.id}#${i}`,
            from: isSideways ? { x: along, y: header } : { x: 0, y: along },
            to: isSideways ? { x: along, y: part.height } : { x: inner.width, y: along },
          });
        place(part, region, at);
        along += isSideways ? region.width : region.height;
      }
      return part;
    };

    const arrangeRegion = (
      parent: string | null,
      region: number,
      states: readonly StateNode[],
    ): Part => {
      if (states.length === 0) return emptyPart(EMPTY_REGION);
      const parts = new Map(states.map((s) => [s.id, arrangeState(s)]));
      const g = new Graph({ multigraph: true });
      g.setGraph({
        ...{ rankdir: this.ir.direction, nodesep: NODE_GAP, ranksep: RANK_GAP },
        ...{ marginx: MARGIN, marginy: MARGIN, edgesep: 20 },
      });
      g.setDefaultEdgeLabel(() => ({}));
      for (const [id, { width, height }] of parts) g.setNode(id, { width, height });
      const inside = groups.get(JSON.stringify([parent, region])) ?? [];
      for (const { transition, from, to } of inside) {
        // 外の状態と、その中の状態をつなぐ線
        const isNested = from === to && transition.from !== transition.to;
        if (isNested) continue;
        const [above, below] = transition.isUpward ? [to, from] : [from, to];
        const size = labelSize(transition, this.measure);
        g.setEdge(above, below, { ...size, labelpos: 'c' }, transition.id);
      }
      layout(g);
      const { width = 0, height = 0 } = g.graph() as Partial<Size>;
      const part = emptyPart({ width, height });
      for (const [id, inner] of parts) {
        const { x = 0, y = 0 } = g.node(id) as Partial<Point>;
        const at = { x: x - inner.width / 2, y: y - inner.height / 2 };
        part.states.set(id, { ...at, width: inner.width, height: inner.height });
        place(part, inner, at);
      }
      for (const key of g.edges()) {
        const found = inside.find((i) => i.transition.id === key.name);
        if (!found) continue;
        const { transition, from, to } = found;
        if (from !== transition.from || to !== transition.to) continue;
        const edge = g.edge(key) as { points?: Point[]; x?: number; y?: number };
        const points = (edge.points ?? []).map(({ x, y }) => ({ x, y }));
        if (transition.isUpward) points.reverse();
        const [first, second] = points;
        const [last, beforeLast] = [points.at(-1), points.at(-2)];
        const [a, b] = [part.states.get(from), part.states.get(to)];
        if (!first || !second || !last || !beforeLast || !a || !b) continue;
        if (from === to) {
          const label = { x: edge.x ?? a.x + a.width + LOOP, y: edge.y ?? a.y + a.height + LOOP };
          part.routes.set(transition.id, loopOf(a, label, this.ir.direction));
          continue;
        }
        const kindOf = (id: string) => this.byId.get(id)?.kind ?? 'state';
        points[0] = trim(first, second, a, kindOf(from));
        points[points.length - 1] = trim(last, beforeLast, b, kindOf(to));
        const middle = points[Math.floor(points.length / 2)] ?? first;
        part.routes.set(transition.id, {
          points,
          label: { x: edge.x ?? middle.x, y: edge.y ?? middle.y },
        });
      }
      return part;
    };
    return arrangeRegion(null, 0, this.children.get(null) ?? []);
  }
}

// @trace SPEC-STATE-007
/** 状態遷移図を自動で配置する。入れ子は、中から順に大きさを決める。 */
export const layoutState = (ir: StateIR, measure: Measure): StateLayout =>
  new Arranger(ir, measure).arrange();
