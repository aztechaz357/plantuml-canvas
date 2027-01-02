import {
  conditionLines,
  FRAME_HEAD,
  messageLines,
  type PlacedFrame,
  type PlacedItem,
  type PlacedNote,
  type PlacedParticipant,
  REF_HEAD,
  SELF_HEIGHT,
  SELF_WIDTH,
  type SequenceLayout,
  TEXT_LINE,
  type Text,
  text,
  type Undrawn,
} from '@canvext-for-plantuml/core';
import {
  Background,
  Controls,
  type Node,
  type NodeProps,
  type NodeTypes,
  Panel,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import { useAriaLabels } from '../diagram/aria-labels.ts';
import { PointedView } from '../diagram/PointedView.tsx';
import { useSay } from '../language.ts';
import '@xyflow/react/dist/style.css';
import {
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type SVGProps,
  useMemo,
} from 'react';
import { LabelField } from '../diagram/LabelField.tsx';
import { useEditor, useEditorStore } from '../store/context.ts';
import type { SequencePart } from '../store/editor-store.ts';
import '../diagram/diagram.css';
import { Lifelines } from './lifelines.tsx';
import { useReorder } from './reorder.tsx';
import { SequenceBar, SequenceTools } from './SequenceBar.tsx';
import { MessageHeadMark, ParticipantIcon } from './shapes.tsx';
import './sequence.css';

/** `y` は、はじめの行の下端 */
function Lines({ lines, x, y }: { lines: readonly string[]; x: number; y: number }) {
  return lines.map((line, i) => (
    // 同じ文の行があり、順番も変わらないので、番号を鍵にする
    <text key={i} x={x} y={y + i * TEXT_LINE}>
      {line}
    </text>
  ));
}

type Movable = {
  readonly grab: (part: SequencePart, event: PointerEvent) => void;
  readonly isMoving: boolean;
};

/** 押すと選び、ダブルクリックで文字を変え、ドラッグで並べ替えるための属性。 */
function usePart(
  part: SequencePart,
  name: string,
  { grab, isMoving }: Movable,
): SVGProps<SVGGElement> {
  const store = useEditorStore();
  const isSelected = useEditor(
    ({ selection: s }) => s?.kind === part.kind && 'id' in s && s.id === part.id,
  );
  return {
    className: `${part.kind} nopan${isSelected || isMoving ? ' selected' : ''}`,
    ...{ role: 'button', tabIndex: 0, 'aria-label': name, 'aria-pressed': isSelected },
    onPointerDown: (event: PointerEvent) => grab(part, event),
    onClick(event: MouseEvent) {
      event.stopPropagation();
      store.getState().select(part);
    },
    onDoubleClick(event: MouseEvent) {
      event.stopPropagation();
      store.getState().edit(part);
    },
    onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      store.getState().select(part);
    },
  };
}

// @trace SPEC-SEQ-002 SPEC-SEQ-020
function Head({ participant, x, width, top, ...movable }: PlacedParticipant & Movable) {
  const say = useSay();
  const { id, label, shape } = participant;
  const height = label.length * TEXT_LINE;
  const isBox = shape === 'participant';
  const props = usePart(
    { kind: 'participant', id },
    `${say(text('Participant', '参加者'))} ${label.join(' ')}`,
    movable,
  );
  return (
    <g {...props} data-participant={id} data-shape={shape}>
      {/* 絵のすき間でも押せるようにする */}
      <rect
        className="hit"
        x={x - width / 2}
        y={top}
        width={width}
        height={height + (isBox ? 18 : 44)}
      />
      {isBox ? (
        <rect x={x - width / 2} y={top} width={width} height={height + 18} />
      ) : (
        <ParticipantIcon shape={shape} x={x} top={top} />
      )}
      <Lines lines={label} x={x} y={top + (isBox ? 9 : 44) + 13} />
    </g>
  );
}

