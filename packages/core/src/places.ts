import type { ActivityIR } from './activity/ir.ts';
import type { ActivityLayout } from './activity/layout.ts';
import { activityText, stepsOf } from './activity/parts.ts';
import type { ComponentIR } from './component/ir.ts';
import type { GraphIR, Range } from './ir/graph.ts';
import { splitLines } from './lines.ts';
import type { SequenceIR } from './sequence/ir.ts';
import type { StateIR } from './state/ir.ts';

/** 本文の行。0 から数え、`to` の行も含む */
export type LineSpan = { readonly from: number; readonly to: number };

export type DiagramItem = {
  readonly kind:
    | ('node' | 'edge' | 'package')
    | ('participant' | 'message')
    | ('state' | 'transition')
    | ('element' | 'link')
    | ('step' | 'flow');
  readonly id: string;
};

/** 図の 1 つと、それを書いた行 */
export interface Place {
  readonly item: DiagramItem;
  /** 図で選んだときに強調する行 */
  readonly lines: readonly LineSpan[];
  /** コードのカーソルがここにあれば、これを指す。中身や、付いているメモも含む */
  readonly area: readonly LineSpan[];
}

/** `activity` の図の中の番号は、配置が決める */
export type DrawnDiagram =
  | { readonly kind: 'class'; readonly graph: GraphIR }
  | { readonly kind: 'sequence'; readonly sequence: SequenceIR }
  | { readonly kind: 'state'; readonly state: StateIR }
  | {
      readonly kind: 'activity';
      readonly activity: ActivityIR & { readonly layout: ActivityLayout };
    }
  | { readonly kind: 'component'; readonly component: ComponentIR };

type ToSpan = (range: Range) => LineSpan;
const at = (line: number, to = line): LineSpan => ({ from: line, to });

