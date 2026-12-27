import type { Package } from '@plantuml-canvas/core';
import { text } from '@plantuml-canvas/core';
import type { Node, NodeProps } from '@xyflow/react';
import { useSay } from '../language.ts';
import { useEditor } from '../store/context.ts';
import { LabelField } from './LabelField.tsx';

export type PackageFlowNode = Node<{ item: Package; isSelected: boolean }, 'package'>;

// @trace SPEC-VIEW-003
export function PackageNode({ data: { item, isSelected } }: NodeProps<PackageFlowNode>) {
  const say = useSay();
  const isEditing = useEditor(({ editing: e }) => e?.kind === 'package' && e.id === item.id);
  const edit = useEditor((s) => s.edit);
  const renamePackage = useEditor((s) => s.renamePackage);
  return (
    <div className={`package-box${isSelected ? ' selected' : ''}`}>
      <header>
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
      </header>
    </div>
  );
}
