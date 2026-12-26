import { STATE_LINE, STATE_PADDING, type StateNode, type Transition } from '@plantuml-canvas/core';
import {
  Background,
  BaseEdge,
  Controls,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  type EdgeTypes,
  Handle,
  type Node,
  type NodeProps,
  type NodeTypes,
  Position,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useMemo } from 'react';
import { useEditor } from '../store/context.ts';
import type { EditorState } from '../store/editor-store.ts';
import '../diagram/diagram.css';
import { type StatePath, statePath } from './route.ts';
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
};
type StateFlowNode = Node<StateData, 'state'>;
type TransitionFlowEdge = Edge<{ transition: Transition; route: StatePath }, 'transition'>;

const NAMES: Readonly<Record<StateNode['kind'], string>> = {
  ...{ state: '状態', start: '開始', end: '終了', choice: '分岐', fork: '並行の始まり' },
  ...{ join: '並行の終わり', history: '履歴', deepHistory: '深い履歴' },
  ...{ entry: '入口', exit: '出口' },
};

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

// @trace SPEC-STATE-002 SPEC-STATE-004 SPEC-STATE-005
function StateBox({ data: { state, header, splits } }: NodeProps<StateFlowNode>) {
  const { kind, label, descriptions } = state;
  const isBox = kind === 'state';
  return (
    <div className={`state-node state-${kind}${header === null ? '' : ' composite'}`}>
      {isBox ? (
        <>
          <strong style={{ padding: `${STATE_PADDING}px 0`, lineHeight: `${STATE_LINE}px` }}>
            <Lines lines={label} />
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
      {(kind === 'entry' || kind === 'exit') && <span className="caption">{label.join(' ')}</span>}
      {/* 線は配置に合わせて引く。React Flow が線を出すために、位置だけ要る */}
      <Handle type="source" position={Position.Bottom} isConnectable={false} />
      <Handle type="target" position={Position.Top} isConnectable={false} />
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

// @trace SPEC-STATE-003
function TransitionEdge({ data }: EdgeProps<TransitionFlowEdge>) {
  if (!data) return null;
  const { transition, route } = data;
  return (
    <>
      <g className="transition">
        <BaseEdge path={route.path} style={transition.dotted ? { strokeDasharray: '6 5' } : {}} />
        <path
          className="arrow"
          d={ARROW}
          transform={`${at(route.end)} translate(${transition.toMark === 'none' ? 0 : -8} 0)`}
        />
        <EndMark mark={transition.fromMark} tip={route.start} />
        <EndMark mark={transition.toMark} tip={route.end} />
      </g>
      {transition.label.length > 0 && (
        <EdgeLabelRenderer>
          <div
            className="transition-label"
            style={{
              ...{ lineHeight: `${STATE_LINE}px` },
              transform: `translate(-50%, -50%) translate(${route.label.x}px, ${route.label.y}px)`,
            }}
          >
            <Lines lines={transition.label} />
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes: NodeTypes = { state: StateBox };
const edgeTypes: EdgeTypes = { transition: TransitionEdge };
const FIT = {
  padding: { top: '40px', right: '40px', bottom: '40px', left: '40px' },
  maxZoom: 1,
} as const;

/** 状態遷移図と配置を、React Flow に渡す形にする。 */
function flowItems({ states, transitions, layout }: State) {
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
        ...{ measured: { width, height }, data: { state, header, splits } },
        // 入れ子の状態は線より後ろに、内側ほど手前に描く
        zIndex: header === null ? 0 : depth - 1000,
        ariaLabel: [NAMES[state.kind], ...state.label].join(' '),
      },
    ];
  });
  const nameOf = (id: string) => {
    const state = byId.get(id);
    return state && state.label.length > 0 ? state.label.join(' ') : NAMES[state?.kind ?? 'state'];
  };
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
        ...{ id, type: 'transition', source: from, target: to, data: { transition, route } },
        ariaLabel: `${nameOf(from)} から ${nameOf(to)} への遷移`,
      },
    ];
  });
  return { nodes, edges };
}

function Canvas({ state }: { state: State }) {
  const { nodes, edges } = useMemo(() => flowItems(state), [state]);
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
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
    </ReactFlow>
  );
}

export function StateDiagram() {
  const state = useEditor((s) => s.state);
  return <ReactFlowProvider>{state && <Canvas state={state} />}</ReactFlowProvider>;
}
