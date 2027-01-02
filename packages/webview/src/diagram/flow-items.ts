import {
  type GraphIR,
  type Layout,
  type LayoutBox,
  type Point,
  packageBoxes,
  text,
} from '@canvext-for-plantuml/core';
import type { Say } from '../language.ts';
import type { Selection } from '../store/editor-store.ts';
import type { ClassFlowNode } from './ClassNode.tsx';
import { edgePaths } from './edge-path.ts';
import { endSize, labelSize, type Measure } from './node-size.ts';
import type { PackageFlowNode } from './PackageNode.tsx';
import type { RelationFlowEdge } from './RelationEdge.tsx';

/** つかんで動かしている途中の、本文にまだ書いていない移動。 */
export type Drag = { readonly ids: ReadonlySet<string>; readonly by: Point };

// クラスと package は同じ名前にできるので、頭に付けて分ける
export const nodeKey = (id: string) => `n:${id}`;
export const packageKey = (id: string) => `p:${id}`;
export const readKey = (key: string) =>
  ({ kind: key.startsWith('p:') ? 'package' : 'node', id: key.slice(2) }) as const;

// @trace SPEC-MOVE-003
/** package の中の、すべてのクラス。中の package のものも含む。 */
export function nodesInside(graph: GraphIR, packageId: string): string[] {
  const own = graph.nodes.filter((n) => n.packageId === packageId).map((n) => n.id);
  const inner = graph.packages.filter((p) => p.parent === packageId);
  return [...own, ...inner.flatMap((p) => nodesInside(graph, p.id))];
}

const placeOf = ({ x, y, width, height }: LayoutBox) => ({
  ...{ position: { x, y }, width, height, measured: { width, height } },
});

/** 図のモデルと配置を、React Flow に渡す形にする。 */
export function flowItems(
  graph: GraphIR,
  layout: Layout,
  selection: Selection,
  drag: Drag | null,
  measure: Measure,
  say: Say,
) {
  const moved = (id: string, box: LayoutBox): LayoutBox =>
    drag?.ids.has(id) ? { ...box, x: box.x + drag.by.x, y: box.y + drag.by.y } : box;
  const boxes = new Map([...layout.nodes].map(([id, box]) => [id, moved(id, box)]));
  const frames = drag
    ? packageBoxes(graph, boxes, (id) => layout.packages.get(id) as LayoutBox)
    : layout.packages;
  const isSelected = (kind: 'edge' | 'package', id: string) =>
    selection?.kind === kind && selection.id === id;

  const packages = graph.packages.flatMap((item): PackageFlowNode[] => {
    const box = frames.get(item.id);
    if (!box) return [];
    return [
      {
        ...{ id: packageKey(item.id), type: 'package', ...placeOf(box) },
        data: { item, isSelected: isSelected('package', item.id) },
        // 線より後ろに描く。空の package は、位置を本文に書けないので動かせない
        zIndex: item.parent === null ? -2 : -1,
        draggable: nodesInside(graph, item.id).length > 0,
        ariaLabel: `package ${item.label}`,
      },
    ];
  });
  const nodes = graph.nodes.flatMap((node): ClassFlowNode[] => {
    const box = boxes.get(node.id);
    if (!box) return [];
    const chosen = selection?.kind === 'nodes' && selection.ids.includes(node.id);
    return [
      {
        ...{ id: nodeKey(node.id), type: 'class', ...placeOf(box) },
        ...{ data: { node, isSelected: chosen }, ariaLabel: `${node.keyword} ${node.label}` },
      },
    ];
  });

  const visible = graph.edges.filter((e) => !e.isHidden);
  const routes = edgePaths(visible, boxes, {
    label: (words) => labelSize(words, measure),
    end: (words) => endSize(words, measure),
  });
  const edges = visible.flatMap((edge): RelationFlowEdge[] => {
    const route = routes.get(edge.id);
    if (!route) return [];
    return [
      {
        ...{ id: edge.id, type: 'relation' },
        ...{ source: nodeKey(edge.from), target: nodeKey(edge.to) },
        data: { edge, route, isSelected: isSelected('edge', edge.id) },
        ariaLabel: say(
          text(`Line from ${edge.from} to ${edge.to}`, `${edge.from} から ${edge.to} への線`),
        ),
      },
    ];
  });
  return { nodes: [...packages, ...nodes], edges };
}
