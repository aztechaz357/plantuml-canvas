import type { Line } from '../lines.ts';
import { knownRawBlock, type RawBlock, unknownRawBlock } from '../parser/raw-blocks.ts';
import { textLines } from '../sequence/text.ts';
import type {
  ComponentElement,
  ComponentIR,
  ComponentKind,
  ComponentLink,
  ComponentNote,
  LinkHead,
  UndrawnComponent,
} from './ir.ts';

const MAX_LINE = 5000;
const NAME = '[\\p{L}\\p{M}\\p{N}_.]+';
const QUOTED = '"[^"]+"';
/** `[A]`・`(A)`・`:A:`・`"A"`・`A` */
const TERM = `(?:\\[(?!\\*?\\])[^\\[\\]]+\\]|\\((?!\\*)[^()]+\\)/?|:[^:]+:/?|${QUOTED}|${NAME})`;
/** 中に部品を書けるもの */
const GROUPS =
  'package|rectangle|hexagon|node|artifact|folder|file|frame|cloud|action|process|database|' +
  'storage|component|card|queue|stack';
/** ほかの図にもある宣言 */
const SHARED = /^(?:actor|boundary|control|entity|collections|queue|database|interface|package)$/;
const KEYWORDS = `${GROUPS}|actor/?|agent|boundary|circle|collections|control|entity|interface|label|person|usecase/?|portin|portout|port`;
const STEREOTYPES = '(?:\\s*<<(?:(?!>>).)*>>)*';
const DECORATION = '(?:\\s*(?:<<(?:(?!>>).)*>>|\\[\\[[^\\]]*\\]\\]|\\$[^\\s{\\[]+|#[^\\s{\\[]+))*';

const ELEMENT = new RegExp(
  `^\\s*(?:(?<keyword>${KEYWORDS})(?:\\s+|(?=[\\[(:"]))|(?<round>\\(\\))\\s*|(?=[\\[(:"])|(?=${NAME}\\s+as\\s))` +
    `(?<first>${TERM})(?<before>${STEREOTYPES})(?:\\s*(?<=\\s|[\\])":/>])as\\s+(?<second>${TERM}))?(?<rest>${DECORATION})` +
    '\\s*(?:(?<open>\\{)\\s*|\\[(?<body>[^\\[\\]]*))?$',
  'iu',
);
/** 引用符が、次の行から先で閉じる名前 */
const LONG_NAME = new RegExp(
  `^\\s*(?<keyword>${KEYWORDS})\\s+(?<first>${NAME})\\s+as\\s+"(?<body>[^"]*)$`,
  'iu',
);
const ARCHIMATE = new RegExp(
  `^\\s*archimate\\s+(?:#\\S+\\s+)?(?<first>${QUOTED})\\s+as\\s+(?<second>${NAME})(?<rest>${DECORATION})\\s*$`,
  'iu',
);
/** 枠を作らずに、中の部品だけを読む */
const TOGETHER = /^\s*together\s*\{\s*$/i;
/** 名前のない囲み */
const UNNAMED = new RegExp(`^\\s*(?<keyword>${GROUPS})\\s*\\{\\s*$`, 'i');

const END = `(?:\\(\\)\\s*(?:${QUOTED}|${NAME})|${TERM})`;
const STYLE = '(?:\\[[^\\]]*\\])';
const DIRECTION = '(?:left|right|up|down|le|ri|do|[lrud])';
const LINK = new RegExp(
  `^\\s*(?<left>${END})\\s*(?:(?<leftText>"[^"]*")\\s*)?` +
    '(?<leftHead><\\|\\||<\\|:|<\\||<<|<|\\^|\\*|\\+|#|@|0\\)|0|\\)|(?<=[\\s"])o|//)?' +
    '(?<stroke1>[-.=~]+)' +
    // 途中に何もなければ、線の記号はすべて stroke1 で読む
    `(?:(?=[^-.=~])(?:${STYLE}(?<direction>${DIRECTION})?${STYLE}?|(?<direction2>${DIRECTION})${STYLE}?)?` +
    '(?<middle>\\(0\\)|\\(0|0\\)|0)?(?<stroke2>[-.=~]+))?' +
    '(?<rightHead>\\|\\|>|:\\|>|\\|>|>>|>|\\^|\\*|\\+|#|@|\\(0|0|\\((?=\\s)|o(?=\\s)|\\\\\\\\)?' +
    `\\s*(?:(?<rightText>"[^"]*"(?=\\s*[^\\s:]))\\s*)?(?<right>${END})` +
    `(?:\\s*(?:<<(?:(?!>>).)*>>|\\[\\[[^\\]]*\\]\\]|#(?:[^\\s:]|:(?=\\S))+))*\\s*(?::(?<text>.*))?$`,
  'u',
);
const HEADS: Readonly<Record<string, LinkHead>> = {
  ...{ '<': 'arrow', '>': 'arrow', '<<': 'arrow', '>>': 'arrow' },
  ...{ '//': 'thinArrow', '\\\\': 'thinArrow' },
  ...{ '<|': 'triangle', '<||': 'triangle', '<|:': 'triangle' },
  ...{ '|>': 'triangle', '||>': 'triangle', ':|>': 'triangle', '^': 'triangle' },
  ...{ o: 'diamond', '*': 'filledDiamond', '+': 'plus', '#': 'square', '@': 'filledCircle' },
  ...{ '0': 'circle', '(': 'socket', ')': 'socket', '(0': 'circleSocket', '0)': 'circleSocket' },
};

const CLOSE = /^\s*\}\s*$/;
const NOTE = /^\s*[hr]?note\b/;
const DIRECTION_LINE = /^\s*(left\s+to\s+right|top\s+to\s+bottom)\s+direction\s*$/;
/** 図の中身には関わらない設定 */
const IGNORED = /^\s*(?:set\s+(?:namespace)?separator|newpage\b|hide\s+stereotype|scale\s)/i;
/** ほかの要素と、部品を隠す行。図には反映しない */
const OTHERS = /^\s*(?:json|yaml|map|hide|show|remove|restore)\s/i;

