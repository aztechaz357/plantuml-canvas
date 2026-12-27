import type { ActivityIR } from './activity/ir.ts';
import { readActivity } from './activity/read.ts';
import type { ComponentIR } from './component/ir.ts';
import { readComponent } from './component/read.ts';
import type { GraphIR } from './ir/graph.ts';
import { splitLines } from './lines.ts';
import { findDiagram, parse } from './parser/parse.ts';
import type { SequenceIR } from './sequence/ir.ts';
import { readSequence } from './sequence/read.ts';
import type { StateIR } from './state/ir.ts';
import { readState } from './state/read.ts';
import { text } from './text.ts';

export type Diagram =
  /** どの図でもない本文では、`graph.problems` に理由が入る */
  | { readonly kind: 'class'; readonly graph: GraphIR }
  | { readonly kind: 'sequence'; readonly sequence: SequenceIR }
  | { readonly kind: 'state'; readonly state: StateIR }
  | { readonly kind: 'activity'; readonly activity: ActivityIR }
  | { readonly kind: 'component'; readonly component: ComponentIR };

/** シーケンス図には書けず、ほかの図だと分かる行 */
const NOT_SEQUENCE =
  /^\s*(?:(?:usecase|state|component|partition|node|cloud|rectangle|folder|frame|package|class|interface|enum|concise|robust)\s|(?:start|stop)\s*$|\[\*\]|\[[^\]]+\]|\(|:.*;\s*$|(?:left\s+to\s+right|top\s+to\s+bottom)\s+direction|[^:]*[-.>]\s*[([][^\])]+[\])])/;
/** 状態遷移図には書けず、ほかの図だと分かる行 */
const NOT_STATE =
  /^\s*(?:(?:participant|actor|boundary|control|entity|collections|queue|database|activate|deactivate|create|destroy|autonumber|alt|opt|loop|par|group|box|ref|class|interface|abstract|enum|annotation|usecase|component|partition|node|cloud|rectangle|folder|package|namespace|concise|robust)\s|(?:start|stop|autonumber)\s*$|:.*;\s*$|\()/;

/** アクティビティ図には書けず、ほかの図だと分かる行 */
const NOT_ACTIVITY =
  /^\s*(?:(?:participant|actor|boundary|control|entity|collections|queue|database|activate|deactivate|create|destroy|autonumber|alt|opt|loop|box|ref|class|interface|abstract|enum|annotation|usecase|component|node|cloud|folder|namespace|state|concise|robust)\s|\[|\((?:\*|[^)]{2,})\)|[^\s:|(-][^:]*-+>)/;
/** コンポーネント図には書けず、ほかの図だと分かる行 */
const NOT_COMPONENT =
  /^\s*(?:(?:participant|activate|deactivate|create|destroy|autonumber|alt|opt|loop|par|group|box|ref|class|abstract|enum|annotation|namespace|state|partition|concise|robust)\s|(?:start|stop)\s*$|\[\*\]|\(\*|:.*;\s*$|(?:interface|entity)\s.*\{)|-+>\s*\[\*\]/;
/** 古い書き方のアクティビティ図 */
const OLD_ACTIVITY = /^\s*\(\*(?:top)?\)|-+(?:\w+-*)?>\s*(?:\[[^\]]*\]\s*)?\(\*/;
const OLD_MESSAGE = text(
  'The old activity diagram syntax is not supported. Rewrite it with start and ":action;" to see the diagram',
  '古い書き方のアクティビティ図には対応していません。start と「:処理;」の書き方に直すと、図になります',
);

// @trace SPEC-SEQ-001 SPEC-STATE-001 SPEC-ACT-001 SPEC-COMP-001
/** 図の種類を見分けて読む。 */
export function readDiagram(source: string): Diagram {
  const graph = parse(source);
  const [problem] = graph.problems.filter((p) => p.diagram);
  const isDeclared = graph.nodes.some((n) => n.declarations.length > 0);
  const all = splitLines(source);
  const { diagram, others } = findDiagram(source, all);
  const lines = all.filter(
    (l) => l.start >= diagram.start && l.start < diagram.end && !others.has(l),
  );
  const { hasComponent, unknown: notComponent, ...component } = readComponent(lines);
  // ほかの図とも読める宣言や線しかなければ、すべての行が読めて、クラス図には書けない部品があるときだけ
  const isComponent = hasComponent
    ? !notComponent.some((l) => NOT_COMPONENT.test(l.text))
    : !isDeclared &&
      notComponent.length === 0 &&
      component.elements.some((e) => !/^(?:interface|entity|package)$/.test(e.kind));
  // PlantUML は、シーケンス図として読めれば、シーケンス図とみなす
  if (isComponent && readSequence(lines).unknown.length > 0)
    return { kind: 'component', component: { ...component, positions: graph.positions } };
  if (!problem && isDeclared) return { kind: 'class', graph };
  const { hasActivity, unknown: notActivity, ...activity } = readActivity(lines);
  if (
    hasActivity &&
    problem?.diagram !== 'sequence' &&
    !notActivity.some((l) => NOT_ACTIVITY.test(l.text))
  )
    return { kind: 'activity', activity };
  if (!problem) return { kind: 'class', graph };
  const old = lines.find((l) => OLD_ACTIVITY.test(l.text));
  if (old) {
    const found = { line: old.number, message: OLD_MESSAGE, diagram: 'other' } as const;
    return { kind: 'class', graph: { ...graph, problems: [found] } };
  }
  const { hasState, unknown: notState, ...state } = readState(lines);
  if (hasState && !notState.some((l) => NOT_STATE.test(l.text)))
    return { kind: 'state', state: { ...state, positions: graph.positions } };
  const { participants, items, boxes, undrawn, unknown } = readSequence(lines);
  const isDraft = participants.length > 0 && !unknown.some((l) => NOT_SEQUENCE.test(l.text));
  return problem.diagram === 'sequence' || isDraft
    ? { kind: 'sequence', sequence: { participants, items, boxes, undrawn } }
    : { kind: 'class', graph };
}
