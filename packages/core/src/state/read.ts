import type { Range } from '../ir/graph.ts';
import type { Line } from '../lines.ts';
import { unquote } from '../names.ts';
import { knownRawBlock, type RawBlock, unknownRawBlock } from '../parser/raw-blocks.ts';
import { textLines } from '../sequence/text.ts';
import type {
  StateBlock,
  StateDeclaration,
  StateIR,
  StateKind,
  StateNode,
  StateNote,
  Transition,
  UndrawnState,
} from './ir.ts';

const MAX_LINE = 5000;
const NAME = '[\\p{L}\\p{N}_][\\p{L}\\p{M}\\p{N}_.]*';
const QUOTED = '"[^"]+"';
const STATE = new RegExp(
  `^\\s*(?:state|frame)\\s+(?:(?<label>${QUOTED})\\s+as\\s+(?<id>${NAME})|(?<id2>${NAME})\\s+as\\s+(?<label2>${QUOTED})|(?<id3>${QUOTED}|${NAME}))` +
    '(?<rest>(?:\\s*(?:<<[^<>]*>>|\\[\\[[^\\]]*\\]\\]|#[^\\s{]+))*)\\s*(?:(?<open>\\{|(?<=\\s)begin)\\s*|:(?<text>.*))?$',
  'du',
);
const END = `(?:\\[(?:\\*|H\\*?)\\]|${NAME}(?:\\[H\\*?\\])?)`;
const DIRECTION = '(?:left|right|up|down|le|ri|do|[lrud])';
const STYLE = '(?:\\[[^\\]]*\\])';
const TRANSITION = new RegExp(
  `^\\s*(?<left>${END})\\s*(?<leftMark>x(?=-)|o(?=\\s*<))?\\s*(?<leftHead><)?` +
    `(?<body>-+(?:(?:${STYLE}(?<direction>${DIRECTION})?|(?<direction2>${DIRECTION})${STYLE}?)-*)?)(?<rightHead>>)?` +
    `(?:(?<rightMark>(?<=>)o|(?<=-)x)\\s)?\\s*(?<right>${END})(?:\\s*(?:<<[^<>]*>>|#[^\\s:]+))*\\s*(?::(?<text>.*))?$`,
  'du',
);
const DESCRIPTION = new RegExp(`^\\s*(?<id>${NAME})\\s*:(?<text>.*)$`, 'du');
const CLOSE = /^\s*(?:\}|end\s?state)\s*$/;
const SPLIT = /^\s*(?:--+|\|\|+)\s*$/;
const NOTE = /^\s*(?:floating\s+)?note\b/;
const DIRECTION_LINE = /^\s*(left\s+to\s+right|top\s+to\s+bottom)\s+direction\s*$/;
const SEPARATOR = /^\s*set\s+(?:namespace)?separator\s+(\S+)\s*$/i;
/** 図の中身には関わらない設定 */
const IGNORED = /^\s*(?:hide\s+(?:empty\s+description|footbox|stereotype)|scale\s)/;
/** ほかの要素。図には出さない */
const OTHERS = /^\s*(?:json|yaml|map|hide|show|remove|restore)\s/;

const KINDS: Readonly<Record<string, StateKind>> = {
  ...{ choice: 'choice', fork: 'fork', join: 'join', start: 'start', end: 'end' },
  ...{ history: 'history', 'history*': 'deepHistory' },
  ...{ entrypoint: 'entry', inputpin: 'entry', expansioninput: 'entry' },
  ...{ exitpoint: 'exit', outputpin: 'exit', expansionoutput: 'exit' },
};
const kindOf = (rest: string): StateKind | null =>
  KINDS[/<<\s*([^<>]*?)\s*>>/.exec(rest)?.[1]?.toLowerCase() ?? ''] ?? null;

type Draft = {
  -readonly [K in keyof Omit<StateNode, 'place'>]: StateNode[K] extends readonly string[]
    ? string[]
    : StateNode[K];
} & {
  readonly place: {
    readonly names: Range[];
    readonly first: { readonly line: number; readonly text: string };
    label: Range | null;
    readonly declarations: StateDeclaration[];
    readonly descriptions: number[];
    readonly blocks: { -readonly [K in keyof StateBlock]: StateBlock[K] }[];
  };
};

