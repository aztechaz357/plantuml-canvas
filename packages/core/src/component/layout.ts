import { Graph, layout } from '@dagrejs/dagre';
import type { Point } from '../ir/graph.ts';
import type { LayoutBox, Size } from '../layout/layout.ts';
import { type Constraint, steadyOrder } from '../layout/order.ts';
import type {
  ComponentElement,
  ComponentIR,
  ComponentKind,
  ComponentLink,
  ComponentNote,
} from './ir.ts';

/** 14px の文字の幅 */
type Measure = (text: string, isBold?: boolean) => number;

export interface ComponentRoute {
  /** 2 つ以上 */
  readonly points: readonly Point[];
  /** 文の中心 */
  readonly label: Point;
}

export interface ComponentLayout extends Size {
  readonly elements: ReadonlyMap<string, LayoutBox>;
  /** 中に部品を置いた囲み */
  readonly groups: ReadonlySet<string>;
  /** 絵の上に名前を書くもの。下からだけ線が付く */
  readonly raised: ReadonlySet<string>;
  /** 囲みと、その中の部品を結ぶ線は入らない */
  readonly routes: ReadonlyMap<string, ComponentRoute>;
  /** 線に付くメモは、線の文の横に置く。鍵は行 */
  readonly notes: ReadonlyMap<number, LayoutBox>;
}

export const COMPONENT_LINE = 18;
/** 仕切りの線だけの行 */
export const isDivider = (line: string) => /^(?:-{2,}|={2,}|\.{2,}|_{2,})$/.test(line);
const MARGIN = 16;
const NODE_GAP = 40;
const EDGE_GAP = 20;
const RANK_GAP = 64;
const LINK_NOTE_GAP = 8;
/** 囲みの下の余白 */
const GROUP_GAP = 20;
/** 動かした部品と、囲みの左右の縁の間 */
const NESTED_GAP = 14;
const PORT = 12;
/** 自分につながる線が、右に出る長さと、線どうしの間 */
const LOOP = 28;
const LOOP_GAP = 12;
/** 間の箱をよけるときに、箱から離す長さ */
const HOP = 12;

type Insets = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};
const insets = (top: number, right = 14, bottom = 9, left = 14): Insets => ({
  ...{ top, right, bottom, left },
});
const PLAIN = insets(9);
/** 形の中で、文を置けない部分 */
const INSETS: Partial<Record<ComponentKind, Insets>> = {
  component: insets(9, 34),
  ...{ database: insets(20, 14, 13), queue: insets(9, 24), stack: insets(9, 20, 9, 20) },
  ...{ node: insets(18, 24), cloud: insets(17, 24, 17, 24), hexagon: insets(9, 26, 9, 26) },
  ...{ folder: insets(21), package: insets(21), frame: insets(18), person: insets(32) },
  ...{ artifact: insets(9, 32), file: insets(9, 24), collections: insets(9, 20, 15) },
  ...{ process: insets(9, 24, 9, 26), action: insets(9, 26), storage: insets(12, 20, 12, 20) },
  label: insets(4, 4, 4, 4),
};
export const componentInsets = (kind: ComponentKind): Insets => INSETS[kind] ?? PLAIN;

/** 絵の下に名前を書くものの、絵の大きさ */
const FIGURES: Partial<Record<ComponentKind, Size>> = {
  interface: { width: 24, height: 24 },
  actor: { width: 36, height: 50 },
  boundary: { width: 46, height: 30 },
  control: { width: 30, height: 34 },
  entity: { width: 30, height: 32 },
};
export const componentFigure = (kind: ComponentKind): Size | null => FIGURES[kind] ?? null;

/** 図に出す行。型を先に書く */
export const componentLines = ({ stereotypes, label }: ComponentElement): readonly string[] => {
  const shown = stereotypes.filter((s) => !s.startsWith('$')).map((s) => `«${s}»`);
  return shown.length > 0 ? [shown.join(''), ...label] : label;
};

const textSize = (lines: readonly string[], measure: Measure, isBold: boolean): Size => ({
  width: Math.max(
    0,
    ...lines.filter((l) => !isDivider(l)).map((l) => Math.ceil(measure(l, isBold))),
  ),
  height: Math.max(1, lines.length) * COMPONENT_LINE,
});

/** 絵の中心が箱の中央に来るように、上にも名前と同じだけ空ける */
function sizeOf(element: ComponentElement, measure: Measure): Size {
  const { kind } = element;
  const text = textSize(componentLines(element), measure, true);
  const figure = FIGURES[kind];
  if (figure)
    return {
      width: Math.max(figure.width, text.width + 4),
      height: figure.height + text.height * 2 + 4,
    };
  if (kind === 'port' || kind === 'portout')
    return { width: PORT + (text.width + 6) * 2, height: PORT };
  if (kind === 'usecase')
    return { width: Math.max(80, text.width * 1.3 + 32), height: text.height * 1.4 + 18 };
  const { left, right, top, bottom } = componentInsets(kind);
  return {
    width: Math.max(kind === 'label' ? 0 : 72, text.width + left + right),
    height: text.height + top + bottom,
  };
}

// @trace SPEC-COMP-015
/** package の左上のタブの高さ。中身があれば、タブに名前を書く。タブのない形なら 0 */
export const tabHeight = (element: ComponentElement, isGroup: boolean): number => {
  if (element.kind !== 'folder' && element.kind !== 'package') return 0;
  return isGroup ? componentLines(element).length * COMPONENT_LINE + 8 : 14;
};

/** 囲みの見出しの高さ */
const headHeight = (element: ComponentElement) =>
  (tabHeight(element, true) ||
    componentInsets(element.kind).top + componentLines(element).length * COMPONENT_LINE) + 10;

export const componentNoteSize = ({ text }: ComponentNote, measure: Measure): Size => {
  const { width, height } = textSize(text, measure, false);
  return { width: width + 28, height: height + 12 };
};
const linkLabelSize = ({ label }: ComponentLink, measure: Measure): Size => {
  if (label.length === 0) return { width: 0, height: 0 };
  const { width, height } = textSize(label, measure, false);
  return { width: width + 12, height: height + 4 };
};

const centerOf = (b: LayoutBox): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const around = ({ x, y }: Point, { width, height }: Size) => ({
  ...{ x: x - width / 2, y: y - height / 2, width, height },
});
const holdsPoint = (b: LayoutBox, p: Point) =>
  p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;

