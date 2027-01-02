import {
  type ArrowKind,
  arrowKindOf,
  type Message,
  type MessageEnd,
  type ParticipantShape,
  type Text,
  text,
} from '@canvext-for-plantuml/core';
import { Panel, useViewport, ViewportPortal } from '@xyflow/react';
import { Bar, RemoveButton, toTarget } from '../diagram/SelectionBar.tsx';
import { ThemeButton } from '../diagram/ThemeButton.tsx';
import { useSay } from '../language.ts';
import { PreviewButton } from '../preview/Preview.tsx';
import { useChosen, useEditor } from '../store/context.ts';
import type { SequencePart } from '../store/editor-store.ts';

const ARROWS: readonly (readonly [ArrowKind, Text])[] = [
  ['solid', text('Solid ->', '実線 ->')],
  ['dotted', text('Dashed -->', '破線 -->')],
  ['open', text('Thin arrowhead ->>', '細い矢じり ->>')],
  ['openDotted', text('Dashed, thin arrowhead -->>', '細い矢じりの破線 -->>')],
  ['lost', text('Lost ->x', '届かない ->x')],
  ['both', text('Both ways <->', '両向き <->')],
];
const SHAPES: readonly (readonly [ParticipantShape, Text])[] = [
  ['participant', text('Box', '箱')],
  ['actor', text('Person', '人')],
  ['boundary', text('Boundary', '境界')],
  ['control', text('Control', '制御')],
  ['entity', text('Entity', '実体')],
  ['database', text('Database', 'データベース')],
  ['collections', text('Collections', '集まり')],
  ['queue', text('Queue', 'キュー')],
];

// @trace SPEC-SEQ-008 SPEC-SEQ-014
/** 図全体への操作。 */
export function SequenceTools() {
  const say = useSay();
  const addParticipant = useEditor((s) => s.addParticipant);
  return (
    <div role="toolbar" aria-label={say(text('Diagram tools', '図への操作'))} className="bar">
      <button type="button" onClick={addParticipant}>
        {say(text('+ Participant', '＋ 参加者'))}
      </button>
      <PreviewButton />
      <ThemeButton />
      <span className="hint">
        {say(
          text(
            'Drag between lifelines to add a message. Drag an item to reorder it',
            '縦の線から線へドラッグでメッセージを追加、項目のドラッグで並べ替え',
          ),
        )}
      </span>
    </div>
  );
}

const SIDEWAYS = [
  { sign: '←', label: text('Move left', '左へ動かす') },
  { sign: '→', label: text('Move right', '右へ動かす') },
] as const;
const UPRIGHT = [
  { sign: '↑', label: text('Move up', '上へ動かす') },
  { sign: '↓', label: text('Move down', '下へ動かす') },
] as const;

/** ドラッグの代わりに、1 つずつ動かす。 */
function StepButtons({ part }: { part: SequencePart }) {
  const say = useSay();
  const stepPart = useEditor((s) => s.stepPart);
  const [before, after] = part.kind === 'participant' ? SIDEWAYS : UPRIGHT;
  return (
    <>
      <button type="button" aria-label={say(before.label)} onClick={() => stepPart(part, -1)}>
        {before.sign}
      </button>
      <button type="button" aria-label={say(after.label)} onClick={() => stepPart(part, 1)}>
        {after.sign}
      </button>
    </>
  );
}

