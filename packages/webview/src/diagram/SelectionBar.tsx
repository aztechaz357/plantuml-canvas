import type { EditableKind, RelationKind } from '@canvext-for-plantuml/core';
import { type Text, text } from '@canvext-for-plantuml/core';
import { EdgeToolbar, NodeToolbar, Position, useViewport } from '@xyflow/react';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { useSay } from '../language.ts';
import { useChosen, useEditor } from '../store/context.ts';
import { type Box, barShift } from './bar-place.ts';
import { CLASS_KINDS } from './class-kinds.ts';
import type { EdgePath } from './edge-path.ts';
import { nodeKey, packageKey } from './flow-items.ts';

export const RELATIONS: readonly (readonly [RelationKind, Text])[] = [
  ['association', text('Association -->', '関連 -->')],
  ['dependency', text('Dependency ..>', '依存 ..>')],
  ['inheritance', text('Inheritance --|>', '継承 --|>')],
  ['realization', text('Implementation ..|>', '実装 ..|>')],
  ['aggregation', text('Aggregation o--', '集約 o--')],
  ['composition', text('Composition *--', 'コンポジション *--')],
];

const MARGIN = 8;

type View = { readonly x: number; readonly y: number; readonly zoom: number };

// @trace SPEC-VIEW-005 SPEC-COMP-016
/** 図の外や、上の欄の下に隠れず、`avoid`（図の座標）にも重ならないようにずらす。 */
function keepInside(bar: HTMLElement | null, avoid: readonly Box[], view: View) {
  const pane = bar?.closest('.react-flow')?.getBoundingClientRect();
  if (!bar || !pane) return;
  const tools = bar.closest('.react-flow')?.querySelector('.react-flow__panel.top');
  bar.style.translate = '';
  const area = {
    left: pane.left + MARGIN,
    right: pane.right - MARGIN,
    top: (tools?.getBoundingClientRect().bottom ?? pane.top) + MARGIN,
    bottom: pane.bottom - MARGIN,
  };
  const marks = avoid.map((m) => ({
    left: pane.left + view.x + m.left * view.zoom,
    right: pane.left + view.x + m.right * view.zoom,
    top: pane.top + view.y + m.top * view.zoom,
    bottom: pane.top + view.y + m.bottom * view.zoom,
  }));
  const { x, y } = barShift(bar.getBoundingClientRect(), area, marks);
  bar.style.translate = `${x}px ${y}px`;
}

const NOTHING: readonly Box[] = [];

export function Bar({
  name,
  avoid = NOTHING,
  children,
}: {
  name: string;
  /** 欄で隠さないもの。図の座標 */
  avoid?: readonly Box[];
  children: ReactNode;
}) {
  const say = useSay();
  const bar = useRef<HTMLDivElement>(null);
  const view = useViewport();
  // 図を動かすか、中のボタンが変わるたびに置き直す
  useLayoutEffect(() => keepInside(bar.current, avoid, view));
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label={say(text('Selection tools', '選んだものへの操作'))}
      className="bar nodrag nopan nowheel"
    >
      <strong title={name}>{name}</strong>
      {children}
    </div>
  );
}

const REMOVE = text('Delete', '消す');

/** 線の先を選ぶ欄に出す文 */
export const toTarget = (isSelf: boolean, name: string): Text =>
  isSelf ? text('To itself', '自分へ') : text(`To ${name}`, `${name} へ`);

export function RemoveButton({ label = REMOVE }: { label?: Text }) {
  const say = useSay();
  const removeSelection = useEditor((s) => s.removeSelection);
  return (
    <button type="button" onClick={removeSelection}>
      {say(label)}
    </button>
  );
}

// @trace SPEC-EDIT-006 SPEC-COMP-017 SPEC-STATE-016 SPEC-ACT-015
/**
 * 囲みにもなるものを消すボタン。どの図でも同じ。
 * `canUnwrap` でなければ、中身を残しては消せない。中身がなければ、ただ「消す」にする。
 */
