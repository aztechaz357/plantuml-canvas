import { STATE_LINE } from '@canvext-for-plantuml/core';
import {
  BaseEdge,
  type Edge,
  type EdgeProps,
  Handle,
  type Node,
  type NodeProps,
  Position,
} from '@xyflow/react';

export type NoteFlowNode = Node<{ note: { readonly text: readonly string[] } }, 'note'>;
export type NoteFlowEdge = Edge<{ path: string }, 'note'>;

export const Lines = ({ lines }: { lines: readonly string[] }) =>
  // 同じ文の行があり、順番も変わらないので、番号を鍵にする
  lines.map((line, i) => <div key={i}>{line}</div>);

// @trace SPEC-STATE-009 SPEC-COMP-007
export function NoteBox({ data: { note } }: NodeProps<NoteFlowNode>) {
  return (
    <div className="state-note" style={{ lineHeight: `${STATE_LINE}px` }}>
      <Lines lines={note.text} />
      <Handle type="source" position={Position.Top} isConnectable={false} />
    </div>
  );
}

export const NoteEdge = ({ data }: EdgeProps<NoteFlowEdge>) =>
  data && (
    <g className="note-line">
      <BaseEdge path={data.path} />
    </g>
  );
