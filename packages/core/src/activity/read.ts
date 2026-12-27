import type { Line } from '../lines.ts';
import { knownRawBlock, type RawBlock, unknownRawBlock } from '../parser/raw-blocks.ts';
import { textLines } from '../sequence/text.ts';
import type {
  ActionShape,
  ActivityArrow,
  ActivityBody,
  ActivityBranch,
  ActivityHead,
  ActivityIR,
  ActivityLane,
  ActivityNote,
  ActivityStep,
  TextPlace,
  UndrawnActivity,
} from './ir.ts';

const MAX_LINE = 5000;
/** 何行にもわたる条件の、行数の上限 */
const MAX_TEST_LINES = 30;
const COLOR = '(?:#[^\\s:;()]+:)?';
const ACTION = /^\s*(?:#[^\s:;]+)?:(.*)$/;
const ACTION_END = [/^(.*)([;|<>/\]}])\s*<<[^<>]*>>\s*$/, /^(.*)([;|<>/\]}])\s*$/] as const;
const ARROW_END = [/^(.*);\s*$/] as const;
const LIST = /^\s*-(.*)$/;
const ARROW = /^\s*-(?:\[(?<style>[^\]]*)\]-)?>(?<text>.*)$/;
const POINT = /^\s*(start|stop|end|kill|detach|break)\s*;?\s*$/i;
const CONNECTOR = /^\s*(?:#[^\s:;()]+:)?\((\S)\)\s*$/;
const LANE = /^\s*\|(?:#[^|]*\|)?(?<name>[^|]+)\|(?:(?<label>[^|]+)(?<close>\|)?)?\s*$/;
const NOTE =
  /^\s*(?:floating\s+)?note(?:\s+(?<side>left|right))?\s*(?:#[^\s:]+\s*)?(?::(?<text>.*))?$/i;
const IF = new RegExp(`^\\s*${COLOR}if\\s*\\((?<rest>.*)\\)\\s*(?:then)?\\s*;?\\s*$`, 'is');
const IF_START = new RegExp(`^\\s*${COLOR}(?:\\([^()]*\\)\\s*)?(?:else\\s*)?if\\s*\\(`, 'i');
const ELSE_IF = new RegExp(
  `^\\s*${COLOR}(?:\\((?<lead>[^()]*)\\)\\s*)?else\\s*if\\s*\\((?<rest>.*)\\)\\s*(?:then)?\\s*;?\\s*$`,
  'is',
);
const ELSE = /^\s*else\s*(?:\((.*)\))?\s*;?\s*$/i;
const END_IF = /^\s*end\s*if\s*;?\s*$/i;
const SWITCH = new RegExp(`^\\s*${COLOR}switch\\s*\\((.*)\\)\\s*;?\\s*$`, 'i');
const CASE = /^\s*case\s*\((.*)\)\s*;?\s*$/i;
const END_SWITCH = /^\s*end\s*switch\s*;?\s*$/i;
const WHILE = new RegExp(`^\\s*${COLOR}while\\s*\\((.*)\\)\\s*;?\\s*$`, 'i');
const END_WHILE = /^\s*end\s*while\s*(?:\((.*)\))?\s*;?\s*$/i;
const REPEAT = /^\s*repeat\s*;?\s*$/i;
const REPEAT_ACTION = /^\s*repeat\s*:(.*)$/i;
const REPEAT_WHILE = /^\s*repeat\s*while\s*(?:\((.*)\))?\s*(?:->\s*(.*?))?;?\s*$/i;
const BACKWARD = /^\s*backward\s*:(.*)$/i;
const FORK = /^\s*(fork|split)\s*;?\s*$/i;
const AGAIN = /^\s*(fork|split)\s*again\s*;?\s*$/i;
const END_FORK = /^\s*end\s*(fork|split|merge)\s*(\{.*\})?\s*;?\s*$/i;
const GROUP =
  /^\s*(?<kind>partition|group|package|rectangle|card)\s+(?:#\S+\s+)?(?:"(?<quoted>[^"]+)"|(?<label>[^"{]+?))\s*(?:#[^\s{]+\s*)?(?<open>\{)?\s*$/i;
const END_GROUP = /^\s*(?:\}|end\s*group)\s*$/i;
/** 図には出さない、アクティビティ図の文 */
const OTHERS = /^\s*(?:goto|label)\s+\S/i;
/** 図の中身には関わらない設定 */
const IGNORED = /^\s*(?:hide|show|scale)\s/i;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Body = { readonly steps: Step[]; tail: ActivityArrow | null };
type Place = {
  isClosed: boolean;
  endLane: number;
  readonly heads: ActivityHead[];
  readonly texts: Record<string, TextPlace | null>;
};
type Step = Omit<ActivityStep, 'notes' | 'place'> & {
  readonly notes: ActivityNote[];
  readonly place: Place;
};
type Branch = Omit<Mutable<ActivityBranch>, 'body'> & { body: Body };
type Shape =
  | { kind: 'if'; branches: Branch[] }
  | { kind: 'switch'; test: readonly string[]; branches: Omit<Branch, 'test' | 'lead'>[] }
  | (Loop & { kind: 'while'; test: readonly string[] })
  | (Loop & { kind: 'repeat'; test: readonly string[] | null; first: readonly string[] | null })
  | { kind: 'fork' | 'split'; bodies: Body[]; isMerge: boolean; label: readonly string[] }
  | { kind: 'group'; label: readonly string[]; body: Body };
type Loop = {
  yes: readonly string[];
  no: readonly string[];
  body: Body;
  backward: readonly string[] | null;
};
/** まだ閉じていないもの。`body` は、今読んでいる並び */
type Open = { readonly step: { endLine: number; readonly place: Place } & Shape; body: Body };

const linesOf = (written: string | undefined) => (written?.trim() ? textLines(written) : []);
const execFirst = (all: readonly RegExp[], text: string) =>
  all.reduce<RegExpExecArray | null>((found, r) => found ?? r.exec(text), null);
const emptyBody = (): Body => ({ steps: [], tail: null });

/** 行の中の範囲。両端の空白は除く */
type Span = readonly [number, number];
type PlaceOptions = Partial<Pick<TextPlace, 'open' | 'close'>> & { readonly clear?: Span };

/** 行の `span` にある文。`clear` があれば、なくせる */
function placeIn(line: Line, [from, to]: Span, { clear, ...marks }: PlaceOptions = {}): TextPlace {
  const text = line.text.slice(from, to);
  const start = line.start + from + (text.length - text.trimStart().length);
  const written = text.trim();
  return {
    range: { start, end: start + written.length },
    ...{ written, open: '', close: '', ...marks },
    clear: clear ? { start: line.start + clear[0], end: line.start + clear[1] } : null,
  };
}

/** まだ書いていない文を、行の `at` に書く所 */
function emptyPlace({ start }: Line, at: number, open: string, close = ')'): TextPlace {
  const range = { start: start + at, end: start + at };
  return { range, written: null, open, close, clear: null };
}

/** 行の `from` から始まる `条件) is (文` の、条件と文の場所。`word` は、まだない文を足すときの語 */
function testPlaces(line: Line, from: number, rest: string, words: string, word: string) {
  const [test, label] = splitTest(rest, words);
  const after = from + test.length + 1;
  const place = placeIn(line, [from, from + test.length]);
  if (label === undefined) {
    const then = /^\s*then/i.exec(line.text.slice(after))?.[0].length;
    const own = then ? emptyPlace(line, after + then, ' (') : emptyPlace(line, after, ` ${word} (`);
    return { test: place, label: own };
  }
  const end = from + rest.length;
  const start = end - label.length;
  // `then` は、文がなくても残す
  const kept = /^\s*then/i.exec(line.text.slice(after, start))?.[0].length ?? 0;
  const clear = [after + kept, end + 1] as const;
  return { test: place, label: placeIn(line, [start, end], { clear }) };
}

/** `else (文)` のように、語の後ろに括弧で書く文の場所 */
function trailingPlace(line: Line, word: RegExp, text: string | undefined): TextPlace {
  const at = word.exec(line.text)?.[0].length ?? line.text.length;
  if (text === undefined) return emptyPlace(line, at, ' (');
  const start = line.text.indexOf('(', at) + 1;
  const end = start + text.length;
  return placeIn(line, [start, end], { clear: [at, end + 1] });
}

/** `条件) is (文` を、`word` の所で分ける。 */
function splitTest(rest: string, words: string): [string, string | undefined] {
  const found = new RegExp(`^(.*?)\\)\\s*(?:${words})\\s*\\((.*)$`, 'is').exec(rest);
  return found ? [found[1] ?? '', found[2]] : [rest, undefined];
}

/** `repeat while (条件) is (はい) not (いいえ)` の、文の場所 */
function repeatPlaces(line: Line, [, written, arrow]: RegExpExecArray) {
  const from = line.text.indexOf('(') + 1;
  if (written === undefined) {
    const at = /^\s*repeat\s*while/i.exec(line.text)?.[0].length ?? 0;
    return { test: emptyPlace(line, at, ' ('), yes: null, no: null };
  }
  const [rest, not] = splitTest(written, 'not');
  const { test, label: yes } = testPlaces(line, from, rest, 'is|equals', 'is');
  const [after, end] = [from + rest.length + 1, from + written.length];
  if (not !== undefined)
    return { test, yes, no: placeIn(line, [end - not.length, end], { clear: [after, end + 1] }) };
  if (arrow === undefined) return { test, yes, no: emptyPlace(line, after, ' not (') };
  const at = line.text.indexOf('->', after) + 2;
  const clear = [after, line.text.trimEnd().length] as const;
  return {
    test,
    yes,
    no: placeIn(line, [at, at + line.text.slice(at).replace(/;?\s*$/, '').length], { clear }),
  };
}

function styleOf(written = ''): ActivityArrow['style'] {
  const style = /\b(dashed|dotted|hidden)\b/i.exec(written)?.[1]?.toLowerCase();
  return (style as ActivityArrow['style'] | undefined) ?? 'solid';
}

export type ActivityRead = ActivityIR & {
  /** `start` や `:処理;` など、アクティビティ図にしかない書き方がある */
  readonly hasActivity: boolean;
  readonly unknown: readonly Line[];
};

class Reader {
  readonly root = emptyBody();
  readonly open: Open[] = [];
  readonly lanes: ActivityLane[] = [];
  readonly undrawn: UndrawnActivity[] = [];
  readonly unknown: Line[] = [];
  readonly lines: readonly Line[];
  lane = 0;
  arrow: ActivityArrow | null = null;
  /** すぐ前に読んだもの。メモが付く */
  last: Step | null = null;
  hasActivity = false;

  constructor(lines: readonly Line[]) {
    this.lines = lines;
  }

  get body(): Body {
    return this.open.at(-1)?.body ?? this.root;
  }

  add<T extends object>(line: Line, endLine: number, shape: T) {
    const { lane, arrow } = this;
    const place: Place = { isClosed: true, endLane: lane, heads: [], texts: {} };
    const step = { line: line.number, endLine, lane, arrow, notes: [], place, ...shape };
    this.arrow = null;
    this.body.steps.push(step as unknown as Step);
    this.last = step as unknown as Step;
    return step;
  }

  start(line: Line, endLine: number, shape: Shape, body: Body) {
    const step = this.add(line, endLine, shape);
    step.place.isClosed = false;
    this.open.push({ step, body });
    this.last = null;
    return step.place;
  }

  /** 並びの始まり */
  head(line: Line, endLine = line.number): ActivityHead {
    return { line: line.number, endLine, lane: this.lane };
  }

  /** 今読んでいる並びを終える。 */
  closeBody() {
    this.body.tail = this.arrow;
    this.arrow = null;
    this.last = null;
  }

  close({ number }: Line) {
    this.closeBody();
    const closed = this.open.pop();
    if (!closed) return;
    closed.step.endLine = number;
    closed.step.place.isClosed = true;
    closed.step.place.endLane = this.lane;
    this.last = closed.step as unknown as Step;
  }

  /** いちばん内側で開いているものが、`kinds` のどれかなら返す。 */
  inside<K extends Shape['kind']>(...kinds: readonly K[]) {
    const open = this.open.at(-1);
    return open && (kinds as readonly string[]).includes(open.step.kind)
      ? (open as {
          step: { endLine: number; place: Place } & Extract<Shape, { kind: K }>;
          body: Body;
        })
      : null;
  }

  skipBlock(at: number, block: RawBlock): number {
    if (!block.isEnd) return at + 1;
    const { isEnd } = block;
    const found = this.lines.findIndex((l, i) => i > at && isEnd(l.text));
    return found < 0 ? this.lines.length : found + 1;
  }

  // @trace SPEC-ACT-008
  readUnknown(at: number): number {
    const line = this.lines[at] as Line;
    this.unknown.push(line);
    this.undrawn.push({ line: line.number, what: 'unreadable' });
    return at + 1;
  }

  /** `at` 行の終わりの `size` 文字から、`last` 行の `length` 文字までの文の場所 */
  blockPlace(at: number, last: number, size: number, length: number): TextPlace {
    const [line, end] = [this.lines[at] as Line, this.lines[last] as Line];
    const from = line.text.length - size;
    if (at === last) return placeIn(line, [from, from + length]);
    const texts = [line.text.slice(from), ...this.lines.slice(at + 1, last).map((l) => l.text)];
    return {
      range: { start: line.start + from, end: end.start + length },
      written: [...texts, end.text.slice(0, length)].map((t) => t.trim()).join('\\n'),
      ...{ open: '', close: '', clear: null },
    };
  }

  /** 終わりの印のある行まで続く文。なければ `null` */
  textUntil(at: number, first: string, ends: readonly RegExp[]) {
    const texts: string[] = [];
    for (let i = at; i < this.lines.length; i++) {
      const line = this.lines[i] as Line;
      const text = i === at ? first : line.text;
      const found = text.length > MAX_LINE ? null : execFirst(ends, text);
      texts.push(found ? (found[1] ?? '') : text);
      if (found) {
        const lines = texts.flatMap((t) => textLines(t));
        const place = this.blockPlace(at, i, first.length, found[1]?.length ?? 0);
        return { lines, mark: found[2] ?? '', next: i + 1, endLine: line.number, place };
      }
    }
    return null;
  }

  // @trace SPEC-ACT-002
  readAction(at: number): number | null {
    const line = this.lines[at] as Line;
    const list = LIST.exec(line.text);
    if (list) {
      const step = this.add(line, line.number, {
        ...{ kind: 'action', text: linesOf(list[1]), shape: ';' },
      });
      const { length } = line.text;
      step.place.texts.text = list[1]?.trim()
        ? placeIn(line, [length - list[1].length, length])
        : emptyPlace(line, length, ' ', '');
      return at + 1;
    }
    const [, written] = ACTION.exec(line.text) ?? [];
    if (written === undefined) return null;
    const read = this.textUntil(at, written, ACTION_END);
    if (!read) return this.readUnknown(at);
    this.hasActivity = true;
    const shape = read.mark as ActionShape;
    const step = this.add(line, read.endLine, { kind: 'action', text: read.lines, shape });
    step.place.texts.text = read.place;
    return read.next;
  }

  // @trace SPEC-ACT-003
  readArrow(at: number): number | null {
    const line = this.lines[at] as Line;
    const match = ARROW.exec(line.text);
    if (!match) return null;
    const { style, text = '' } = match.groups ?? {};
    const read = text.trim() === '' ? null : this.textUntil(at, text, ARROW_END);
    if (text.trim() !== '' && !read) return this.readUnknown(at);
    const from = line.text.length - text.length;
    const last = this.lines[(read?.next ?? at + 1) - 1] as Line;
    const written = read && {
      ...read.place,
      clear: { start: line.start + from, end: last.start + last.text.trimEnd().length },
    };
    this.arrow = {
      place: written ?? emptyPlace(line, from, ' ', ';'),
      ...{ line: line.number, endLine: read?.endLine ?? line.number },
      ...{ text: read?.lines ?? [], style: styleOf(style) },
    };
    return read?.next ?? at + 1;
  }

  // @trace SPEC-ACT-007
  readNote(at: number): number | null {
    const line = this.lines[at] as Line;
    const match = NOTE.exec(line.text);
    if (!match) return null;
    const { side, text } = match.groups ?? {};
    let next = at + 1;
    let lines = linesOf(text);
    if (text === undefined) {
      const end = this.lines.findIndex((l, i) => i > at && /^\s*end\s*note\s*$/i.test(l.text));
      if (end < 0) {
        this.readUnknown(at);
        return this.lines.length;
      }
      next = end + 1;
      lines = this.lines.slice(at + 1, end).flatMap((l) => textLines(l.text));
    }
    const endLine = this.lines[next - 1]?.number ?? line.number;
    if (this.last)
      this.last.notes.push({
        ...{ line: line.number, endLine, text: lines },
        side: side?.toLowerCase() === 'right' ? 'right' : 'left',
      });
    else {
      this.add(line, endLine, { kind: 'note', text: lines });
      this.last = null;
    }
    return next;
  }

  // @trace SPEC-ACT-006
  readLane(at: number): number | null {
    const line = this.lines[at] as Line;
    const match = LANE.exec(line.text);
    if (!match) return null;
    // PlantUML も、はじめの処理より前にレーンがなければエラーにする
    if (this.lanes.length === 0 && this.root.steps.length > 0) return this.readUnknown(at);
    this.hasActivity = true;
    const { name = '', label, close } = match.groups ?? {};
    // 右も `|` で閉じると、2 つ目が名前になる
    const key = (close ? (label ?? name) : name).trim();
    const found = this.lanes.findIndex((l) => l.name === key);
    this.lane = found < 0 ? this.lanes.length : found;
    if (found < 0) this.lanes.push({ name: key, label: textLines(label ?? name) });
    return at + 1;
  }

  // @trace SPEC-ACT-004
  readIf(at: number): number | null {
    const line = this.lines[at] as Line;
    let { text } = line;
    let next = at + 1;
    const isWhole = () => IF.test(text) || ELSE_IF.test(text);
    if (IF_START.test(text))
      for (; next < this.lines.length && next - at < MAX_TEST_LINES && !isWhole(); next++) {
        text += `\\n${(this.lines[next] as Line).text}`;
      }
    if (text.length > MAX_LINE) return null;
    const again = ELSE_IF.exec(text);
    const first = again ? null : IF.exec(text);
    const inside = this.inside('if');
    const branch = (
      test: readonly string[] | null,
      label: readonly string[],
      lead = '',
    ): Branch => ({
      ...{ line: line.number, lead: linesOf(lead), test, label, body: emptyBody() },
    });
    if (first || again) {
      const lastLine = (this.lines[next - 1] as Line).number;
      const [test, label] = splitTest((first ?? again)?.groups?.rest ?? '', 'then|is|equals');
      const found = branch(textLines(test), linesOf(label), again?.groups?.lead);
      if (first) {
        this.hasActivity = true;
        const shape: Shape = { kind: 'if', branches: [found] };
        const place = this.start(line, lastLine, shape, found.body);
        place.heads.push(this.head(line, lastLine));
        Object.assign(place.texts, this.ifPlaces(line, lastLine, 0));
        return next;
      }
      if (inside?.step.branches.at(-1)?.test == null) return this.readUnknown(at);
      this.nextBranch(inside, found, this.head(line, lastLine));
      const { place, branches } = inside.step;
      Object.assign(place.texts, this.ifPlaces(line, lastLine, branches.length - 1));
      return next;
    }
    const other = ELSE.exec(line.text);
    if (other && inside?.step.branches.at(-1)?.test != null) {
      this.nextBranch(inside, branch(null, linesOf(other[1])), this.head(line));
      const { place, branches } = inside.step;
      place.texts[`label${branches.length - 1}`] = trailingPlace(line, /^\s*else/i, other[1]);
      return at + 1;
    }
    if (!END_IF.test(line.text) || !inside) return null;
    this.close(line);
    return at + 1;
  }

  /** `if` か `elseif` の行の、条件と枝の文の場所。何行にも書いたものは、変えられない */
  ifPlaces(line: Line, endLine: number, index: number): Record<string, TextPlace | null> {
    const keys = [`test${index}`, `label${index}`] as const;
    if (endLine !== line.number)
      return { [keys[0]]: null, [keys[1]]: null, [`lead${index}`]: null };
    const [isElse, r] = index > 0 ? [true, ELSE_IF] : [false, IF];
    const { rest = '', lead } = r.exec(line.text)?.groups ?? {};
    const word = /(?:else\s*)?if\s*\(/gi;
    if (lead !== undefined) word.lastIndex = line.text.indexOf('(') + lead.length + 2;
    const at = word.exec(line.text);
    if (!at) return {};
    const { test, label } = testPlaces(
      ...([line, at.index + at[0].length, rest, 'then|is|equals', 'then'] as const),
    );
    if (!isElse) return { [keys[0]]: test, [keys[1]]: label };
    const start = line.text.indexOf('(') + 1;
    const own =
      lead === undefined
        ? emptyPlace(line, at.index, '(', ') ')
        : placeIn(line, [start, start + lead.length], { clear: [start - 1, at.index] });
    return { [keys[0]]: test, [keys[1]]: label, [`lead${index}`]: own };
  }

  nextBranch<B extends { body: Body }>(
    open: { step: { branches: B[]; place: Place }; body: Body },
    branch: B,
    head: ActivityHead,
  ) {
    this.closeBody();
    open.step.place.heads.push(head);
    open.step.branches.push(branch);
    open.body = branch.body;
  }

  // @trace SPEC-ACT-004
  readSwitch(at: number): number | null {
    const line = this.lines[at] as Line;
    const [, test] = SWITCH.exec(line.text) ?? [];
    if (test !== undefined) {
      this.hasActivity = true;
      // はじめの `case` までに処理があれば、図に出せない
      const shape: Shape = { kind: 'switch', test: textLines(test), branches: [] };
      const { texts } = this.start(line, line.number, shape, emptyBody());
      const from = line.text.indexOf('(') + 1;
      texts.test = placeIn(line, [from, from + test.length]);
      return at + 1;
    }
    const inside = this.inside('switch');
    if (!inside) return null;
    const [, label] = CASE.exec(line.text) ?? [];
    if (label !== undefined) {
      const branch = { line: line.number, label: linesOf(label), body: emptyBody() };
      this.nextBranch(inside, branch, this.head(line));
      const from = line.text.indexOf('(') + 1;
      const { place, branches } = inside.step;
      place.texts[`label${branches.length - 1}`] = placeIn(line, [from, from + label.length]);
    } else if (END_SWITCH.test(line.text)) this.close(line);
    else if (inside.step.branches.length === 0 && !knownRawBlock(line.text) && line.text.trim())
      return this.readUnknown(at);
    else return null;
    return at + 1;
  }

  // @trace SPEC-ACT-004
  readLoop(at: number): number | null {
    const line = this.lines[at] as Line;
    const { text } = line;
    const loop = (): Loop => ({ yes: [], no: [], body: emptyBody(), backward: null });
    const again = REPEAT_WHILE.exec(text);
    const inRepeat = this.inside('repeat');
    if (again && inRepeat) {
      const [rest, no] = splitTest(again[1] ?? '', 'not');
      const [test, yes] = splitTest(rest, 'is|equals');
      inRepeat.step.test = linesOf(test);
      inRepeat.step.yes = linesOf(yes);
      inRepeat.step.no = linesOf(no ?? again[2]);
      Object.assign(inRepeat.step.place.texts, repeatPlaces(line, again));
      this.close(line);
      return at + 1;
    }
    const [, written] = WHILE.exec(text) ?? [];
    if (written !== undefined) {
      this.hasActivity = true;
      const [test, yes] = splitTest(written, 'is|equals');
      const shape = { kind: 'while', ...loop(), test: textLines(test), yes: linesOf(yes) } as const;
      const { heads, texts } = this.start(line, line.number, shape, shape.body);
      heads.push(this.head(line));
      const from = line.text.indexOf('(') + 1;
      const places = testPlaces(line, from, written, 'is|equals', 'is');
      Object.assign(texts, { test: places.test, yes: places.label });
      return at + 1;
    }
    const [, first] = REPEAT_ACTION.exec(text) ?? [];
    if (REPEAT.test(text) || first !== undefined) {
      const read = first === undefined ? null : this.textUntil(at, first, ACTION_END);
      if (first !== undefined && !read) return this.readUnknown(at);
      this.hasActivity = true;
      const shape = {
        ...({ kind: 'repeat', ...loop(), test: null } as const),
        first: read?.lines ?? null,
      };
      const endLine = read?.endLine ?? line.number;
      const { heads, texts } = this.start(line, endLine, shape, shape.body);
      heads.push(this.head(line, endLine));
      if (read) texts.first = read.place;
      return read?.next ?? at + 1;
    }
    const inWhile = this.inside('while');
    const end = inWhile && END_WHILE.exec(text);
    if (end) {
      inWhile.step.no = linesOf(end[1]);
      inWhile.step.place.texts.no = trailingPlace(line, /^\s*end\s*while/i, end[1]);
      this.close(line);
      return at + 1;
    }
    const [, back] = BACKWARD.exec(text) ?? [];
    const inside = inWhile ?? inRepeat;
    if (back === undefined || !inside) return null;
    const read = this.textUntil(at, back, ACTION_END);
    if (!read) return this.readUnknown(at);
    inside.step.backward = read.lines;
    inside.step.place.texts.backward = read.place;
    return read.next;
  }

  // @trace SPEC-ACT-005
  readFork(at: number): number | null {
    const line = this.lines[at] as Line;
    const kind = FORK.exec(line.text)?.[1]?.toLowerCase() as 'fork' | 'split' | undefined;
    if (kind) {
      this.hasActivity = true;
      const body = emptyBody();
      const shape: Shape = { kind, bodies: [body], isMerge: false, label: [] };
      this.start(line, line.number, shape, body).heads.push(this.head(line));
      return at + 1;
    }
    const inside = this.inside('fork', 'split');
    if (!inside) return null;
    if (AGAIN.exec(line.text)?.[1]?.toLowerCase() === inside.step.kind) {
      this.closeBody();
      inside.body = emptyBody();
      inside.step.bodies.push(inside.body);
      inside.step.place.heads.push(this.head(line));
      return at + 1;
    }
    const [, word, label] = END_FORK.exec(line.text) ?? [];
    const isMerge = word?.toLowerCase() === 'merge';
    if (!word || (!isMerge && word.toLowerCase() !== inside.step.kind)) return null;
    inside.step.isMerge = isMerge;
    inside.step.label = linesOf(label);
    this.close(line);
    return at + 1;
  }

  // @trace SPEC-ACT-005
  readGroup(at: number): number | null {
    const line = this.lines[at] as Line;
    const { kind, quoted, label, open } = GROUP.exec(line.text)?.groups ?? {};
    // `{` のない書き方は `group` だけ
    if (kind && (open || kind.toLowerCase() === 'group')) {
      const body = emptyBody();
      const shape: Shape = { kind: 'group', label: linesOf(quoted ?? label), body };
      const { heads, texts } = this.start(line, line.number, shape, body);
      heads.push(this.head(line));
      const name = quoted ?? label ?? '';
      const from = line.text.indexOf(
        name,
        line.text.toLowerCase().indexOf(kind.toLowerCase()) + kind.length,
      );
      // 色に同じ字があると、場所を取り違える
      texts.text =
        /#/.test(line.text) && quoted === undefined
          ? null
          : placeIn(line, [from, from + name.length]);
      return at + 1;
    }
    if (!END_GROUP.test(line.text) || !this.inside('group')) return null;
    this.close(line);
    return at + 1;
  }

  readPoint(at: number): number | null {
    const line = this.lines[at] as Line;
    const kind = POINT.exec(line.text)?.[1]?.toLowerCase();
    const connector = CONNECTOR.exec(line.text)?.[1];
    if (kind) {
      if (kind === 'start' || kind === 'stop') this.hasActivity = true;
      this.add(line, line.number, { kind: kind === 'detach' ? 'kill' : kind });
    } else if (connector) this.add(line, line.number, { kind: 'connector', text: [connector] });
    else return null;
    return at + 1;
  }

  readStatement(at: number): number {
    const line = this.lines[at] as Line;
    const { text } = line;
    if (text.trim() === '' || IGNORED.test(text)) return at + 1;
    if (text.length > MAX_LINE) return this.readUnknown(at);
    const next =
      this.readSwitch(at) ??
      this.readArrow(at) ??
      this.readPoint(at) ??
      this.readAction(at) ??
      this.readIf(at) ??
      this.readLoop(at) ??
      this.readFork(at) ??
      this.readLane(at) ??
      this.readNote(at) ??
      this.readGroup(at);
    if (next !== null) return next;
    if (OTHERS.test(text)) {
      this.undrawn.push({ line: line.number, what: 'other' });
      return at + 1;
    }
    const block = knownRawBlock(text);
    if (block) return this.skipBlock(at, block);
    this.readUnknown(at);
    return this.skipBlock(at, unknownRawBlock(text));
  }

  read(): ActivityRead {
    for (let i = 0; i < this.lines.length; ) i = this.readStatement(i);
    // 書きかけで閉じていないものも、そこまでを図にする
    while (this.open.length > 0) {
      this.closeBody();
      this.open.pop();
    }
    this.root.tail ??= this.arrow;
    const { root, lanes, undrawn, unknown, hasActivity } = this;
    return { body: root as unknown as ActivityBody, lanes, undrawn, unknown, hasActivity };
  }
}

/** アクティビティ図（新しい書き方）として読む。読めない行があっても止まらない。 */
export const readActivity = (lines: readonly Line[]): ActivityRead => new Reader(lines).read();
