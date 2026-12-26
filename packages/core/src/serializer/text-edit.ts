import type { Range } from '../ir/graph.ts';
import { splitLines } from '../lines.ts';

/** 本文の 1 か所の書き換え。 */
export type TextEdit = { readonly range: Range; readonly insert: string };

// @trace SPEC-SAFE-001
/** 書き換えを本文に適用する。同じ位置の挿入は、置き換えより前に入る。 */
export function applyEdits(source: string, edits: readonly TextEdit[]): string {
  const sorted = [...edits].sort(
    (a, b) => a.range.start - b.range.start || a.range.end - b.range.end,
  );
  let result = '';
  let at = 0;
  for (const { range, insert } of sorted) {
    if (range.start < at) throw new Error('書き換える範囲が重なっています');
    result += source.slice(at, range.start) + insert;
    at = range.end;
  }
  return result + source.slice(at);
}

export const insertAt = (at: number, insert: string): TextEdit => ({
  range: { start: at, end: at },
  insert,
});

/** 本文で使われている改行コード。 */
export const eolOf = (source: string) => /\r\n|\r|\n/.exec(source)?.[0] ?? '\n';

/** 行を、改行ごと消す。`range` は行の先頭から行末まで。 */
export function deleteLines(source: string, { start, end }: Range): TextEdit {
  const after = /^(?:\r\n|\r|\n)/.exec(source.slice(end, end + 2))?.[0].length ?? 0;
  if (after > 0) return { range: { start, end: end + after }, insert: '' };
  const before = /(?:\r\n|\r|\n)$/.exec(source.slice(Math.max(0, start - 2), start))?.[0].length;
  return { range: { start: start - (before ?? 0), end }, insert: '' };
}

export const indentAt = (source: string, lineStart: number) =>
  /^[ \t]*/.exec(source.slice(lineStart))?.[0] ?? '';

/** 中身の字下げ。中に行があれば、それにそろえる。 */
export function innerIndent(source: string, open: Range, closeLine: number): string {
  const outer = indentAt(source, open.start);
  const inside = splitLines(source.slice(open.end, closeLine)).slice(1);
  const first = inside.find((l) => l.text.trim() !== '');
  const indent = first ? indentAt(first.text, 0) : '';
  if (indent.length > outer.length) return indent;
  return outer + (/^\t/m.test(source) ? '\t' : '  ');
}

/** `from` から `to` の前までで、最後に文字のある行の終わり。 */
export function lastLineEnd(source: string, from: number, to: number): number {
  return from + source.slice(from, to).trimEnd().length;
}
