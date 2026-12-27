import {
  type ArrowKind,
  arrowKindOf,
  type Message,
  type MessageEnd,
  type ParticipantShape,
} from '@plantuml-canvas/core';
import { Panel, useViewport, ViewportPortal } from '@xyflow/react';
import { Bar, RemoveButton } from '../diagram/SelectionBar.tsx';
import { ThemeButton } from '../diagram/ThemeButton.tsx';
import { useChosen, useEditor } from '../store/context.ts';
import type { SequencePart } from '../store/editor-store.ts';

const ARROWS: readonly (readonly [ArrowKind, string])[] = [
  ['solid', '実線 ->'],
  ['dotted', '破線 -->'],
  ['open', '細い矢じり ->>'],
  ['openDotted', '細い矢じりの破線 -->>'],
  ['lost', '届かない ->x'],
  ['both', '両向き <->'],
];
const SHAPES: readonly (readonly [ParticipantShape, string])[] = [
  ['participant', '箱'],
  ['actor', '人'],
  ['boundary', '境界'],
  ['control', '制御'],
  ['entity', '実体'],
  ['database', 'データベース'],
  ['collections', '集まり'],
  ['queue', 'キュー'],
];

// @trace SPEC-SEQ-008 SPEC-SEQ-014
/** 図全体への操作。 */
export function SequenceTools() {
  const addParticipant = useEditor((s) => s.addParticipant);
  return (
    <div role="toolbar" aria-label="図への操作" className="bar">
      <button type="button" onClick={addParticipant}>
        ＋ 参加者
      </button>
      <ThemeButton />
      <span className="hint">
        縦の線から線へドラッグでメッセージを追加、項目のドラッグで並べ替え
      </span>
    </div>
  );
}

/** ドラッグの代わりに、1 つずつ動かす。 */
function StepButtons({ part }: { part: SequencePart }) {
  const stepPart = useEditor((s) => s.stepPart);
  const [before, after] =
    part.kind === 'participant' ? (['左', '右'] as const) : (['上', '下'] as const);
  const signs = { 左: '←', 右: '→', 上: '↑', 下: '↓' };
  return (
    <>
      <button type="button" aria-label={`${before}へ動かす`} onClick={() => stepPart(part, -1)}>
        {signs[before]}
      </button>
      <button type="button" aria-label={`${after}へ動かす`} onClick={() => stepPart(part, 1)}>
        {signs[after]}
      </button>
    </>
  );
}

function ParticipantActions({ id }: { id: string }) {
  const participants = useEditor((s) => s.sequence?.participants);
  const edit = useEditor((s) => s.edit);
  const runSequence = useEditor((s) => s.runSequence);
  const addMessage = useEditor((s) => s.addMessage);
  const item = participants?.find((p) => p.id === id);
  if (!participants || !item) return null;
  return (
    <Bar name={item.label.join(' ')}>
      <button type="button" onClick={() => edit({ kind: 'participant', id })}>
        名前を変える
      </button>
      <select
        aria-label="参加者の種類"
        value={item.shape}
        onChange={({ target }) =>
          runSequence({ kind: 'setShape', id, shape: target.value as ParticipantShape })
        }
      >
        {SHAPES.map(([shape, label]) => (
          <option key={shape} value={shape}>
            {label}
          </option>
        ))}
      </select>
      <select
        aria-label="メッセージを送る相手"
        value=""
        // 名前と重ならないように、番号で選ぶ
        onChange={({ target }) => {
          const to = participants[Number(target.value)];
          if (to) addMessage(id, to.id, null);
        }}
      >
        <option value="" disabled>
          最後にメッセージを足す
        </option>
        {participants.map((p, i) => (
          <option key={p.id} value={i}>
            {p.id === id ? '自分へ' : `${p.label.join(' ')} へ`}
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
  const participants = useEditor((s) => s.sequence?.participants);
  const edit = useEditor((s) => s.edit);
  const runSequence = useEditor((s) => s.runSequence);
  const nameOf = (end: MessageEnd) =>
    end.kind === 'participant'
      ? (participants?.find((p) => p.id === end.id)?.label.join(' ') ?? end.id)
      : '図の外';
  const { id, left, right, isReturn } = message;
  const kind = arrowKindOf(message);
  return (
    <Bar name={`${nameOf(left)} と ${nameOf(right)}`}>
      {!isReturn && (
        <select
          aria-label="矢印の種類"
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
              そのほか
            </option>
          )}
          {ARROWS.map(([arrow, label]) => (
            <option key={arrow} value={arrow}>
              {label}
            </option>
          ))}
        </select>
      )}
      <button type="button" onClick={() => edit({ kind: 'message', id })}>
        文を変える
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
