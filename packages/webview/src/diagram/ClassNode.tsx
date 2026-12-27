import type { GraphNode, Member } from '@plantuml-canvas/core';
import { Handle, type Node, type NodeProps, Position } from '@xyflow/react';
import { useEditor } from '../store/context.ts';
import { LabelField } from './LabelField.tsx';
import { captionOf } from './node-size.ts';

export type ClassFlowNode = Node<{ node: GraphNode; isSelected: boolean }, 'class'>;

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];

// @trace SPEC-EDIT-003
function MemberRow({
  nodeId,
  member,
  isLocked,
}: {
  nodeId: string;
  member: Member;
  isLocked: boolean;
}) {
  const isEditing = useEditor(
    ({ editing }) => editing?.kind === 'member' && editing.memberId === member.id,
  );
  const run = useEditor((s) => s.run);
  const edit = useEditor((s) => s.edit);
  if (isEditing) {
    const target = { nodeId, memberId: member.id };
    return (
      <li className="member">
        <LabelField
          label="メンバー"
          initial={member.text}
          onCommit={(text) =>
            text.trim() === ''
              ? run({ kind: 'removeMember', ...target })
              : run({ kind: 'editMember', ...target, text })
          }
          onClose={() => edit(null)}
        />
      </li>
    );
  }
  return (
    <li
      className={`member member-${member.kind}`}
      onDoubleClick={(event) => {
        event.stopPropagation();
        edit({ kind: 'member', id: nodeId, memberId: member.id });
      }}
    >
      <span>{member.text}</span>
      {!isLocked && (
        <button
          type="button"
          className="remove-member nodrag"
          aria-label={`${member.text} を消す`}
          title="メンバーを消す"
          onClick={(event) => {
            event.stopPropagation();
            run({ kind: 'removeMember', nodeId, memberId: member.id });
          }}
        >
          ×
        </button>
      )}
    </li>
  );
}

// @trace SPEC-VIEW-001 SPEC-EDIT-002 SPEC-EDIT-011
export function ClassNode({ data: { node, isSelected } }: NodeProps<ClassFlowNode>) {
  const editing = useEditor((s) =>
    s.editing?.id === node.id && s.editing.kind !== 'edge' && s.editing.kind !== 'package'
      ? s.editing.kind
      : null,
  );
  const edit = useEditor((s) => s.edit);
  const run = useEditor((s) => s.run);
  const renameNode = useEditor((s) => s.renameNode);
  const { title, stereotypes } = captionOf(node);
  return (
    <div className={`class-box kind-${node.kind}${isSelected ? ' selected' : ''}`}>
      <header>
        {stereotypes && <div className="stereotypes">{stereotypes}</div>}
        {editing === 'node' ? (
          <LabelField
            label="クラスの名前"
            initial={node.label}
            onCommit={(name) => renameNode(node.id, name)}
            onClose={() => edit(null)}
          />
        ) : (
          <strong>{title}</strong>
        )}
      </header>
      <ul>
        {node.members.map((m) => (
          <MemberRow key={m.id} nodeId={node.id} member={m} isLocked={node.locked !== null} />
        ))}
      </ul>
      {editing === 'newMember' && (
        <div className="new-member">
          <LabelField
            label={node.kind === 'enum' ? '新しい値' : '新しいメンバー'}
            initial=""
            placeholder={node.kind === 'enum' ? 'VALUE' : '+name : String'}
            onCommit={(text) => run({ kind: 'addMember', nodeId: node.id, text })}
            onClose={() => edit(null)}
          />
        </div>
      )}
      {SIDES.map((side) => (
        <Handle key={side} id={side} type="source" position={side} title="ドラッグして線をつなぐ" />
      ))}
    </div>
  );
}
