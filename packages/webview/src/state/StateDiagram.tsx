import { STATE_LINE, STATE_PADDING, type StateNode, type Transition } from '@plantuml-canvas/core';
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
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { type KeyboardEvent, useMemo } from 'react';
import { nodeUnder } from '../diagram/connect.ts';
import { LabelField } from '../diagram/LabelField.tsx';
import { useEditor, useEditorStore } from '../store/context.ts';
import type { EditorState, Selection } from '../store/editor-store.ts';
import '../diagram/diagram.css';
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

const Lines = ({ lines }: { lines: readonly string[] }) =>
  // 同じ文の行があり、順番も変わらないので、番号を鍵にする
  lines.map((line, i) => <div key={i}>{line}</div>);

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
  const edit = useEditor((s) => s.edit);
  const renameState = useEditor((s) => s.renameState);
  return (
    <LabelField
      label="状態の名前"
      initial={state.label.join('\\n')}
      onCommit={(name) => renameState(state.id, name)}
      onClose={() => edit(null)}
    />
  );
}

// @trace SPEC-STATE-002 SPEC-STATE-004 SPEC-STATE-005 SPEC-STATE-011
function StateBox({ data: { state, header, splits, isSelected } }: NodeProps<StateFlowNode>) {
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
          title="ドラッグして遷移をつなぐ"
        />
      ))}
    </div>
  );
}

const ARROW = 'M0 0L-11 -5L-8 0L-11 5Z';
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

// @trace SPEC-STATE-003 SPEC-STATE-012
function TransitionEdge({ id, data }: EdgeProps<TransitionFlowEdge>) {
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
                label="遷移の文"
                initial={transition.written}
                placeholder="文"
                onCommit={(text) => runState({ kind: 'setTransitionText', transitionId: id, text })}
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

const nodeTypes: NodeTypes = { state: StateBox };
const edgeTypes: EdgeTypes = { transition: TransitionEdge };
/** 上の欄に重ならないように、上だけ広く空ける */
const FIT = {
  padding: { top: '80px', right: '40px', bottom: '40px', left: '40px' },
  maxZoom: 1,
} as const;

/** 状態遷移図と配置を、React Flow に渡す形にする。 */
function flowItems({ states, transitions, layout }: State, selection: Selection) {
  const isSelected = (kind: 'state' | 'transition', id: string) =>
    selection?.kind === kind && selection.id === id;
  const depths = new Map<string, number>();
  const byId = new Map(states.map((s) => [s.id, s]));
  const nodes = states.flatMap((state): StateFlowNode[] => {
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
        ariaLabel: [KIND_NAMES[state.kind], ...state.label].join(' '),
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
  const edges = visible.flatMap((transition): TransitionFlowEdge[] => {
    const { id, from, to } = transition;
    const route = statePath(
      transition,
      layout.routes.get(id),
      (state) => layout.states.get(state),
      pairs.get(pairOf(transition)) ?? [],
    );
    if (!route) return [];
    return [
      {
        ...{ id, type: 'transition', source: from, target: to },
        data: { transition, route, isSelected: isSelected('transition', id) },
        ariaLabel: `${nameOf(byId.get(from))} から ${nameOf(byId.get(to))} への遷移`,
      },
    ];
  });
  return { nodes, edges };
}

// @trace SPEC-STATE-011
function Canvas({ state }: { state: State }) {
  const store = useEditorStore();
  const selection = useEditor((s) => s.selection);
  const isStopped = useEditor((s) => s.problem !== null);
  const { nodes, edges } = useMemo(() => flowItems(state, selection), [state, selection]);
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
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={false}
      nodesConnectable={!isStopped}
      onKeyDown={onKeyDown}
      connectionMode={ConnectionMode.Loose}
      connectionLineType={ConnectionLineType.Straight}
      onConnectEnd={(event, { fromNode, toNode }) => {
        const to = nodeUnder(event) ?? toNode?.id;
        if (fromNode && to) store.getState().addTransition(fromNode.id, to);
      }}
      onNodeClick={(_, { id }) => store.getState().select({ kind: 'state', id })}
      onNodeDoubleClick={(_, { id }) => store.getState().edit({ kind: 'state', id })}
      onEdgeClick={(_, { id }) => store.getState().select({ kind: 'transition', id })}
      onEdgeDoubleClick={(_, { id }) => store.getState().edit({ kind: 'transition', id })}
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
      <StateBar routeOf={(id) => edges.find((e) => e.id === id)?.data?.route} />
    </ReactFlow>
  );
}

export function StateDiagram() {
  const state = useEditor((s) => s.state);
  return <ReactFlowProvider>{state && <Canvas state={state} />}</ReactFlowProvider>;
}
