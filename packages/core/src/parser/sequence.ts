import { text } from '../text.ts';

/** クラス図にしか書けない行。`left to right direction` など */
const CLASS_ONLY =
  /^\s*(?:(?:left\s+to\s+right|top\s+to\s+bottom)\s+direction|(?:remove|restore)\s|set\s+(?:namespace)?separator\s)/i;
/** `else : 失敗` のように、メンバーの行に見えるもの */
const SEQUENCE_WORD = /^(?:return|alt|else|opt|loop|par|break|critical|group|ref)$/;
/** 線として読めなかった行にある、シーケンス図の矢印。`A ->x B` や `[-> A` */
const ARROW = /[<\\/]-|-[>\\/]|\]-*>/;
const NOTE = /^\s*[hr]?note\b/;

export const SEQUENCE = text(
  'This line is sequence diagram syntax. For a class diagram, add a class declaration',
  'この行は、シーケンス図の書き方です。クラス図なら、class の宣言を足してください',
);

type Read = {
  /** クラスの宣言・package・ほかの要素など、クラス図にしかないものを読んだ */
  readonly hasClassPart: boolean;
  readonly relations: readonly { readonly line: number; readonly match: RegExpExecArray }[];
  /** `Foo : +x` の `Foo` */
  readonly memberNames: readonly string[];
  readonly rawLines: readonly {
    readonly line: number;
    readonly text: string;
    readonly kind: string;
  }[];
};

/** `A -> B`・`A <-- B` など、シーケンス図でも書ける線か。 */
function isMessage({ groups: g = {} }: RegExpExecArray): boolean {
  const heads = [g.leftHead, g.rightHead].filter((h) => h !== undefined);
  return (
    heads.length > 0 &&
    heads.every((h) => /^(?:<<?|>>?)$/.test(h)) &&
    /^-+$/.test((g.stroke1 ?? '') + (g.stroke2 ?? '')) &&
    g.dir === undefined &&
    g.leftText === undefined &&
    g.rightText === undefined &&
    !g.left?.includes('::') &&
    !g.right?.includes('::')
  );
}

// @trace SPEC-VIEW-010
/**
 * シーケンス図なら、その書き方をしているはじめの行の番号。
 * PlantUML と同じく、クラス図にしかない書き方が 1 つでもあれば、クラス図とみなす。
 */
export function findSequence(read: Read): number | null {
  const { hasClassPart, relations, memberNames, rawLines } = read;
  if (hasClassPart || memberNames.some((name) => !SEQUENCE_WORD.test(name))) return null;
  if (rawLines.some(({ kind, text }) => kind !== 'comment' && CLASS_ONLY.test(text))) return null;
  if (!relations.every(({ match }) => isMessage(match))) return null;
  const lines = [
    ...relations,
    ...rawLines.filter((r) => r.kind === 'statement' && ARROW.test(r.text) && !NOTE.test(r.text)),
  ].map(({ line }) => line);
  return lines.length > 0 ? lines.reduce((a, b) => Math.min(a, b)) : null;
}
