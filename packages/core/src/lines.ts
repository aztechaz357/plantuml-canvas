import type { Range } from './ir/graph.ts';

export interface Line extends Range {
  /** 0 から数えた行 */
  readonly number: number;
  readonly text: string;
  /** 次の行の始まり。最後の行では `end` と同じ */
  readonly next: number;
}

export function splitLines(source: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  for (const eol of source.matchAll(/\r\n|\r|\n/g)) {
    const next = eol.index + eol[0].length;
    const text = source.slice(start, eol.index);
    lines.push({ number: lines.length, start, end: eol.index, text, next });
    start = next;
  }
  const text = source.slice(start);
  const end = source.length;
  lines.push({ number: lines.length, start, end, text, next: end });
  return lines;
}
