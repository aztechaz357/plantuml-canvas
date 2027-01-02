import {
  type LayoutBox,
  type Point,
  STATE_LINE,
  STATE_PADDING,
  type StateNode,
  type Transition,
  text,
} from '@canvext-for-plantuml/core';
import {
  Background,
  BaseEdge,
  ConnectionLineType,
  ConnectionMode,
  Controls,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  type EdgeTypes,
  Handle,
  type Node,
  type NodeProps,
  type NodeTypes,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import { useAriaLabels } from '../diagram/aria-labels.ts';
import { PointedView } from '../diagram/PointedView.tsx';
import { type Say, useSay } from '../language.ts';
import '@xyflow/react/dist/style.css';
import { type KeyboardEvent, useMemo, useState } from 'react';
import { nodeUnder } from '../diagram/connect.ts';
import { edgePath } from '../diagram/edge-path.ts';
import { LabelField } from '../diagram/LabelField.tsx';
import { useEditor, useEditorStore } from '../store/context.ts';
import type { EditorState, Selection } from '../store/editor-store.ts';
import '../diagram/diagram.css';
import { Lines, NoteBox, NoteEdge, type NoteFlowEdge, type NoteFlowNode } from './NoteBox.tsx';
import { KIND_NAMES, nameOf } from './names.ts';
import { type StatePath, statePath } from './route.ts';
import { StateBar, StateTools } from './StateBar.tsx';
import './state.css';

type State = NonNullable<EditorState['state']>;
type Split = {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly length: number;
};
type StateData = {
  readonly state: StateNode;
  /** 中に状態があるときの、見出しの高さ */
  readonly header: number | null;
  readonly splits: readonly Split[];
  readonly isSelected: boolean;
};
type StateFlowNode = Node<StateData, 'state'>;
type TransitionFlowEdge = Edge<
  { transition: Transition; route: StatePath; isSelected: boolean },
  'transition'
>;

// @trace SPEC-STATE-005
/** 名前を書く箱ではない、印だけの状態 */
function Mark({ kind }: { kind: StateNode['kind'] }) {
  if (kind === 'choice')
    return (
      <svg viewBox="0 0 30 30" aria-hidden="true">
        <path d="M15 1L29 15L15 29L1 15Z" />
      </svg>
    );
  if (kind === 'exit')
    return (
      <svg viewBox="0 0 18 18" aria-hidden="true">
        <circle cx={9} cy={9} r={8} />
        <path d="M4 4L14 14M14 4L4 14" />
      </svg>
    );
  if (kind === 'history' || kind === 'deepHistory') return kind === 'history' ? 'H' : 'H*';
  return null;
}

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];

// @trace SPEC-STATE-010
function NameField({ state }: { state: StateNode }) {
  const say = useSay();
  const edit = useEditor((s) => s.edit);
  const renameState = useEditor((s) => s.renameState);
  return (
    <LabelField
      label={say(text('State name', '状態の名前'))}
      initial={state.label.join('\\n')}
      onCommit={(name) => renameState(state.id, name)}
      onClose={() => edit(null)}
    />
  );
}

// @trace SPEC-STATE-002 SPEC-STATE-004 SPEC-STATE-005 SPEC-STATE-011
function StateBox({ data: { state, header, splits, isSelected } }: NodeProps<StateFlowNode>) {
  const say = useSay();
  const isEditing = useEditor((s) => s.editing?.kind === 'state' && s.editing.id === state.id);
  const { kind, label, descriptions } = state;
  const isBox = kind === 'state';
  return (
    <div
      className={`state-node state-${kind}${header === null ? '' : ' composite'}${isSelected ? ' selected' : ''}`}
    >
      {isBox ? (
        <>
          <strong style={{ padding: `${STATE_PADDING}px 0`, lineHeight: `${STATE_LINE}px` }}>
            {isEditing ? <NameField state={state} /> : <Lines lines={label} />}
          </strong>
          {descriptions.length > 0 && (
            <div className="descriptions" style={{ lineHeight: `${STATE_LINE}px` }}>
              <Lines lines={descriptions} />
            </div>
          )}
          {splits.map(({ id, x, y, length }) => (
            <i
              key={id}
              className={x > 0 ? 'split sideways' : 'split'}
              style={{ left: x, top: y, [x > 0 ? 'height' : 'width']: length }}
            />
          ))}
        </>
      ) : (
        <Mark kind={kind} />
      )}
      {(kind === 'entry' || kind === 'exit') && (
        <span className="caption">{isEditing ? <NameField state={state} /> : label.join(' ')}</span>
      )}
      {SIDES.map((side) => (
        <Handle
          key={side}
          id={side}
          type="source"
          position={side}
          title={say(text('Drag to add a transition', 'ドラッグして遷移をつなぐ'))}
        />
      ))}
    </div>
  );
}

