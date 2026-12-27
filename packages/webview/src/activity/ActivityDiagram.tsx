import {
  ACTIVITY_LINE,
  type ActionShape,
  type ActivityLayout,
  activityText,
  type PlacedMark,
  type PlacedWire,
  type Text,
  text,
} from '@plantuml-canvas/core';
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
import { type KeyboardEvent, type MouseEvent, type SVGProps, useMemo } from 'react';
import { LabelField } from '../diagram/LabelField.tsx';
import { useEditor, useEditorStore } from '../store/context.ts';
import type { ActivityItem } from '../store/editor-store.ts';
import '../diagram/diagram.css';
import './activity.css';
import { ActivityBar, ActivityTools } from './ActivityBar.tsx';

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

/** 押すと選び、ダブルクリックで文を変えるための属性。`item` がなければ、選べない */
function useItem(item: ActivityItem | null, name: string, className: string) {
  const store = useEditorStore();
  const isSelected = useEditor(
    ({ selection: s }) => item !== null && s?.kind === item.kind && s.id === item.id,
  );
  if (!item) return { className } satisfies SVGProps<SVGGElement>;
  return {
    className: `${className} item nopan${isSelected ? ' selected' : ''}`,
    ...{ role: 'button', tabIndex: 0, 'aria-label': name, 'aria-pressed': isSelected },
    onClick(event: MouseEvent) {
      event.stopPropagation();
      store.getState().select(item);
    },
    onDoubleClick(event: MouseEvent) {
      event.stopPropagation();
      const { activity, edit } = store.getState();
      const isText =
        item.kind === 'flow' || (activity && activityText(activity, item.id)) !== undefined;
      if (isText) edit(item);
    },
    onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      store.getState().select(item);
    },
  } satisfies SVGProps<SVGGElement>;
}

const NAMES: Readonly<Record<PlacedMark['mark'], Text>> = {
  ...{
    start: text('Start', '開始'),
    stop: text('End', '終了'),
    end: text('End', '終了'),
    action: text('Action', '処理'),
    connector: text('Connector', '丸'),
  },
  ...{
    note: text('Note', 'メモ'),
    test: text('Condition', '条件'),
    merge: text('Merge', '合わせる所'),
  },
};
const itemOf = (step: number, text: string | null): ActivityItem => ({
  kind: 'step',
  id: text ?? `${step}`,
});

const Mark = (placed: PlacedMark) => {
  const say = useSay();
  const { mark, line, x, y, width, height, text: lines, part } = placed;
  const item = part && itemOf(part.step, part.text);
  const props = useItem(item, `${say(NAMES[mark])} ${lines.join(' ')}`.trim(), `mark ${mark}`);
  return (
    <g {...props} data-line={line + 1} transform={`translate(${x} ${y})`}>
      <Shape {...placed} />
      <Lines lines={lines} x={width / 2} y={(height - lines.length * ACTIVITY_LINE) / 2} />
    </g>
  );
};

const ARROW = 9;

