import type { Range } from '../ir/graph.ts';
import { type Line, splitLines } from '../lines.ts';
import { findDiagram } from '../parser/parse.ts';
import { text } from '../text.ts';
import { refuse } from './context.ts';
import { deleteLines, eolOf, indentAt, insertAt, lastLineEnd, type TextEdit } from './text-edit.ts';

/** 1 行に 1 つの文を書く図で、行を単位に書き換えるための調べもの。 */
export class LineContext {
  readonly source: string;
  readonly eol: string;
  readonly diagram: Range;
  readonly lines: readonly Line[];

  constructor(source: string) {
    this.source = source;
    this.eol = eolOf(source);
    this.lines = splitLines(source);
    this.diagram = findDiagram(source, this.lines).diagram;
  }

  lineAt(number: number): Line {
    return (
      this.lines[number] ?? refuse(text('That line is not in the code', 'その行が本文にありません'))
    );
  }

  /** すぐ上に続くコメントの、はじめの行 */
  aboveComments(number: number): Line {
    let at = number;
    while (at > 0 && /^\s*'/.test(this.lines[at - 1]?.text ?? '')) at--;
    return this.lineAt(at);
  }

  /** `aboveComments` と同じ。図の始まりのすぐ下のコメントは、図の見出しとみなして含めない */
  commentsOf(number: number): number {
    const first = this.aboveComments(number);
    const above = this.lines[first.number - 1];
    return above && above.start >= this.diagram.start && !/^\s*@start/.test(above.text)
      ? first.number
      : number;
  }

  /** いちばん最後の文の行 */
  lastLine(): Line {
    const at = lastLineEnd(this.source, this.diagram.start, this.diagram.end);
    return this.lines.findLast((l) => l.start <= at) as Line;
  }

  /** いちばん最後の文の次に足す。 */
  append(text: string): TextEdit {
    const last = this.lastLine();
    return insertAt(last.end, this.eol + indentAt(last.text, 0) + text);
  }

  /** 行の集まりを消す。続いた行は、まとめて消す。 */
  removeLines(ranges: readonly Range[]): TextEdit[] {
    const isGone = (l: Line) => ranges.some((r) => r.start <= l.start && l.end <= r.end);
    const merged: { start: number; end: number; next: number }[] = [];
    for (const line of this.lines) {
      if (!isGone(line)) continue;
      const last = merged.at(-1);
      if (last?.next === line.start && line.number > 0) {
        last.end = line.end;
        last.next = line.next;
      } else merged.push({ start: line.start, end: line.end, next: line.next });
    }
    return merged.map((r) => deleteLines(this.source, r));
  }
}