/** 行の中で、名前の付いた部分の場所 */
const placeOf = (line: Line, match: RegExpExecArray, ...names: readonly string[]): Range | null => {
  for (const name of names) {
    const found = match.indices?.groups?.[name];
    if (found) return { start: line.start + found[0], end: line.start + found[1] };
  }
  return null;
};
const NOTE_STYLE = '(?:\\s*(?:<<[^<>]*>>|#[^\\s:{]+))*';
const SIDE_NOTE = new RegExp(
  '^\\s*note\\s+(?=left|right|top|bottom|on)(?:(?<side>left|right|top|bottom)\\b)?' +
    `(?:\\s*(?<=\\s)(?:of\\s+(?<of>${QUOTED}|${NAME})|(?<link>on\\s+link)))?` +
    `${NOTE_STYLE}\\s*(?::(?<text>.*)|(?<open>\\{)\\s*)?$`,
  'du',
);
const FREE_NOTE = new RegExp(
  `^\\s*note\\s+(?:"(?<text>[^"]*)"\\s+)?as\\s+(?<name>${NAME})${NOTE_STYLE}\\s*$`,
  'u',
);

export type StateRead = Omit<StateIR, 'positions'> & {
  /** `state` の宣言か `[*]` など、状態遷移図にしかない書き方がある */
  readonly hasState: boolean;
  readonly unknown: readonly Line[];
};

const linesOf = (written: string | undefined) => (written?.trim() ? textLines(written) : []);

class Reader {
  readonly drafts = new Map<string, Draft>();
  /** 点を含まない名前から、状態へ */
  readonly names = new Map<string, Draft>();
  readonly transitions: Transition[] = [];
  readonly undrawn: UndrawnState[] = [];
  readonly notes: (Omit<StateNote, 'links'> & { links: StateNote['links'][number][] })[] = [];
  /** いちばん後に作った状態。`of` のないメモが付く */
  last: Draft | null = null;
  readonly unknown: Line[] = [];
  readonly open: { readonly state: Draft; readonly line: Line }[] = [];
  direction: StateIR['direction'] = 'TB';
  separator: string | null = '.';
  hasState = false;

  skip({ number: line }: Line, what: UndrawnState['what']) {
    this.undrawn.push({ line, what });
  }

  readUnknown(line: Line) {
    this.unknown.push(line);
    this.skip(line, 'unreadable');
  }

  create(
    id: string,
    name: string,
    kind: StateKind,
    parent: Draft | null,
    first: Draft['place']['first'],
  ): Draft {
    const draft: Draft = {
      ...{ id, name, kind, label: name ? textLines(name) : [], descriptions: [] },
      parent: parent?.id ?? null,
      ...{ region: parent ? parent.regions - 1 : 0, regions: 1, isSplitSideways: false },
      place: { names: [], first, label: null, declarations: [], descriptions: [], blocks: [] },
    };
    this.drafts.set(id, draft);
    this.last = draft;
    return draft;
  }

  /** 名前の指す、もうある状態 */
  known(name: string): boolean {
    const parts = this.separator && !name.startsWith('"') ? name.split(this.separator) : [name];
    const [first, ...rest] = parts.filter(Boolean).map(unquote);
    let found = this.names.get(first ?? '');
    for (const id of rest) {
      const inner = this.names.get(id);
      found = found && (inner?.parent === found.id ? inner : this.drafts.get(`${found.id}.${id}`));
    }
    return found !== undefined;
  }

  /** 名前の指す状態。はじめて現れたら、今の所に作る。`at` は、名前を書いた位置 */
  find(name: string, line: Line, at: number): Draft {
    const scope = this.open.at(-1)?.state ?? null;
    const { separator } = this;
    const parts = separator && !name.startsWith('"') ? name.split(separator) : [name];
    let found: Draft | null = null;
    let offset = 0;
    for (const part of parts) {
      const start = at + offset;
      offset += part.length + (separator?.length ?? 0);
      if (part === '') continue;
      const id = unquote(part);
      const outer: Draft | null = found;
      const known = this.names.get(id);
      if (known && (!outer || known.parent === outer.id)) found = known;
      else {
        const key: string = outer ? `${outer.id}.${id}` : id;
        const first = { line: line.number, text: name.slice(0, start - at + part.length) };
        found = this.drafts.get(key) ?? this.create(key, id, 'state', outer ?? scope, first);
        if (!this.names.has(id)) this.names.set(id, found);
      }
      found.place.names.push({ start, end: start + part.length });
    }
    return found as Draft;
  }

  /** `[*]` や `[H]`。領域ごとに 1 つずつある。 */
  special(kind: StateKind, scope: Draft | null, line: Line): Draft {
    this.hasState = true;
    const id = `${scope?.id ?? ''}#${scope ? scope.regions - 1 : 0}#${kind}`;
    return this.drafts.get(id) ?? this.create(id, '', kind, scope, { line: line.number, text: '' });
  }

