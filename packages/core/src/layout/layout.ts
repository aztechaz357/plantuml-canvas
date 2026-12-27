import { Graph, layout } from '@dagrejs/dagre';
import type { GraphIR, Point } from '../ir/graph.ts';
import { steadyOrder } from './order.ts';

export type Size = { readonly width: number; readonly height: number };
/** `x` と `y` は左上 */
export type LayoutBox = Point & Size;
export interface Layout {
  readonly nodes: ReadonlyMap<string, LayoutBox>;
  readonly packages: ReadonlyMap<string, LayoutBox>;
}

/** package の枠と中身の間。上には名前を書く */
const PADDING = 20;
const TITLE_HEIGHT = 28;
/** 自動で並べるときの、同じ段のクラスの間隔 */
export const NODE_GAP = 50;
/** 段と段の間隔 */
export const RANK_GAP = 100;

/** 段の間に、いつでも置けるラベルの長さ */
const LABEL_ROOM = 60;
const LOOP = 60;
const LOOP_GAP = 26;

/** 自分に戻る線が、箱の右に出る長さ。`index` は、同じ箱の何本目か */
export function loopReach(index: number, labelWidth: number) {
  const control = LOOP + index * LOOP_GAP;
  // 曲線は、制御点までの 3/4 のところまで出る
  const middle = Math.max(control * 0.75, labelWidth / 2 + 6);
  return { control, middle, far: Math.max(control * 0.75, middle + labelWidth / 2) };
}

const EMPTY_PACKAGE: Size = { width: 160, height: 80 };

function surround(boxes: readonly LayoutBox[]): LayoutBox {
  const left = Math.min(...boxes.map((b) => b.x)) - PADDING;
  const top = Math.min(...boxes.map((b) => b.y)) - PADDING - TITLE_HEIGHT;
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + PADDING;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + PADDING;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// @trace SPEC-VIEW-003
/** 中のノードを囲む枠。ノードを動かすと変わるので、dagre の求めた枠は使わない。 */
export function packageBoxes(
  graph: GraphIR,
  nodes: ReadonlyMap<string, LayoutBox>,
  emptyBoxOf: (packageId: string) => LayoutBox,
): Map<string, LayoutBox> {
  const boxes = new Map<string, LayoutBox>();
  const measure = (id: string): LayoutBox => {
    const known = boxes.get(id);
    if (known) return known;
    const inside = [
      ...graph.nodes.filter((n) => n.packageId === id).flatMap((n) => nodes.get(n.id) ?? []),
      ...graph.packages.filter((p) => p.parent === id).map((p) => measure(p.id)),
    ];
    const box = inside.length > 0 ? surround(inside) : emptyBoxOf(id);
    boxes.set(id, box);
    return box;
  };
  for (const { id } of graph.packages) measure(id);
  return boxes;
}

// @trace SPEC-MOVE-001 SPEC-MOVE-002 SPEC-MOVE-005
/** 自動で配置する。座標を保存したノードは、その場所に置く。 */
export function layoutGraph(
  graph: GraphIR,
  sizeOf: (nodeId: string) => Size,
  labelSizeOf: (label: string) => Size = () => ({ width: 0, height: 0 }),
): Layout {
  const g = new Graph({ compound: true, multigraph: true });
  g.setGraph({
    rankdir: graph.direction,
    nodesep: NODE_GAP,
    ranksep: RANK_GAP,
    marginx: 20,
    marginy: 20,
  });
  g.setDefaultEdgeLabel(() => ({}));
  // クラスと package は同じ名前にできるので、頭に付けて分ける
  const nodeKey = (id: string) => `n:${id}`;
  const packageKey = (id: string) => `p:${id}`;
  const isEmpty = (id: string) =>
    !graph.nodes.some((n) => n.packageId === id) && !graph.packages.some((p) => p.parent === id);
  for (const { id } of graph.packages)
    g.setNode(packageKey(id), isEmpty(id) ? { ...EMPTY_PACKAGE } : {});
  for (const { id, parent } of graph.packages)
    if (parent !== null) g.setParent(packageKey(id), packageKey(parent));
  for (const { id, packageId } of graph.nodes) {
    const { width, height } = sizeOf(id);
    // 自分に戻る線が隣の箱に届くなら、両側を同じだけ広げておく
    const loops = graph.edges.filter((e) => e.from === id && e.to === id);
    const widthOf = (text: string) => labelSizeOf(text).width;
    const far = loops.flatMap((e, i) => [
      loopReach(i, widthOf(e.label)).far + 10,
      Math.max(widthOf(e.fromText), widthOf(e.toText)) + 14,
    ]);
    const extra = Math.max(0, Math.max(0, ...far) - NODE_GAP);
    g.setNode(nodeKey(id), { width: width + extra * 2, height });
    if (packageId !== null) g.setParent(nodeKey(id), packageKey(packageId));
  }
  for (const { id, from, to, isReversed, direction, label } of graph.edges) {
    // PlantUML と同じく、本文で左に書いたほうを上に置く。`-up->` なら逆
    const isUpward = direction === 'up' || direction === 'left';
    const [above, below] = isReversed !== isUpward ? [to, from] : [from, to];
    if (above === below) continue;
    // 長いラベルが収まるように、段の間を広げる
    const size = labelSizeOf(label);
    const isLR = graph.direction === 'LR';
    const extra = Math.max(0, (isLR ? size.width : size.height) - LABEL_ROOM);
    const room = isLR ? { width: extra, height: 0 } : { width: 0, height: extra };
    g.setEdge(nodeKey(above), nodeKey(below), room, id);
  }
  layout(g, steadyOrder());

  const boxOf = (key: string, { width, height }: Size): LayoutBox => {
    const { x = 0, y = 0 } = g.node(key) as Partial<Point>;
    return { x: x - width / 2, y: y - height / 2, width, height };
  };
  const saved = new Map(graph.positions.map((p) => [p.nodeId, p.at]));
  const nodes = new Map(
    graph.nodes.map(({ id }) => [id, { ...boxOf(nodeKey(id), sizeOf(id)), ...saved.get(id) }]),
  );
  const packages = packageBoxes(graph, nodes, (id) => boxOf(packageKey(id), EMPTY_PACKAGE));
  return { nodes, packages };
}