const ARROW = 'M-11 -5.5L0 0L-11 5.5';
const CROSS = 'M-12 -5L-2 5M-12 5L-2 -5';
const at = ({ x, y, angle }: StatePath['start']) => `translate(${x} ${y}) rotate(${angle})`;

function EndMark({ mark, tip }: { mark: Transition['fromMark']; tip: StatePath['start'] }) {
  if (mark === 'none') return null;
  return mark === 'cross' ? (
    <path className="mark-cross" d={CROSS} transform={at(tip)} />
  ) : (
    <circle className="mark-circle" cx={-4} r={4} transform={at(tip)} />
  );
}

// @trace SPEC-STATE-003 SPEC-STATE-012 SPEC-STATE-015
function TransitionEdge({ id, data }: EdgeProps<TransitionFlowEdge>) {
  const say = useSay();
  const isEditing = useEditor((s) => s.editing?.kind === 'transition' && s.editing.id === id);
  const edit = useEditor((s) => s.edit);
  const select = useEditor((s) => s.select);
  const runState = useEditor((s) => s.runState);
  if (!data) return null;
  const { transition, route, isSelected } = data;
  return (
    <>
      <g className={isSelected ? 'transition selected' : 'transition'}>
        <BaseEdge
          interactionWidth={20}
          path={route.path}
          style={transition.dotted ? { strokeDasharray: '6 5' } : {}}
        />
        <path
          className="arrow"
          d={ARROW}
          transform={`${at(route.end)} translate(${transition.toMark === 'none' ? 0 : -8} 0)`}
        />
        <EndMark mark={transition.fromMark} tip={route.start} />
        <EndMark mark={transition.toMark} tip={route.end} />
      </g>
      {(transition.label.length > 0 || isEditing) && (
        <EdgeLabelRenderer>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: キーボードでは、線を選んで操作の欄から変える */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: 同上 */}
          <div
            className={`transition-label nodrag nopan${isSelected ? ' selected' : ''}`}
            onClick={() => select({ kind: 'transition', id })}
            onDoubleClick={() => edit({ kind: 'transition', id })}
            style={{
              ...{ lineHeight: `${STATE_LINE}px` },
              transform: `translate(-50%, -50%) translate(${route.label.x}px, ${route.label.y}px)`,
            }}
          >
            {isEditing ? (
              <LabelField
                label={say(text('Transition text', '遷移の文'))}
                initial={transition.written}
                placeholder={say(text('Text', '文'))}
                onCommit={(written) =>
                  runState({ kind: 'setTransitionText', transitionId: id, text: written })
                }
                onClose={() => edit(null)}
              />
            ) : (
              <Lines lines={transition.label} />
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes: NodeTypes = { state: StateBox, note: NoteBox };
const edgeTypes: EdgeTypes = { transition: TransitionEdge, note: NoteEdge };
/** 画面でこれより短い移動は、クリックとみなす */
const MIN_MOVE = 5;
/** 上の欄に重ならないように、上だけ広く空ける */
const FIT = {
  padding: { top: '80px', right: '40px', bottom: '40px', left: '40px' },
  maxZoom: 1,
} as const;

/** 状態遷移図と配置を、React Flow に渡す形にする。 */
function flowItems({ states, transitions, notes, layout }: State, selection: Selection, say: Say) {
  const isSelected = (kind: 'state' | 'transition', id: string) =>
    selection?.kind === kind && selection.id === id;
  const depths = new Map<string, number>();
  const byId = new Map(states.map((s) => [s.id, s]));
  const stateNodes = states.flatMap((state): StateFlowNode[] => {
    const box = layout.states.get(state.id);
    if (!box) return [];
    const depth = state.parent === null ? 0 : (depths.get(state.parent) ?? 0) + 1;
    depths.set(state.id, depth);
    const { x, y, width, height } = box;
    const splits = layout.splits
      .filter((s) => s.id.replace(/#\d+$/, '') === state.id)
      .map(({ id, from, to }) => ({
        ...{ id, x: from.x - x, y: from.y - y },
        length: Math.max(to.x - from.x, to.y - from.y),
      }));
    const header = layout.headers.get(state.id) ?? null;
    return [
      {
        ...{ id: state.id, type: 'state', position: { x, y }, width, height },
        ...{ measured: { width, height } },
        data: { state, header, splits, isSelected: isSelected('state', state.id) },
        // 入れ子の状態は線より後ろに、内側ほど手前に描く
        zIndex: header === null ? 0 : depth - 1000,
        ariaLabel: [say(KIND_NAMES[state.kind]), ...state.label].join(' '),
      },
    ];
  });
  const visible = transitions.filter((t) => !t.isHidden);
  const pairOf = (t: Transition) => JSON.stringify([t.from, t.to].sort());
  // 道筋の決まっていない線だけを、同じ組どうしでずらす
  const pairs = Map.groupBy(
    visible.filter((t) => !layout.routes.has(t.id)),
    pairOf,
  );
  const transitionEdges = visible.flatMap((transition): TransitionFlowEdge[] => {
    const { id, from, to } = transition;
    const route = statePath(
      transition,
      layout.routes.get(id),
      (state) => layout.states.get(state),
      pairs.get(pairOf(transition)) ?? [],
    );
    if (!route) return [];
    const [start, end] = [from, to].map((state) => nameOf(byId.get(state), say));
    return [
      {
        ...{ id, type: 'transition', source: from, target: to },
        data: { transition, route, isSelected: isSelected('transition', id) },
        ariaLabel: say(text(`Transition from ${start} to ${end}`, `${start} から ${end} への遷移`)),
      },
    ];
  });
  const labelOf = (id: string) => transitionEdges.find((e) => e.id === id)?.data?.route.label;
  const noteEdges: NoteFlowEdge[] = [];
  const noteNodes = notes.flatMap((note): NoteFlowNode[] => {
    const { line, target, links } = note;
    let box: LayoutBox | undefined = layout.notes.get(line);
    if (target?.kind === 'transition') {
      const [by, label] = [layout.linkNotes.get(line), labelOf(target.id)];
      box = by && label && { ...by, x: by.x + label.x, y: by.y + label.y };
    }
    if (!box) return [];
    const { x, y, width, height } = box;
    const id = `#note${line}`;
    const ends = target?.kind === 'state' ? [target.id] : links.map((l) => l.state);
    for (const end of new Set(ends)) {
      const to = layout.states.get(end);
      if (!to) continue;
      const { path } = edgePath(box, to, 0);
      noteEdges.push({
        ...{ id: `${id} ${end}`, type: 'note', source: id, target: end, data: { path } },
        focusable: false,
      });
    }
    return [
      {
        ...{ id, type: 'note', position: { x, y }, width, height, measured: { width, height } },
        ...{ data: { note }, draggable: false, focusable: false },
      },
    ];
  });
  return {
    nodes: [...stateNodes, ...noteNodes],
    edges: [...noteEdges, ...transitionEdges],
    routeOf: (id: string) => transitionEdges.find((e) => e.id === id)?.data?.route,
  };
}

// @trace SPEC-STATE-011 SPEC-STATE-014
function Canvas({ state }: { state: State }) {
  const ariaLabels = useAriaLabels();
  const say = useSay();
  const store = useEditorStore();
  const selection = useEditor((s) => s.selection);
  const isStopped = useEditor((s) => s.problem !== null);
  const flow = useReactFlow();
  const [isDragging, setIsDragging] = useState(false);
  const { nodes, edges, routeOf } = useMemo(
    () => flowItems(state, selection, say),
    [state, selection, say],
  );
  const isState = (id: string) => state.states.some((s) => s.id === id);
  /** 囲む状態の領域の左上から数えた、動かした先。ほとんど動いていなければ `null` */
  const [start, setStart] = useState<Point | null>(null);
  const targetOf = ({ id, position }: Node): Point | null => {
    const origin = state.layout.origins.get(id);
    if (!origin || !start) return null;
    const length = Math.hypot(position.x - start.x, position.y - start.y) * flow.getZoom();
    if (!isDragging && length < MIN_MOVE) return null;
    return { x: position.x - origin.x, y: position.y - origin.y };
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.target instanceof HTMLElement || event.target instanceof SVGElement)) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    // Tab で移った状態と遷移を、キーボードで選ぶ
    const { id } = event.target.dataset;
    if (!id) return;
    event.preventDefault();
    const isNode = event.target.classList.contains('react-flow__node');
    store.getState().select({ kind: isNode ? 'state' : 'transition', id });
  };
  return (
    <ReactFlow
      ariaLabelConfig={ariaLabels}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={!isStopped}
      nodeDragThreshold={0}
      onNodeDragStart={(_, { id }) => {
        const box = state.layout.states.get(id);
        setStart(box ? { x: box.x, y: box.y } : null);
      }}
      onNodeDrag={(_, node) => {
        const to = targetOf(node);
        if (!to) return;
        setIsDragging(true);
        store.getState().dragState(node.id, to);
      }}
      onNodeDragStop={(_, node) => {
        const to = targetOf(node);
        setIsDragging(false);
        setStart(null);
        if (!to) return;
        const { dragState, runState } = store.getState();
        const isMoved = runState({ kind: 'moveState', id: node.id, to });
        if (!isMoved) dragState(node.id, null);
      }}
      nodesConnectable={!isStopped}
      onKeyDown={onKeyDown}
      connectionMode={ConnectionMode.Loose}
      connectionLineType={ConnectionLineType.Straight}
      onConnectEnd={(event, { fromNode, toNode }) => {
        const to = nodeUnder(event) ?? toNode?.id;
        if (fromNode && to && isState(to)) store.getState().addTransition(fromNode.id, to);
      }}
      onNodeClick={(_, { id }) =>
        store.getState().select(isState(id) ? { kind: 'state', id } : null)
      }
      onNodeDoubleClick={(_, { id }) => {
        if (isState(id)) store.getState().edit({ kind: 'state', id });
      }}
      onEdgeClick={(_, { id, type }) => {
        if (type === 'transition') store.getState().select({ kind: 'transition', id });
      }}
      onEdgeDoubleClick={(_, { id, type }) => {
        if (type === 'transition') store.getState().edit({ kind: 'transition', id });
      }}
      onPaneClick={() => store.getState().select(null)}
      elementsSelectable={false}
      deleteKeyCode={null}
      selectionKeyCode={null}
      multiSelectionKeyCode={null}
      zoomOnDoubleClick={false}
      fitView
      fitViewOptions={FIT}
      minZoom={0.1}
    >
      <Background />
      <Controls showInteractive={false} fitViewOptions={FIT} />
      <Panel position="top-left">
        <StateTools />
      </Panel>
      {!isDragging && <StateBar routeOf={routeOf} />}
      <PointedView />
    </ReactFlow>
  );
}

export function StateDiagram() {
  const state = useEditor((s) => s.state);
  return <ReactFlowProvider>{state && <Canvas state={state} />}</ReactFlowProvider>;
}
