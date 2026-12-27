import type { EditableKind, RelationKind } from '@plantuml-canvas/core';
import { EdgeToolbar, NodeToolbar, Position, useViewport } from '@xyflow/react';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { useChosen, useEditor } from '../store/context.ts';
import { CLASS_KINDS } from './class-kinds.ts';
import type { EdgePath } from './edge-path.ts';
import { nodeKey, packageKey } from './flow-items.ts';

export const RELATIONS: readonly (readonly [RelationKind, string])[] = [
  ['association', '関連 -->'],
  ['dependency', '依存 ..>'],
  ['inheritance', '継承 --|>'],
  ['realization', '実装 ..|>'],
  ['aggregation', '集約 o--'],
  ['composition', 'コンポジション *--'],
];

const MARGIN = 8;

// @trace SPEC-VIEW-005
/** 図の外や、上の欄の下に隠れないようにずらす。 */
function keepInside(bar: HTMLElement | null) {
  const pane = bar?.closest('.react-flow')?.getBoundingClientRect();
  if (!bar || !pane) return;
  const tools = bar.closest('.react-flow')?.querySelector('.react-flow__panel.top');
  bar.style.translate = '';
  const { left, right, top, bottom } = bar.getBoundingClientRect();
  const highest = (tools?.getBoundingClientRect().bottom ?? pane.top) + MARGIN;
  const x = Math.max(pane.left + MARGIN - left, Math.min(0, pane.right - MARGIN - right));
  const y = Math.max(highest - top, Math.min(0, pane.bottom - MARGIN - bottom));
  bar.style.translate = `${x}px ${y}px`;
}

export function Bar({ name, children }: { name: string; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  useViewport();
  // 図を動かすか、中のボタンが変わるたびに置き直す
  useLayoutEffect(() => keepInside(bar.current));
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label="選んだものへの操作"
      className="bar nodrag nopan nowheel"
    >
      <strong title={name}>{name}</strong>
      {children}
    </div>
  );
}

export function RemoveButton({ label = '消す' }: { label?: string }) {
  const removeSelection = useEditor((s) => s.removeSelection);
  return (
    <button type="button" onClick={removeSelection}>
      {label}
    </button>
  );
}

// @trace SPEC-EDIT-003 SPEC-EDIT-006 SPEC-EDIT-011
function NodeActions({ ids }: { ids: readonly string[] }) {
  const graph = useEditor((s) => s.graph);
  const edit = useEditor((s) => s.edit);
  const run = useEditor((s) => s.run);
  const addPackage = useEditor((s) => s.addPackage);
  const nodes = graph.nodes.filter((n) => ids.includes(n.id));
  const [first] = nodes;
  if (!first) return null;
  const isOne = nodes.length === 1;
  const name = isOne ? first.label : `${nodes.length} 個のクラス`;
  const locked = nodes.find((n) => n.locked)?.locked;
  if (locked)
    return (
      <Bar name={name}>
        <span className="locked">{locked}</span>
      </Bar>
    );
  const places = new Set(nodes.map((n) => n.packageId ?? ''));
  const place = places.size === 1 ? first.packageId : undefined;
  return (
    <Bar name={name}>
      {isOne && (
        <>
          <button type="button" onClick={() => edit({ kind: 'node', id: first.id })}>
            名前を変える
          </button>
          <button type="button" onClick={() => edit({ kind: 'newMember', id: first.id })}>
            {first.kind === 'enum' ? '値を足す' : 'メンバーを足す'}
          </button>
          <select
            aria-label="クラスの種類"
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
                {label}
              </option>
            ))}
          </select>
        </>
      )}
      <button type="button" onClick={() => addPackage(ids)}>
        package で囲む
      </button>
      {graph.packages.some((p) => !p.locked) && (
        <select
          aria-label="入れる package"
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
              別々の場所
            </option>
          )}
          <option value="out">package の外</option>
          {graph.packages.map((p, i) =>
            p.locked ? null : (
              <option key={p.id} value={i}>
                {p.label} の中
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
  const item = useEditor((s) => s.graph.packages.find((p) => p.id === id));
  const edit = useEditor((s) => s.edit);
  const addNode = useEditor((s) => s.addNode);
  if (!item) return null;
  if (item.locked)
    return (
      <Bar name={item.label}>
        <span className="locked">{item.locked}</span>
      </Bar>
    );
  return (
    <Bar name={item.label}>
      <button type="button" onClick={() => edit({ kind: 'package', id })}>
        名前を変える
      </button>
      <button type="button" onClick={() => addNode('class', id)}>
        中にクラスを足す
      </button>
      <RemoveButton label="枠を外す" />
    </Bar>
  );
}

// @trace SPEC-EDIT-005 SPEC-EDIT-010 SPEC-EDIT-012
function EdgeActions({ id }: { id: string }) {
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
        aria-label="線の種類"
        value={edge.kind}
        onChange={({ target }) =>
          run({ kind: 'setRelation', edgeId: id, relation: target.value as RelationKind })
        }
      >
        {edge.kind === 'link' && (
          <option value="link" disabled>
            種類なし
          </option>
        )}
        {kinds.map(([relation, label]) => (
          <option key={relation} value={relation}>
            {label}
          </option>
        ))}
      </select>
      {edge.place && (
        <button type="button" onClick={() => edit({ kind: 'edge', id })}>
          ラベル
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
