import {
  type ComponentElement,
  type ComponentKind,
  type ComponentLink,
  canHold,
  type LinkKind,
  linkKindOf,
} from '@plantuml-canvas/core';
import { EdgeToolbar, NodeToolbar, Position } from '@xyflow/react';
import { Bar, RemoveButton } from '../diagram/SelectionBar.tsx';
import { PreviewButton } from '../preview/Preview.tsx';
import { useChosen, useEditor } from '../store/context.ts';
import type { LinkPath } from './link-path.ts';
import { KIND_NAMES, nameOf } from './names.ts';

const LINK_NAMES: readonly (readonly [LinkKind, string])[] = [
  ['arrow', '矢印 -->'],
  ['dependency', '依存 ..>'],
  ['line', '線 --'],
  ['dashed', '破線 ..'],
  ['required', '受け口 --('],
  ['inheritance', '継承 --|>'],
  ['realization', '実装 ..|>'],
  ['aggregation', '集約 --o'],
  ['composition', 'コンポジション --*'],
];

// @trace SPEC-COMP-009 SPEC-COMP-014
/** 図全体への操作。 */
export function ComponentTools() {
  const elementKind = useEditor((s) => s.elementKind);
  const setElementKind = useEditor((s) => s.setElementKind);
  const addElement = useEditor((s) => s.addElement);
  const isStopped = useEditor((s) => s.problem !== null);
  const runComponent = useEditor((s) => s.runComponent);
  const hasPositions = useEditor((s) => (s.component?.positions.length ?? 0) > 0);
  return (
    <div role="toolbar" aria-label="図への操作" className="bar">
      <select
        aria-label="足す部品の種類"
        value={elementKind}
        onChange={(e) => setElementKind(e.target.value as ComponentKind)}
      >
        {Object.entries(KIND_NAMES).map(([kind, name]) => (
          <option key={kind} value={kind}>
            {name}
          </option>
        ))}
      </select>
      <button type="button" disabled={isStopped} onClick={() => addElement(null)}>
        ＋ 部品
      </button>
      <button
        type="button"
        disabled={isStopped || !hasPositions}
        title="動かした位置をすべて消す"
        onClick={() => runComponent({ kind: 'resetElementPositions' })}
      >
        自動配置に戻す
      </button>
      <PreviewButton />
      <span className="hint">部品の縁の丸から、別の部品へドラッグでつなぐ</span>
    </div>
  );
}

function ElementActions({ element }: { element: ComponentElement }) {
  const elements = useEditor((s) => s.component?.elements) ?? [];
  const elementKind = useEditor((s) => s.elementKind);
  const edit = useEditor((s) => s.edit);
  const addElement = useEditor((s) => s.addElement);
  const addLink = useEditor((s) => s.addLink);
  const { id, kind } = element;
  return (
    <Bar name={nameOf(element)}>
      <button type="button" onClick={() => edit({ kind: 'element', id })}>
        名前を変える
      </button>
      {canHold(kind) && (
        <button
          type="button"
          title={`上の欄で選んだ種類（${KIND_NAMES[elementKind]}）を足す`}
          onClick={() => addElement(id)}
        >
          中に足す
        </button>
      )}
      <select
        aria-label="線の先"
        value=""
        // 名前と重ならないように、番号で選ぶ
        onChange={({ target: { value } }) => addLink(id, elements[Number(value)]?.id ?? id)}
      >
        <option value="" disabled>
          つなぐ先
        </option>
        {elements.map((e, i) => (
          <option key={e.id} value={i}>
            {e.id === id ? '自分へ' : `${nameOf(e)} へ`}
          </option>
        ))}
      </select>
      <RemoveButton />
    </Bar>
  );
}

// @trace SPEC-COMP-012
function LinkActions({ link }: { link: ComponentLink }) {
  const elements = useEditor((s) => s.component?.elements) ?? [];
  const edit = useEditor((s) => s.edit);
  const runComponent = useEditor((s) => s.runComponent);
  const { id: linkId, leftHead, rightHead, middle } = link;
  const [left, right] = [link.left, link.right].map((id) =>
    nameOf(elements.find((e) => e.id === id)),
  );
  const isSame = leftHead === rightHead && middle?.left === middle?.right;
  return (
    <Bar name={`${left} と ${right}`}>
      <select
        aria-label="線の種類"
        value={linkKindOf(link) ?? ''}
        onChange={(e) =>
          runComponent({ kind: 'setLinkKind', linkId, linkKind: e.target.value as LinkKind })
        }
      >
        <option value="" disabled>
          そのほか
        </option>
        {LINK_NAMES.map(([kind, name]) => (
          <option key={kind} value={kind}>
            {name}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={isSame}
        onClick={() => runComponent({ kind: 'reverseLink', linkId })}
      >
        向きを逆にする
      </button>
      <button type="button" onClick={() => edit({ kind: 'link', id: linkId })}>
        文を変える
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
  const at = pathOf(selection.id)?.label;
  if (!link || !at) return null;
  return (
    <EdgeToolbar
      className="edge-bar"
      edgeId={link.id}
      x={at.x}
      y={at.y}
      alignY="bottom"
      isVisible
      style={{ zIndex: 1000 }}
    >
      <LinkActions link={link} />
    </EdgeToolbar>
  );
}
