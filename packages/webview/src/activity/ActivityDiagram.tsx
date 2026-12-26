import {
  ACTIVITY_LINE,
  type ActionShape,
  type ActivityLayout,
  type PlacedMark,
  type PlacedWire,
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
import './activity.css';

type LinesProps = { readonly lines: readonly string[]; readonly x: number; readonly y: number };

/** `y` は、はじめの行の上端 */
const Lines = ({ lines, x, y }: LinesProps) =>
  lines.map((line, i) => (
    // 同じ文の行があり、順番も変わらないので、番号を鍵にする
    <text key={i} x={x} y={y + 13 + i * ACTIVITY_LINE}>
      {line}
    </text>
  ));

const box = (w: number, h: number) => `M0 0H${w}V${h}H0Z`;
/** 左上を原点とした形。`;` は角の丸い箱なので、別に描く */
const ACTIONS: Readonly<Record<Exclude<ActionShape, ';'>, (w: number, h: number) => string>> = {
  '|': (w, h) => `${box(w, h)}M8 0V${h}M${w - 8} 0V${h}`,
  '<': (w, h) => `M0 0H${w}V${h}H0L10 ${h / 2}Z`,
  '>': (w, h) => `M0 0H${w - 10}L${w} ${h / 2}L${w - 10} ${h}H0Z`,
  '/': (w, h) => `M10 0H${w}L${w - 10} ${h}H0Z`,
  ']': box,
  '}': (w, h) =>
    `M0 0H${w}V${h - 4}C${w * 0.75} ${h - 12} ${w * 0.6} ${h - 10} ${w / 2} ${h - 4}` +
    `S${w / 4} ${h + 4} 0 ${h - 4}Z`,
};

const FOLD = 8;

// @trace SPEC-ACT-002 SPEC-ACT-004 SPEC-ACT-007
function Shape({ mark, shape, width: w, height: h }: PlacedMark) {
  const [cx, cy] = [w / 2, h / 2];
  switch (mark) {
    case 'start':
      return <circle className="solid" cx={cx} cy={cy} r={cx} />;
    case 'stop':
      return (
        <>
          <circle cx={cx} cy={cy} r={cx - 1} />
          <circle className="solid" cx={cx} cy={cy} r={cx - 5} />
        </>
      );
    case 'end': {
      const d = (cx - 1) * Math.SQRT1_2;
      const [from, to] = [cx - d, cx + d];
      return (
        <>
          <circle cx={cx} cy={cy} r={cx - 1} />
          <path d={`M${from} ${from}L${to} ${to}M${to} ${from}L${from} ${to}`} />
        </>
      );
    }
    case 'connector':
      return <circle cx={cx} cy={cy} r={cx - 1} />;
    case 'merge':
      return <path d={`M${cx} 0L${w} ${cy}L${cx} ${h}L0 ${cy}Z`} />;
    case 'test': {
      const tip = Math.min(12, w / 2);
      return <path d={`M${tip} 0H${w - tip}L${w} ${cy}L${w - tip} ${h}H${tip}L0 ${cy}Z`} />;
    }
    case 'note':
      return <path d={`M0 0H${w - FOLD}L${w} ${FOLD}V${h}H0ZM${w - FOLD} 0V${FOLD}H${w}`} />;
    case 'action':
      return shape === ';' ? (
        <rect width={w} height={h} rx={Math.min(14, h / 2)} />
      ) : (
        <path d={ACTIONS[shape](w, h)} />
      );
  }
}

const Mark = (placed: PlacedMark) => {
  const { mark, line, x, y, width, height, text } = placed;
  return (
    <g className={`mark ${mark}`} data-line={line + 1} transform={`translate(${x} ${y})`}>
      <Shape {...placed} />
      <Lines lines={text} x={width / 2} y={(height - text.length * ACTIVITY_LINE) / 2} />
    </g>
  );
};

const ARROW = 9;

// @trace SPEC-ACT-003
function Wire({ points, label, style, hasHead }: PlacedWire) {
  const [before, last] = [points.at(-2), points.at(-1)];
  if (style === 'hidden') return null;
  const path = points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join('');
  const angle =
    before && last ? (Math.atan2(last.y - before.y, last.x - before.x) * 180) / Math.PI : 0;
  return (
    <g className={`wire ${style}`}>
      <path className="line" d={path} />
      {hasHead && before && last && (
        <path
          className="head"
          d={`M0 0L${-ARROW} -5L${-ARROW} 5Z`}
          transform={`translate(${last.x} ${last.y}) rotate(${angle})`}
        />
      )}
      {label && <Lines lines={label.text} x={label.x} y={label.y} />}
    </g>
  );
}

type SheetNode = Node<{ layout: ActivityLayout }, 'sheet'>;

function Sheet({ data: { layout } }: NodeProps<SheetNode>) {
  const { width, height, marks, wires, groups, bars, texts, lanes, laneHead } = layout;
  return (
    <svg className="activity" width={width} height={height} aria-label="アクティビティ図">
      {/* @trace SPEC-ACT-006 */}
      {lanes.map((lane, i) => (
        <g key={lane.name} className={`lane${i % 2 === 1 ? ' odd' : ''}`}>
          <rect className="body" x={lane.x} width={lane.width} height={height} />
          <rect className="lane-head" x={lane.x} width={lane.width} height={laneHead} />
          <Lines lines={lane.label} x={lane.x + lane.width / 2} y={7} />
        </g>
      ))}
      {/* @trace SPEC-ACT-005 */}
      {groups.map(({ line, label, ...rect }) => (
        <g key={line} className="group">
          <rect {...rect} rx={4} />
          <Lines lines={label} x={rect.x + 8} y={rect.y + 5} />
        </g>
      ))}
      {wires.map((w) => (
        <Wire key={w.id} {...w} />
      ))}
      {bars.map(({ id, isThin, ...rect }) => (
        <rect key={id} className="bar" {...rect} rx={isThin ? 0 : 3} />
      ))}
      {texts.map((t) => (
        <g key={`${t.x},${t.y}`} className="bar-label">
          <Lines lines={t.text} x={t.x} y={t.y} />
        </g>
      ))}
      {marks.map((m) => (
        <Mark key={m.id} {...m} />
      ))}
    </svg>
  );
}

const nodeTypes: NodeTypes = { sheet: Sheet };
const FIT = {
  padding: { top: '24px', right: '24px', bottom: '70px', left: '24px' },
  maxZoom: 1,
} as const;

// @trace SPEC-ACT-009
/** 順番で位置が決まる図なので、シーケンス図と同じく、1 枚の絵として出す。 */
export function ActivityDiagram() {
  const layout = useEditor((s) => s.activity?.layout);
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
