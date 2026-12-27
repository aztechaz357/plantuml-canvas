import { type Text, text } from './text.ts';

const WORD = '\\p{L}\\p{M}\\p{N}_';
/** 引用符なしで、関係線にも書ける名前 */
export const PLAIN_NAME = `[${WORD}]+(?:(?:\\.|::)[${WORD}]+)*`;
export const QUOTED_NAME = '"[^"]+"';

const PLAIN = new RegExp(`^${PLAIN_NAME}$`, 'u');

/** 行の先頭にあると、名前ではなく命令として読まれる語 */
const RESERVED = new Set(
  (
    'title caption header footer legend mainframe skinparam hide show remove restore note hnote rnote ' +
    'class interface abstract enum static annotation entity exception metaclass protocol record ' +
    'stereotype struct dataclass object map json circle diamond package namespace together ' +
    'left center right top scale page sprite end endnote endlegend as'
  ).split(' '),
);

export const unquote = (written: string) =>
  written.startsWith('"') ? written.slice(1, -1) : written;

/** 本文に書く形の名前。必要なときだけ引用符で囲む。 */
export const encodeName = (name: string) =>
  PLAIN.test(name) && !RESERVED.has(name.toLowerCase()) ? name : `"${name}"`;

// @trace SPEC-SAFE-004
/** 名前として使えない理由。使えれば `null` */
export function nameProblem(name: string): Text | null {
  if (name.trim() === '') return text('The name cannot be empty', '名前を空にはできません');
  if (/["\r\n]/.test(name))
    return text(
      'The name cannot contain quotation marks or line breaks',
      '名前に、引用符と改行は使えません',
    );
  return null;
}

/** 文の中に、その名前が 1 つの語として現れるか。 */
export function mentionsName(text: string, name: string): boolean {
  const escaped = name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
  return new RegExp(`(?<![${WORD}])${escaped}(?![${WORD}])`, 'u').test(text);
}
