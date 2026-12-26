import type { GraphIR } from './ir/graph.ts';
import { splitLines } from './lines.ts';
import { findDiagram, parse } from './parser/parse.ts';
import type { SequenceIR } from './sequence/ir.ts';
import { readSequence } from './sequence/read.ts';

export type Diagram =
  /** クラス図でもシーケンス図でもない本文では、`graph.problems` に理由が入る */
  | { readonly kind: 'class'; readonly graph: GraphIR }
  | { readonly kind: 'sequence'; readonly sequence: SequenceIR };

/** シーケンス図には書けず、ほかの図だと分かる行 */
const OTHER =
  /^\s*(?:(?:usecase|state|component|partition|node|cloud|rectangle|folder|frame|package|class|interface|enum|concise|robust)\s|(?:start|stop)\s*$|\[\*\]|\[[^\]]+\]|\(|:.*;\s*$|(?:left\s+to\s+right|top\s+to\s+bottom)\s+direction|[^:]*[-.>]\s*[([][^\])]+[\])])/;

// @trace SPEC-SEQ-001
/** 図の種類を見分けて読む。 */
export function readDiagram(source: string): Diagram {
  const graph = parse(source);
  const [problem] = graph.problems.filter((p) => p.diagram);
  if (!problem) return { kind: 'class', graph };
  const lines = splitLines(source);
  const { diagram, others } = findDiagram(source, lines);
  const { participants, items, boxes, undrawn, unknown } = readSequence(
    lines.filter((l) => l.start >= diagram.start && l.start < diagram.end && !others.has(l)),
  );
  const isDraft = participants.length > 0 && !unknown.some((l) => OTHER.test(l.text));
  return problem.diagram === 'sequence' || isDraft
    ? { kind: 'sequence', sequence: { participants, items, boxes, undrawn } }
    : { kind: 'class', graph };
}
