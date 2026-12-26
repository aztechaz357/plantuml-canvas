import type { Range, RawLine, Statement, Target } from '../ir/graph.ts';
import { unquote } from '../names.ts';
import { HIDE_PART, HIDE_WHOLE, HIDE_WORD, NOTE, NOTE_OF, NOTE_ON_LAST } from './patterns.ts';

type Found = Omit<Target, 'block'>;

type Source = {
  readonly rawLines: readonly RawLine[];
  readonly statements: readonly Statement[];
  /** 何行にもわたるメモの、始まりから終わり */
  readonly noteEnds: ReadonlyMap<number, number>;
  readonly isNode: (id: string) => boolean;
};

/** 行に名前が書いてあるクラス。 */
function namedIn({ text, range }: RawLine, isNode: Source['isNode']): Found | null {
  const note = NOTE_OF.exec(text);
  const part = HIDE_PART.exec(text);
  const match = note ?? part ?? HIDE_WHOLE.exec(text);
  const at = match?.indices?.groups?.name;
  if (!match || !at) return null;
  const { name = '', member = '' } = match.groups ?? {};
  // `A::b` は、その名前のクラスがなければ、A のメンバー
  const isWhole = member !== '' && isNode(name + member);
  const nodeId = isWhole ? name + member : unquote(name);
  if (!isNode(nodeId) || (!note && HIDE_WORD.test(name))) return null;
  return {
    nodeId,
    name: {
      start: range.start + at[0],
      end: range.start + at[1] + (isWhole ? member.length : 0),
    },
    canQuote: note ? isWhole || member === '' : part !== null,
  };
}

// @trace SPEC-EDIT-009 SPEC-EDIT-013
/** 図にしない行が、どのクラスを指すかを調べる。行と文は、書いた順に渡す。 */
export function withTargets({ rawLines, statements, noteEnds, isNode }: Source): RawLine[] {
  // PlantUML は、`of` のないメモを、すぐ前のクラスか線かメモに付ける。`A : +x` には付けない
  const anchors = statements.filter((s) => s.kind !== 'member');
  let at = 0;
  let last: string | null = null;
  return rawLines.map((raw) => {
    for (; (anchors[at]?.range.start ?? Infinity) < raw.range.start; at++) {
      const { kind, mentions } = anchors[at] as Statement;
      last = kind === 'class' ? (mentions[0]?.nodeId ?? null) : null;
    }
    if (raw.kind !== 'statement') return raw;
    const isOnLast = NOTE_ON_LAST.test(raw.text);
    const found: Found | null =
      isOnLast && last !== null
        ? { nodeId: last, name: null, canQuote: false }
        : namedIn(raw, isNode);
    if (NOTE.test(raw.text)) last = found?.nodeId ?? null;
    if (!found) return raw;
    const block: Range = {
      start: raw.range.start,
      end: noteEnds.get(raw.range.start) ?? raw.range.end,
    };
    return { ...raw, target: { ...found, block } };
  });
}
