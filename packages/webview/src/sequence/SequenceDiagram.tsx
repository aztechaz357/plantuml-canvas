import {
  messageLines,
  type PlacedItem,
  type PlacedParticipant,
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
  const path = isSelf ? `M${x1} ${y}h${SELF_WIDTH}v${SELF_HEIGHT}H${x1}` : `M${x1} ${y}L${x2} ${y}`;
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

type SheetNode = Node<{ layout: SequenceLayout }, 'sheet'>;

function Sheet({ data: { layout } }: NodeProps<SheetNode>) {
  const { width, height, headBottom, participants, items } = layout;
  const bands = items.filter((i) => i.kind !== 'message');
  return (
    <svg className="sequence" width={width} height={height} aria-label="シーケンス図">
      {bands.map((b) => (
        <Band key={b.line} item={b} width={width} />
      ))}
      {participants.map(({ participant, x }) => (
        <path key={participant.id} className="lifeline" d={`M${x} ${headBottom}V${height}`} />
      ))}
      {participants.map((p) => (
        <Head key={p.participant.id} {...p} />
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
