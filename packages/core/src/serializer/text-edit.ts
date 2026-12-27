import type { Range } from '../ir/graph.ts';
import { splitLines } from '../lines.ts';

/** 本文の 1 か所の書き換え。 */
export type TextEdit = { readonly range: Range; readonly insert: string };

const inOrder = (edits: readonly TextEdit[]) =>
  [...edits].sort((a, b) => a.range.start - b.range.start || a.range.end - b.range.end);

// @trace SPEC-SAFE-001
/** 書き換えを本文に適用する。同じ位置の挿入は、置き換えより前に入る。 */
export function applyEdits(source: string, edits: readonly TextEdit[]): string {
  const sorted = inOrder(edits);
  let result = '';
  let at = 0;
  for (const { range, insert } of sorted) {
    if (range.start < at) throw new Error('The ranges to edit overlap');
    result += source.slice(at, range.start) + insert;
    at = range.end;
  }
  return result + source.slice(at);
}

/** 本文の一部。`from` は、もとの本文での始まり。足した文字なら `null` */
type Piece = { readonly text: string; readonly from: number | null };

/** 本文を切り分けたものに、書き換えを適用する。 */
function editPieces(pieces: readonly Piece[], edits: readonly TextEdit[]): Piece[] {
  /** 今の本文の `start` から `end` まで */
  const slice = (start: number, end: number) => {
    let at = 0;
    return pieces.flatMap(({ text, from }): Piece[] => {
      const [head, tail] = [Math.max(start - at, 0), Math.min(end - at, text.length)];
      at += text.length;
      if (head >= tail) return [];
      return [{ text: text.slice(head, tail), from: from === null ? null : from + head }];
    });
  };
  const result: Piece[] = [];
  let at = 0;
  for (const { range, insert } of inOrder(edits)) {
    result.push(...slice(at, range.start), { text: insert, from: null });
    at = range.end;
  }
  return [...result, ...slice(at, Number.POSITIVE_INFINITY)];
}

// @trace SPEC-HIST-003
/** `first` の後に `second` を適用するのと同じ、1 回の書き換え。どちらも触らない所は、含めない。 */
export function composeEdits(
  source: string,
  first: readonly TextEdit[],
  second: readonly TextEdit[],
): TextEdit[] {
  const pieces = editPieces(editPieces([{ text: source, from: 0 }], first), second);
  const edits: TextEdit[] = [];
  let [at, insert] = [0, ''];
  for (const { text, from } of [...pieces, { text: '', from: source.length }]) {
    if (from === null) insert += text;
    else {
      if (from > at || insert) edits.push({ range: { start: at, end: from }, insert });
      [at, insert] = [from + text.length, ''];
    }
  }
  return edits;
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
