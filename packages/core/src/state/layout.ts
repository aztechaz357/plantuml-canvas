import { Graph, layout } from '@dagrejs/dagre';
import type { Point } from '../ir/graph.ts';
import type { LayoutBox, Size } from '../layout/layout.ts';
import type { StateIR, StateNode, StateNote, Transition } from './ir.ts';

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
  /** 状態に付くメモと、浮いたメモ。鍵は行 */
  readonly notes: ReadonlyMap<number, LayoutBox>;
  /** 遷移に付くメモを、遷移の文の中心から数えた所。鍵は行 */
  readonly linkNotes: ReadonlyMap<number, LayoutBox>;
  /** 状態の位置を数えはじめる所。囲む状態の、領域の左上 */
  readonly origins: ReadonlyMap<string, Point>;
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
/** メモと、付く相手の間 */
const NOTE_GAP = 22;
const LINK_NOTE_GAP = 8;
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

export const noteSize = ({ text }: StateNote, measure: Measure): Size => ({
  width: widest(text, measure, false) + 28,
  height: Math.max(1, text.length) * STATE_LINE + 12,
});

/** 並べたものの大きさ。`isColumn` なら縦に並べる */
function stackSize(sizes: readonly Size[], isColumn: boolean): Size {
  const longest = (key: 'width' | 'height') => Math.max(0, ...sizes.map((s) => s[key]));
  const total = (key: 'width' | 'height') =>
    sizes.reduce((sum, s) => sum + s[key] + LINK_NOTE_GAP, -LINK_NOTE_GAP);
  if (sizes.length === 0) return { width: 0, height: 0 };
  return isColumn
    ? { width: longest('width'), height: total('height') }
    : { width: total('width'), height: longest('height') };
}

/** `box` の `side` に、メモを `gap` だけ離して、中央をそろえて並べる。 */
function besideBox(
  box: LayoutBox,
  side: StateNote['side'],
  sizes: readonly Size[],
  gap: number,
): LayoutBox[] {
  const isColumn = side === 'left' || side === 'right';
  const all = stackSize(sizes, isColumn);
  let along = isColumn
    ? box.y + (box.height - all.height) / 2
    : box.x + (box.width - all.width) / 2;
  return sizes.map((size) => {
    const { width, height } = size;
    const at = along;
    along += (isColumn ? height : width) + LINK_NOTE_GAP;
    if (side === 'left') return { x: box.x - gap - width, y: at, ...size };
    if (side === 'right') return { x: box.x + box.width + gap, y: at, ...size };
    if (side === 'top') return { x: at, y: box.y - gap - height, ...size };
    return { x: at, y: box.y + box.height + gap, ...size };
  });
}

// @trace SPEC-STATE-009
/** 遷移に付くメモを、文の横に置く。横に並べる図では、文の下に置く。 */
function linkNoteBoxes(
  { notes, direction }: StateIR,
  transition: Transition,
  measure: Measure,
): Map<number, LayoutBox> {
  const own = notes.filter((n) => n.target?.kind === 'transition' && n.target.id === transition.id);
  const size = labelSize(transition, measure);
  const box = { x: -size.width / 2, y: -size.height / 2, ...size };
  const boxes = new Map<number, LayoutBox>();
  const sideOf = ({ side }: StateNote) =>
    direction === 'LR' ? 'bottom' : side === 'left' ? 'left' : 'right';
  for (const [side, group] of Map.groupBy(own, sideOf)) {
    const sizes = group.map((n) => noteSize(n, measure));
    besideBox(box, side, sizes, LINK_NOTE_GAP).forEach((b, i) => {
      boxes.set((group[i] as StateNote).line, b);
    });
  }
  return boxes;
}

type Part = Size & {
  readonly states: Map<string, LayoutBox>;
  readonly headers: Map<string, number>;
  readonly splits: { id: string; from: Point; to: Point }[];
  readonly routes: Map<string, StateRoute>;
  readonly notes: Map<number, LayoutBox>;
  readonly origins: Map<string, Point>;
  /** 動かした状態がないときの大きさ。動かしても、ほかの状態の位置を変えないために使う */
  readonly auto: Size;
};
const emptyPart = (size: Size, auto = size): Part => ({
  ...{ ...size, auto, notes: new Map(), origins: new Map() },
  ...{ states: new Map(), headers: new Map(), splits: [], routes: new Map() },
});