/** 範囲を行にする関数を作る。 */
function spanMaker(source: string): ToSpan {
  const starts = splitLines(source).map((l) => l.start);
  const lineOf = (offset: number) => {
    let [low, high] = [0, starts.length - 1];
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if ((starts[middle] as number) <= offset) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  return ({ start, end }) => at(lineOf(start), lineOf(end));
}

/** `own` がなければ、はじめに現れた行を強調する。その行は、線などほかのものの行なので、カーソルは受けない */
function placeOf(
  item: DiagramItem,
  own: readonly LineSpan[],
  first: LineSpan | undefined,
  inside: readonly LineSpan[] = [],
): Place {
  return { item, lines: own.length > 0 || !first ? own : [first], area: [...own, ...inside] };
}

function classPlaces(graph: GraphIR, toSpan: ToSpan): Place[] {
  const { nodes, edges, packages, rawLines, positions, statements } = graph;
  const classes = statements.filter((s) => s.kind === 'class');
  const isIn = (inner: Range, start: number, end: number) =>
    inner.start >= start && inner.end <= end;
  /** `class A extends B` のように、宣言に書いた線の行 */
  const headsOf = (from: string, to: string) =>
    (nodes.find((n) => n.id === from)?.declarations ?? [])
      .filter(({ range, headEnd }) =>
        classes.some((s) =>
          s.mentions.some((m) => m.nodeId === to && isIn(m.range, range.start, headEnd)),
        ),
      )
      .map(({ range, headEnd }) => toSpan({ start: range.start, end: headEnd }));
  return [
    ...edges
      .filter((e) => !e.isHidden)
      .map((edge): Place => {
        const item = { kind: 'edge', id: edge.id } as const;
        const lines = edge.place ? [toSpan(edge.place.statement)] : headsOf(edge.from, edge.to);
        // 宣言の行は、クラスを指す
        return { item, lines, area: edge.place ? lines : [] };
      }),
    ...nodes.map(({ id, declarations, members }) => {
      const mention = statements.flatMap((s) => s.mentions).find((m) => m.nodeId === id);
      // `A : +x` のように、宣言の外に書いたメンバーもある
      const outside = members.filter(
        (m) => !declarations.some((d) => isIn(m.line, d.range.start, d.range.end)),
      );
      const own = [...declarations.map((d) => d.range), ...outside.map((m) => m.line)].map(toSpan);
      const notes = rawLines.flatMap(({ target }) => (target?.nodeId === id ? [target.block] : []));
      const saved = positions.filter((p) => p.nodeId === id).map((p) => p.line);
      const inside = [...notes, ...saved].map(toSpan);
      return placeOf({ kind: 'node', id }, own, mention && toSpan(mention.range), inside);
    }),
    ...packages.map(({ id, open, close }): Place => {
      const [head, tail] = [toSpan(open), toSpan(close)];
      return {
        item: { kind: 'package', id },
        lines: [at(head.from)],
        area: [at(head.from, tail.to)],
      };
    }),
  ];
}

function sequencePlaces({ participants, items }: SequenceIR, toSpan: ToSpan): Place[] {
  return [
    ...items.flatMap((item): Place[] => {
      if (item.kind !== 'message') return [];
      const lines = [toSpan(item.range)];
      return [{ item: { kind: 'message', id: item.id }, lines, area: lines }];
    }),
    ...participants.map(({ id, declarations, names }) => {
      const lives = items.flatMap((i) => (i.kind === 'life' && i.id === id ? [at(i.line)] : []));
      const [first] = names;
      const own = declarations.map(toSpan);
      return placeOf({ kind: 'participant', id }, own, first && toSpan(first), lives);
    }),
  ];
}

type Note = {
  readonly line: number;
  readonly endLine: number;
  readonly target: { readonly kind: string; readonly id: string } | null;
};
const notesOf = (notes: readonly Note[], { kind, id }: DiagramItem) =>
  notes
    .filter(({ target }) => target?.kind === kind && target.id === id)
    .map((n) => at(n.line, n.endLine));

type Block = { readonly from: number; readonly to: number | null };
const insideOf = (blocks: readonly Block[]) => blocks.map((b) => at(b.from, b.to ?? b.from));

type Line = { readonly id: string; readonly line: number; readonly isHidden: boolean };
const linePlaces = (
  kind: 'transition' | 'link',
  lines: readonly Line[],
  notes: readonly Note[],
): Place[] =>
  lines
    .filter((l) => !l.isHidden)
    .map(({ id, line }) =>
      placeOf({ kind, id }, [at(line)], undefined, notesOf(notes, { kind, id })),
    );

function statePlaces({ states, transitions, notes }: StateIR): Place[] {
  return [
    ...linePlaces('transition', transitions, notes),
    ...states.map(({ id, place }) => {
      const item = { kind: 'state', id } as const;
      const own = [...place.declarations.map((d) => d.line), ...place.descriptions];
      const inside = [...insideOf(place.blocks), ...notesOf(notes, item)];
      return placeOf(
        item,
        own.map((l) => at(l)),
        at(place.first.line),
        inside,
      );
    }),
  ];
}

function componentPlaces({ elements, links, notes }: ComponentIR): Place[] {
  return [
    ...linePlaces('link', links, notes),
    ...elements.map(({ id, line, place }) => {
      const item = { kind: 'element', id } as const;
      const own = place.declarations.map((d) => at(d.line, d.endLine));
      const inside = [...insideOf(place.blocks), ...notesOf(notes, item)];
      return placeOf(item, own, at(line), inside);
    }),
  ];
}

function activityPlaces(
  activity: ActivityIR & { readonly layout: ActivityLayout },
  toSpan: ToSpan,
): Place[] {
  const { marks, wires, groups, bars } = activity.layout;
  const steps = stepsOf(activity.body).map((s) => s.step);
  const wholeOf = (step: number) => {
    const { line, endLine } = steps[step] ?? { line: 0, endLine: 0 };
    return at(line, endLine);
  };
  const textOf = (id: string) => {
    const place = activityText(activity, id);
    return place ? [toSpan(place.range)] : [];
  };
  const flows = new Set(wires.flatMap((w) => (w.flow && w.style !== 'hidden' ? w.flow.text : [])));
  return [
    ...marks.flatMap(({ part, line, mark }): Place[] => {
      if (!part) return [];
      const text = part.text ? textOf(part.text) : [];
      const own = text.length > 0 ? text : [at(line)];
      const notes = (steps[part.step]?.notes ?? []).map((n) => at(n.line, n.endLine));
      // 分岐と繰り返しの、終わりの行なども含める
      const isFirst = mark !== 'test' || !/\.test[1-9]/.test(part.text ?? '');
      const inside = isFirst ? [...notes, wholeOf(part.step)] : [];
      return [placeOf({ kind: 'step', id: part.text ?? `${part.step}` }, own, undefined, inside)];
    }),
    ...[...flows].map((id) => placeOf({ kind: 'flow', id }, textOf(id), undefined)),
    ...groups.map(({ step, line }) =>
      placeOf({ kind: 'step', id: `${step}.text` }, [at(line)], undefined, [wholeOf(step)]),
    ),
    ...[...new Set(bars.map((b) => b.step))].map((step) => {
      const heads = steps[step]?.place.heads.map((h) => at(h.line, h.endLine)) ?? [];
      return placeOf({ kind: 'step', id: `${step}` }, heads, undefined, [wholeOf(step)]);
    }),
  ];
}

// @trace SPEC-SYNC-005 SPEC-SYNC-006
/** 図にあるものと、それを書いた行。同じ行にいくつもあれば、カーソルが指すものを先に並べる。 */
export function placesOf(diagram: DrawnDiagram, source: string): Place[] {
  const toSpan = spanMaker(source);
  switch (diagram.kind) {
    case 'class':
      return classPlaces(diagram.graph, toSpan);
    case 'sequence':
      return sequencePlaces(diagram.sequence, toSpan);
    case 'state':
      return statePlaces(diagram.state);
    case 'activity':
      return activityPlaces(diagram.activity, toSpan);
    case 'component':
      return componentPlaces(diagram.component);
  }
}

// @trace SPEC-SYNC-006
/** その行にあるもの。囲みの中なら、いちばん内側のもの。 */
export function itemAt(places: readonly Place[], line: number): DiagramItem | null {
  let found: DiagramItem | null = null;
  let size = Number.POSITIVE_INFINITY;
  for (const { item, area } of places)
    for (const { from, to } of area)
      if (from <= line && line <= to && to - from < size) {
        found = item;
        size = to - from;
      }
  return found;
}
