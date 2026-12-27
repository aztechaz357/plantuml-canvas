import {
  Background,
  ConnectionLineType,
  ConnectionMode,
  Controls,
  type EdgeTypes,
  type Node,
  type NodeTypes,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import { useSay } from '../language.ts';
import { useAriaLabels } from './aria-labels.ts';
import { PointedView } from './PointedView.tsx';
import '@xyflow/react/dist/style.css';
import { type KeyboardEvent, type MouseEvent, useMemo, useState } from 'react';
import { useEditor, useEditorStore } from '../store/context.ts';
import { ClassNode } from './ClassNode.tsx';
import { nodeUnder } from './connect.ts';
import './diagram.css';
import { type Drag, flowItems, nodesInside, readKey } from './flow-items.ts';
import { measureText } from './measure.ts';
import { PackageNode } from './PackageNode.tsx';
import { RelationEdge } from './RelationEdge.tsx';
import { SelectionBar } from './SelectionBar.tsx';
import { Toolbar } from './Toolbar.tsx';

const nodeTypes: NodeTypes = { class: ClassNode, package: PackageNode };
const edgeTypes: EdgeTypes = { relation: RelationEdge };
/** 画面でこれより短い移動は、クリックとみなす */
const MIN_MOVE = 5;
/** 上の欄に重ならないように、上だけ広く空ける */
const FIT = {
  padding: { top: '80px', right: '40px', bottom: '40px', left: '40px' },
  maxZoom: 1,
} as const;

// @trace SPEC-EDIT-004 SPEC-MOVE-002
function Canvas() {
  const ariaLabels = useAriaLabels();
  const say = useSay();
  const store = useEditorStore();
  const graph = useEditor((s) => s.graph);
  const layout = useEditor((s) => s.layout);
  const selection = useEditor((s) => s.selection);
  const isStopped = useEditor((s) => s.problem !== null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const flow = useReactFlow();
  const { nodes, edges } = useMemo(
    () => flowItems(graph, layout, selection, drag, measureText, say),
    [graph, layout, selection, drag, say],
  );

  /** つかんだものと、一緒に動くもの。選んだうちの 1 つをつかんだら、選んだものすべて */
  const dragOf = ({ id: key, position }: Node): Drag => {
    const { kind, id } = readKey(key);
    const box = (kind === 'package' ? layout.packages : layout.nodes).get(id);
    const by = { x: position.x - (box?.x ?? 0), y: position.y - (box?.y ?? 0) };
    if (kind === 'package') return { ids: new Set(nodesInside(graph, id)), by };
    const chosen = selection?.kind === 'nodes' && selection.ids.includes(id) ? selection.ids : [id];
    return { ids: new Set(chosen), by };
  };
  const isMoved = ({ by }: Drag) => Math.hypot(by.x, by.y) * flow.getZoom() >= MIN_MOVE;

  const selectNode = (key: string, adds: boolean) => {
    const { select, isPointed } = store.getState();
    const { kind, id } = readKey(key);
    if (kind === 'package') return select({ kind, id });
    const known = selection?.kind === 'nodes' && !isPointed ? selection.ids : [];
    if (!adds) return select({ kind: 'nodes', ids: [id] });
    const ids = known.includes(id) ? known.filter((k) => k !== id) : [...known, id];
    select(ids.length > 0 ? { kind: 'nodes', ids } : null);
  };
  const adds = (event: MouseEvent | KeyboardEvent) =>
    event.shiftKey || event.ctrlKey || event.metaKey;

  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.target instanceof HTMLElement || event.target instanceof SVGElement)) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    // Tab で移ったノードと線を、キーボードで選ぶ
    const key = event.target.dataset.id;
    if (!key) return;
    event.preventDefault();
    if (event.target.classList.contains('react-flow__node')) selectNode(key, adds(event));
    else store.getState().select({ kind: 'edge', id: key });
  };

  return (
    <ReactFlow
      ariaLabelConfig={ariaLabels}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onKeyDown={onKeyDown}
      nodesDraggable={!isStopped}
      nodesConnectable={!isStopped}
      nodeDragThreshold={0}
      onNodeDrag={(_, node) => {
        const next = dragOf(node);
        if (drag || isMoved(next)) setDrag(next);
      }}
      onNodeDragStop={(_, node) => {
        const last = dragOf(node);
        setDrag(null);
        if (!isMoved(last)) return;
        const moves = [...last.ids].flatMap((nodeId) => {
          const box = layout.nodes.get(nodeId);
          return box ? [{ nodeId, to: { x: box.x + last.by.x, y: box.y + last.by.y } }] : [];
        });
        store.getState().run({ kind: 'moveNodes', moves });
      }}
      connectionMode={ConnectionMode.Loose}
      connectionLineType={ConnectionLineType.Straight}
      onConnectEnd={(event, { fromNode, toNode }) => {
        // つまみだけでなく、箱のどこで離してもつなぐ
        const target = nodeUnder(event) ?? toNode?.id;
        if (!fromNode || !target) return;
        const to = readKey(target);
        if (to.kind === 'node') store.getState().connect(readKey(fromNode.id).id, to.id);
      }}
      // 選択と削除は、本文の書き換えと合わせてこちらで持つ
      deleteKeyCode={null}
      selectionKeyCode={null}
      multiSelectionKeyCode={null}
      elementsSelectable={false}
      onNodeClick={(event, { id }) => selectNode(id, adds(event))}
      onEdgeClick={(_, { id }) => store.getState().select({ kind: 'edge', id })}
      onPaneClick={() => store.getState().select(null)}
      zoomOnDoubleClick={false}
      onNodeDoubleClick={(_, { id }) => store.getState().edit(readKey(id))}
      onEdgeDoubleClick={(_, { id }) => store.getState().edit({ kind: 'edge', id })}
      fitView
      fitViewOptions={FIT}
      minZoom={0.1}
    >
      <Background />
      <Controls showInteractive={false} fitViewOptions={FIT} />
      <Panel position="top-left">
        <Toolbar />
      </Panel>
      {!drag && <SelectionBar routeOf={(id) => edges.find((e) => e.id === id)?.data?.route} />}
      <PointedView />
    </ReactFlow>
  );
}

export const Diagram = () => (
  <ReactFlowProvider>
    <Canvas />
  </ReactFlowProvider>
);