/** 線の端を付ける所。絵なら、名前を除いた部分 */
export interface ComponentShape extends LayoutBox {
  readonly isRound: boolean;
}
export function componentShape(element: ComponentElement, box: LayoutBox, isGroup: boolean) {
  const { kind } = element;
  const figure = isGroup ? undefined : FIGURES[kind];
  const isPort = !isGroup && (kind === 'port' || kind === 'portout');
  const own = isPort ? { width: PORT, height: PORT } : figure;
  const isRound = !isGroup && (kind === 'interface' || kind === 'usecase');
  // 見出しの札の右は、囲みの外
  const tab = tabHeight(element, isGroup);
  if (tab > 0) return { ...box, y: box.y + tab, height: box.height - tab, isRound };
  return { ...(own ? around(centerOf(box), own) : box), isRound };
}

/** 形の中の `from` から外の `to` へ向かう線が、縁を通る所 */
function exitOf(shape: ComponentShape, from: Point, to: Point): Point {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const at = (t: number): Point => ({ x: from.x + dx * t, y: from.y + dy * t });
  if (shape.isRound) {
    const [c, rx, ry] = [centerOf(shape), shape.width / 2, shape.height / 2];
    const [px, py, qx, qy] = [(from.x - c.x) / rx, (from.y - c.y) / ry, dx / rx, dy / ry];
    const [a, b, k] = [qx * qx + qy * qy, px * qx + py * qy, px * px + py * py - 1];
    return a === 0 ? from : at((-b + Math.sqrt(Math.max(0, b * b - a * k))) / a);
  }
  const reach = (start: number, delta: number, low: number, size: number) =>
    delta === 0 ? 1 : ((delta > 0 ? low + size : low) - start) / delta;
  return at(
    Math.max(
      0,
      Math.min(
        1,
        reach(from.x, dx, shape.x, shape.width),
        reach(from.y, dy, shape.y, shape.height),
      ),
    ),
  );
}

/** 折れ線のうち、はじめの形から出た後だけを残す。 */
function leave(points: readonly Point[], shape: ComponentShape): Point[] | null {
  const last = points.findLastIndex((p) => holdsPoint(shape, p));
  const [from, to] = [points[last], points[last + 1]];
  if (last < 0) return [...points];
  return from && to ? [exitOf(shape, from, to), ...points.slice(last + 1)] : null;
}
/** 両端を、形の縁に合わせる。形が重なっていれば `null` */
function clip(points: readonly Point[], from: ComponentShape, to: ComponentShape): Point[] | null {
  const left = leave(points, from);
  return left && (leave(left.toReversed(), to)?.toReversed() ?? null);
}

/** 横に並べる組ごとに、間に置く文 */
type Level = { readonly from: string; readonly to: string; readonly links: ComponentLink[] };

/** 名前を書く所を決める前の配置 */
type Placed = Omit<ComponentLayout, 'raised' | 'groups'>;

class Arranger {
  readonly ir: Omit<ComponentIR, 'positions'>;
  readonly measure: Measure;
  readonly byId: ReadonlyMap<string, ComponentElement>;
  readonly children: ReadonlyMap<string | null, readonly ComponentElement[]>;
  readonly groups: ReadonlySet<string>;
  /** 自分につながる線 */
  readonly loops: ReadonlyMap<string, readonly ComponentLink[]>;
  readonly isLR: boolean;
  /** 並べる順を逆にして配置し、できた図を裏返す */
  readonly isMirrored: boolean;
  /** 同じ段にそろえる力 */
  readonly pull: number;
  /** 段に沿った座標の決め方。なければ、dagre が 4 通りの中間をとる */
  readonly align: 'UL' | undefined;
  readonly g = new Graph({ compound: true, multigraph: true });
  /** 左から右（左から右の図では上から下）の順 */
  readonly orders: Constraint[] = [];
  readonly orderKeys = new Map<string, Set<string>>();
  /** 同じ段に並べるもの */
  readonly rows = new Map<string, string>();
  readonly levels = new Map<string, Level>();
  /** 並べ方の悪さ。前にあるものほど重い */
  faults: readonly number[] = [];
  /** 段の高さ */
  heights: Map<number, number> | null = null;
  /** 部品を動かす前の配置 */
  auto: Placed | null = null;

  constructor(
    ir: Omit<ComponentIR, 'positions'>,
    measure: Measure,
    isMirrored: boolean,
    pull: number,
    align?: 'UL',
  ) {
    this.ir = ir;
    this.align = align;
    this.isMirrored = isMirrored;
    this.pull = pull;
    this.measure = measure;
    this.isLR = ir.direction === 'LR';
    this.byId = new Map(ir.elements.map((e) => [e.id, e]));
    this.children = Map.groupBy(ir.elements, (e) => e.parent);
    this.groups = new Set(ir.elements.flatMap(({ parent }) => (parent === null ? [] : [parent])));
    this.loops = Map.groupBy(
      ir.links.filter((l) => l.left === l.right),
      (l) => l.left,
    );
  }

  /** 名前が重なって、囲みをポートとしても宣言した本文がある。そのときは囲みとして描く */
  isPort(id: string): boolean {
    if (this.groups.has(id)) return false;
    const kind = this.byId.get(id)?.kind;
    return kind === 'port' || kind === 'portout';
  }

  /** `id` を囲むもの。内側から外側へ */
  outsideOf(id: string): string[] {
    const all: string[] = [];
    for (let at = this.byId.get(id)?.parent ?? null; at !== null; ) {
      all.push(at);
      at = this.byId.get(at)?.parent ?? null;
    }
    return all;
  }

  /** 囲みにつながる線は、中の部品につながるものとして並べる。 */
  leafOf(id: string, isSource: boolean): string | null {
    if (!this.groups.has(id)) return id;
    const inner = (at: string): string[] =>
      (this.children.get(at) ?? []).flatMap((c) => (this.groups.has(c.id) ? inner(c.id) : [c.id]));
    const all = inner(id);
    const inside = new Set(all);
    const isBusy = (leaf: string) =>
      this.ir.links.some((l) => {
        const [above, below] = l.isTurned ? [l.right, l.left] : [l.left, l.right];
        return isSource ? above === leaf && inside.has(below) : below === leaf && inside.has(above);
      });
    const free = all.filter((leaf) => !isBusy(leaf));
    return free.find((leaf) => !this.isPort(leaf)) ?? free[0] ?? all[0] ?? null;
  }

  rowOf(key: string): string {
    const up = this.rows.get(key) ?? key;
    if (up === key) return key;
    const top = this.rowOf(up);
    this.rows.set(key, top);
    return top;
  }