// @trace SPEC-SEQ-003
type MessageProps = PlacedItem & { kind: 'message' } & Movable;
function MessageItem({ message, x1, x2, y, isSelf, textX, grab, isMoving }: MessageProps) {
  const say = useSay();
  const lines = messageLines(message);
  const toRight = x2 >= x1;
  const turn = Math.max(x1, x2) + SELF_WIDTH;
  const path = isSelf ? `M${x1} ${y}H${turn}v${SELF_HEIGHT}H${x2}` : `M${x1} ${y}L${x2} ${y}`;
  const props = usePart(
    { kind: 'message', id: message.id },
    `${say(text('Message', 'メッセージ'))} ${lines.join(' ')}`.trim(),
    { grab, isMoving },
  );
  return (
    <g {...props} data-message={message.id}>
      <path className="hit" d={path} />
      <path className="line" d={path} strokeDasharray={message.dotted ? '6 5' : undefined} />
      <MessageHeadMark head={message.leftHead} x={x1} y={y} pointsRight={!isSelf && !toRight} />
      <MessageHeadMark
        head={message.rightHead}
        x={x2}
        y={isSelf ? y + SELF_HEIGHT : y}
        pointsRight={!isSelf && toRight}
      />
      <g className={isSelf ? 'text start' : 'text'}>
        <Lines lines={lines} x={textX} y={y - 7 - (lines.length - 1) * TEXT_LINE} />
      </g>
    </g>
  );
}

// @trace SPEC-SEQ-004
function Band({
  item,
  width,
}: {
  item: PlacedItem & { kind: 'divider' | 'delay' };
  width: number;
}) {
  const top = item.y - item.height / 2;
  return (
    <g className={item.kind}>
      <rect x={0} y={top} width={width} height={item.height} />
      {item.kind === 'divider' && <path d={`M0 ${top}H${width}M0 ${top + item.height}H${width}`} />}
      <Lines
        lines={item.text}
        x={width / 2}
        y={item.y + 5 - ((item.text.length - 1) * TEXT_LINE) / 2}
      />
    </g>
  );
}

// @trace SPEC-SEQ-010
function FrameLines({ frame }: { frame: PlacedFrame }) {
  const { x, y, width, height, label, tabWidth, text, sections } = frame;
  return (
    <g className="frame">
      <rect x={x} y={y} width={width} height={height} />
      <path className="tab" d={`M${x} ${y}h${tabWidth}v${FRAME_HEAD - 8}l-8 8H${x}Z`} />
      <text className="label" x={x + 10} y={y + 17}>
        {label}
      </text>
      <Lines lines={conditionLines(text)} x={x + tabWidth + 10} y={y + 17} />
      {sections.map((s) => (
        <g key={s.y}>
          <path className="else" d={`M${x} ${s.y}h${width}`} />
          <Lines lines={conditionLines(s.text)} x={x + 10} y={s.y + 17} />
        </g>
      ))}
    </g>
  );
}

const FOLD = 8;
const noteShapes: Readonly<Record<PlacedNote['kind'], (note: PlacedNote) => string>> = {
  note: ({ x, y, width: w, height: h }) =>
    `M${x} ${y}h${w - FOLD}l${FOLD} ${FOLD}v${h - FOLD}h${-w}ZM${x + w - FOLD} ${y}v${FOLD}h${FOLD}`,
  hnote: ({ x, y, width: w, height: h }) =>
    `M${x + 8} ${y}h${w - 16}l8 ${h / 2}l-8 ${h / 2}h${16 - w}l-8 ${-h / 2}Z`,
  rnote: ({ x, y, width: w, height: h }) => `M${x} ${y}h${w}v${h}h${-w}Z`,
  ref: ({ x, y, width: w, height: h }) =>
    `M${x} ${y}h${w}v${h}h${-w}ZM${x} ${y + REF_HEAD}h30l8 -8v${8 - REF_HEAD}`,
};