export function RemoveContainerButtons({
  hasContents,
  canUnwrap = true,
}: {
  hasContents: boolean;
  canUnwrap?: boolean;
}) {
  const say = useSay();
  const unwrapSelection = useEditor((s) => s.unwrapSelection);
  if (!hasContents) return <RemoveButton />;
  return (
    <>
      {canUnwrap && (
        <button
          type="button"
          title={say(text('What is inside is kept', '中のものは残ります'))}
          onClick={unwrapSelection}
        >
          {say(text('Delete container only', '囲みだけ消す'))}
        </button>
      )}
      <RemoveButton label={text('Delete with contents', '中身ごと消す')} />
    </>
  );
}

// @trace SPEC-EDIT-003 SPEC-EDIT-006 SPEC-EDIT-011
function NodeActions({ ids }: { ids: readonly string[] }) {
  const say = useSay();
  const graph = useEditor((s) => s.graph);
  const edit = useEditor((s) => s.edit);
  const run = useEditor((s) => s.run);
  const addPackage = useEditor((s) => s.addPackage);
  const nodes = graph.nodes.filter((n) => ids.includes(n.id));
  const [first] = nodes;
  if (!first) return null;
  const isOne = nodes.length === 1;
  const name = isOne
    ? first.label
    : say(text(`${nodes.length} classes`, `${nodes.length} 個のクラス`));
  const locked = nodes.find((n) => n.locked)?.locked;
  if (locked)
    return (
      <Bar name={name}>
        <span className="locked">{say(locked)}</span>
      </Bar>
    );
  const places = new Set(nodes.map((n) => n.packageId ?? ''));
  const place = places.size === 1 ? first.packageId : undefined;
  return (
    <Bar name={name}>
      {isOne && (
        <>
          <button type="button" onClick={() => edit({ kind: 'node', id: first.id })}>
            {say(text('Rename', '名前を変える'))}
          </button>
          <button type="button" onClick={() => edit({ kind: 'newField', id: first.id })}>
            {say(
              first.kind === 'enum'
                ? text('Add value', '値を足す')
                : text('Add attribute', '属性を足す'),
            )}
          </button>
          {first.kind !== 'enum' && (
            <button type="button" onClick={() => edit({ kind: 'newMethod', id: first.id })}>
              {say(text('Add method', 'メソッドを足す'))}
            </button>
          )}
          <select
            aria-label={say(text('Class kind', 'クラスの種類'))}
            value={first.kind}
            onChange={({ target }) =>
              run({
                ...{ kind: 'setNodeKind', nodeId: first.id },
                nodeKind: target.value as EditableKind,
              })
            }
          >
            {CLASS_KINDS.map(([kind, label]) => (
              <option key={kind} value={kind}>
                {say(label)}
              </option>
            ))}
          </select>
        </>
      )}
      <button type="button" onClick={() => addPackage(ids)}>
        {say(text('Wrap in package', 'package で囲む'))}
      </button>
      {graph.packages.some((p) => !p.locked) && (
        <select
          aria-label={say(text('Package to put it in', '入れる package'))}
          // package の名前と重ならないように、番号で選ぶ
          value={
            place === undefined
              ? ''
              : place === null
                ? 'out'
                : graph.packages.findIndex((p) => p.id === place)
          }
          onChange={({ target: { value } }) => {
            const packageId = value === 'out' ? null : (graph.packages[Number(value)]?.id ?? null);
            run({ kind: 'placeInPackage', nodeIds: ids, packageId });
          }}
        >
          {place === undefined && (
            <option value="" disabled>
              {say(text('Different places', '別々の場所'))}
            </option>
          )}
          <option value="out">{say(text('Outside packages', 'package の外'))}</option>
          {graph.packages.map((p, i) =>
            p.locked ? null : (
              <option key={p.id} value={i}>
                {say(text(`In ${p.label}`, `${p.label} の中`))}
              </option>
            ),
          )}
        </select>
      )}
      <RemoveButton />
    </Bar>
  );
}