  /** `left` と `right` を同じ段に、この順で並べる。 */
  putBeside(first: string, second: string) {
    const [left, right] = this.isMirrored ? [second, first] : [first, second];
    for (const key of [left, right]) if (!this.rows.has(key)) this.rows.set(key, key);
    this.rows.set(this.rowOf(left), this.rowOf(right));
    // 並べ替えは、同じ囲みの中のものどうしでしかできない
    const pathOf = (key: string) => {
      const path = [key];
      for (let at = this.g.parent(key); at; at = this.g.parent(at)) path.unshift(at);
      return path;
    };
    const [a, b] = [pathOf(left), pathOf(right)];
    const at = a.findIndex((key, i) => key !== b[i]);
    const [from, to] = [a[at], b[at]];
    if (!from || !to) return;
    // 順番が輪になると並べられない
    const reaches = (start: string, seen = new Set<string>()): boolean =>
      start === from ||
      [...(this.orderKeys.get(start) ?? [])].some((next) => {
        if (seen.has(next)) return false;
        seen.add(next);
        return reaches(next, seen);
      });
    if (reaches(to)) return;
    this.orderKeys.set(from, (this.orderKeys.get(from) ?? new Set()).add(to));
    this.orders.push({ left: from, right: to });
  }

  put(key: string, size: Size, parent: string | null) {
    this.g.setNode(key, { ...size });
    if (parent !== null) this.g.setParent(key, `e:${parent}`);
  }

  // @trace SPEC-COMP-005
  putElements() {
    const { g, ir, measure } = this;
    const widths = new Map<string, number>();
    for (const element of ir.elements) {
      if (!this.groups.has(element.id)) continue;
      // 見出しが収まるように、中の部品 1 つの場所を広げる
      const leaf = this.leafOf(element.id, true);
      const { width } = textSize(componentLines(element), measure, true);
      const { left, right } = componentInsets(element.kind);
      if (leaf) widths.set(leaf, Math.max(widths.get(leaf) ?? 0, width + left + right));
      g.setNode(`e:${element.id}`, {});
      if (element.parent !== null) g.setParent(`e:${element.id}`, `e:${element.parent}`);
    }
    for (const element of ir.elements) {
      if (this.groups.has(element.id)) continue;
      const { width, height } = sizeOf(element, measure);
      const { reach, tall } = this.loopSize(element.id);
      const wide = Math.max(width + reach * 2, widths.get(element.id) ?? 0);
      this.put(`e:${element.id}`, { width: wide, height: Math.max(height, tall) }, element.parent);
    }
  }

  /** 自分につながる線の、右に出る長さと高さ */
  loopSize(id: string) {
    const parts = (this.loops.get(id) ?? []).map((l) => this.labelParts(l));
    if (parts.length === 0) return { reach: 0, tall: 0, turn: 0 };
    const turn = LOOP + (parts.length - 1) * LOOP_GAP;
    return {
      turn,
      reach: turn + 4 + Math.max(...parts.map((p) => p.right - p.left)),
      tall: parts.reduce((sum, p) => sum + p.height, 0),
    };
  }

  /** 右に輪を出す。文は、輪の外に縦に並べる。 */
  routeLoops(shapeOf: (id: string) => ComponentShape) {
    return [...this.loops].flatMap(([id, links]) => {
      const box = shapeOf(id);
      const edge = box.x + box.width;
      const middle = box.y + box.height / 2;
      const { turn, tall } = this.loopSize(id);
      let y = middle - tall / 2;
      return links.map((link, i) => {
        const { left, height } = this.labelParts(link);
        y += height;
        const far = edge + LOOP + i * LOOP_GAP;
        // 絵では、右の端が線の付く所
        const half = Math.min(box.height * 0.25 + i * 4, box.height / 2);
        const inset = box.isRound
          ? box.width / 2 - Math.sqrt(1 - (half / (box.height / 2)) ** 2) * (box.width / 2)
          : 0;
        const points = [
          { x: edge - inset, y: middle - half },
          { x: far, y: middle - half },
          { x: far, y: middle + half },
          { x: edge - inset, y: middle + half },
        ];
        return [
          link.id,
          { points, label: { x: edge + turn + 4 - left, y: y - height / 2 } },
        ] as const;
      });
    });
  }

  /** 線の付いていない部品を、正方形に近い形に並べる。 */
  putLoose() {
    const used = new Set([
      ...this.ir.links.flatMap((l) => [l.left, l.right]),
      ...this.ir.notes.flatMap((n) => [
        ...n.links.map((l) => l.element),
        ...(n.target ? [n.target.id] : []),
      ]),
    ]);
    for (const all of this.children.values()) {
      const loose = all.filter(
        (e) => !used.has(e.id) && !this.groups.has(e.id) && !this.isPort(e.id),
      );
      const columns = Math.ceil(Math.sqrt(loose.length));
      if (loose.length < 3) continue;
      for (const [i, { id }] of loose.entries()) {
        const below = loose[i + columns];
        if (below) this.g.setEdge(`e:${id}`, `e:${below.id}`, {}, `loose ${id}`);
      }
    }
  }

  /** ポートを、囲みの上か下の縁に寄せる。 */
  putPorts() {
    for (const { id, kind, parent } of this.ir.elements) {
      if (!this.isPort(id) || parent === null) continue;
      for (const { id: other } of this.children.get(parent) ?? []) {
        const leaf = this.isPort(other) ? null : this.leafOf(other, kind === 'portout');
        if (!leaf) continue;
        const ends = [`e:${id}`, `e:${leaf}`] as const;
        const [above, below] = kind === 'port' ? ends : ends.toReversed();
        this.g.setEdge(above ?? '', below ?? '', { weight: 0 }, `port ${id} ${leaf}`);
      }
    }
  }

  /** 線の文と、線に付くメモ。`box` は、文の中心から数えた所 */
  labelParts(link: ComponentLink) {
    const size = linkLabelSize(link, this.measure);
    const notes = this.ir.notes.filter((n) => n.target?.kind === 'link' && n.target.id === link.id);
    let [left, right] = [-size.width / 2, size.width / 2];
    const boxes = notes.map((note) => {
      const own = componentNoteSize(note, this.measure);
      const x = note.side === 'left' ? left - LINK_NOTE_GAP - own.width : right + LINK_NOTE_GAP;
      if (note.side === 'left') left = x;
      else right = x + own.width;
      return { note, box: { x, y: -own.height / 2, ...own } };
    });
    return {
      ...{ size, boxes, left, right },
      // 線が文の中央を通るように、両側を同じだけ空ける
      width: Math.max(-left, right) * 2,
      height: Math.max(size.height, ...boxes.map(({ box }) => box.height)),
    };
  }