  // @trace SPEC-STATE-003
  /** 線の端。`[*]` は、線の元なら開始、先なら終了 */
  endOf(written: string, isTarget: boolean, line: Line, at: number): Draft {
    const scope = this.open.at(-1)?.state ?? null;
    if (written === '[*]') return this.special(isTarget ? 'end' : 'start', scope, line);
    const history = /\[H(\*?)\]$/.exec(written);
    if (!history) return this.find(written, line, at);
    const name = written.slice(0, history.index);
    const owner = name ? this.find(name, line, at) : scope;
    return this.special(history[1] ? 'deepHistory' : 'history', owner, line);
  }

  // @trace SPEC-STATE-002
  readState(line: Line, match: RegExpExecArray) {
    const { groups: g = {} } = match;
    this.hasState = true;
    const name = placeOf(line, match, 'id', 'id2', 'id3') as Range;
    const state = this.find(g.id ?? g.id2 ?? g.id3 ?? '', line, name.start);
    const { place } = state;
    place.declarations.push({ line: line.number, name, hasText: g.text !== undefined });
    place.label = placeOf(line, match, 'label', 'label2') ?? place.label;
    const label = g.label ?? g.label2;
    if (label) state.label = textLines(unquote(label));
    state.kind = kindOf(g.rest ?? '') ?? state.kind;
    state.descriptions.push(...linesOf(g.text));
    if (!g.open) return;
    this.open.push({ state, line });
    place.blocks.push({ region: state.regions - 1, from: line.number, to: null });
  }

