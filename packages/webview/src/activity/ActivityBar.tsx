import { type ActivityFlow, activityText, type NewStep, stepsOf } from '@plantuml-canvas/core';
import { Panel } from '@xyflow/react';
import { Bar, RemoveButton } from '../diagram/SelectionBar.tsx';
import { PreviewButton } from '../preview/Preview.tsx';
import { useChosen, useEditor } from '../store/context.ts';

const KINDS: readonly (readonly [NewStep, string])[] = [
  ['action', '処理'],
  ['if', '分岐'],
  ['while', '繰り返し'],
  ['fork', '並行'],
  ['stop', '終了'],
];
const nameOf = (kind: NewStep) => KINDS.find(([k]) => k === kind)?.[1] ?? '';

// @trace SPEC-ACT-010
/** 図全体への操作。 */
export function ActivityTools() {
  const stepKind = useEditor((s) => s.stepKind);
  const setStepKind = useEditor((s) => s.setStepKind);
  const addStep = useEditor((s) => s.addStep);
  const isStopped = useEditor((s) => s.problem !== null);
  return (
    <div role="toolbar" aria-label="図への操作" className="bar">
      <select
        aria-label="足すもの"
        value={stepKind}
        onChange={(e) => setStepKind(e.target.value as NewStep)}
      >
        {KINDS.map(([kind, name]) => (
          <option key={kind} value={kind}>
            {name}
          </option>
        ))}
      </select>
      <button type="button" disabled={isStopped} onClick={() => addStep(null)}>
        ＋ 最後に足す
      </button>
      <PreviewButton />
      <span className="hint">線か処理を選ぶと、そこに足せる</span>
    </div>
  );
}

function AddButton({ gap, isHere = false }: { gap: string; isHere?: boolean }) {
  const stepKind = useEditor((s) => s.stepKind);
  const addStep = useEditor((s) => s.addStep);
  return (
    <button type="button" title="足すものは、左上の欄で選ぶ" onClick={() => addStep(gap)}>
      {isHere ? 'ここ' : '次'}に{nameOf(stepKind)}を足す
    </button>
  );
}

const STEP_NAMES = {
  ...{ start: '開始', stop: '終了', end: '終了', kill: '終了', break: '中断', action: '処理' },
  ...{ connector: '丸', note: 'メモ', if: '分岐', switch: '分岐', while: '繰り返し' },
  ...{ repeat: '繰り返し', fork: '並行', split: '並行', group: '囲み' },
} as const;

function StepActions({ id }: { id: string }) {
  const activity = useEditor((s) => s.activity);
  const edit = useEditor((s) => s.edit);
  const addBranch = useEditor((s) => s.addBranch);
  const runActivity = useEditor((s) => s.runActivity);
  if (!activity) return null;
  const [number = '', key = ''] = id.split('.');
  const index = Number(number);
  const step = stepsOf(activity.body)[index]?.step;
  if (!step) return null;
  const text = activityText(activity, id);
  const branch = /^test([1-9]\d*)$/.exec(key)?.[1];
  const isEnd = step.kind === 'stop' || step.kind === 'end';
  const hasBranches = ['if', 'switch', 'fork', 'split'].includes(step.kind);
  const name = text?.written?.replaceAll('\\n', ' ');
  return (
    <Bar name={name || STEP_NAMES[step.kind]}>
      {text !== undefined && (
        <button type="button" onClick={() => edit({ kind: 'step', id })}>
          文を変える
        </button>
      )}
      {step.kind === 'group' && <AddButton gap={`b${index}.0`} isHere />}
      {!isEnd && <AddButton gap={`a${index}`} />}
      {hasBranches && (
        <button type="button" onClick={() => addBranch(index)}>
          枝を足す
        </button>
      )}
      {branch && (
        <button
          type="button"
          onClick={() => runActivity({ kind: 'removeBranch', step: index, branch: Number(branch) })}
        >
          この枝を消す
        </button>
      )}
      <RemoveButton label={hasBranches ? `${STEP_NAMES[step.kind]}ごと消す` : '消す'} />
    </Bar>
  );
}

function FlowActions({ flow }: { flow: ActivityFlow }) {
  const activity = useEditor((s) => s.activity);
  const edit = useEditor((s) => s.edit);
  const runActivity = useEditor((s) => s.runActivity);
  if (!activity) return null;
  const { gap, text } = flow;
  // 並びの始まりの線は、その枝を表す
  const [, step, branch] = /^b(\d+)\.(\d+)$/.exec(gap ?? '') ?? [];
  const owner = step === undefined ? undefined : stepsOf(activity.body)[Number(step)]?.step;
  const isRemovable =
    owner !== undefined &&
    (owner.kind === 'if' ? branch !== '0' : ['switch', 'fork', 'split'].includes(owner.kind));
  return (
    <Bar name={activityText(activity, text)?.written?.replaceAll('\\n', ' ') || '線'}>
      {gap !== null && <AddButton gap={gap} isHere />}
      <button type="button" onClick={() => edit({ kind: 'flow', id: text })}>
        文を変える
      </button>
      {isRemovable && (
        <button
          type="button"
          onClick={() =>
            runActivity({ kind: 'removeBranch', step: Number(step), branch: Number(branch) })
          }
        >
          この枝を消す
        </button>
      )}
    </Bar>
  );
}

/** 選んだものへの操作の欄。近くに出すと、前後の線を隠すので、隅に出す。 */
export function ActivityBar() {
  const selection = useChosen();
  const wires = useEditor((s) => s.activity?.layout.wires);
  const isStopped = useEditor((s) => s.editing !== null || s.problem !== null);
  if (isStopped || (selection?.kind !== 'step' && selection?.kind !== 'flow')) return null;
  const flow = wires?.find((w) => w.flow?.text === selection.id)?.flow;
  return (
    <Panel position="bottom-right">
      {selection.kind === 'step' ? (
        <StepActions id={selection.id} />
      ) : (
        flow && <FlowActions flow={flow} />
      )}
    </Panel>
  );
}