  // @trace SPEC-COMP-006
  putLinks() {
    const { g } = this;
    for (const link of this.ir.links) {
      const [above, below] = link.isTurned ? [link.right, link.left] : [link.left, link.right];
      // 囲みと、その中の部品を結ぶ線では、並べ方は決まらない
      if (above !== below && this.isNested(above, below)) continue;
      const [from, to] = [this.leafOf(above, true), this.leafOf(below, false)];
      if (!from || !to || from === to) continue;
      if (link.isLevel) {
        const key = [from, to].sort().join('\0');
        const level = this.levels.get(key) ?? { from, to, links: [] };
        level.links.push(link);
        this.levels.set(key, level);
        continue;
      }
      const { width, height } = this.labelParts(link);
      const label = { width, height, labelpos: 'c' as const, minlen: link.length };
      g.setEdge(`e:${from}`, `e:${to}`, label, link.id);
    }
    for (const [key, { from, to, links }] of this.levels) {
      const parts = links.map((l) => this.labelParts(l));
      const isPlain = links.length === 1 && parts.every((p) => p.width === 0);
      if (isPlain) {
        this.putBeside(`e:${from}`, `e:${to}`);
        continue;
      }
      const along = (p: Size) => (this.isLR ? p.height : p.width);
      const across = (p: Size) => (this.isLR ? p.width : p.height);
      const size = {
        along: Math.max(1, ...parts.map(along)),
        across: parts.reduce((sum, p) => sum + Math.max(16, across(p)), 0),
      };
      const outside = new Set(this.outsideOf(to));
      const shared = this.outsideOf(from).find((id) => outside.has(id)) ?? null;
      const box = this.isLR
        ? { width: size.across, height: size.along }
        : { width: size.along, height: size.across };
      this.put(`l:${key}`, box, shared);
      this.putBeside(`e:${from}`, `l:${key}`);
      this.putBeside(`l:${key}`, `e:${to}`);
    }
  }

  isNested(a: string, b: string): boolean {
    return this.outsideOf(a).includes(b) || this.outsideOf(b).includes(a);
  }

  // @trace SPEC-COMP-007
  putNotes() {
    for (const note of this.ir.notes) {
      const { target, side, line } = note;
      if (target?.kind === 'link') continue;
      const key = `n:${line}`;
      const outside = target ? (this.byId.get(target.id)?.parent ?? null) : note.parent;
      // 中に部品のない囲みは、箱として描く。メモは入れられない
      const parent = outside !== null && this.groups.has(outside) ? outside : null;
      this.put(key, componentNoteSize(note, this.measure), parent);
      const isBefore = side === 'left' || side === 'top';
      const isAside = (side === 'left' || side === 'right') !== this.isLR;
      for (const id of target ? [target.id] : new Set(note.links.map((l) => l.element))) {
        const leaf = this.leafOf(id, !isBefore);
        if (!leaf) continue;
        const [first, second] = isBefore || !target ? [key, `e:${leaf}`] : [`e:${leaf}`, key];
        if (target && isAside) this.putBeside(first, second);
        else this.g.setEdge(first, second, {}, `${key} ${id}`);
      }
    }
  }

  run() {
    const { g, orders } = this;
    this.putElements();
    this.putLinks();
    this.putNotes();
    this.putPorts();
    this.putLoose();
    // 同じ段のものを、見えない点から同じ長さで引く。重いので、段がそろう
    for (const key of this.rows.keys()) {
      const row = `r:${this.rowOf(key)}`;
      if (!g.hasNode(row)) g.setNode(row, { width: 0, height: 0 });
      g.setEdge(row, key, { weight: this.pull }, 'row');
    }
    const heads = this.ir.elements.filter((e) => this.groups.has(e.id)).map((e) => this.headOf(e));
    const head = Math.max(0, ...heads);
    g.setGraph({
      rankdir: this.ir.direction,
      align: this.align,
      // 囲みの見出しは、段の間か、左から右の図では線の間に入る
      nodesep: this.isLR ? Math.max(NODE_GAP, head) : NODE_GAP,
      edgesep: this.isLR ? Math.max(EDGE_GAP, head) : EDGE_GAP,
      ranksep: this.isLR ? RANK_GAP : Math.max(RANK_GAP, head * 2),
    });
    g.setDefaultEdgeLabel(() => ({}));
    layout(g, steadyOrder(orders));
    if (this.isMirrored) this.mirror();
    this.faults = this.countFaults();
  }

  mirror() {
    const { g } = this;
    const key = this.isLR ? 'y' : 'x';
    const flip = (p: { x?: number; y?: number }) => {
      if (p[key] !== undefined) p[key] = -p[key];
    };
    for (const id of g.nodes()) flip(g.node(id));
    for (const id of g.edges()) {
      const edge = g.edge(id) as { x?: number; y?: number; points?: Point[] };
      flip(edge);
      // 折れ目は、ほかの線と共有していることがある
      edge.points = edge.points?.map((p) => ({ ...p, [key]: -p[key] })) ?? [];
    }
  }

  countFaults(): readonly number[] {
    const [along, across] = this.isLR ? (['y', 'x'] as const) : (['x', 'y'] as const);
    let [all, turned] = [0, 0];
    for (const siblings of this.children.values()) {
      const at = siblings.map((e) => this.g.node(`e:${e.id}`) as Point);
      for (const row of Map.groupBy(at, (p) => Math.round(p[across])).values())
        row.slice(1).forEach((p, i) => {
          all++;
          if (p[along] < (row[i] as Point)[along]) turned++;
        });
    }
    // dagre は、まれに順番の指定を守らず、囲みに外の部品を重ねたり、中の部品を囲みの外に置いたりする
    const wrong = this.orders.filter(({ left, right }) => {
      const [a, b] = [this.g.node(left) as Point, this.g.node(right) as Point];
      return a[along] < b[along] === this.isMirrored;
    });
    const leaves = this.ir.elements.filter((e) => !this.groups.has(e.id));
    const met = [...this.groups].flatMap((group) => {
      const box = this.boxOf(`e:${group}`);
      return leaves.filter(
        ({ id }) =>
          !this.outsideOf(id).includes(group) && holdsPoint(box, centerOf(this.boxOf(`e:${id}`))),
      );
    });
    const strays = [...this.groups].flatMap((group) => {
      const box = this.boxOf(`e:${group}`);
      return (this.children.get(group) ?? []).filter(
        ({ id }) => !holdsPoint(box, centerOf(this.boxOf(`e:${id}`))),
      );
    });
    // 書いた順と逆に並んだ組が半分までなら、気にしない
    const apart = [...this.rows].filter(([key, up]) => {
      const [a, b] = [this.g.node(key) as Point, this.g.node(up) as Point];
      return Math.abs(a[across] - b[across]) > 1;
    });
    return [
      met.length + strays.length,
      apart.length + wrong.length,
      this.crossings,
      turned * 2 > all ? 1 : 0,
    ];
  }

