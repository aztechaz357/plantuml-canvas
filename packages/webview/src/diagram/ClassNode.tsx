import type { GraphNode, Member } from '@canvext-for-plantuml/core';
import { text } from '@canvext-for-plantuml/core';
import { Handle, type Node, type NodeProps, Position } from '@xyflow/react';
import { useSay } from '../language.ts';
import { useEditor } from '../store/context.ts';
import { LabelField } from './LabelField.tsx';
import { methodText } from './method-text.ts';
import { captionOf, compartmentsOf, memberView } from './node-size.ts';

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
  const say = useSay();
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
          label={say(text('Member', 'メンバー'))}
          initial={member.text}
          onCommit={(written) =>
            written.trim() === ''
              ? run({ kind: 'removeMember', ...target })
              : run({ kind: 'editMember', ...target, text: written })
          }
          onClose={() => edit(null)}
        />
      </li>
    );
  }
  const { visibility, name, rest, isStatic, isAbstract } = memberView(member);
  return (
    <li
      className={`member member-${member.kind}${isAbstract ? ' abstract' : ''}`}
      onDoubleClick={(event) => {
        event.stopPropagation();
        edit({ kind: 'member', id: nodeId, memberId: member.id });
      }}
    >
      <span>
        {isStatic ? (
          <>
            {visibility}
            <u>{name}</u>
            {rest}
          </>
        ) : (
          visibility + name + rest
        )}
      </span>
      {!isLocked && (
        <button
          type="button"
          className="remove-member nodrag"
          aria-label={say(text(`Delete ${member.text}`, `${member.text} を消す`))}
          title={say(text('Delete member', 'メンバーを消す'))}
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

// @trace SPEC-VIEW-001 SPEC-VIEW-018 SPEC-EDIT-002 SPEC-EDIT-011
export function ClassNode({ data: { node, isSelected } }: NodeProps<ClassFlowNode>) {
  const say = useSay();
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
            label={say(text('Class name', 'クラスの名前'))}
            initial={node.label}
            onCommit={(name) => renameNode(node.id, name)}
            onClose={() => edit(null)}
          />
        ) : (
          <strong>{title}</strong>
        )}
      </header>
      {compartmentsOf(node).map((members, i) => (
        // 区画は、属性・操作の順に決まっているので、番号を鍵にする
        <ul key={i}>
          {members.map((m) => (
            <MemberRow key={m.id} nodeId={node.id} member={m} isLocked={node.locked !== null} />
          ))}
        </ul>
      ))}
      {editing === 'newField' && (
        <div className="new-member">
          <LabelField
            label={say(
              node.kind === 'enum'
                ? text('New value', '新しい値')
                : text('New attribute', '新しい属性'),
            )}
            initial=""
            placeholder={node.kind === 'enum' ? 'VALUE' : '+name : String'}
            onCommit={(written) => run({ kind: 'addMember', nodeId: node.id, text: written })}
            onClose={() => edit(null)}
          />
        </div>
      )}
      {editing === 'newMethod' && (
        <div className="new-member">
          <LabelField
            label={say(text('New method', '新しいメソッド'))}
            initial=""
            placeholder="+name() : void"
            onCommit={(written) =>
              run({ kind: 'addMember', nodeId: node.id, text: methodText(written) })
            }
            onClose={() => edit(null)}
          />
        </div>
      )}
      {SIDES.map((side) => (
        <Handle
          key={side}
          id={side}
          type="source"
          position={side}
          title={say(text('Drag to connect', 'ドラッグして線をつなぐ'))}
        />
      ))}
    </div>
  );
}
