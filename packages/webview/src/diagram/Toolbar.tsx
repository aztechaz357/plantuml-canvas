import type { RelationKind } from '@canvext-for-plantuml/core';
import { text } from '@canvext-for-plantuml/core';
import { useSay } from '../language.ts';
import { PreviewButton } from '../preview/Preview.tsx';
import { useEditor } from '../store/context.ts';
import { CLASS_KINDS } from './class-kinds.ts';
import { RELATIONS } from './SelectionBar.tsx';
import { ThemeButton } from './ThemeButton.tsx';

// @trace SPEC-EDIT-001 SPEC-EDIT-004 SPEC-EDIT-010 SPEC-EDIT-011
/** 足すものと、図全体への操作。何を選んでも変わらない。 */
export function Toolbar() {
  const say = useSay();
  const addNode = useEditor((s) => s.addNode);
  const addPackage = useEditor((s) => s.addPackage);
  const run = useEditor((s) => s.run);
  const relation = useEditor((s) => s.relation);
  const setRelation = useEditor((s) => s.setRelation);
  const isStopped = useEditor((s) => s.problem !== null);
  const hasPositions = useEditor((s) => s.graph.positions.length > 0);
  return (
    <div role="toolbar" aria-label={say(text('Diagram tools', '図への操作'))} className="bar">
      {CLASS_KINDS.map(([kind, label]) => (
        <button key={kind} type="button" disabled={isStopped} onClick={() => addNode(kind)}>
          {say(text(`+ ${label.en}`, `＋ ${label.ja}`))}
        </button>
      ))}
      <button type="button" disabled={isStopped} onClick={() => addPackage([])}>
        {say(text('+ Package', '＋ package'))}
      </button>
      <label title={say(text('Kind of line to draw', 'つなぐ線の種類'))}>
        <span>{say(text('Line', 'つなぐ線'))}</span>
        <select
          value={relation}
          onChange={({ target }) => setRelation(target.value as RelationKind)}
        >
          {RELATIONS.map(([kind, label]) => (
            <option key={kind} value={kind}>
              {say(label)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={isStopped || !hasPositions}
        title={say(text('Clear all positions set by dragging', '動かした位置をすべて消す'))}
        onClick={() => run({ kind: 'resetPositions' })}
      >
        {say(text('Reset layout', '自動配置に戻す'))}
      </button>
      <PreviewButton />
      <ThemeButton />
    </div>
  );
}
