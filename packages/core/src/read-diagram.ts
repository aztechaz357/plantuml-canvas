import type { GraphIR } from './ir/graph.ts';
import { splitLines } from './lines.ts';
import { findDiagram, parse } from './parser/parse.ts';
import type { SequenceIR } from './sequence/ir.ts';
import { readSequence } from './sequence/read.ts';
import type { StateIR } from './state/ir.ts';
import { readState } from './state/read.ts';

export type Diagram =
  /** どの図でもない本文では、`graph.problems` に理由が入る */
  | { readonly kind: 'class'; readonly graph: GraphIR }
  | { readonly kind: 'sequence'; readonly sequence: SequenceIR }
  | { readonly kind: 'state'; readonly state: StateIR };

/** シーケンス図には書けず、ほかの図だと分かる行 */
const NOT_SEQUENCE =
  /^\s*(?:(?:usecase|state|component|partition|node|cloud|rectangle|folder|frame|package|class|interface|enum|concise|robust)\s|(?:start|stop)\s*$|\[\*\]|\[[^\]]+\]|\(|:.*;\s*$|(?:left\s+to\s+right|top\s+to\s+bottom)\s+direction|[^:]*[-.>]\s*[([][^\])]+[\])])/;
/** 状態遷移図には書けず、ほかの図だと分かる行 */
const NOT_STATE =
  /^\s*(?:(?:participant|actor|boundary|control|entity|collections|queue|database|activate|deactivate|create|destroy|autonumber|alt|opt|loop|par|group|box|ref|class|interface|abstract|enum|annotation|usecase|component|partition|node|cloud|rectangle|folder|package|namespace|concise|robust)\s|(?:start|stop|autonumber)\s*$|:.*;\s*$|\()/;

// @trace SPEC-SEQ-001 SPEC-STATE-001
/** 図の種類を見分けて読む。 */
export function readDiagram(source: string): Diagram {
  const graph = parse(source);
  const [problem] = graph.problems.filter((p) => p.diagram);
  if (!problem) return { kind: 'class', graph };
  const all = splitLines(source);
  const { diagram, others } = findDiagram(source, all);
  const lines = all.filter(
    (l) => l.start >= diagram.start && l.start < diagram.end && !others.has(l),
  );
  const { hasState, unknown: notState, ...state } = readState(lines);
  if (hasState && !notState.some((l) => NOT_STATE.test(l.text)))
    return { kind: 'state', state: { ...state, positions: graph.positions } };
  const { participants, items, boxes, undrawn, unknown } = readSequence(lines);
  const isDraft = participants.length > 0 && !unknown.some((l) => NOT_SEQUENCE.test(l.text));
  return problem.diagram === 'sequence' || isDraft
    ? { kind: 'sequence', sequence: { participants, items, boxes, undrawn } }
    : { kind: 'class', graph };
}