  readTransition(line: Line, match: RegExpExecArray) {
    const { groups: g = {} } = match;
    const [atLeft, atRight] = ['left', 'right'].map((side) => placeOf(line, match, side)?.start);
    const isReversed = g.leftHead !== undefined;
    // 書いた順に作る。図に並ぶ順が決まるため
    const left = this.endOf(g.left ?? '', isReversed, line, atLeft ?? 0).id;
    const right = this.endOf(g.right ?? '', !isReversed, line, atRight ?? 0).id;
    const markOf = (mark: string | undefined): Transition['fromMark'] =>
      mark === undefined ? 'none' : mark === 'x' ? 'cross' : 'circle';
    const [leftMark, rightMark] = [markOf(g.leftMark), markOf(g.rightMark)];
    const styles = [...(g.body ?? '').matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]).join(',');
    // `A <-- B` は A を上に置く。`-up->` と `-left->` なら逆
    const isTurned = /^[lu]/.test(g.direction ?? g.direction2 ?? '');
    const { text } = g;
    const written = text?.trim() ?? '';
    // `:` があれば、その次から後ろ。なければ行の終わり
    const colon = placeOf(line, match, 'text')?.start;
    const end = line.start + line.text.trimEnd().length;
    const from =
      colon === undefined
        ? end
        : colon + (written ? (text?.length ?? 0) - (text?.trimStart().length ?? 0) : 0);
    const before = line.text.slice(0, (colon ?? end + 1) - 1 - line.start).trimEnd().length;
    this.transitions.push({
      written,
      place: {
        text: { start: from, end: Math.max(from, end) },
        lead: colon === undefined ? ' : ' : written ? '' : ' ',
        clear: { start: line.start + before, end },
      },
      ...{ id: `t${this.transitions.length}`, line: line.number },
      ...(isReversed
        ? { from: right, to: left, fromMark: rightMark, toMark: leftMark }
        : { from: left, to: right, fromMark: leftMark, toMark: rightMark }),
      label: linesOf(g.text),
      dotted: /\b(?:dashed|dotted)\b/.test(styles),
      isUpward: isReversed !== isTurned,
      isHidden: /\bhidden\b/.test(styles),
    });
  }

  /** `at` の行から始まる部分を飛ばし、次に読む行の番号を返す。 */
  skipBlock(lines: readonly Line[], at: number, { isEnd }: RawBlock): number {
    const text = lines[at]?.text ?? '';
    if (!isEnd || (/^\s*\/'/.test(text) && /'\//.test(text))) return at + 1;
    for (let i = at + 1; i < lines.length; i++) if (isEnd(lines[i]?.text ?? '')) return i + 1;
    this.readUnknown(lines[at] as Line);
    return lines.length;
  }

  // @trace SPEC-STATE-009
  /** メモを読み、次に読む行の番号を返す。 */
  readNote(lines: readonly Line[], at: number): number {
    const line = lines[at] as Line;
    const attached = SIDE_NOTE.exec(line.text);
    const { groups: g } = attached ?? FREE_NOTE.exec(line.text) ?? {};
    if (!g) {
      this.skip(line, 'note');
      const block = knownRawBlock(line.text.replace(/\bfloating\s+/, ''));
      return this.skipBlock(lines, at, block ?? unknownRawBlock(line.text));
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
    const scope = this.open.at(-1)?.state ?? null;
    const add = (target: StateNote['target']) =>
      this.notes.push({
        ...{ line: line.number, endLine: lines[next - 1]?.number ?? line.number, target, text },
        ...{ side: (g.side as StateNote['side'] | undefined) ?? 'right', name: g.name ?? null },
        isImplicit: attached !== null && !g.of && !g.link,
        ...{ links: [], parent: scope?.id ?? null, region: scope ? scope.regions - 1 : 0 },
      });
    if (!attached) {
      add(null);
      this.last = null;
      return next;
    }
    const isKnown = g.of === undefined || this.known(g.of);
    const state =
      g.of && isKnown ? this.find(g.of, line, placeOf(line, attached, 'of')?.start ?? 0) : null;
    const transition = this.transitions.at(-1);
    if (state) add({ kind: 'state', id: state.id });
    else if (g.link && transition) add({ kind: 'transition', id: transition.id });
    else if (!g.of && !g.link && this.last) add({ kind: 'state', id: this.last.id });
    else this.skip(line, 'note');
    return next;
  }

  /** `A --> N1` のように、浮いたメモとつなぐ線なら読む。 */
  readNoteLink(line: Line, match: RegExpExecArray): boolean {
    const [left = '', right = ''] = [match.groups?.left, match.groups?.right];
    const noteOf = (name: string) => this.notes.find((n) => n.name === name);
    const [a, b] = [noteOf(left), noteOf(right)];
    if (!a && !b) return false;
    const [note, other, side] = a ? [a, right, 'right'] : [b, left, 'left'];
    if ((a && b) || other.startsWith('[') || other.endsWith(']')) this.skip(line, 'other');
    else {
      const state = this.find(other, line, placeOf(line, match, side)?.start ?? 0);
      note?.links.push({ state: state.id, line: line.number });
    }
    return true;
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
    const separator = SEPARATOR.exec(text)?.[1];
    if (direction) this.direction = direction.startsWith('left') ? 'LR' : 'TB';
    else if (separator) this.separator = separator === 'none' ? null : separator;
    if (direction || separator || IGNORED.test(text)) return at + 1;
    if (NOTE.test(text)) return this.readNote(lines, at);
    if (OTHERS.test(text)) {
      this.skip(line, 'other');
      return this.skipBlock(lines, at, unknownRawBlock(text));
    }
    const state = STATE.exec(text);
    const transition = state ? null : TRANSITION.exec(text);
    const isOneWay =
      transition &&
      (transition.groups?.leftHead === undefined) !== (transition.groups?.rightHead === undefined);
    const description = state || isOneWay ? null : DESCRIPTION.exec(text);
    const inside = this.open.at(-1)?.state;
    if (state) this.readState(line, state);
    else if (transition && isOneWay) {
      if (!this.readNoteLink(line, transition)) this.readTransition(line, transition);
    } else if (CLOSE.test(text) && inside) {
      this.open.pop();
      const block = inside.place.blocks.at(-1);
      if (block) block.to = line.number;
    } else if (SPLIT.test(text) && inside) {
      // 向きは、はじめの 1 本で決まる
      if (inside.regions === 1) inside.isSplitSideways = text.includes('|');
      inside.regions++;
      const block = inside.place.blocks.at(-1);
      if (block) block.to = line.number;
      inside.place.blocks.push({ region: inside.regions - 1, from: line.number, to: null });
    } else {
      const block = knownRawBlock(text);
      if (block) return this.skipBlock(lines, at, block);
      if (description) {
        const at = placeOf(line, description, 'id')?.start ?? 0;
        const state = this.find(description.groups?.id ?? '', line, at);
        state.descriptions.push(...linesOf(description.groups?.text));
        state.place.descriptions.push(line.number);
      } else {
        this.readUnknown(line);
        return this.skipBlock(lines, at, unknownRawBlock(text));
      }
    }
    return at + 1;
  }

  read(lines: readonly Line[]): StateRead {
    for (let i = 0; i < lines.length; ) i = this.readStatement(lines, i);
    for (const { line } of this.open) this.skip(line, 'unreadable');
    const { direction, transitions, undrawn, notes, separator, unknown, hasState } = this;
    // 中に状態があれば、印ではなく箱で囲む
    for (const { parent } of this.drafts.values())
      if (parent !== null) (this.drafts.get(parent) as Draft).kind = 'state';
    undrawn.sort((a, b) => a.line - b.line);
    return {
      direction,
      states: [...this.drafts.values()],
      transitions,
      undrawn,
      notes,
      separator,
      unknown,
      hasState,
    };
  }
}

// @trace SPEC-STATE-002 SPEC-STATE-003 SPEC-STATE-004 SPEC-STATE-005 SPEC-STATE-006
/** 状態遷移図として読む。読めない行があっても止まらない。 */
export const readState = (lines: readonly Line[]): StateRead => new Reader().read(lines);
