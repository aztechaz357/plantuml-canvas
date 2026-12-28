import {
  COMPONENT_LINE,
  type ComponentElement,
  type ComponentKind,
  type ComponentLink,
  canHold,
  type LinkKind,
  linkKindOf,
  type Point,
  type Text,
  text,
} from '@plantuml-canvas/core';
import { EdgeToolbar, NodeToolbar, Position } from '@xyflow/react';
import type { Box } from '../diagram/bar-place.ts';
import { measureText } from '../diagram/measure.ts';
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
import type { LinkPath } from './link-path.ts';
import { KIND_NAMES, nameOf } from './names.ts';
import { HEAD_SIZE, MIDDLE_SIZE } from './shapes.tsx';

const LINK_NAMES: readonly (readonly [LinkKind, Text])[] = [
  ['arrow', text('Arrow -->', '矢印 -->')],
  ['dependency', text('Dependency ..>', '依存 ..>')],
  ['line', text('Line --', '線 --')],
  ['dashed', text('Dashed ..', '破線 ..')],
  ['required', text('Required --(', '受け口 --(')],
  ['assembly', text('Provided and required -(0-', '提供と要求 -(0-')],
  ['inheritance', text('Inheritance --|>', '継承 --|>')],
  ['realization', text('Implementation ..|>', '実装 ..|>')],
  ['aggregation', text('Aggregation --o', '集約 --o')],
  ['composition', text('Composition --*', 'コンポジション --*')],
];

// @trace SPEC-COMP-009 SPEC-COMP-014
/** 図全体への操作。 */
export function ComponentTools() {
  const say = useSay();
  const elementKind = useEditor((s) => s.elementKind);
  const setElementKind = useEditor((s) => s.setElementKind);
  const addElement = useEditor((s) => s.addElement);
  const isStopped = useEditor((s) => s.problem !== null);
  const runComponent = useEditor((s) => s.runComponent);
  const hasPositions = useEditor((s) => (s.component?.positions.length ?? 0) > 0);
  return (
    <div role="toolbar" aria-label={say(text('Diagram tools', '図への操作'))} className="bar">
      <select
        aria-label={say(text('Kind of element to add', '足す部品の種類'))}
        value={elementKind}
        onChange={(e) => setElementKind(e.target.value as ComponentKind)}
      >
        {Object.entries(KIND_NAMES).map(([kind, name]) => (
          <option key={kind} value={kind}>
            {say(name)}
          </option>
        ))}
      </select>
      <button type="button" disabled={isStopped} onClick={() => addElement(null)}>
        {say(text('+ Element', '＋ 部品'))}
      </button>
      <button
        type="button"
        disabled={isStopped || !hasPositions}
        title={say(text('Clear all positions set by dragging', '動かした位置をすべて消す'))}
        onClick={() => runComponent({ kind: 'resetElementPositions' })}
      >
        {say(text('Reset layout', '自動配置に戻す'))}
      </button>
      <PreviewButton />
      <ThemeButton />
      <span className="hint">
        {say(
          text('Drag from an edge dot to connect', '部品の縁の丸から、別の部品へドラッグでつなぐ'),
        )}
      </span>
    </div>
  );
}

function ElementActions({ element }: { element: ComponentElement }) {
  const say = useSay();
  const elements = useEditor((s) => s.component?.elements) ?? [];
  const elementKind = useEditor((s) => s.elementKind);
  const edit = useEditor((s) => s.edit);
  const addElement = useEditor((s) => s.addElement);
  const addLink = useEditor((s) => s.addLink);
  const { id, kind } = element;
  return (
    <Bar name={nameOf(element, say)}>
      <button type="button" onClick={() => edit({ kind: 'element', id })}>
        {say(text('Rename', '名前を変える'))}
      </button>
      {canHold(kind) && (
        <button
          type="button"
          title={say(
            text(
              `Adds the kind selected above (${KIND_NAMES[elementKind].en})`,
              `上の欄で選んだ種類（${KIND_NAMES[elementKind].ja}）を足す`,
            ),
          )}
          onClick={() => addElement(id)}
        >
          {say(text('Add inside', '中に足す'))}
        </button>
      )}
      <select
        aria-label={say(text('Connect to', '線の先'))}
        value=""
        // 名前と重ならないように、番号で選ぶ
        onChange={({ target: { value } }) => addLink(id, elements[Number(value)]?.id ?? id)}
      >
        <option value="" disabled>
          {say(text('Connect to…', 'つなぐ先'))}
        </option>
        {elements.map((e, i) => (
          <option key={e.id} value={i}>
            {say(toTarget(e.id === id, nameOf(e, say)))}
          </option>
        ))}
      </select>
      <RemoveButton label={elements.some((e) => e.parent === id) ? REMOVE_WITH_CONTENTS : REMOVE} />
    </Bar>
  );
}

