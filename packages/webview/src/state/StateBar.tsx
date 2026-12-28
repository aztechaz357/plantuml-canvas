import { isNamedKind, type StateNode, type Transition, text } from '@plantuml-canvas/core';
import { EdgeToolbar, NodeToolbar, Position } from '@xyflow/react';
import {
  Bar,
  REMOVE,
  REMOVE_WITH_CONTENTS,
  RemoveButton,
  toTarget,
} from '../diagram/SelectionBar.tsx';
import { ThemeButton } from '../diagram/ThemeButton.tsx';
import { useSay } from '../language.ts';
import { PreviewButton } from '../preview/Preview.tsx';
import { useChosen, useEditor } from '../store/context.ts';
import { nameOf } from './names.ts';
import type { StatePath } from './route.ts';

// @trace SPEC-STATE-008 SPEC-STATE-011
/** 図全体への操作。 */
export function StateTools() {
  const say = useSay();
  const addState = useEditor((s) => s.addState);
  const isStopped = useEditor((s) => s.problem !== null);
  const runState = useEditor((s) => s.runState);
  const hasPositions = useEditor((s) => (s.state?.positions.length ?? 0) > 0);
  return (
    <div role="toolbar" aria-label={say(text('Diagram tools', '図への操作'))} className="bar">
      <button type="button" disabled={isStopped} onClick={() => addState(null)}>
        {say(text('+ State', '＋ 状態'))}
      </button>
      <button
        type="button"
        disabled={isStopped || !hasPositions}
        title={say(text('Clear all positions set by dragging', '動かした位置をすべて消す'))}
        onClick={() => runState({ kind: 'resetStatePositions' })}
      >
        {say(text('Reset layout', '自動配置に戻す'))}
      </button>
      <PreviewButton />
      <ThemeButton />
      <span className="hint">
        {say(
          text('Drag from an edge dot to connect', '状態の縁の丸から、別の状態へドラッグでつなぐ'),
        )}
      </span>
    </div>
  );
}

function StateActions({ state }: { state: StateNode }) {
  const say = useSay();
  const states = useEditor((s) => s.state?.states) ?? [];
  const edit = useEditor((s) => s.edit);
  const addState = useEditor((s) => s.addState);
  const addTransition = useEditor((s) => s.addTransition);
  const { id, kind, name } = state;
  return (
    <Bar name={nameOf(state, say)}>
      {isNamedKind(kind) && (
        <button type="button" onClick={() => edit({ kind: 'state', id })}>
          {say(text('Rename', '名前を変える'))}
        </button>
      )}
      {kind === 'state' && (
        <button type="button" onClick={() => addState(id)}>
          {say(text('Add inside', '中に足す'))}
        </button>
      )}
      {kind !== 'end' && (
        <select
          aria-label={say(text('Transition to', '遷移の先'))}
          value=""
          // 名前と重ならないように、番号で選ぶ
          onChange={({ target: { value } }) =>
            addTransition(id, value === 'end' ? null : (states[Number(value)]?.id ?? id))
          }
        >
          <option value="" disabled>
            {say(text('Connect to…', 'つなぐ先'))}
          </option>
          {name && <option value="end">{say(text('End [*]', '終了 [*]'))}</option>}
          {states.map((s, i) =>
            s.name ? (
              <option key={s.id} value={i}>
                {say(toTarget(s.id === id, nameOf(s, say)))}
              </option>
            ) : null,
          )}
        </select>
      )}
      {name && (
        <button type="button" onClick={() => addTransition(null, id)}>
          {say(text('Connect from start', '開始からつなぐ'))}
        </button>
      )}
      <RemoveButton label={states.some((s) => s.parent === id) ? REMOVE_WITH_CONTENTS : REMOVE} />
    </Bar>
  );
}

function TransitionActions({ transition }: { transition: Transition }) {
  const say = useSay();
  const states = useEditor((s) => s.state?.states) ?? [];
  const edit = useEditor((s) => s.edit);
  const [from, to] = [transition.from, transition.to].map((id) =>
    nameOf(
      states.find((s) => s.id === id),
      say,
    ),
  );
  return (
    <Bar name={`${from} → ${to}`}>
      <button type="button" onClick={() => edit({ kind: 'transition', id: transition.id })}>
        {say(text('Edit text', '文を変える'))}
      </button>
      <RemoveButton />
    </Bar>
  );
}

/** 選んだもののすぐ近くに出す、それへの操作の欄。 */
export function StateBar({ routeOf }: { routeOf: (id: string) => StatePath | undefined }) {
  const selection = useChosen();
  const diagram = useEditor((s) => s.state);
  const isStopped = useEditor((s) => s.editing !== null || s.problem !== null);
  if (!diagram || isStopped) return null;
  if (selection?.kind === 'state') {
    const state = diagram.states.find((s) => s.id === selection.id);
    if (!state) return null;
    return (
      <NodeToolbar
        nodeId={state.id}
        isVisible
        position={Position.Top}
        offset={12}
        // 囲む状態は線より後ろに描くので、そのままでは欄も後ろに回る
        style={{ zIndex: 1000 }}
      >
        <StateActions state={state} />
      </NodeToolbar>
    );
  }
  if (selection?.kind !== 'transition') return null;
  const transition = diagram.transitions.find((t) => t.id === selection.id);
  const at = routeOf(selection.id)?.label;
  if (!transition || !at) return null;
  return (
    <EdgeToolbar
      className="edge-bar"
      edgeId={transition.id}
      x={at.x}
      y={at.y}
      alignY="bottom"
      isVisible
      style={{ zIndex: 1000 }}
    >
      <TransitionActions transition={transition} />
    </EdgeToolbar>
  );
}
