import type { Package } from '@canvext-for-plantuml/core';
import { text } from '@canvext-for-plantuml/core';
import type { Node, NodeProps } from '@xyflow/react';
import { useSay } from '../language.ts';
import { useEditor } from '../store/context.ts';
import { LabelField } from './LabelField.tsx';

export type PackageFlowNode = Node<{ item: Package; isSelected: boolean }, 'package'>;

// @trace SPEC-VIEW-003
/** UML のパッケージの形。名前を書いたタブを、枠の左上に付ける */
export function PackageNode({ data: { item, isSelected } }: NodeProps<PackageFlowNode>) {
  const say = useSay();
  const isEditing = useEditor(({ editing: e }) => e?.kind === 'package' && e.id === item.id);
  const edit = useEditor((s) => s.edit);
  const renamePackage = useEditor((s) => s.renamePackage);
  return (
    <div className={`package-box${isSelected ? ' selected' : ''}`}>
      <header className={isEditing ? 'editing' : undefined}>
        <div className="package-name">
          {isEditing ? (
            <LabelField
              label={say(text('Package name', 'package の名前'))}
              initial={item.label}
              onCommit={(name) => renamePackage(item.id, name)}
              onClose={() => edit(null)}
            />
          ) : (
            item.label
          )}
        </div>
        <svg viewBox="0 0 12 28" aria-hidden="true">
          <path className="fill" d="M0 0L12 28H0Z" />
          <path className="slant" d="M0 0.75L11.4 28" />
        </svg>
      </header>
      <div className="package-body" />
    </div>
  );
}
