import type { GraphEdge, GraphIR, GraphNode, Package } from '../ir/graph.ts';
import { mentionsName } from '../names.ts';
import { type Text, text } from '../text.ts';
import {
  applyEdits,
  eolOf,
  indentAt,
  innerIndent,
  insertAt,
  lastLineEnd,
  type TextEdit,
} from './text-edit.ts';

/** 安全に書き換えられないので断る。`planEdit` の外には出ない。 */
export class Refusal extends Error {
  readonly reason: Text;

  constructor(reason: Text) {
    super(reason.en);
    this.reason = reason;
  }
}

export const refuse = (reason: Text): never => {
  throw new Refusal(reason);
};

/** 書き換える本文と、よく使う調べもの。 */
export class Context {
  readonly source: string;
  readonly graph: GraphIR;
  readonly eol: string;

  constructor(source: string, graph: GraphIR) {
    this.source = source;
    this.graph = graph;
    this.eol = eolOf(source);
  }

  node(id: string): GraphNode {
    return (
      this.graph.nodes.find((n) => n.id === id) ??
      refuse(text(`${id} is not in the code`, `${id} が本文にありません`))
    );
  }

  editableNode(id: string): GraphNode {
    const node = this.node(id);
    return node.locked === null ? node : refuse(node.locked);
  }

  edge(id: string): GraphEdge {
    return (
      this.graph.edges.find((e) => e.id === id) ??
      refuse(text('That line is not in the code', '線が本文にありません'))
    );
  }

  package(id: string): Package {
    const found = this.graph.packages.find((p) => p.id === id);
    if (!found)
      return refuse(
        text(`The package ${id} is not in the code`, `package ${id} が本文にありません`),
      );
    return found.locked === null ? found : refuse(found.locked);
  }

  /** 図にしない行が、その名前を指しているかもしれなければ断る。指すと分かっている行は、一緒に直す。 */
  refuseIfReferenced(name: string) {
    const found = this.graph.rawLines.find(({ kind, text, nodeId, target }) => {
      if (kind !== 'statement' || nodeId === name || target) return false;
      const isNote = /^\s*[hr]?note\b/.test(text);
      const checked = isNote ? text.replace(/"[^"]*"\s+as\b.*|(?<!:):(?!:).*/, '') : text;
      return mentionsName(checked, name);
    });
    if (found)
      refuse(
        text(
          `Line ${found.line + 1} refers to ${name}. Edit the code first`,
          `${found.line + 1} 行目が ${name} を指しているので、先にコードで直してください`,
        ),
      );
  }

  /** いちばん外側の、最後の文の次に足す。 */
  append(...lines: readonly string[]): TextEdit {
    const { source, eol, graph } = this;
    if (source.trim() === '') {
      const written = ['@startuml', ...lines, '@enduml'].join(eol) + eol;
      return { range: { start: 0, end: source.length }, insert: written };
    }
    const { start } = graph.diagram;
    let { end } = graph.diagram;
    // `@enduml` がまだなければ、末尾に並ぶ座標の行より前に足す
    for (const { line } of graph.positions.toReversed())
      if (source.slice(line.end, end).trim() === '') end = Math.min(end, line.start);
    const at = lastLineEnd(source, start, end);
    const indented = (indent: string) => lines.map((l) => (l === '' ? l : indent + l)).join(eol);
    if (at > start || start === 0) {
      const lineStart = Math.max(
        source.lastIndexOf('\n', at - 1),
        source.lastIndexOf('\r', at - 1),
      );
      const isEmpty = at === start;
      const insert = indented(indentAt(source, lineStart + 1));
      return insertAt(at, isEmpty ? insert + eol : eol + insert);
    }
    // `@startuml` の次がすぐ `@enduml` のとき
    const isLastLine = !/[\r\n]$/.test(source.slice(0, start));
    return insertAt(start, isLastLine ? eol + indented('') : indented('') + eol);
  }

  /** `{` と `}` の間の、最後の行の次に足す。 */
  insertInside(
    open: { readonly start: number; readonly end: number },
    closeLine: number,
    lines: readonly string[],
  ): TextEdit {
    const indent = innerIndent(this.source, open, closeLine);
    const at = lastLineEnd(this.source, open.start, closeLine);
    return insertAt(at, lines.map((l) => this.eol + (l === '' ? l : indent + l)).join(''));
  }

  /** その行の前に足す。すぐ上にコメントが続いていれば、その前。 */
  insertBefore(lineStart: number, lines: readonly string[]): TextEdit {
    const { source, eol, graph } = this;
    let at = lineStart;
    for (const { kind, range } of graph.rawLines.toReversed()) {
      if (range.end > at || kind !== 'comment') continue;
      if (!/^(?:\r\n|\r|\n)$/.test(source.slice(range.end, at))) break;
      at = range.start;
    }
    const indent = indentAt(source, lineStart);
    return insertAt(at, lines.map((l) => (l === '' ? l : indent + l) + eol).join(''));
  }

  apply(edits: readonly TextEdit[]): string {
    return applyEdits(this.source, edits);
  }
}
