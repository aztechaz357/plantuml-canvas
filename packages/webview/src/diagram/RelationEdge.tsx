import type { EdgeHead, GraphEdge } from '@plantuml-canvas/core';
import { BaseEdge, type Edge, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react';
import type { CSSProperties } from 'react';
import { useEditor } from '../store/context.ts';
import type { EdgePath, EdgeTip } from './edge-path.ts';
import { LabelField } from './LabelField.tsx';

export type RelationFlowEdge = Edge<
  { edge: GraphEdge; route: EdgePath; isSelected: boolean },
  'relation'
>;

/** 先が原点で、右を向いた形 */
const HEADS: Readonly<Record<Exclude<EdgeHead, 'none'>, string>> = {
  triangle: 'M0 0L-15 -8L-15 8Z',
  arrow: 'M-12 -7L0 0L-12 7',
  diamond: 'M0 0L-10 -6L-20 0L-10 6Z',
  hollowDiamond: 'M0 0L-10 -6L-20 0L-10 6Z',
  other: 'M0 0a4 4 0 1 0 -8 0a4 4 0 1 0 8 0',
};

function Head({ head, tip }: { head: EdgeHead; tip: EdgeTip }) {
  if (head === 'none') return null;
  return (
    <path
      className={`edge-head head-${head}`}
      d={HEADS[head]}
      transform={`translate(${tip.x} ${tip.y}) rotate(${tip.angle})`}
    />
  );
}

/** 多重度を、線の端のすぐ横に置く。 */
function endStyle({ x, y, angle }: EdgeTip): CSSProperties {
  const radian = (angle * Math.PI) / 180;
  const [back, side] = [16, 18];
  const left = x - Math.cos(radian) * back + Math.abs(Math.sin(radian)) * side;
  const top = y - Math.sin(radian) * back - Math.abs(Math.cos(radian)) * side;
  return { transform: `translate(-50%, -50%) translate(${left}px, ${top}px)` };
}

// @trace SPEC-VIEW-002 SPEC-EDIT-005
export function RelationEdge({ id, data }: EdgeProps<RelationFlowEdge>) {
  const isEditing = useEditor((s) => s.editing?.kind === 'edge' && s.editing.id === id);
  const edit = useEditor((s) => s.edit);
  const run = useEditor((s) => s.run);
  const select = useEditor((s) => s.select);
  if (!data) return null;
  const { edge, route, isSelected } = data;
  const { middle } = route;
  return (
    <>
      <g className={isSelected ? 'relation selected' : 'relation'}>
        <BaseEdge
          path={route.path}
          interactionWidth={20}
          style={edge.dotted ? { strokeDasharray: '6 5' } : {}}
        />
        <Head head={edge.fromHead} tip={route.start} />
        <Head head={edge.toHead} tip={route.end} />
      </g>
      <EdgeLabelRenderer>
        {edge.fromText && (
          <span className="edge-end" style={endStyle(route.start)}>
            {edge.fromText}
          </span>
        )}
        {edge.toText && (
          <span className="edge-end" style={endStyle(route.end)}>
            {edge.toText}
          </span>
        )}
        {(edge.label || isEditing) && (
          // biome-ignore lint/a11y/noStaticElementInteractions: キーボードでは、線を選んで操作の欄から変える
          // biome-ignore lint/a11y/useKeyWithClickEvents: 同上
          <div
            className={`edge-label nodrag nopan${isSelected ? ' selected' : ''}`}
            style={{
              transform: `translate(-50%, -50%) translate(${middle.x}px, ${middle.y}px)`,
            }}
            onClick={() => select({ kind: 'edge', id })}
            onDoubleClick={() => edit({ kind: 'edge', id })}
          >
            {isEditing ? (
              <LabelField
                label="線のラベル"
                initial={edge.label}
                onCommit={(label) => run({ kind: 'relabelEdge', edgeId: id, label })}
                onClose={() => edit(null)}
              />
            ) : (
              edge.label.replaceAll('\\n', '\n')
            )}
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
}
