import type { RelationKind } from '@plantuml-canvas/core';
import { PreviewButton } from '../preview/Preview.tsx';
import { useEditor } from '../store/context.ts';
import { CLASS_KINDS } from './class-kinds.ts';
import { RELATIONS } from './SelectionBar.tsx';

// @trace SPEC-EDIT-001 SPEC-EDIT-004 SPEC-EDIT-010 SPEC-EDIT-011
/** 足すものと、図全体への操作。何を選んでも変わらない。 */
export function Toolbar() {
  const addNode = useEditor((s) => s.addNode);
  const addPackage = useEditor((s) => s.addPackage);
  const run = useEditor((s) => s.run);
  const relation = useEditor((s) => s.relation);
  const setRelation = useEditor((s) => s.setRelation);
  const isStopped = useEditor((s) => s.problem !== null);
  const hasPositions = useEditor((s) => s.graph.positions.length > 0);
  return (
    <div role="toolbar" aria-label="図への操作" className="bar">
      {CLASS_KINDS.map(([kind, label]) => (
        <button key={kind} type="button" disabled={isStopped} onClick={() => addNode(kind)}>
          ＋ {label}
        </button>
      ))}
      <button type="button" disabled={isStopped} onClick={() => addPackage([])}>
        ＋ package
      </button>
      <label title="つなぐ線の種類">
        <span>つなぐ線</span>
        <select
          value={relation}
          onChange={({ target }) => setRelation(target.value as RelationKind)}
        >
          {RELATIONS.map(([kind, label]) => (
            <option key={kind} value={kind}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={isStopped || !hasPositions}
        title="動かした位置をすべて消す"
        onClick={() => run({ kind: 'resetPositions' })}
      >
        自動配置に戻す
      </button>
      <PreviewButton />
    </div>
  );
}
