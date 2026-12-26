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
} from '@plantuml-canvas/core';
import {
  Background,
  Controls,
  type Node,
  type NodeProps,
  type NodeTypes,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useMemo } from 'react';
import { useEditor } from '../store/context.ts';
import '../diagram/diagram.css';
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

// @trace SPEC-SEQ-002
function Head({ participant, x, width, top }: PlacedParticipant) {
  const { id, label, shape } = participant;
  const height = label.length * TEXT_LINE;
  const isBox = shape === 'participant';
  return (
    <g className="participant" data-participant={id} data-shape={shape}>
      {isBox ? (
        <rect x={x - width / 2} y={top} width={width} height={height + 18} rx={4} />
      ) : (
        <ParticipantIcon shape={shape} x={x} top={top} />
      )}
      <Lines lines={label} x={x} y={top + (isBox ? 9 : 44) + 13} />
    </g>
  );
}

// @trace SPEC-SEQ-003
function MessageItem({ message, x1, x2, y, isSelf, textX }: PlacedItem & { kind: 'message' }) {
  const lines = messageLines(message);
  const toRight = x2 >= x1;
  const turn = Math.max(x1, x2) + SELF_WIDTH;
  const path = isSelf ? `M${x1} ${y}H${turn}v${SELF_HEIGHT}H${x2}` : `M${x1} ${y}L${x2} ${y}`;
  return (
    <g className="message" data-message={message.id}>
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
      <rect x={x} y={y} width={width} height={height} rx={2} />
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

type SheetNode = Node<{ layout: SequenceLayout }, 'sheet'>;

function Sheet({ data: { layout } }: NodeProps<SheetNode>) {
  const { width, height, participants, items, boxes, frames, bars, crosses, notes } = layout;
  const bands = items.filter((i) => i.kind !== 'message');
  return (
    <svg className="sequence" width={width} height={height} aria-label="シーケンス図">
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
      {participants.map((p) => (
        <Head key={p.participant.id} {...p} />
      ))}
      {notes.map((n) => (
        <NoteItem key={n.line} note={n} />
      ))}
      {items.map((i) => i.kind === 'message' && <MessageItem key={i.message.id} {...i} />)}
    </svg>
  );
}

const nodeTypes: NodeTypes = { sheet: Sheet };
const FIT = { padding: '24px', maxZoom: 1 } as const;

/** 順番で位置が決まる図なので、クラス図と違って、動かせない 1 枚の絵として出す。 */
export function SequenceDiagram() {
  const layout = useEditor((s) => s.sequence?.layout);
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
        nodes={nodes}
        nodeTypes={nodeTypes}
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
    </ReactFlowProvider>
  );
}

// @trace SPEC-SEQ-005
/** まだ図に出していない行を、種類ごとに知らせる。 */
export function UndrawnLines() {
  const undrawn = useEditor((s) => s.sequence?.undrawn);
  if (!undrawn || undrawn.length === 0) return null;
  const MAX = 3;
  const kinds = [...Map.groupBy(undrawn, (u) => u.what)].map(([what, lines]) => {
    const numbers = lines.slice(0, MAX).map((l) => l.line + 1);
    return `${what}（${numbers.join('・')} 行目${lines.length > MAX ? 'など' : ''}）`;
  });
  return <p className="undrawn">図に出していない行があります: {kinds.join('、')}</p>;
}
