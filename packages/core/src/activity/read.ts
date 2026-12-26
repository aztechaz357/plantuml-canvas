import type { Line } from '../lines.ts';
import { knownRawBlock, type RawBlock, unknownRawBlock } from '../parser/raw-blocks.ts';
import { textLines } from '../sequence/text.ts';
import type {
  ActionShape,
  ActivityArrow,
  ActivityBody,
  ActivityBranch,
  ActivityIR,
  ActivityLane,
  ActivityNote,
  ActivityStep,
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
type Step = Omit<ActivityStep, 'notes'> & { readonly notes: ActivityNote[] };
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
type Open = { readonly step: { endLine: number } & Shape; body: Body };

const linesOf = (written: string | undefined) => (written?.trim() ? textLines(written) : []);
const execFirst = (all: readonly RegExp[], text: string) =>
  all.reduce<RegExpExecArray | null>((found, r) => found ?? r.exec(text), null);
const emptyBody = (): Body => ({ steps: [], tail: null });

/** `条件) is (文` を、`word` の所で分ける。 */
function splitTest(rest: string, words: string): [string, string | undefined] {
  const found = new RegExp(`^(.*?)\\)\\s*(?:${words})\\s*\\((.*)$`, 'is').exec(rest);
  return found ? [found[1] ?? '', found[2]] : [rest, undefined];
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
    const step = { line: line.number, endLine, lane, arrow, notes: [], ...shape };
    this.arrow = null;
    this.body.steps.push(step as unknown as Step);
    this.last = step as unknown as Step;
    return step;
  }

  start(line: Line, endLine: number, shape: Shape, body: Body) {
    this.open.push({ step: this.add(line, endLine, shape), body });
    this.last = null;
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
    this.last = closed.step as unknown as Step;
  }

  /** いちばん内側で開いているものが、`kinds` のどれかなら返す。 */
  inside<K extends Shape['kind']>(...kinds: readonly K[]) {
    const open = this.open.at(-1);
    return open && (kinds as readonly string[]).includes(open.step.kind)
      ? (open as { step: { endLine: number } & Extract<Shape, { kind: K }>; body: Body })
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
    this.undrawn.push({ line: line.number, what: '読めない行' });
    return at + 1;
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
        return { lines, mark: found[2] ?? '', next: i + 1, endLine: line.number };
      }
    }
    return null;
  }

  // @trace SPEC-ACT-002
  readAction(at: number): number | null {
    const line = this.lines[at] as Line;
    const list = LIST.exec(line.text);
    if (list) {
      this.add(line, line.number, { kind: 'action', text: linesOf(list[1]), shape: ';' });
      return at + 1;
    }
    const [, written] = ACTION.exec(line.text) ?? [];
    if (written === undefined) return null;
    const read = this.textUntil(at, written, ACTION_END);
    if (!read) return this.readUnknown(at);
    this.hasActivity = true;
    const shape = read.mark as ActionShape;
    this.add(line, read.endLine, { kind: 'action', text: read.lines, shape });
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
    this.arrow = {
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
      const [test, label] = splitTest((first ?? again)?.groups?.rest ?? '', 'then|is|equals');
      const found = branch(textLines(test), linesOf(label), again?.groups?.lead);
      if (first) {
        this.hasActivity = true;
        const endLine = (this.lines[next - 1] as Line).number;
        this.start(line, endLine, { kind: 'if', branches: [found] }, found.body);
        return next;
      }
      if (inside?.step.branches.at(-1)?.test == null) return this.readUnknown(at);
      this.nextBranch(inside, found);
      return next;
    }
    const other = ELSE.exec(line.text);
    if (other && inside?.step.branches.at(-1)?.test != null) {
      this.nextBranch(inside, branch(null, linesOf(other[1])));
      return at + 1;
    }
    if (!END_IF.test(line.text) || !inside) return null;
    this.close(line);
    return at + 1;
  }

  nextBranch<B extends { body: Body }>(open: { step: { branches: B[] }; body: Body }, branch: B) {
    this.closeBody();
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
      this.start(line, line.number, shape, emptyBody());
      return at + 1;
    }
    const inside = this.inside('switch');
    if (!inside) return null;
    const [, label] = CASE.exec(line.text) ?? [];
    if (label !== undefined)
      this.nextBranch(inside, { line: line.number, label: linesOf(label), body: emptyBody() });
    else if (END_SWITCH.test(line.text)) this.close(line);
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
      this.close(line);
      return at + 1;
    }
    const [, written] = WHILE.exec(text) ?? [];
    if (written !== undefined) {
      this.hasActivity = true;
      const [test, yes] = splitTest(written, 'is|equals');
      const shape = { kind: 'while', ...loop(), test: textLines(test), yes: linesOf(yes) } as const;
      this.start(line, line.number, shape, shape.body);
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
      this.start(line, read?.endLine ?? line.number, shape, shape.body);
      return read?.next ?? at + 1;
    }
    const inWhile = this.inside('while');
    const end = inWhile && END_WHILE.exec(text);
    if (end) {
      inWhile.step.no = linesOf(end[1]);
      this.close(line);
      return at + 1;
    }
    const [, back] = BACKWARD.exec(text) ?? [];
    const inside = inWhile ?? inRepeat;
    if (back === undefined || !inside) return null;
    const read = this.textUntil(at, back, ACTION_END);
    if (!read) return this.readUnknown(at);
    inside.step.backward = read.lines;
    return read.next;
  }

  // @trace SPEC-ACT-005
  readFork(at: number): number | null {
    const line = this.lines[at] as Line;
    const kind = FORK.exec(line.text)?.[1]?.toLowerCase() as 'fork' | 'split' | undefined;
    if (kind) {
      this.hasActivity = true;
      const body = emptyBody();
      this.start(line, line.number, { kind, bodies: [body], isMerge: false, label: [] }, body);
      return at + 1;
    }
    const inside = this.inside('fork', 'split');
    if (!inside) return null;
    if (AGAIN.exec(line.text)?.[1]?.toLowerCase() === inside.step.kind) {
      this.closeBody();
      inside.body = emptyBody();
      inside.step.bodies.push(inside.body);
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
      this.start(line, line.number, shape, body);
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
      this.undrawn.push({ line: line.number, what: 'そのほか' });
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
