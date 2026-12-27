import type { GraphEdge, ParentPlace, Range } from '../ir/graph.ts';
import { NOTE_ON_LINK } from '../parser/patterns.ts';
import { text } from '../text.ts';
import { type Context, refuse } from './context.ts';
import type { RelationKind } from './operation.ts';
import { insertAt, type TextEdit } from './text-edit.ts';

type Declared = GraphEdge & { readonly parent: ParentPlace };

const isDeclared = (edge: GraphEdge): edge is Declared => edge.parent !== null;

/** 同じ宣言に書いた親を、書いた順に。 */
function parentsWith({ graph }: Context, { parent }: Declared): Declared[] {
  const { start } = parent.item;
  const own = graph.statements.find((s) => s.range.start <= start && start < s.range.end);
  return graph.edges
    .filter(isDeclared)
    .filter((e) => own?.mentions.some((m) => m.range.start === e.parent.item.start));
}

/** 線のメモは、すぐ前の線に付く。並べた親を変えると、ほかの線に付いてしまう。 */
export function refuseIfParentNoted(ctx: Context, changed: ReadonlySet<GraphEdge>) {
  const { statements, rawLines } = ctx.graph;
  for (const { kind, text: written, line, range } of rawLines) {
    if (kind !== 'statement' || !NOTE_ON_LINK.test(written)) continue;
    const anchor = statements.findLast(
      (s) =>
        s.range.start < range.start &&
        (s.kind === 'relation' || (s.kind === 'class' && s.mentions.length > 1)),
    );
    if (anchor?.kind !== 'class') continue;
    for (const { parent } of changed)
      if (anchor.mentions.some((m) => m.range.start === parent?.item.start))
        refuse(
          text(
            `The note on line ${line + 1} would move to something else. Edit the code first`,
            `${line + 1} 行目のメモが、ほかのものに付いてしまうので、先にコードで直してください`,
          ),
        );
  }
}

// @trace SPEC-EDIT-012
/** 宣言から、親の名前を消す。1 つも残らなければ、`extends` などの語も消す。 */
export function dropParents(ctx: Context, dropped: ReadonlySet<GraphEdge>): TextEdit[] {
  const clauses = new Map<number, Declared[]>();
  for (const edge of ctx.graph.edges.filter(isDeclared)) {
    const { start } = edge.parent.clause;
    clauses.set(start, [...(clauses.get(start) ?? []), edge]);
  }
  return [...clauses.values()].flatMap((edges) => {
    const [first] = edges;
    if (!first || !edges.some((e) => dropped.has(e))) return [];
    if (edges.every((e) => dropped.has(e))) return [{ range: first.parent.clause, insert: '' }];
    const firstKept = edges.findIndex((e) => !dropped.has(e));
    return edges.flatMap((edge, i): TextEdit[] => {
      if (!dropped.has(edge)) return [];
      const { item } = edge.parent;
      // 先頭から続く分は後ろの `,` と、ほかは前の `,` と消す
      const range: Range =
        i < firstKept
          ? { start: item.start, end: edges[i + 1]?.parent.item.start ?? item.end }
          : { start: edges[i - 1]?.parent.item.end ?? item.start, end: item.end };
      return [{ range, insert: '' }];
    });
  });
}

const LISTED = text(
  'In PlantUML, a name with spaces or symbols cannot be listed with other names',
  '空白などのある名前は、PlantUML では、ほかの名前と並べて書けません',
);

/** `extends B, C` のように並べた名前は、引用符で囲めない。 */
export function refuseIfListed(ctx: Context, edge: GraphEdge) {
  const start = edge.parent?.clause.start;
  if (start === undefined) return;
  if (ctx.graph.edges.filter((e) => e.parent?.clause.start === start).length > 1) refuse(LISTED);
}

// @trace SPEC-EDIT-012
/** `extends` と `implements` を入れ替える。PlantUML では、1 つずつ、この順に書く。 */
export function planSetParent(ctx: Context, edge: GraphEdge, relation: RelationKind): TextEdit[] {
  if (!isDeclared(edge) || edge.kind === relation) return [];
  if (relation !== 'inheritance' && relation !== 'realization')
    return refuse(
      text(
        'Lines written with extends or implements can only be inheritance or implementation',
        'extends や implements で書いた線は、継承と実装のほかには変えられません',
      ),
    );
  if (ctx.node(edge.from).kind === 'interface')
    return refuse(
      text(
        'In PlantUML, a line from an interface is always inheritance',
        'interface からの線は、PlantUML では、いつも継承になります',
      ),
    );
  const { source } = ctx;
  const word = relation === 'realization' ? 'implements' : 'extends';
  const { keyword, clause, item } = edge.parent;
  const all = parentsWith(ctx, edge);
  if (all.length > 1) refuseIfParentNoted(ctx, new Set([edge]));
  const isAlone = all.every((e) => e === edge || e.parent.clause.start !== clause.start);
  const others = all.filter((e) => e.parent.word === word);
  const last = others.at(-1);
  if (!last && isAlone) return [{ range: keyword, insert: word }];
  const name = source.slice(item.start, item.end);
  if (last) {
    const written = [
      name,
      ...others.map(({ parent: p }) => source.slice(p.item.start, p.item.end)),
    ];
    if (written.some((n) => /[\s"]/.test(n))) refuse(LISTED);
  }
  const added = last
    ? insertAt(last.parent.item.end, `, ${name}`)
    : insertAt(word === 'extends' ? clause.start : clause.end, ` ${word} ${name}`);
  return [...dropParents(ctx, new Set([edge])), added];
}
