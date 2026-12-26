import type { RawLine } from '../ir/graph.ts';
import { NOTE, SETTING, TITLE } from './patterns.ts';

/** 何行にもわたる、図にしない部分。 */
export interface RawBlock {
  readonly kind: RawLine['kind'];
  /** 2 行目から後の種類 */
  readonly bodyKind: RawLine['kind'];
  /** この行で終わるか。`null` なら 1 行だけ */
  readonly isEnd: ((line: string) => boolean) | null;
}

const single = (kind: RawLine['kind']): RawBlock => ({ kind, bodyKind: kind, isEnd: null });
const until = (kind: RawLine['kind'], end: RegExp, bodyKind = kind): RawBlock => ({
  kind,
  bodyKind,
  isEnd: (line) => end.test(line),
});

/** 開いた `{` が、すべて閉じるまで。 */
function untilClosed(kind: RawLine['kind'], first: string): RawBlock {
  const count = (line: string) =>
    (line.match(/\{/g)?.length ?? 0) - (line.match(/\}/g)?.length ?? 0);
  let depth = count(first);
  if (depth <= 0) return single(kind);
  return {
    kind,
    bodyKind: kind,
    isEnd(line) {
      depth += count(line);
      return depth <= 0;
    },
  };
}

function noteBlock(line: string): RawBlock {
  if (/\{\s*$/.test(line)) return until('statement', /^\s*\}\s*$/, 'text');
  const isSingle =
    /^\s*[hr]?note\s+"[^"]*"\s+as\s/.test(line) ||
    /(?<!:):(?!:)/.test(line.replace(/"[^"]*"|\s#\S+/g, ''));
  return isSingle ? single('statement') : until('statement', /^\s*end\s*[hr]?note\s*$/, 'text');
}

function titleBlock(line: string): RawBlock {
  if (/^\s*legend\b/.test(line)) return until('text', /^\s*end\s*legend\s*$/);
  const alone = /^\s*(?:(?:left|right|center)\s+)?(title|header|footer)\s*$/.exec(line)?.[1];
  return alone ? until('text', new RegExp(`^\\s*end\\s*${alone}\\s*$`)) : single('text');
}

// @trace SPEC-VIEW-006
/** 図にしないと分かっている行なら、その始まり。 */
export function knownRawBlock(line: string): RawBlock | null {
  if (/^\s*'/.test(line)) return single('comment');
  if (/^\s*\/'/.test(line)) return until('comment', /'\//);
  if (/^\s*<style>/.test(line)) return until('setting', /<\/style>/);
  if (NOTE.test(line)) return noteBlock(line);
  if (SETTING.test(line)) return untilClosed('setting', line);
  if (TITLE.test(line)) return titleBlock(line);
  if (/^\s*!definelong\b/.test(line)) return until('statement', /^\s*!enddefinelong\b/);
  const procedure = /^\s*!(?:(?:unquoted|final)\s+)*(procedure|function)\b/.exec(line)?.[1];
  if (procedure) {
    const isSingle = /\)\s*!?return\b/.test(line);
    return isSingle
      ? single('statement')
      : until('statement', new RegExp(`^\\s*!end\\s*${procedure}\\b`));
  }
  return /^\s*!/.test(line) ? single('statement') : null;
}

/** 読めなかった行。`{` で終わるなら、閉じるまでを中身とみなす。 */
export const unknownRawBlock = (line: string): RawBlock =>
  /\{\s*$/.test(line) ? untilClosed('statement', line) : single('statement');