  /** 線どうしが交わる数。多すぎれば数えない */
  get crossings(): number {
    const ids = new Set(this.ir.links.map((l) => l.id));
    const lines = this.g
      .edges()
      .filter((e) => ids.has(e.name ?? ''))
      .map((e) => (this.g.edge(e) as { points: Point[] }).points);
    if (lines.length > 150) return 0;
    const side = (a: Point, b: Point, c: Point) =>
      Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    let count = 0;
    for (const [i, one] of lines.entries())
      for (const other of lines.slice(i + 1))
        for (const [k, b] of one.slice(1).entries())
          for (const [m, d] of other.slice(1).entries()) {
            const [a, c] = [one[k] as Point, other[m] as Point];
            if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) count++;
          }
    return count;
  }

  /** 箱の並ぶ段を通る線は、段を抜けるまで曲げない。 */
  passRow({ x, y }: Point): Point[] {
    const [across, size] = this.isLR ? (['x', 'width'] as const) : (['y', 'height'] as const);
    this.heights ??= this.g.nodes().reduce((all, key) => {
      const node = this.g.node(key) as Point & Size;
      if (/^[enl]:/.test(key) && this.g.children(key).length === 0) {
        const at = Math.round(node[across]);
        all.set(at, Math.max(all.get(at) ?? 0, node[size]));
      }
      return all;
    }, new Map<number, number>());
    const half = (this.heights.get(Math.round(this.isLR ? x : y)) ?? 0) / 2;
    if (half === 0) return [{ x, y }];
    const by = half + 4;
    return this.isLR
      ? [
          { x: x - by, y },
          { x: x + by, y },
        ]
      : [
          { x, y: y - by },
          { x, y: y + by },
        ];
  }

  /** 囲みの見出しの高さ。タブの下に、縁のポートの名前を書く所も空ける */
  headOf(group: ComponentElement): number {
    const isNamed = !this.isLR && tabHeight(group, true) > 0;
    const hasPort = (this.children.get(group.id) ?? []).some((c) => c.kind === 'port');
    return headHeight(group) + (isNamed && hasPort ? COMPONENT_LINE : 0);
  }

  boxOf(key: string): LayoutBox {
    const { x = 0, y = 0, width = 0, height = 0 } = this.g.node(key) as Partial<LayoutBox>;
    return around({ x, y }, { width, height });
  }

  // @trace SPEC-COMP-005
  elementBoxes(): Map<string, LayoutBox> {
    const boxes = new Map<string, LayoutBox>();
    // 囲みは中の部品より先に並ぶので、後ろから決めれば、内側から決まる
    for (const element of this.ir.elements.toReversed()) {
      const { id } = element;
      const box = this.boxOf(`e:${id}`);
      boxes.set(
        id,
        this.groups.has(id)
          ? this.fit(element, box, boxes)
          : around(centerOf(box), sizeOf(element, this.measure)),
      );
    }
    for (const { id, kind, parent } of this.ir.elements) {
      const [box, group] = [boxes.get(id), parent === null ? undefined : boxes.get(parent)];
      if (!this.isPort(id) || !box || !group) continue;
      const isStart = kind === 'port';
      if (this.isLR)
        boxes.set(id, { ...box, x: group.x + (isStart ? 0 : group.width) - box.width / 2 });
      else {
        const tab = tabHeight(this.byId.get(parent as string) as ComponentElement, true);
        boxes.set(id, { ...box, y: group.y + (isStart ? tab : group.height) - box.height / 2 });
      }
    }
    return boxes;
  }

  /** できあがった箱に、重なる組があるか。囲みと中の部品、縁に置くポートは数えない */
  get hasOverlap(): boolean {
    const boxes = [...this.elementBoxes()].filter(([id]) => !this.isPort(id));
    return boxes.some(([id, a], i) =>
      boxes
        .slice(i + 1)
        .some(
          ([other, b]) =>
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height &&
            !this.isNested(id, other),
        ),
    );
  }

  /** 中のものが外に出ていれば、囲みを広げる。 */
  cover(group: ComponentElement, box: LayoutBox, inside: readonly LayoutBox[]): LayoutBox {
    const [right, bottom] = [box.x + box.width, box.y + box.height];
    const lefts = inside.map((b) => b.x).filter((at) => at < box.x);
    const tops = inside.map((b) => b.y).filter((at) => at < box.y);
    const rights = inside.map((b) => b.x + b.width).filter((at) => at > right);
    const bottoms = inside.map((b) => b.y + b.height).filter((at) => at > bottom);
    const x = Math.min(box.x, ...lefts.map((at) => at - NESTED_GAP));
    const y = Math.min(box.y, ...tops.map((at) => at - this.headOf(group)));
    const far = Math.max(right, ...rights.map((at) => at + NESTED_GAP));
    const low = Math.max(bottom, ...bottoms.map((at) => at + GROUP_GAP));
    return { x, y, width: far - x, height: low - y };
  }

  /** 囲みの上下の余白を詰める。ポートは後で縁に寄せるので、ほかに部品があれば数えない */
  fit(group: ComponentElement, own: LayoutBox, boxes: ReadonlyMap<string, LayoutBox>): LayoutBox {
    const children = this.children.get(group.id) ?? [];
    const box = this.cover(
      group,
      own,
      children.flatMap((c) => boxes.get(c.id) ?? []),
    );
    const solid = children.filter((c) => !this.isPort(c.id));
    const inside = [
      ...(solid.length > 0 ? solid : children).flatMap((c) => boxes.get(c.id) ?? []),
      ...this.g
        .children(`e:${group.id}`)
        .filter((key) => !key.startsWith('e:'))
        .map((key) => this.boxOf(key)),
      // 左から右の図では、部品の上や下を通る線がある
      ...(this.isLR ? this.g.edges() : []).flatMap((e) => {
        const { points = [] } = this.g.edge(e) as { points?: Point[] };
        const own = points.slice(1, -1).filter((p) => holdsPoint(box, p));
        return own.map((p) => ({ x: p.x, y: p.y, width: 0, height: 0 }));
      }),
    ];
    const bottom = box.y + box.height;
    const top = Math.max(box.y, Math.min(...inside.map((b) => b.y)) - this.headOf(group));
    const low = Math.min(bottom, Math.max(...inside.map((b) => b.y + b.height)) + GROUP_GAP);
    return { ...box, y: top, height: low - top };
  }

  /** `positions` のほかは、何度呼んでも並べ直さない。 */
  arrange(positions: ComponentIR['positions']): ComponentLayout {
    this.auto ??= this.arrangeAuto();
    const placed = this.relocate(this.auto, positions);
    const routes = new Map(placed.routes);
    const raised = this.placeCaptions(routes, (id) => this.shapeIn(placed.elements, id));
    return { ...placed, routes, raised, groups: this.groups };
  }

  arrangeAuto(): Placed {
    const elements = this.elementBoxes();
    const notes = new Map<number, LayoutBox>();
    for (const { line, target } of this.ir.notes)
      if (target?.kind !== 'link') notes.set(line, this.boxOf(`n:${line}`));
    const routes = new Map<string, ComponentRoute>();
    const shapeOf = (id: string) => this.shapeIn(elements, id);
    for (const [id, route] of this.routeLoops(shapeOf)) routes.set(id, route);
    const set = (link: ComponentLink, points: readonly Point[], label: Point) => {
      const clipped = clip(points, shapeOf(link.left), shapeOf(link.right));
      const straight = () => [shapeOf(link.left), shapeOf(link.right)].map(centerOf);
      routes.set(link.id, { points: clipped ?? straight(), label });
    };
    /** ポートからの線は、外へなら囲みの外、中へなら囲みの中だけを通す */
    const besidePort = (points: readonly Point[], id: string, other: string) => {
      const parent = this.isPort(id) ? this.byId.get(id)?.parent : null;
      if (!parent) return points;
      const group = shapeOf(parent);
      const isInside = this.outsideOf(other).includes(parent);
      return points.filter((p) => holdsPoint(group, p) === isInside);
    };
    for (const link of this.ir.links) {
      const { id, left, right } = link;
      if (left === right) continue;
      const [above, below] = link.isTurned ? [right, left] : [left, right];
      const [from, to] = [this.leafOf(above, true), this.leafOf(below, false)];
      const edge = from && to && this.g.edge(`e:${from}`, `e:${to}`, id);
      if (!edge) continue;
      const { points = [], x, y } = edge as { points?: Point[]; x?: number; y?: number };
      const inner = points.slice(1, -1).flatMap((p) => this.passRow(p));
      const middle = besidePort(besidePort(inner, above, below), below, above);
      const [a, b] = [shapeOf(from), shapeOf(to)].map(centerOf) as [Point, Point];
      const all = [a, ...middle, b];
      const at = middle[Math.floor(middle.length / 2)] ?? {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      };
      set(link, link.isTurned ? all.toReversed() : all, { x: x ?? at.x, y: y ?? at.y });
    }
    for (const [key, level] of this.levels)
      this.routeLevel(key, level, elements, notes, set, shapeOf);
    for (const link of this.ir.links) {
      const { label } = routes.get(link.id) ?? {};
      if (label)
        for (const { note, box } of this.labelParts(link).boxes)
          notes.set(note.line, { ...box, x: box.x + label.x, y: box.y + label.y });
    }
    return this.trim(elements, notes, routes);
  }

  shapeIn(boxes: ReadonlyMap<string, LayoutBox>, id: string): ComponentShape {
    const element = this.byId.get(id) as ComponentElement;
    return componentShape(element, boxes.get(id) as LayoutBox, this.groups.has(id));
  }

  // @trace SPEC-COMP-014
  /** 動かした部品を残した位置に置き、囲みを広げ、動かした部品との線を引き直す。 */
  relocate(auto: Placed, positions: ComponentIR['positions']): Placed {
    const saved = new Map(positions.map((p) => [p.nodeId, p.at]));
    if (!this.ir.elements.some((e) => saved.has(e.id))) return auto;
    const autoOf = (id: string) => auto.elements.get(id) as LayoutBox;
    const notesIn = Map.groupBy(
      this.ir.notes.filter((n) => auto.notes.has(n.line)),
      (n) => (n.target ? (this.byId.get(n.target.id)?.parent ?? null) : n.parent),
    );
    /** 囲みの左上から数えた所と、広げた大きさ */
    const places = new Map<string, LayoutBox>();
    const originOf = (parent: string | null): Point =>
      parent === null ? { x: 0, y: 0 } : autoOf(parent);
    const noteAt = (note: ComponentNote): LayoutBox => {
      const box = auto.notes.get(note.line) as LayoutBox;
      const id = note.target?.id;
      const parent = id === undefined ? note.parent : (this.byId.get(id)?.parent ?? null);
      const from = originOf(parent);
      const [was, now] = id === undefined ? [] : [autoOf(id), places.get(id)];
      // 付いた部品と同じだけ動かす
      return was && now
        ? { ...box, x: box.x - was.x + now.x, y: box.y - was.y + now.y }
        : { ...box, x: box.x - from.x, y: box.y - from.y };
    };
    // 囲みは中の部品より先に並ぶので、後ろから決めれば、内側から決まる
    for (const element of this.ir.elements.toReversed()) {
      const { id, parent } = element;
      const own = autoOf(id);
      const origin = originOf(parent);
      const at = { x: own.x - origin.x, y: own.y - origin.y };
      const to = saved.get(id);
      if (to && this.isPort(id) && parent !== null) {
        // ポートは、囲みの縁の上だけを動く
        if (this.isLR) at.y = to.y;
        else at.x = to.x;
      } else if (to && parent !== null) {
        const group = this.byId.get(parent) as ComponentElement;
        at.x = Math.max(NESTED_GAP, to.x);
        at.y = Math.max(this.headOf(group), to.y);
      } else if (to) Object.assign(at, { x: to.x, y: to.y });
      const inside = [
        ...(this.children.get(id) ?? [])
          .filter((c) => !this.isPort(c.id))
          .map((c) => places.get(c.id) as LayoutBox),
        ...(notesIn.get(id) ?? []).map(noteAt),
      ];
      places.set(id, {
        ...at,
        width: Math.max(own.width, ...inside.map((b) => b.x + b.width + NESTED_GAP)),
        height: Math.max(own.height, ...inside.map((b) => b.y + b.height + GROUP_GAP)),
      });
    }
    const elements = new Map<string, LayoutBox>();
    const finalOrigin = (parent: string | null): Point =>
      parent === null ? { x: 0, y: 0 } : (elements.get(parent) as LayoutBox);
    for (const { id, parent, kind } of this.ir.elements) {
      const box = places.get(id) as LayoutBox;
      const origin = finalOrigin(parent);
      const at = { x: box.x + origin.x, y: box.y + origin.y };
      const group = parent === null ? undefined : elements.get(parent);
      if (group && this.isPort(id)) {
        const [along, across, long, wide] = this.isLR
          ? (['y', 'x', 'height', 'width'] as const)
          : (['x', 'y', 'width', 'height'] as const);
        const half = box[long] / 2;
        const middle = at[along] + half;
        at[along] =
          Math.min(group[along] + group[long] - PORT, Math.max(group[along] + PORT, middle)) - half;
        at[across] = group[across] + (kind === 'port' ? 0 : group[wide]) - box[wide] / 2;
      }
      elements.set(id, { ...box, ...at });
    }
    const notes = new Map(auto.notes);
    for (const note of this.ir.notes) {
      if (!auto.notes.has(note.line) || note.target?.kind === 'link') continue;
      const id = note.target?.id;
      const origin = finalOrigin(
        id === undefined ? note.parent : (this.byId.get(id)?.parent ?? null),
      );
      const box = noteAt(note);
      notes.set(note.line, { ...box, x: box.x + origin.x, y: box.y + origin.y });
    }
    const shapeOf = (id: string) => this.shapeIn(elements, id);
    const routes = new Map<string, ComponentRoute>(this.routeLoops(shapeOf));
    const moveOf = (id: string) => {
      const [was, now] = [autoOf(id), elements.get(id) as LayoutBox];
      const isGrown = was.width !== now.width || was.height !== now.height;
      return { x: now.x - was.x, y: now.y - was.y, isGrown };
    };
    // 動かした部品とは、まっすぐつなぐ。同じ 2 つを結ぶ線は、少しずつずらす
    const straight = Map.groupBy(
      this.ir.links.filter(({ id, left, right }) => {
        const route = auto.routes.get(id);
        if (!route || left === right) return false;
        const [a, b] = [moveOf(left), moveOf(right)];
        if (a.isGrown || b.isGrown || a.x !== b.x || a.y !== b.y) return true;
        const move = (p: Point): Point => ({ x: p.x + a.x, y: p.y + a.y });
        routes.set(id, { points: route.points.map(move), label: move(route.label) });
        return false;
      }),
      ({ left, right }) => [left, right].sort().join('\0'),
    );
    for (const links of straight.values())
      for (const [i, link] of links.entries()) {
        const [a, b] = [shapeOf(link.left), shapeOf(link.right)];
        const [p, q] = [centerOf(a), centerOf(b)];
        const length = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        // 逆向きの線も、同じ側へずらす
        const by = ((i - (links.length - 1) / 2) * 24 * (link.left < link.right ? 1 : -1)) / length;
        const shift = { x: -(q.y - p.y) * by, y: (q.x - p.x) * by };
        const label = { x: (p.x + q.x) / 2 + shift.x, y: (p.y + q.y) / 2 + shift.y };
        const spread = i === (links.length - 1) / 2 ? [] : [label];
        const points = clip([p, ...spread, q], a, b) ?? [p, q];
        const [first, last] = [points[0] as Point, points.at(-1) as Point];
        const middle = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
        routes.set(link.id, { points, label: spread.length > 0 ? label : middle });
      }
    for (const link of this.ir.links) {
      const { label } = routes.get(link.id) ?? {};
      if (label)
        for (const { note, box } of this.labelParts(link).boxes)
          notes.set(note.line, { ...box, x: box.x + label.x, y: box.y + label.y });
    }
    const all = [...elements.values(), ...notes.values()];
    return {
      ...{ elements, notes, routes },
      width: Math.max(...all.map((b) => b.x + b.width)) + MARGIN,
      height: Math.max(...all.map((b) => b.y + b.height)) + MARGIN,
    };
  }

  /** 横に並べた 2 つを結ぶ。間に箱があれば、その上を通る。 */
  routeLevel(
    key: string,
    { from, to, links }: Level,
    elements: ReadonlyMap<string, LayoutBox>,
    notes: ReadonlyMap<number, LayoutBox>,
    set: (link: ComponentLink, points: readonly Point[], label: Point) => void,
    shapeOf: (id: string) => ComponentShape,
  ) {
    const { isLR } = this;
    // 並ぶ向きを x とみなして計算する
    const turn = (p: Point): Point => (isLR ? { x: p.y, y: p.x } : p);
    const turnBox = (b: LayoutBox): LayoutBox =>
      isLR ? { x: b.y, y: b.x, width: b.height, height: b.width } : b;
    const ends = new Set([from, to, ...this.outsideOf(from), ...this.outsideOf(to)]);
    const others = [
      ...[...elements].flatMap(([id, box]) => (ends.has(id) ? [] : [box])),
      ...notes.values(),
      ...[...this.levels.keys()]
        .filter((k) => k !== key && this.g.hasNode(`l:${k}`))
        .map((k) => this.boxOf(`l:${k}`)),
    ].map(turnBox);
    const hop = (p: Point, q: Point): Point[] => {
      const [low, high] = [Math.min(p.x, q.x), Math.max(p.x, q.x)];
      const [top, bottom] = [Math.min(p.y, q.y), Math.max(p.y, q.y)];
      const met = others.filter(
        (b) => b.x < high && b.x + b.width > low && b.y < bottom + 2 && b.y + b.height > top - 2,
      );
      if (met.length === 0) return [];
      const y = Math.min(...met.map((b) => b.y)) - HOP;
      const edges = [
        { x: Math.max(low, Math.min(...met.map((b) => b.x)) - HOP), y },
        { x: Math.min(high, Math.max(...met.map((b) => b.x + b.width)) + HOP), y },
      ];
      return p.x <= q.x ? edges : edges.toReversed();
    };
    const [a, b] = [shapeOf(from), shapeOf(to)].map((s) => turn(centerOf(s))) as [Point, Point];
    const middle = this.g.hasNode(`l:${key}`) ? turnBox(this.boxOf(`l:${key}`)) : null;
    let across = middle?.y ?? 0;
    for (const link of links) {
      const parts = this.labelParts(link);
      const height = Math.max(16, isLR ? parts.width : parts.height);
      let points: Point[];
      let label = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (middle) {
        const y = across + height / 2;
        across += height;
        const near = { x: middle.x, y };
        const far = { x: middle.x + middle.width, y };
        const [p, q] = a.x <= b.x ? [near, far] : [far, near];
        label = { x: middle.x + middle.width / 2, y };
        points = [a, ...hop(a, p), p, q, ...hop(q, b), b];
      } else points = [a, ...hop(a, b), b];
      const isForward = (link.isTurned ? link.right : link.left) === from || this.isIn(link, from);
      const all = points.map(turn);
      set(link, isForward !== link.isTurned ? all : all.toReversed(), turn(label));
    }
  }

  /** 並べたときの始まりの側が、`leaf` かそれを囲むものか */
  isIn(link: ComponentLink, leaf: string): boolean {
    const start = link.isTurned ? link.right : link.left;
    return this.outsideOf(leaf).includes(start);
  }

  /** 絵の下に書く名前に、下からの線が重ならないようにする。 */
  placeCaptions(routes: Map<string, ComponentRoute>, shapeOf: (id: string) => ComponentShape) {
    const raised = new Set<string>();
    type End = { readonly link: ComponentLink; readonly isLeft: boolean; readonly dy: number };
    const ends = this.ir.links.flatMap((link): [string, End][] => {
      const points = routes.get(link.id)?.points ?? [];
      const [a, b, y, z] = [points[0], points[1], points.at(-2), points.at(-1)];
      if (link.isHidden || !a || !b || !y || !z || link.left === link.right) return [];
      const slope = (from: Point, to: Point) =>
        (to.y - from.y) / Math.hypot(to.x - from.x, to.y - from.y);
      return [
        [link.left, { link, isLeft: true, dy: slope(a, b) }],
        [link.right, { link, isLeft: false, dy: slope(z, y) }],
      ];
    });
    for (const [id, own] of Map.groupBy(ends, ([id]) => id)) {
      const element = this.byId.get(id);
      const figure = element && !this.groups.has(id) && FIGURES[element.kind];
      if (!element || !figure) continue;
      const below = own.map(([, end]) => end).filter((e) => e.dy > 0.6);
      if (below.length === 0) continue;
      if (element.kind === 'interface' && !own.some(([, e]) => e.dy < -0.3)) {
        raised.add(id);
        continue;
      }
      const { width, height } = textSize(componentLines(element), this.measure, true);
      const shape = shapeOf(id);
      const caption = { x: centerOf(shape).x - width / 2, y: shape.y, width };
      const whole = { ...caption, height: shape.height + height + 2, isRound: false };
      for (const { link, isLeft } of below) {
        const route = routes.get(link.id) as ComponentRoute;
        const points = isLeft ? route.points : route.points.toReversed();
        const rest = leave([centerOf(shape), ...points.slice(1)], whole);
        if (rest) routes.set(link.id, { ...route, points: isLeft ? rest : rest.toReversed() });
      }
    }
    return raised;
  }

  /** 使っていない余白を除き、左上を (0, 0) にする。 */
  trim(
    elements: ReadonlyMap<string, LayoutBox>,
    notes: ReadonlyMap<number, LayoutBox>,
    routes: ReadonlyMap<string, ComponentRoute>,
  ): Placed {
    const labels = this.ir.links.flatMap((link) => {
      const at = routes.get(link.id)?.label;
      return at ? [around(at, linkLabelSize(link, this.measure))] : [];
    });
    const points = [...routes.values()].flatMap((r) => r.points);
    const all = [...elements.values(), ...notes.values(), ...labels];
    const xs = [...all.flatMap((b) => [b.x, b.x + b.width]), ...points.map((p) => p.x)];
    const ys = [...all.flatMap((b) => [b.y, b.y + b.height]), ...points.map((p) => p.y)];
    const least = (values: readonly number[]) => values.reduce((a, b) => Math.min(a, b), Infinity);
    const most = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b), -Infinity);
    if (xs.length === 0) return { width: 0, height: 0, elements, notes, routes };
    const by = { x: MARGIN - least(xs), y: MARGIN - least(ys) };
    const move = <T extends Point>(p: T): T => ({ ...p, x: p.x + by.x, y: p.y + by.y });
    return {
      width: most(xs) + by.x + MARGIN,
      height: most(ys) + by.y + MARGIN,
      elements: new Map([...elements].map(([id, b]) => [id, move(b)])),
      notes: new Map([...notes].map(([line, b]) => [line, move(b)])),
      routes: new Map(
        [...routes].map(([id, r]) => [id, { points: r.points.map(move), label: move(r.label) }]),
      ),
    };
  }
}

