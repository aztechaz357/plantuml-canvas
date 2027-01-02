import {
  type ActivityFlow,
  activityText,
  bodiesOf,
  type NewStep,
  stepsOf,
  type Text,
  text,
} from '@canvext-for-plantuml/core';
import { Panel } from '@xyflow/react';
import { Bar, RemoveButton, RemoveContainerButtons } from '../diagram/SelectionBar.tsx';
import { ThemeButton } from '../diagram/ThemeButton.tsx';
import { useSay } from '../language.ts';
import { PreviewButton } from '../preview/Preview.tsx';
import { useChosen, useEditor } from '../store/context.ts';

const KINDS: readonly (readonly [NewStep, Text])[] = [
  ['action', text('Action', '処理')],
  ['if', text('Decision', '分岐')],
  ['while', text('Loop', '繰り返し')],
  ['fork', text('Parallel flow', '並行')],
  ['stop', text('End', '終了')],
];
const nameOf = (kind: NewStep) => KINDS.find(([k]) => k === kind)?.[1] ?? text('', '');

// @trace SPEC-ACT-010
/** 図全体への操作。 */
export function ActivityTools() {
  const say = useSay();
  const stepKind = useEditor((s) => s.stepKind);
  const setStepKind = useEditor((s) => s.setStepKind);
  const addStep = useEditor((s) => s.addStep);
  const isStopped = useEditor((s) => s.problem !== null);
  return (
    <div role="toolbar" aria-label={say(text('Diagram tools', '図への操作'))} className="bar">
      <select
        aria-label={say(text('What to add', '足すもの'))}
        value={stepKind}
        onChange={(e) => setStepKind(e.target.value as NewStep)}
      >
        {KINDS.map(([kind, name]) => (
          <option key={kind} value={kind}>
            {say(name)}
          </option>
        ))}
      </select>
      <button type="button" disabled={isStopped} onClick={() => addStep(null)}>
        {say(text('+ Add at the end', '＋ 最後に足す'))}
      </button>
      <PreviewButton />
      <ThemeButton />
      <span className="hint">
        {say(text('Select a line or a step to add there', '線か処理を選ぶと、そこに足せる'))}
      </span>
    </div>
  );
}

function AddButton({ gap, isHere = false }: { gap: string; isHere?: boolean }) {
  const say = useSay();
  const stepKind = useEditor((s) => s.stepKind);
  const addStep = useEditor((s) => s.addStep);
  const { en, ja } = nameOf(stepKind);
  return (
    <button
      type="button"
      title={say(text('Choose what to add at the top left', '足すものは、左上の欄で選ぶ'))}
      onClick={() => addStep(gap)}
    >
      {say(
        isHere
          ? text(`Add ${en.toLowerCase()} here`, `ここに${ja}を足す`)
          : text(`Add ${en.toLowerCase()} after`, `次に${ja}を足す`),
      )}
    </button>
  );
}

const STEP_NAMES = {
  ...{
    start: text('Start', '開始'),
    stop: text('End', '終了'),
    end: text('End', '終了'),
    kill: text('End', '終了'),
    break: text('Break', '中断'),
    action: text('Action', '処理'),
  },
  ...{
    connector: text('Connector', '丸'),
    note: text('Note', 'メモ'),
    if: text('Decision', '分岐'),
    switch: text('Decision', '分岐'),
    while: text('Loop', '繰り返し'),
  },
  ...{
    repeat: text('Loop', '繰り返し'),
    fork: text('Parallel flow', '並行'),
    split: text('Parallel flow', '並行'),
    group: text('Group', '囲み'),
  },
} as const;

function StepActions({ id }: { id: string }) {
  const say = useSay();
  const activity = useEditor((s) => s.activity);
  const edit = useEditor((s) => s.edit);
  const addBranch = useEditor((s) => s.addBranch);
  const runActivity = useEditor((s) => s.runActivity);
  if (!activity) return null;
  const [number = '', key = ''] = id.split('.');
  const index = Number(number);
  const step = stepsOf(activity.body)[index]?.step;
  if (!step) return null;
  const words = activityText(activity, id);
  const branch = /^test([1-9]\d*)$/.exec(key)?.[1];
  const isEnd = step.kind === 'stop' || step.kind === 'end';
  const hasBranches = ['if', 'switch', 'fork', 'split'].includes(step.kind);
  const name = words?.written?.replaceAll('\\n', ' ');
  return (
    <Bar name={name || say(STEP_NAMES[step.kind])}>
      {words !== undefined && (
        <button type="button" onClick={() => edit({ kind: 'step', id })}>
          {say(text('Edit text', '文を変える'))}
        </button>
      )}
      {step.kind === 'group' && <AddButton gap={`b${index}.0`} isHere />}
      {!isEnd && <AddButton gap={`a${index}`} />}
      {hasBranches && (
        <button type="button" onClick={() => addBranch(index)}>
          {say(text('Add branch', '枝を足す'))}
        </button>
      )}
      {branch && (
        <button
          type="button"
          onClick={() => runActivity({ kind: 'removeBranch', step: index, branch: Number(branch) })}
        >
          {say(text('Delete this branch', 'この枝を消す'))}
        </button>
      )}
      {hasBranches ? (
        <RemoveButton
          label={text(
            `Delete whole ${STEP_NAMES[step.kind].en.toLowerCase()}`,
            `${STEP_NAMES[step.kind].ja}ごと消す`,
          )}
        />
      ) : (
        <RemoveContainerButtons
          hasContents={bodiesOf(step).some((b) => b.steps.length > 0)}
          // 繰り返しは、条件をなくすと意味が変わる
          canUnwrap={step.kind === 'group'}
        />
      )}
    </Bar>
  );
}

function FlowActions({ flow }: { flow: ActivityFlow }) {
  const say = useSay();
  const activity = useEditor((s) => s.activity);
  const edit = useEditor((s) => s.edit);
  const runActivity = useEditor((s) => s.runActivity);
  if (!activity) return null;
  const { gap, text: textId } = flow;
  // 並びの始まりの線は、その枝を表す
  const [, step, branch] = /^b(\d+)\.(\d+)$/.exec(gap ?? '') ?? [];
  const owner = step === undefined ? undefined : stepsOf(activity.body)[Number(step)]?.step;
  const isRemovable =
    owner !== undefined &&
    (owner.kind === 'if' ? branch !== '0' : ['switch', 'fork', 'split'].includes(owner.kind));
  return (
    <Bar
      name={
        activityText(activity, textId)?.written?.replaceAll('\\n', ' ') || say(text('Line', '線'))
      }
    >
      {gap !== null && <AddButton gap={gap} isHere />}
      <button type="button" onClick={() => edit({ kind: 'flow', id: textId })}>
        {say(text('Edit text', '文を変える'))}
      </button>
      {isRemovable && (
        <button
          type="button"
          onClick={() =>
            runActivity({ kind: 'removeBranch', step: Number(step), branch: Number(branch) })
          }
        >
          {say(text('Delete this branch', 'この枝を消す'))}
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