function ParticipantActions({ id }: { id: string }) {
  const say = useSay();
  const participants = useEditor((s) => s.sequence?.participants);
  const edit = useEditor((s) => s.edit);
  const runSequence = useEditor((s) => s.runSequence);
  const addMessage = useEditor((s) => s.addMessage);
  const item = participants?.find((p) => p.id === id);
  if (!participants || !item) return null;
  return (
    <Bar name={item.label.join(' ')}>
      <button type="button" onClick={() => edit({ kind: 'participant', id })}>
        {say(text('Rename', '名前を変える'))}
      </button>
      <select
        aria-label={say(text('Participant kind', '参加者の種類'))}
        value={item.shape}
        onChange={({ target }) =>
          runSequence({ kind: 'setShape', id, shape: target.value as ParticipantShape })
        }
      >
        {SHAPES.map(([shape, label]) => (
          <option key={shape} value={shape}>
            {say(label)}
          </option>
        ))}
      </select>
      <select
        aria-label={say(text('Send message to', 'メッセージを送る相手'))}
        value=""
        // 名前と重ならないように、番号で選ぶ
        onChange={({ target }) => {
          const to = participants[Number(target.value)];
          if (to) addMessage(id, to.id, null);
        }}
      >
        <option value="" disabled>
          {say(text('Add message at the end…', '最後にメッセージを足す'))}
        </option>
        {participants.map((p, i) => (
          <option key={p.id} value={i}>
            {say(toTarget(p.id === id, p.label.join(' ')))}
          </option>
        ))}
      </select>
      <StepButtons part={{ kind: 'participant', id }} />
      <RemoveButton />
    </Bar>
  );
}

// @trace SPEC-SEQ-013
function MessageActions({ message }: { message: Message }) {
  const say = useSay();
  const participants = useEditor((s) => s.sequence?.participants);
  const edit = useEditor((s) => s.edit);
  const runSequence = useEditor((s) => s.runSequence);
  const nameOf = (end: MessageEnd) =>
    end.kind === 'participant'
      ? (participants?.find((p) => p.id === end.id)?.label.join(' ') ?? end.id)
      : say(text('outside', '図の外'));
  const { id, left, right, isReturn } = message;
  const kind = arrowKindOf(message);
  const [from, to] = [nameOf(left), nameOf(right)];
  return (
    <Bar name={say(text(`${from} and ${to}`, `${from} と ${to}`))}>
      {!isReturn && (
        <select
          aria-label={say(text('Arrow kind', '矢印の種類'))}
          value={kind ?? ''}
          onChange={({ target }) =>
            runSequence({
              ...{ kind: 'setArrow', messageId: id },
              arrow: target.value as ArrowKind,
            })
          }
        >
          {kind === null && (
            <option value="" disabled>
              {say(text('Other', 'そのほか'))}
            </option>
          )}
          {ARROWS.map(([arrow, label]) => (
            <option key={arrow} value={arrow}>
              {say(label)}
            </option>
          ))}
        </select>
      )}
      <button type="button" onClick={() => edit({ kind: 'message', id })}>
        {say(text('Edit text', '文を変える'))}
      </button>
      <StepButtons part={{ kind: 'message', id }} />
      <RemoveButton />
    </Bar>
  );
}

/** 選んだものへの操作の欄。 */
export function SequenceBar() {
  const selection = useChosen();
  const isStopped = useEditor((s) => s.editing !== null || s.problem !== null);
  const layout = useEditor((s) => s.sequence?.layout);
  const { zoom } = useViewport();
  if (!layout || isStopped) return null;
  if (selection?.kind === 'message') {
    // 近くに出すと、参加者の見出しや、次にドラッグする所を隠すので、隅に出す
    for (const item of layout.items)
      if (item.kind === 'message' && item.message.id === selection.id)
        return (
          <Panel position="bottom-right">
            <MessageActions message={item.message} />
          </Panel>
        );
    return null;
  }
  if (selection?.kind !== 'participant') return null;
  const placed = layout.participants.find((p) => p.participant.id === selection.id);
  if (!placed) return null;
  return (
    <ViewportPortal>
      <div
        className="sequence-bar"
        style={{
          transform: `translate(${placed.x}px, ${placed.top}px) scale(${1 / zoom}) translate(-50%, calc(-100% - 8px))`,
        }}
      >
        <ParticipantActions id={selection.id} />
      </div>
    </ViewportPortal>
  );
}