// @trace SPEC-COMP-016
/** 線の端と途中の印と、文のある所 */
function marksOf(link: ComponentLink, { left, right, middle, label }: LinkPath): Box[] {
  const around = ({ x, y }: Point, width: number, height = width): Box => ({
    ...{ left: x - width / 2, right: x + width / 2 },
    ...{ top: y - height / 2, bottom: y + height / 2 },
  });
  const width = Math.max(0, ...link.label.map((line) => measureText(line)));
  return [
    ...(link.leftHead === 'none' ? [] : [around(left, HEAD_SIZE)]),
    ...(link.rightHead === 'none' ? [] : [around(right, HEAD_SIZE)]),
    ...(link.middle ? [around(middle, MIDDLE_SIZE)] : []),
    ...(width > 0 ? [around(label, width, link.label.length * COMPONENT_LINE)] : []),
  ];
}

// @trace SPEC-COMP-012
function LinkActions({ link, path }: { link: ComponentLink; path: LinkPath }) {
  const say = useSay();
  const elements = useEditor((s) => s.component?.elements) ?? [];
  const edit = useEditor((s) => s.edit);
  const runComponent = useEditor((s) => s.runComponent);
  const { id: linkId, leftHead, rightHead, middle } = link;
  const [left, right] = [link.left, link.right].map((id) =>
    nameOf(
      elements.find((e) => e.id === id),
      say,
    ),
  );
  const isSame = leftHead === rightHead && middle?.left === middle?.right;
  return (
    <Bar
      name={say(text(`${left} and ${right}`, `${left} と ${right}`))}
      avoid={marksOf(link, path)}
    >
      <select
        aria-label={say(text('Line kind', '線の種類'))}
        value={linkKindOf(link) ?? ''}
        onChange={(e) =>
          runComponent({ kind: 'setLinkKind', linkId, linkKind: e.target.value as LinkKind })
        }
      >
        <option value="" disabled>
          {say(text('Other', 'そのほか'))}
        </option>
        {LINK_NAMES.map(([kind, name]) => (
          <option key={kind} value={kind}>
            {say(name)}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={isSame}
        onClick={() => runComponent({ kind: 'reverseLink', linkId })}
      >
        {say(text('Reverse', '向きを逆にする'))}
      </button>
      <button type="button" onClick={() => edit({ kind: 'link', id: linkId })}>
        {say(text('Edit text', '文を変える'))}
      </button>
      <RemoveButton />
    </Bar>
  );
}

/** 選んだもののすぐ近くに出す、それへの操作の欄。 */
export function ComponentBar({ pathOf }: { pathOf: (id: string) => LinkPath | undefined }) {
  const selection = useChosen();
  const component = useEditor((s) => s.component);
  const isStopped = useEditor((s) => s.editing !== null || s.problem !== null);
  if (!component || isStopped) return null;
  if (selection?.kind === 'element') {
    const element = component.elements.find((e) => e.id === selection.id);
    if (!element) return null;
    return (
      <NodeToolbar
        nodeId={element.id}
        isVisible
        position={Position.Top}
        offset={12}
        // 囲みは線より後ろに描くので、そのままでは欄も後ろに回る
        style={{ zIndex: 1000 }}
      >
        <ElementActions element={element} />
      </NodeToolbar>
    );
  }
  if (selection?.kind !== 'link') return null;
  const link = component.links.find((l) => l.id === selection.id);
  const path = pathOf(selection.id);
  if (!link || !path) return null;
  return (
    <EdgeToolbar
      className="edge-bar"
      edgeId={link.id}
      x={path.label.x}
      y={path.label.y}
      alignY="bottom"
      isVisible
      style={{ zIndex: 1000 }}
    >
      <LinkActions link={link} path={path} />
    </EdgeToolbar>
  );
}