const NOTE_STYLE = '(?:\\s*(?:<<[^<>]*>>|#[^\\s:{]+))*';
const SIDE_NOTE = new RegExp(
  '^\\s*note\\s+(?=left|right|top|bottom|on)(?:(?<side>left|right|top|bottom)\\b)?' +
    `(?:\\s*(?<=\\s)(?:of\\s+(?<of>\\[[^\\[\\]]+\\]|${QUOTED}|${NAME})|(?<link>on\\s+link)))?` +
    `${NOTE_STYLE}\\s*(?::(?<text>.*)|(?<open>\\{)\\s*)?$`,
  'u',
);
const FREE_NOTE = new RegExp(
  `^\\s*note\\s+(?:"(?<text>[^"]*)"\\s+)?as\\s+(?<name>${NAME})${NOTE_STYLE}\\s*$`,
  'u',
);

/** 書いたままの名前から、囲みの記号を除く */
const nameOf = (term: string) =>
  /^[[("]/.test(term)
    ? term.replace(/\/$/, '').slice(1, -1).trim()
    : /^:/.test(term)
      ? term.replace(/^:|:\/?$/g, '').trim()
      : term;
const kindOfTerm = (term: string): ComponentKind | null =>
  term.startsWith('[')
    ? 'component'
    : term.startsWith('(')
      ? 'usecase'
      : term.startsWith(':')
        ? 'actor'
        : null;
function kindOfKeyword(keyword: string): ComponentKind {
  const word = keyword.toLowerCase().replace('/', '');
  if (word === 'circle') return 'interface';
  return word === 'portin' ? 'port' : (word as ComponentKind);
}
const linesOf = (written: string | undefined) => (written?.trim() ? textLines(written) : []);

type Draft = { -readonly [K in keyof Omit<ComponentElement, 'kind'>]: ComponentElement[K] } & {
  /** 線の端に名前だけを書いたものは、読み終わるまで決まらない */
  kind: ComponentKind | null;
};

export type ComponentRead = ComponentIR & {
  /** `[A]` や `component` など、ほかの図にはない書き方がある */
  readonly hasComponent: boolean;
  readonly unknown: readonly Line[];
};

class Reader {
  readonly drafts = new Map<string, Draft>();
  readonly links: ComponentLink[] = [];
  readonly notes: (Omit<ComponentNote, 'links'> & { links: string[] })[] = [];
  readonly undrawn: UndrawnComponent[] = [];
  readonly unknown: Line[] = [];
  /** `null` は、枠のないまとまり */
  readonly open: { readonly id: string | null; readonly line: Line }[] = [];
  /** いちばん後に作った部品。`of` のないメモが付く */
  last: string | null = null;
  direction: ComponentIR['direction'] = 'TB';
  hasComponent = false;

  skip({ number: line }: Line, what: UndrawnComponent['what']) {
    this.undrawn.push({ line, what });
  }

  readUnknown(line: Line) {
    this.unknown.push(line);
    this.skip(line, '読めない行');
  }

  get parent(): string | null {
    return this.open.findLast((o) => o.id !== null)?.id ?? null;
  }

  /** 名前の指す部品。はじめて現れたら、今の所に作る */
  find(id: string, { number: line }: Line): Draft {
    const known = this.drafts.get(id);
    if (known) return known;
    const { parent } = this;
    const draft: Draft = {
      ...{ id, kind: null, label: linesOf(id), stereotypes: [], parent, line, endLine: line },
    };
    this.drafts.set(id, draft);
    this.last = id;
    return draft;
  }

  // @trace SPEC-COMP-002
  declare(line: Line, g: Readonly<Record<string, string | undefined>>): Draft {
    const { first = '', second, keyword } = g;
    // `a as "文"` と `a as [文]` だけは、先に書いたほうが名前
    const isLabelLast =
      second !== undefined &&
      (second.startsWith('"') || (/^\[/.test(second) && !/^\W/.test(first)));
    const [name, label] = second === undefined || isLabelLast ? [first, second] : [second, first];
    const draft = this.find(nameOf(name), line);
    draft.kind = keyword
      ? kindOfKeyword(keyword)
      : g.round
        ? 'interface'
        : (kindOfTerm(first) ?? kindOfTerm(second ?? '') ?? draft.kind ?? 'actor');
    if (label !== undefined) draft.label = linesOf(nameOf(label));
    const stereotypes = `${g.before ?? ''} ${g.rest ?? ''}`.matchAll(/<<\s*(.*?)\s*>>/g);
    draft.stereotypes = [...draft.stereotypes, ...[...stereotypes].map((s) => s[1] ?? '')];
    if (!g.round && !SHARED.test(keyword?.toLowerCase() ?? '') && !first.startsWith('"'))
      this.hasComponent ||= keyword !== undefined || kindOfTerm(first) !== null;
    this.last = draft.id;
    return draft;
  }

  /** `end` のある行までを、部品の文にする。次に読む行の番号を返す */
  readBody(lines: readonly Line[], at: number, draft: Draft, first: string, end: RegExp): number {
    const last = lines.findIndex((l, i) => i > at && end.test(l.text));
    if (last < 0) {
      this.readUnknown(lines[at] as Line);
      return at + 1;
    }
    const inside = lines.slice(at + 1, last).map((l) => l.text);
    const text = [first, ...inside, (lines[last]?.text ?? '').replace(end, '')];
    while (text[0]?.trim() === '') text.shift();
    while (text.at(-1)?.trim() === '') text.pop();
    draft.label = text.flatMap((t) => textLines(t));
    draft.endLine = lines[last]?.number ?? draft.line;
    return last + 1;
  }

  // @trace SPEC-COMP-004
  readLink(line: Line, { groups: g = {} }: RegExpExecArray) {
    const [left, right] = [this.endOf(g.left ?? '', line), this.endOf(g.right ?? '', line)];
    const strokes = (g.stroke1 ?? '') + (g.stroke2 ?? '');
    const direction = g.direction ?? g.direction2 ?? '';
    const styles = [...line.text.matchAll(/(?<=[-.=~\w])\[([^\]]*)\](?=[-.=~\w])/g)]
      .map((m) => m[1])
      .join(',');
    this.links.push({
      ...{ id: `l${this.links.length}`, line: line.number, left, right },
      leftHead: HEADS[g.leftHead ?? ''] ?? 'none',
      rightHead: HEADS[g.rightHead ?? ''] ?? 'none',
      middle: g.middle ? { left: g.middle.includes('('), right: g.middle.includes(')') } : null,
      label: linesOf(
        g.text?.replace(/^\s*[<>]\s+|\s+[<>]\s*$/g, '').replace(/^\s*"([^"]*)"\s*$/, '$1'),
      ),
      leftText: g.leftText?.slice(1, -1).trim() ?? '',
      rightText: g.rightText?.slice(1, -1).trim() ?? '',
      stroke:
        /[.~]/.test(strokes) || /\b(?:dashed|dotted)\b/.test(styles)
          ? 'dashed'
          : /=/.test(strokes) || /\bbold\b/.test(styles)
            ? 'thick'
            : 'solid',
      isTurned: /^[lu]/.test(direction),
      isLevel: /^[lr]/.test(direction) || (!direction && strokes.length === 1),
      length: Math.max(1, strokes.length - 1),
      isHidden: /\bhidden\b/.test(styles),
    });
  }

  endOf(written: string, line: Line): string {
    const isRound = /^\(\)/.test(written);
    const term = isRound ? written.slice(2).trim() : written;
    const draft = this.find(nameOf(term), line);
    draft.kind ??= isRound ? 'interface' : kindOfTerm(term);
    this.hasComponent ||= isRound || kindOfTerm(term) !== null;
    return draft.id;
  }

  /** `A .. N1` のように、浮いたメモとつなぐ線なら読む。 */
  readNoteLink(line: Line, { groups: g = {} }: RegExpExecArray): boolean {
    const [left, right] = [g.left ?? '', g.right ?? ''];
    const noteOf = (name: string) => this.notes.find((n) => n.name === name);
    const [a, b] = [noteOf(left), noteOf(right)];
    if (!a && !b) return false;
    if (a && b) this.skip(line, 'そのほか');
    else (a ?? b)?.links.push(this.endOf(a ? right : left, line));
    return true;
  }

  /** `at` の行から始まる部分を飛ばし、次に読む行の番号を返す。 */
  skipBlock(lines: readonly Line[], at: number, { isEnd }: RawBlock): number {
    const text = lines[at]?.text ?? '';
    if (!isEnd || (/^\s*\/'/.test(text) && /'\//.test(text))) return at + 1;
    for (let i = at + 1; i < lines.length; i++) if (isEnd(lines[i]?.text ?? '')) return i + 1;
    this.readUnknown(lines[at] as Line);
    return lines.length;
  }

  // @trace SPEC-COMP-007
  /** メモを読み、次に読む行の番号を返す。 */
  readNote(lines: readonly Line[], at: number): number {
    const line = lines[at] as Line;
    const attached = SIDE_NOTE.exec(line.text);
    const { groups: g } = attached ?? FREE_NOTE.exec(line.text) ?? {};
    if (!g) {
      this.skip(line, 'メモ');
      return this.skipBlock(lines, at, knownRawBlock(line.text) ?? unknownRawBlock(line.text));
    }
    let next = at + 1;
    let text = g.text === undefined ? [] : textLines(g.text);
    if (g.text === undefined) {
      const end = g.open ? /^\s*\}\s*$/ : /^\s*end\s?note\s*$/;
      const last = lines.findIndex((l, i) => i > at && end.test(l.text));
      if (last < 0) {
        this.readUnknown(line);
        return lines.length;
      }
      next = last + 1;
      text = lines.slice(at + 1, last).flatMap((l) => textLines(l.text));
    }
    const of = g.of === undefined ? this.last : nameOf(g.of);
    const link = this.links.at(-1);
    let target: ComponentNote['target'] = null;
    if (g.link && link) target = { kind: 'link', id: link.id };
    else if (attached && !g.link && of !== null && this.drafts.has(of))
      target = { kind: 'element', id: of };
    else if (attached) {
      this.skip(line, 'メモ');
      return next;
    }
    this.notes.push({
      ...{ line: line.number, endLine: lines[next - 1]?.number ?? line.number, target, text },
      ...{ side: (g.side as ComponentNote['side'] | undefined) ?? 'right', name: g.name ?? null },
      ...{ links: [], parent: this.parent },
    });
    return next;
  }

  /** 部品の宣言なら読み、次に読む行の番号を返す。 */
  readElement(lines: readonly Line[], at: number): number | null {
    const line = lines[at] as Line;
    const archimate = ARCHIMATE.exec(line.text)?.groups;
    if (archimate) {
      this.declare(line, { ...archimate, keyword: 'rectangle' });
      return at + 1;
    }
    const g = ELEMENT.exec(line.text)?.groups;
    if (!g) {
      const long = LONG_NAME.exec(line.text)?.groups;
      if (!long) return null;
      return this.readBody(lines, at, this.declare(line, long), long.body ?? '', /"\s*$/);
    }
    const kind = g.keyword && kindOfKeyword(g.keyword);
    // ポートは、囲みの縁にしか付かない
    if ((kind === 'port' || kind === 'portout') && this.parent === null) return null;
    if (g.open && !new RegExp(`^(?:${GROUPS})$`, 'i').test(g.keyword ?? '')) return null;
    const draft = this.declare(line, g);
    if (g.open) this.open.push({ id: draft.id, line });
    return g.body === undefined ? at + 1 : this.readBody(lines, at, draft, g.body, /\]\s*$/);
  }

  /** 1 つの文を読み、次に読む行の番号を返す。 */
  readStatement(lines: readonly Line[], at: number): number {
    const line = lines[at] as Line;
    const { text } = line;
    if (text.trim() === '') return at + 1;
    // 途方もなく長い行は、読むのに時間がかかるので図にしない
    if (text.length > MAX_LINE) {
      this.readUnknown(line);
      return at + 1;
    }
    const direction = DIRECTION_LINE.exec(text)?.[1];
    if (direction) this.direction = direction.startsWith('left') ? 'LR' : 'TB';
    if (direction || IGNORED.test(text)) return at + 1;
    if (NOTE.test(text)) return this.readNote(lines, at);
    if (OTHERS.test(text)) {
      this.skip(line, 'そのほか');
      return this.skipBlock(lines, at, unknownRawBlock(text));
    }
    const raw = knownRawBlock(text);
    if (raw) return this.skipBlock(lines, at, raw);
    const unnamed = UNNAMED.exec(text)?.groups?.keyword;
    if (unnamed) {
      // ほかの名前とは重ならない
      const group = this.find(`\n${line.number}`, line);
      Object.assign(group, { kind: kindOfKeyword(unnamed), label: [] });
      this.hasComponent ||= unnamed.toLowerCase() !== 'package';
      this.open.push({ id: group.id, line });
      return at + 1;
    }
    if (TOGETHER.test(text)) {
      this.open.push({ id: null, line });
      return at + 1;
    }
    if (CLOSE.test(text) && this.open.length > 0) {
      const { id } = this.open.pop() ?? {};
      const group = id ? this.drafts.get(id) : undefined;
      if (group) group.endLine = Math.max(group.endLine, line.number);
      return at + 1;
    }
    const next = this.readElement(lines, at);
    if (next !== null) return next;
    const link = LINK.exec(text);
    if (link) {
      if (!this.readNoteLink(line, link)) this.readLink(line, link);
      return at + 1;
    }
    this.readUnknown(line);
    return this.skipBlock(lines, at, unknownRawBlock(text));
  }

  read(lines: readonly Line[]): ComponentRead {
    for (let i = 0; i < lines.length; ) i = this.readStatement(lines, i);
    for (const { line } of this.open) this.skip(line, '読めない行');
    const { direction, links, notes, undrawn, unknown, hasComponent } = this;
    const drafts = [...this.drafts.values()];
    // PlantUML は、名前だけの端を、アクターやユースケースがあればアクター、なければ丸とみなす
    const isUsecase = drafts.some((d) => d.kind === 'actor' || d.kind === 'usecase');
    undrawn.sort((a, b) => a.line - b.line);
    return {
      direction,
      elements: drafts.map((d) => ({ ...d, kind: d.kind ?? (isUsecase ? 'actor' : 'interface') })),
      ...{ links, notes, undrawn, unknown, hasComponent },
    };
  }
}

// @trace SPEC-COMP-002 SPEC-COMP-003 SPEC-COMP-004 SPEC-COMP-008
/** コンポーネント図として読む。読めない行があっても止まらない。 */
export const readComponent = (lines: readonly Line[]): ComponentRead => new Reader().read(lines);