// @trace SPEC-SEQ-011
function NoteItem({ note }: { note: PlacedNote }) {
  const { kind, x, y, width, text } = note;
  const isRef = kind === 'ref';
  return (
    <g className={`note ${kind}`}>
      <path d={noteShapes[kind](note)} />
      {isRef && (
        <text className="label" x={x + 8} y={y + 15}>
          ref
        </text>
      )}
      <Lines lines={text} x={x + width / 2} y={y + 19 + (isRef ? REF_HEAD : 0)} />
    </g>
  );
}

// @trace SPEC-SEQ-008 SPEC-SEQ-013
/** 選んだものの文字を、その場で書き換える欄。 */
function PartField({ layout }: { layout: SequenceLayout }) {
  const say = useSay();
  const store = useEditorStore();
  const editing = useEditor((s) => s.editing);
  const onClose = () => store.getState().edit(null);
  if (editing?.kind === 'participant') {
    const placed = layout.participants.find((p) => p.participant.id === editing.id);
    if (!placed) return null;
    const { participant, x, top, width } = placed;
    const size = Math.max(width, 160);
    return (
      <div
        className="part-field"
        style={{
          left: x - size / 2,
          top: top + (participant.shape === 'participant' ? 6 : 41),
          width: size,
        }}
      >
        <LabelField
          key={participant.id}
          label={say(text('Participant name', '参加者の名前'))}
          initial={participant.written}
          onCommit={(name) => store.getState().renameParticipant(participant.id, name)}
          onClose={onClose}
        />
      </div>
    );
  }
  if (editing?.kind !== 'message') return null;
  for (const item of layout.items) {
    if (item.kind !== 'message' || item.message.id !== editing.id) continue;
    const { message, isSelf, textX, y } = item;
    const size = 220;
    return (
      <div
        className="part-field"
        style={{ left: isSelf ? textX - 4 : textX - size / 2, top: y - 27, width: size }}
      >
        <LabelField
          key={message.id}
          label={say(text('Message text', 'メッセージの文'))}
          initial={message.written}
          placeholder={say(text('Text', '文'))}
          onCommit={(written) =>
            store
              .getState()
              .runSequence({ kind: 'setMessageText', messageId: message.id, text: written })
          }
          onClose={onClose}
        />
      </div>
    );
  }
  return null;
}

type SheetNode = Node<{ layout: SequenceLayout }, 'sheet'>;

function Sheet({ data: { layout } }: NodeProps<SheetNode>) {
  const say = useSay();
  const { width, height, participants, items, boxes, frames, bars, crosses, notes } = layout;
  const bands = items.filter((i) => i.kind !== 'message');
  const { grab, moving, mark } = useReorder(layout);
  const isMoving = (kind: SequencePart['kind'], id: string) =>
    moving?.kind === kind && moving.id === id;
  return (
    <>
      <svg
        className={`sequence${moving ? ` moving-${moving.kind}` : ''}`}
        width={width}
        height={height}
        aria-label={say(text('Sequence diagram', 'シーケンス図'))}
      >
        {boxes.map(({ line, label, ...rect }) => (
          <g key={line} className="box">
            <rect {...rect} rx={4} />
            <Lines lines={label} x={rect.x + rect.width / 2} y={rect.y + 18} />
          </g>
        ))}
        {bands.map((b) => (
          <Band key={b.line} item={b} width={width} />
        ))}
        {participants.map(({ participant, x, lifeTop, lifeBottom }) => (
          <path key={participant.id} className="lifeline" d={`M${x} ${lifeTop}V${lifeBottom}`} />
        ))}
        {bars.map((b) => (
          <rect key={`${b.x},${b.y}`} className="bar-active" {...b} />
        ))}
        {/* 見出しと条件が、活性の帯に隠れないようにする */}
        {frames.map((f) => (
          <FrameLines key={f.line} frame={f} />
        ))}
        {crosses.map(({ x, y }) => (
          <path key={`${x},${y}`} className="destroy" d={`M${x - 8} ${y - 8}l16 16m0 -16l-16 16`} />
        ))}
        <Lifelines layout={layout} />
        {participants.map((p) => (
          <Head
            key={p.participant.id}
            {...p}
            grab={grab}
            isMoving={isMoving('participant', p.participant.id)}
          />
        ))}
        {notes.map((n) => (
          <NoteItem key={n.line} note={n} />
        ))}
        {items.map(
          (i) =>
            i.kind === 'message' && (
              <MessageItem
                key={i.message.id}
                {...i}
                grab={grab}
                isMoving={isMoving('message', i.message.id)}
              />
            ),
        )}
        {mark && <path className="mark" d={mark} />}
      </svg>
      <PartField layout={layout} />
    </>
  );
}