/** 線がこれより多ければ、時間がかかるので 1 回だけ並べる */
const MANY_LINKS = 60;
/** 順に試し、いちばんよいものを使う */
const ATTEMPTS = [
  [false, 20],
  [true, 20],
  [false, 2],
  [true, 2],
] as const;

/** 並べ方を順に試し、いちばんよいものを返す。 */
function arrangeBest(ir: Omit<ComponentIR, 'positions'>, measure: Measure, align?: 'UL'): Arranger {
  // dagre は、線の交わりが同じなら書いた順と逆に並べ、横の並びを優先しすぎて線を交わらせることがある
  let best: Arranger | undefined;
  for (const [isMirrored, pull] of ATTEMPTS) {
    const next = new Arranger(ir, measure, isMirrored, pull, align);
    next.run();
    const difference = best?.faults.map((n, i) => (next.faults[i] ?? 0) - n).find((n) => n !== 0);
    if (!best || (difference ?? 0) < 0) best = next;
    if (best.faults.every((n) => n === 0) || ir.links.length > MANY_LINKS) break;
  }
  return best as Arranger;
}

// @trace SPEC-COMP-005 SPEC-COMP-006
/** 自動の配置を決め、動かした位置を受け取って配置を返す関数を作る。ドラッグの間は、これを使い回す。 */
export function prepareComponentLayout(ir: Omit<ComponentIR, 'positions'>, measure: Measure) {
  let chosen = arrangeBest(ir, measure);
  // dagre は、並べる順が正しくても、座標を決めるときに順を崩し、中の部品を囲みの外に出すことがある。
  // 4 通りのうち 1 つでも崩れると中間も崩れるので、崩れにくい 1 つだけで決め直す
  if (ir.links.length <= MANY_LINKS && chosen.hasOverlap) {
    const other = arrangeBest(ir, measure, 'UL');
    if (!other.hasOverlap) chosen = other;
  }
  return (positions: ComponentIR['positions']) => chosen.arrange(positions);
}

/** コンポーネント図を自動で配置し、動かした部品は残した位置に置く。 */
export const layoutComponent = (ir: ComponentIR, measure: Measure): ComponentLayout =>
  prepareComponentLayout(ir, measure)(ir.positions);