/** `part` の中身を、`by` だけずらして `into` に入れる。 */
function place(into: Part, part: Part, by: Point) {
  const move = (p: Point): Point => ({ x: p.x + by.x, y: p.y + by.y });
  for (const [id, box] of part.states) into.states.set(id, { ...box, ...move(box) });
  for (const [line, box] of part.notes) into.notes.set(line, { ...box, ...move(box) });
  for (const [id, at] of part.origins) into.origins.set(id, move(at));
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

/** 箱の中央から `next` へ向かう線が、箱の縁を通る所 */
function border(box: LayoutBox, next: Point): Point {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const [dx, dy] = [next.x - center.x, next.y - center.y];
  const reach = Math.max(Math.abs(dx) / (box.width / 2), Math.abs(dy) / (box.height / 2));
  return reach === 0 ? center : { x: center.x + dx / reach, y: center.y + dy / reach };
}

class Arranger {
  readonly ir: StateIR;
  readonly measure: Measure;
  readonly byId: ReadonlyMap<string, StateNode>;
  readonly children: ReadonlyMap<string | null, readonly StateNode[]>;
  readonly saved: ReadonlyMap<string, Point>;

  constructor(ir: StateIR, measure: Measure) {
    this.ir = ir;
    this.measure = measure;
    this.byId = new Map(ir.states.map((s) => [s.id, s]));
    this.children = Map.groupBy(ir.states, (s) => s.parent);
    this.saved = new Map(ir.positions.map((p) => [p.nodeId, p.at]));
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
      const hasNote = this.ir.notes.some((n) => !n.target && n.parent === state.id);
      if (children.length === 0 && !hasNote) return emptyPart(this.leafSize(state));
      const regions = Array.from({ length: state.regions }, (_, region) =>
        arrangeRegion(
          state.id,
          region,
          children.filter((c) => c.region === region),
        ),
      );
      const header = headHeight(state) + bodyHeight(state);
      const isSideways = state.isSplitSideways;
      const sizeOf = (sizes: readonly Size[]): Size => {
        const longest = (key: 'width' | 'height') => Math.max(...sizes.map((r) => r[key]));
        const total = (key: 'width' | 'height') => sizes.reduce((sum, r) => sum + r[key], 0);
        return {
          width: Math.max(
            this.leafSize(state).width,
            isSideways ? total('width') : longest('width'),
          ),
          height: isSideways ? longest('height') : total('height'),
        };
      };
      // 自動の大きさで置く所を決め、動かした分は右と下へ広げる
      const auto = sizeOf(regions.map((r) => r.auto));
      const spare = isSideways ? auto.width - regions.reduce((sum, r) => sum + r.auto.width, 0) : 0;
      let along = isSideways ? spare / 2 : header;
      const places = regions.map((region) => {
        const at = isSideways
          ? { x: along, y: header + (auto.height - region.auto.height) / 2 }
          : { x: (auto.width - region.auto.width) / 2, y: along };
        along += isSideways ? region.width : region.height;
        return at;
      });
      const size = {
        width: Math.max(auto.width, ...regions.map((r, i) => (places[i]?.x ?? 0) + r.width)),
        height: Math.max(
          header + auto.height,
          ...regions.map((r, i) => (places[i]?.y ?? 0) + r.height),
        ),
      };
      const part = emptyPart(size, { width: auto.width, height: header + auto.height });
      part.headers.set(state.id, header);
      for (const [i, region] of regions.entries()) {
        const at = places[i] ?? { x: 0, y: 0 };
        if (i > 0)
          part.splits.push({
            id: `${state.id}#${i}`,
            from: isSideways ? { x: at.x, y: header } : { x: 0, y: at.y },
            to: isSideways ? { x: at.x, y: size.height } : { x: size.width, y: at.y },
          });
        place(part, region, at);
      }
      return part;
    };

    const arrangeRegion = (
      parent: string | null,
      region: number,
      states: readonly StateNode[],
    ): Part => {
      const isLR = this.ir.direction === 'LR';
      const free = this.ir.notes.filter(
        (n) => !n.target && n.parent === parent && n.region === region,
      );
      if (states.length === 0 && free.length === 0) return emptyPart(EMPTY_REGION);
      const parts = new Map(states.map((s) => [s.id, arrangeState(s)]));
      const notesOf = (id: string) =>
        this.ir.notes.filter((n) => n.target?.kind === 'state' && n.target.id === id);
      // 線の出入りしない側のメモは状態と 1 つの箱に、線の通る側のメモは別の段にする
      const isAside = ({ side }: StateNote) => (side === 'left' || side === 'right') !== isLR;
      const asides = new Map(
        states.map(({ id }) => {
          const { width, height } = (parts.get(id) as Part).auto;
          const box = { x: 0, y: 0, width, height };
          const boxes = new Map<number, LayoutBox>();
          for (const [side, group] of Map.groupBy(notesOf(id).filter(isAside), (n) => n.side)) {
            const sizes = group.map((n) => noteSize(n, this.measure));
            besideBox(box, side, sizes, NOTE_GAP).forEach((b, i) => {
              boxes.set((group[i] as StateNote).line, b);
            });
          }
          return [id, boxes] as const;
        }),
      );
      const noteKey = (n: StateNote) => `\0note${n.line}`;
      const g = new Graph({ multigraph: true });
      g.setGraph({
        ...{ rankdir: this.ir.direction, nodesep: NODE_GAP, ranksep: RANK_GAP },
        ...{ marginx: MARGIN, marginy: MARGIN, edgesep: 20 },
      });
      g.setDefaultEdgeLabel(() => ({}));
      for (const [id, { auto }] of parts) {
        // 線が状態の中央に出入りするように、両側を同じだけ広げる
        const reach = (from: 'x' | 'y', size: 'width' | 'height') =>
          Math.max(
            0,
            ...[...(asides.get(id)?.values() ?? [])].flatMap((b) => [
              -b[from],
              b[from] + b[size] - auto[size],
            ]),
          );
        g.setNode(id, {
          width: auto.width + reach('x', 'width') * 2,
          height: auto.height + reach('y', 'height') * 2,
        });
      }
      const key = JSON.stringify([parent, region]);
      const ahead = states.flatMap(({ id }) => notesOf(id).filter((n) => !isAside(n)));
      for (const note of [...ahead, ...free]) {
        g.setNode(noteKey(note), noteSize(note, this.measure));
        const isAbove = note.side === 'top' || note.side === 'left';
        if (note.target)
          g.setEdge(
            isAbove ? noteKey(note) : note.target.id,
            isAbove ? note.target.id : noteKey(note),
          );
        for (const { state } of note.links) {
          const near = this.pathOf(state).get(key);
          if (near) g.setEdge(near, noteKey(note));
        }
      }
      const inside = groups.get(key) ?? [];
      for (const { transition, from, to } of inside) {
        // 外の状態と、その中の状態をつなぐ線
        const isNested = from === to && transition.from !== transition.to;
        if (isNested) continue;
        const [above, below] = transition.isUpward ? [to, from] : [from, to];
        const size = labelSize(transition, this.measure);
        const boxes = linkNoteBoxes(this.ir, transition, this.measure);
        const reach = (from: 'x' | 'y', key: 'width' | 'height') =>
          2 *
          Math.max(
            size[key] / 2,
            ...[...boxes.values()].flatMap((b) => [-b[from], b[from] + b[key]]),
          );
        const label = { width: reach('x', 'width'), height: reach('y', 'height'), labelpos: 'c' };
        g.setEdge(above, below, label, transition.id);
      }
      layout(g);
      const { width = 0, height = 0 } = g.graph() as Partial<Size>;
      const boxes = new Map<string, LayoutBox>();
      const moves = new Map<string, Point>();
      for (const [id, { auto, width, height }] of parts) {
        const { x = 0, y = 0 } = g.node(id) as Partial<Point>;
        const own = { x: x - auto.width / 2, y: y - auto.height / 2 };
        const saved = this.saved.get(id);
        // 囲む状態の、左と上にははみ出さない
        const least = parent === null ? Number.NEGATIVE_INFINITY : MARGIN;
        const at = saved ? { x: Math.max(least, saved.x), y: Math.max(least, saved.y) } : own;
        boxes.set(id, { ...at, width, height });
        if (saved) moves.set(id, { x: at.x - own.x, y: at.y - own.y });
      }
      const notes = new Map<number, LayoutBox>();
      for (const [id, asideBoxes] of asides) {
        const { x, y } = boxes.get(id) as LayoutBox;
        for (const [line, b] of asideBoxes) notes.set(line, { ...b, x: b.x + x, y: b.y + y });
      }
      for (const note of [...ahead, ...free]) {
        const size = noteSize(note, this.measure);
        const { x = 0, y = 0 } = g.node(noteKey(note)) as Partial<Point>;
        const by = moves.get(note.target?.id ?? '') ?? { x: 0, y: 0 };
        const at = { x: x - size.width / 2 + by.x, y: y - size.height / 2 + by.y };
        notes.set(note.line, { ...at, ...size });
      }
      const all = [...boxes.values(), ...notes.values()];
      const auto = { width, height };
      const part = emptyPart(
        moves.size === 0
          ? auto
          : {
              width: Math.max(width, ...all.map((b) => b.x + b.width + MARGIN)),
              height: Math.max(height, ...all.map((b) => b.y + b.height + MARGIN)),
            },
        auto,
      );
      for (const [line, box] of notes) part.notes.set(line, box);
      for (const [id, inner] of parts) {
        const box = boxes.get(id) as LayoutBox;
        part.states.set(id, box);
        part.origins.set(id, { x: 0, y: 0 });
        place(part, inner, box);
      }
      for (const key of g.edges()) {
        const found = inside.find((i) => i.transition.id === key.name);
        if (!found) continue;
        const { transition, from, to } = found;
        if (from !== transition.from || to !== transition.to) continue;
        // 動かした状態とは、まっすぐつなぐ
        if (moves.has(from) || moves.has(to)) continue;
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
        const endOf = (id: string, end: Point, next: Point, box: LayoutBox) =>
          trim(asides.get(id)?.size ? border(box, next) : end, next, box, kindOf(id));
        points[0] = endOf(from, first, second, a);
        points[points.length - 1] = endOf(to, last, beforeLast, b);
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

// @trace SPEC-STATE-007 SPEC-STATE-014
/** 状態遷移図を自動で配置し、動かした状態は残した位置に置く。入れ子は、中から順に大きさを決める。 */
export const layoutState = (ir: StateIR, measure: Measure): StateLayout => ({
  ...new Arranger(ir, measure).arrange(),
  linkNotes: new Map(ir.transitions.flatMap((t) => [...linkNoteBoxes(ir, t, measure)])),
});