const nodeTypes: NodeTypes = { sheet: Sheet };
/** 上と右下の欄に重ならないように、上と下を広く空ける */
const FIT = {
  padding: { top: '80px', right: '24px', bottom: '70px', left: '24px' },
  maxZoom: 1,
} as const;

/** 順番で位置が決まる図なので、クラス図と違って、1 枚の絵として出す。 */
export function SequenceDiagram() {
  const ariaLabels = useAriaLabels();
  const store = useEditorStore();
  const layout = useEditor((s) => s.sequence?.layout);
  const deselect = () => store.getState().select(null);
  const nodes = useMemo(
    (): SheetNode[] =>
      layout
        ? [
            {
              ...{ id: 'sheet', type: 'sheet', position: { x: 0, y: 0 }, data: { layout } },
              ...{ width: layout.width, height: layout.height, focusable: false },
            },
          ]
        : [],
    [layout],
  );
  return (
    <ReactFlowProvider>
      <ReactFlow
        ariaLabelConfig={ariaLabels}
        nodes={nodes}
        nodeTypes={nodeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        zoomOnDoubleClick={false}
        onNodeClick={deselect}
        onPaneClick={deselect}
        fitView
        fitViewOptions={FIT}
        minZoom={0.1}
      >
        <Background />
        <Controls showInteractive={false} fitViewOptions={FIT} />
        <Panel position="top-left">
          <SequenceTools />
        </Panel>
        <SequenceBar />
        <PointedView />
      </ReactFlow>
    </ReactFlowProvider>
  );
}

const UNDRAWN: Readonly<Record<Undrawn['what'], Text>> = {
  note: text('notes', 'メモ'),
  other: text('other', 'そのほか'),
  unreadable: text('unreadable', '読めない行'),
};

// @trace SPEC-SEQ-005 SPEC-STATE-006 SPEC-ACT-008 SPEC-COMP-008
/** まだ図に出していない行を、種類ごとに知らせる。 */
export function UndrawnLines() {
  const say = useSay();
  const undrawn = useEditor((s) => (s.sequence ?? s.state ?? s.activity ?? s.component)?.undrawn);
  if (!undrawn || undrawn.length === 0) return null;
  const MAX = 3;
  const kinds = [...Map.groupBy(undrawn, (u) => u.what)].map(([what, lines]) => {
    const numbers = lines.slice(0, MAX).map((l) => l.line + 1);
    const isMore = lines.length > MAX;
    const { en, ja } = UNDRAWN[what];
    return text(
      `${en} (line${lines.length > 1 ? 's' : ''} ${numbers.join(', ')}${isMore ? ' and more' : ''})`,
      `${ja}（${numbers.join('・')} 行目${isMore ? 'など' : ''}）`,
    );
  });
  return (
    <p className="undrawn">
      {say(
        text(
          `Some lines are not shown in the diagram: ${kinds.map((k) => k.en).join(', ')}`,
          `図に出していない行があります: ${kinds.map((k) => k.ja).join('、')}`,
        ),
      )}
    </p>
  );
}
