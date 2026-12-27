import type { Graph } from '@dagrejs/dagre';

type Placed = {
  readonly rank?: number;
  order?: number;
  readonly borderLeft?: Readonly<Record<number, string>>;
  readonly borderRight?: Readonly<Record<number, string>>;
};
type Order = (graph: Graph, options: { constraints?: Constraint[] }) => void;
export type Constraint = { left: string; right: string };

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** 段ごとに、囲みの中のものを続けて並べ、囲みの順番をどの段でもそろえる。 */
function repair(graph: Graph, layers: ReadonlyMap<number, readonly string[]>) {
  const node = (key: string) => graph.node(key) as Placed;
  /** 段の中の位置を 0 から 1 で表す。囲みでは、中のものの平均 */
  const places = new Map<string, number>();
  const inside = new Map<string, number[]>();
  for (const keys of layers.values())
    for (const key of keys) {
      const at = (node(key).order ?? 0) / keys.length;
      places.set(key, at);
      for (let up = graph.parent(key); up; up = graph.parent(up))
        inside.set(up, [...(inside.get(up) ?? []), at]);
    }
  for (const [key, all] of inside) places.set(key, mean(all));
  for (const [rank, keys] of layers) {
    const children = new Map<string | undefined, Set<string>>();
    for (const key of keys)
      for (let at = key; ; ) {
        const up = graph.parent(at) as string | undefined;
        children.set(up, (children.get(up) ?? new Set()).add(at));
        if (!up) break;
        at = up;
      }
    let next = 0;
    const walk = (parent: string | undefined) => {
      const { borderLeft, borderRight } = parent ? node(parent) : {};
      const edge = (key: string) =>
        key === borderLeft?.[rank] ? -1 : key === borderRight?.[rank] ? 2 : null;
      const placeOf = (key: string) => edge(key) ?? places.get(key) ?? 0;
      const own = [...(children.get(parent) ?? [])].sort((a, b) => placeOf(a) - placeOf(b));
      for (const key of own) {
        if (children.has(key)) walk(key);
        else node(key).order = next++;
      }
    };
    walk(undefined);
  }
}

// @trace SPEC-MOVE-001 SPEC-COMP-005
/**
 * dagre に渡す、段の中の並べ方。囲みをまたぐ線が多いと、dagre は囲みの順番の指定が輪になり、
 * 一部を並べ損ねて、後の計算で止まる。並べ損ねたときだけ、順番を直す。
 */
export const steadyOrder = (constraints: Constraint[] = []) => ({
  customOrder(graph: Graph, order: Order) {
    order(graph, { constraints });
    const layers = Map.groupBy(
      graph.nodes().filter((key) => graph.children(key).length === 0),
      (key) => (graph.node(key) as Placed).rank ?? 0,
    );
    const isBroken = [...layers.values()].some((keys) => {
      const orders = new Set(keys.map((key) => (graph.node(key) as Placed).order));
      return keys.some((_, i) => !orders.has(i));
    });
    if (isBroken) repair(graph, layers);
  },
});