// @trace SPEC-EDIT-006
function PackageActions({ id }: { id: string }) {
  const say = useSay();
  const item = useEditor((s) => s.graph.packages.find((p) => p.id === id));
  const hasContents = useEditor(
    ({ graph }) =>
      graph.nodes.some((n) => n.packageId === id) || graph.packages.some((p) => p.parent === id),
  );
  const edit = useEditor((s) => s.edit);
  const addNode = useEditor((s) => s.addNode);
  if (!item) return null;
  if (item.locked)
    return (
      <Bar name={item.label}>
        <span className="locked">{say(item.locked)}</span>
      </Bar>
    );
  return (
    <Bar name={item.label}>
      <button type="button" onClick={() => edit({ kind: 'package', id })}>
        {say(text('Rename', '名前を変える'))}
      </button>
      <button type="button" onClick={() => addNode('class', id)}>
        {say(text('Add class inside', '中にクラスを足す'))}
      </button>
      <RemoveContainerButtons hasContents={hasContents} />
    </Bar>
  );
}

// @trace SPEC-EDIT-005 SPEC-EDIT-010 SPEC-EDIT-012
function EdgeActions({ id }: { id: string }) {
  const say = useSay();
  const edge = useEditor((s) => s.graph.edges.find((e) => e.id === id));
  const edit = useEditor((s) => s.edit);
  const run = useEditor((s) => s.run);
  if (!edge) return null;
  const name = `${edge.from} → ${edge.to}`;
  // 宣言に書いた線は、継承と実装のどちらかで、ラベルを付けられない
  const kinds = edge.parent
    ? RELATIONS.filter(([r]) => r === 'inheritance' || r === 'realization')
    : RELATIONS;
  return (
    <Bar name={name}>
      <select
        aria-label={say(text('Line kind', '線の種類'))}
        value={edge.kind}
        onChange={({ target }) =>
          run({ kind: 'setRelation', edgeId: id, relation: target.value as RelationKind })
        }
      >
        {edge.kind === 'link' && (
          <option value="link" disabled>
            {say(text('No kind', '種類なし'))}
          </option>
        )}
        {kinds.map(([relation, label]) => (
          <option key={relation} value={relation}>
            {say(label)}
          </option>
        ))}
      </select>
      {edge.place && (
        <button type="button" onClick={() => edit({ kind: 'edge', id })}>
          {say(text('Label', 'ラベル'))}
        </button>
      )}
      <RemoveButton />
    </Bar>
  );
}

/** 選んだもののすぐ近くに出す、それへの操作の欄。 */
export function SelectionBar({ routeOf }: { routeOf: (edgeId: string) => EdgePath | undefined }) {
  const selection = useChosen();
  const isEditing = useEditor((s) => s.editing !== null);
  const isStopped = useEditor((s) => s.problem !== null);
  if (!selection || isEditing || isStopped) return null;
  if (selection.kind === 'participant' || selection.kind === 'message') return null;
  if (selection.kind === 'state' || selection.kind === 'transition') return null;
  if (selection.kind === 'element' || selection.kind === 'link') return null;
  if (selection.kind === 'step' || selection.kind === 'flow') return null;
  if (selection.kind === 'edge') {
    const middle = routeOf(selection.id)?.middle;
    if (!middle) return null;
    return (
      <EdgeToolbar
        className="edge-bar"
        edgeId={selection.id}
        x={middle.x}
        y={middle.y}
        alignY="bottom"
        isVisible
        // 線の重なり順が付くので、そのままではクラスの後ろに隠れる
        style={{ zIndex: 1000 }}
      >
        <EdgeActions id={selection.id} />
      </EdgeToolbar>
    );
  }
  const nodeId = selection.kind === 'nodes' ? selection.ids.map(nodeKey) : packageKey(selection.id);
  return (
    <NodeToolbar
      nodeId={nodeId}
      isVisible
      position={Position.Top}
      align={selection.kind === 'nodes' ? 'center' : 'start'}
      offset={12}
      // package は線より後ろに描くので、そのままでは欄も後ろに回る
      style={{ zIndex: 1000 }}
    >
      {selection.kind === 'nodes' ? (
        <NodeActions ids={selection.ids} />
      ) : (
        <PackageActions id={selection.id} />
      )}
    </NodeToolbar>
  );
}