// @trace SPEC-ACT-003
function Wire({ wire, isFirst }: { wire: PlacedWire; isFirst: boolean }) {
  const say = useSay();
  const { points, label, style, hasHead, flow } = wire;
  const item = flow && ({ kind: 'flow', id: flow.text } as const);
  const props = useItem(
    item,
    `${say(text('Line', '線'))} ${label?.text.join(' ') ?? ''}`.trim(),
    `wire ${style}`,
  );
  const [before, last] = [points.at(-2), points.at(-1)];
  if (style === 'hidden') return null;
  const path = points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join('');
  const angle =
    before && last ? (Math.atan2(last.y - before.y, last.x - before.x) * 180) / Math.PI : 0;
  return (
    <g {...props} {...(flow && !isFirst && { tabIndex: -1 })} data-flow={flow?.text}>
      <path className="hit" d={path} />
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

// @trace SPEC-ACT-005
function Group({ group: { label, step, ...rect } }: { group: ActivityLayout['groups'][number] }) {
  const say = useSay();
  const props = useItem(
    itemOf(step, `${step}.text`),
    `${say(text('Group', '囲み'))} ${label.join(' ')}`.trim(),
    'group',
  );
  const { x, y, width, height } = rect;
  return (
    <g {...props}>
      <rect {...{ x, y, width, height }} rx={4} />
      <rect className="hit" {...{ x, y, width }} height={26} />
      <Lines lines={label} x={x + 8} y={y + 5} />
    </g>
  );
}

function ForkBar({ bar }: { bar: ActivityLayout['bars'][number] }) {
  const say = useSay();
  const { step, isThin, x, y, width, height } = bar;
  const props = useItem(itemOf(step, null), say(text('Parallel flow', '並行')), 'fork');
  return (
    <g {...props}>
      <rect className="hit" x={x} y={y - 4} width={width} height={height + 8} />
      <rect className="bar" {...{ x, y, width, height }} rx={isThin ? 0 : 3} />
    </g>
  );
}

// @trace SPEC-ACT-011
/** 選んだものの文を、その場で書き換える欄。 */
function TextField({ layout }: { layout: ActivityLayout }) {
  const say = useSay();
  const store = useEditorStore();
  const editing = useEditor((s) => s.editing);
  const activity = useEditor((s) => s.activity);
  if (!activity || (editing?.kind !== 'step' && editing?.kind !== 'flow')) return null;
  const { kind, id } = editing;
  const mark = layout.marks.find((m) => m.part?.text === id);
  const group = layout.groups.find((g) => `${g.step}.text` === id);
  const wire = layout.wires.find((w) => w.flow?.text === id);
  const placeOf = () => {
    if (mark) return { x: mark.x + mark.width / 2, y: mark.y + mark.height / 2, width: mark.width };
    if (group) return { x: group.x + 90, y: group.y + 14, width: 0 };
    if (!wire) return null;
    const { label, points } = wire;
    if (label)
      return { x: label.x + label.width / 2, y: label.y + ACTIVITY_LINE / 2, width: label.width };
    const middle = Math.floor((points.length - 1) / 2);
    const [a, b] = [points[middle], points[middle + 1]];
    return a && b && { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, width: 0 };
  };
  const at = placeOf();
  if (!at) return null;
  const width = Math.max(at.width, 160);
  return (
    <div className="part-field" style={{ left: at.x - width / 2, top: at.y - 13, width }}>
      <LabelField
        key={id}
        label={say(
          kind === 'flow'
            ? text('Line text', '線の文')
            : mark?.mark === 'test'
              ? text('Condition', '条件')
              : text('Step text', '処理の文'),
        )}
        initial={activityText(activity, id)?.written ?? ''}
        placeholder={say(text('Text', '文'))}
        onCommit={(written) => store.getState().runActivity({ kind: 'setText', id, text: written })}
        onClose={() => store.getState().edit(null)}
      />
    </div>
  );
}

type SheetNode = Node<{ layout: ActivityLayout }, 'sheet'>;

function Sheet({ data: { layout } }: NodeProps<SheetNode>) {
  const say = useSay();
  const { width, height, marks, wires, groups, bars, texts, lanes, laneHead } = layout;
  return (
    <>
      <svg
        className="activity"
        width={width}
        height={height}
        aria-label={say(text('Activity diagram', 'アクティビティ図'))}
      >
        {/* @trace SPEC-ACT-006 */}
        {lanes.map((lane, i) => (
          <g key={lane.name} className={`lane${i % 2 === 1 ? ' odd' : ''}`}>
            <rect className="body" x={lane.x} width={lane.width} height={height} />
            <rect className="lane-head" x={lane.x} width={lane.width} height={laneHead} />
            <Lines lines={lane.label} x={lane.x + lane.width / 2} y={7} />
          </g>
        ))}
        {groups.map((g) => (
          <Group key={g.line} group={g} />
        ))}
        {wires.map((w) => (
          // 1 つの枝が何本かの線になっていても、Tab では 1 回だけ止まる
          <Wire
            key={w.id}
            wire={w}
            isFirst={wires.find((x) => x.flow?.text === w.flow?.text) === w}
          />
        ))}
        {bars.map((b) => (
          <ForkBar key={b.id} bar={b} />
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
      <TextField layout={layout} />
    </>
  );
}

const nodeTypes: NodeTypes = { sheet: Sheet };
/** 上と右下の欄に重ならないように、上と下を広く空ける */
const FIT = {
  padding: { top: '80px', right: '24px', bottom: '70px', left: '24px' },
  maxZoom: 1,
} as const;

// @trace SPEC-ACT-009
/** 順番で位置が決まる図なので、シーケンス図と同じく、1 枚の絵として出す。 */
export function ActivityDiagram() {
  const ariaLabels = useAriaLabels();
  const store = useEditorStore();
  const layout = useEditor((s) => s.activity?.layout);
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
          <ActivityTools />
        </Panel>
        <ActivityBar />
        <PointedView />
      </ReactFlow>
    </ReactFlowProvider>
  );
}
