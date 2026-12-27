import type { Range } from '../ir/graph.ts';
import type { Line } from '../lines.ts';
import { unquote } from '../names.ts';
import { knownRawBlock } from '../parser/raw-blocks.ts';
import { AutoNumber } from './autonumber.ts';
import type {
  Life,
  Message,
  MessageEnd,
  MessageHead,
  NoteShape,
  Participant,
  ParticipantShape,
  SequenceIR,
  SequenceItem,
  Undrawn,
} from './ir.ts';
import { textLines } from './text.ts';

const MAX_LINE = 5000;
const NAME = '(?:"[^"]+"|[\\p{L}\\p{M}\\p{N}_.@]+)';
// 空白の繰り返しを続けて並べると、長い空白で極端に遅くなるので、必ず間に文字を挟む
const NAMES = new RegExp(NAME, 'gu');
const SHAPES = 'participant|actor|boundary|control|entity|database|collections|queue';

const PARTICIPANT = new RegExp(
  `^\\s*(?<create>create\\s+)?(?<shape>${SHAPES})\\s+(?<first>${NAME})(?:\\s+as\\s+(?<second>${NAME}))?` +
    '(?<rest>(?:\\s+order\\s+-?\\d+|\\s*<<.*?>>|\\s*\\[\\[.*?\\]\\]|\\s*#[^\\s\\[]+)*)(?:\\s*(?<open>\\[))?\\s*$',
  'du',
);
const CREATE = new RegExp(`^\\s*create\\s+(?<name>${NAME})\\s*$`, 'du');
const MESSAGE = new RegExp(
  '^\\s*(?<parallel>&\\s*)?(?:\\{\\w+\\}\\s*)?' +
    `(?:(?<left>${NAME})(?:\\s+as\\s+(?<leftAs>${NAME}))?\\s*|(?<leftOut>[\\[?])\\s*)` +
    '(?<leftMark>(?<=[\\s\\[?])[ox])?(?<leftHead><<?|\\/\\/?|\\\\\\\\?)?' +
    '(?<body>-+)(?:\\[[^\\]]*\\](?<body2>-*))?' +
    '(?<rightHead>>>?|\\/\\/?|\\\\\\\\?)?(?<rightMark>[ox](?=[\\s\\]?]))?' +
    `\\s*(?:(?<right>${NAME})(?:\\s+as\\s+(?<rightAs>${NAME}))?|(?<rightOut>[\\]?]))` +
    '(?:\\s*(?<activation>(?:\\+\\+|--|\\*\\*|!!)+))?(?:\\s*#[^\\s:]+)?\\s*(?::(?<text>.*))?$',
  'du',
);
const ACTIVATION = new RegExp(
  `^\\s*(?<verb>activate|deactivate|destroy)\\s+(?<name>${NAME})(?:\\s+#\\S+){0,2}\\s*$`,
  'du',
);
const RETURN = /^\s*return\b\s*:?(?<text>.*)$/d;
const DIVIDER = /^\s*==+(?<text>.*?)=+=\s*$/;
const DELAY = /^\s*(?:\.\.\.|…)(?:(?<text>.*?)(?:\.\.\.|…))?\s*$/;
const SPACE = /^\s*\|\|(?:\||(?<height>\d+)\|\|)\s*$/;

const NOTE = new RegExp(
  '^\\s*(?<parallel>\\/\\s*)?(?<shape>[hr]?note)\\s+' +
    `(?:(?<side>left|right)(?:\\s+of\\s+(?<of>${NAME}))?|over\\s+(?<first>${NAME})(?:\\s*,\\s*(?<second>${NAME}))?|across)` +
    '(?:\\s*<<.*?>>)?(?:\\s*#[^\\s:]+)?\\s*(?::(?<text>.*))?$',
  'du',
);
const REF = new RegExp(
  `^\\s*ref(?:\\s*#\\S+)?\\s+over\\s+(?<ids>${NAME}(?:\\s*,\\s*${NAME})*)(?:\\s*#[^\\s:]+)?\\s*(?::(?<text>.*))?$`,
  'du',
);
const KINDS = 'alt|opt|loop|par2?|break|critical|group';
const COLORS = '(?:\\s*#[^\\s#]+)*';
export const FRAME = new RegExp(`^\\s*(?<kind>${KINDS})${COLORS}(?:\\s+(?<text>.*))?$`);
export const ELSE = new RegExp(`^\\s*(?:else|also)${COLORS}(?:\\s+(?<text>.*))?$`);
export const END = new RegExp(`^\\s*end(?:\\s+(?:${KINDS}))?\\s*$`);
export const BOX = /^\s*box(?<label>\s.*)?$/;
export const END_BOX = /^\s*end\s*box\s*$/;
const AUTO_ACTIVATE = /^\s*autoactivate\s+(?<state>on|off)\s*$/;
const OTHERS = /^\s*(?:newpage(?:\s.*)?|\{\w+\}\s*<->\s*\{\w+\}.*)$/;
/** 図には関わらない設定 */
const IGNORED = /^\s*(?:hide|show)\s+\S/;
/** これがあれば、PlantUML はシーケンス図として読まない */
const NOT_SEQUENCE =
  /^\s*(?:(?:left\s+to\s+right|top\s+to\s+bottom)\s+direction|allow_?mixing\b|[hr]?note\b)/i;

type Draft = {
  id: string;
  label: string[];
  shape: ParticipantShape;
  order: number;
  written: string;
  names: Range[];
  labelRange: Range | null;
  isBlock: boolean;
  shapeRange: Range | null;
  declarations: Range[];
};

/** `return` の、すぐ後 */
const returnEnd = ({ start, text }: Line) => start + text.indexOf('return') + 'return'.length;

type Name = { readonly text: string; readonly range: Range };

/** 式の、名前を付けた部分の場所 */
function rangeOf(line: Line, match: RegExpExecArray, group: string): Range | null {
  const at = match.indices?.groups?.[group];
  return at ? { start: line.start + at[0], end: line.start + at[1] } : null;
}

function nameOf(line: Line, match: RegExpExecArray, group: string): Name | undefined {
  const range = rangeOf(line, match, group);
  const text = match.groups?.[group];
  return range && text !== undefined ? { text, range } : undefined;
}

/** 文の場所。`from` は、文をなくすときに消し始める所 */
function textPlace(line: Line, text: Range | null, from: number | null, lead: string) {
  const end = line.start + line.text.trimEnd().length;
  const written = text ? line.text.slice(text.start - line.start, text.end - line.start) : '';
  if (text && written.trim() !== '') {
    const start = text.start + written.length - written.trimStart().length;
    return { range: { start, end }, lead: '', clear: { start: from ?? start, end } };
  }
  return { range: { start: end, end }, lead, clear: { start: from ?? end, end } };
}

function headOf(head: string | undefined, mark: string | undefined, isRight: boolean): MessageHead {
  if (mark === 'x') return 'cross';
  if (mark === 'o') return head ? 'arrowCircle' : 'circle';
  if (!head) return 'none';
  if (/^[<>]/.test(head)) return head.length > 1 ? 'open' : 'arrow';
  return head.startsWith('\\') === isRight ? 'upper' : 'lower';
}

/** 見出しや区切りの飾りを除いた、いくつもの行の文 */
const bodyLines = (lines: readonly Line[]) =>
  lines
    .map(({ text }) => text.trim().replace(/^=+\s*/, ''))
    .filter((text) => text !== '' && !/^(?:--+|==+|\.\.+|__+)$/.test(text))
    .flatMap(textLines);

const textOf = (written: string | undefined) => (written?.trim() ? textLines(written) : []);

const isArrow = (head: string | undefined) => head !== undefined;

export type SequenceRead = SequenceIR & {
  /** 参加者かメッセージが書いてある、はじめの行 */
  readonly firstLine: number | null;
  readonly unknown: readonly Line[];
};

class Reader {
  readonly drafts = new Map<string, Draft>();
  readonly items: SequenceItem[] = [];
  readonly undrawn: Undrawn[] = [];
  readonly unknown: Line[] = [];
  readonly numbers = new AutoNumber();
  /** 活性になっている参加者と、そうさせた相手 */
  readonly active: { readonly id: string; readonly by: MessageEnd }[] = [];
  last: { readonly from: MessageEnd; readonly to: MessageEnd } | null = null;
  firstLine: number | null = null;
  count = 0;
  frames = 0;
  isAutoActive = false;
  readonly boxes: { line: number; label: string[]; ids: string[] }[] = [];
  readonly openBoxes: { ids: string[] }[] = [];

  skip({ number }: Line, what: Undrawn['what']) {
    if (this.undrawn.at(-1)?.line !== number) this.undrawn.push({ line: number, what });
  }

  readUnknown(line: Line) {
    this.unknown.push(line);
    this.skip(line, 'unreadable');
  }

  /** `"表示名" as A` と `A as "表示名"` の、どちらの順でも読む。 */
  declare(first: Name, second?: Name): Draft {
    const isSwapped = second?.text.startsWith('"') && !first.text.startsWith('"');
    const name = isSwapped ? first : (second ?? first);
    const label = isSwapped ? second : first;
    const id = unquote(name.text);
    const known = this.drafts.get(id);
    if (known) {
      known.names.push(name.range);
      return known;
    }
    const written = unquote((label ?? name).text);
    const draft: Draft = {
      ...{ id, written, label: textLines(written), shape: 'participant', order: 0 },
      ...{ names: [name.range], labelRange: (second && label?.range) ?? null },
      ...{ isBlock: false, shapeRange: null, declarations: [] },
    };
    this.drafts.set(id, draft);
    this.openBoxes.at(-1)?.ids.push(id);
    return draft;
  }

  endOf(line: Line, match: RegExpExecArray, side: 'left' | 'right'): MessageEnd {
    const name = nameOf(line, match, side);
    if (!name) return { kind: match.groups?.[`${side}Out`] === '?' ? 'near' : 'edge' };
    return { kind: 'participant', id: this.declare(name, nameOf(line, match, `${side}As`)).id };
  }

  change({ number }: Line, id: string, change: Life['change'], by?: MessageEnd) {
    this.items.push({ kind: 'life', line: number, id, change });
    if (change === 'activate') this.active.push({ id, by: by ?? { kind: 'edge' } });
    if (change !== 'deactivate' && change !== 'destroy') return;
    const at = this.active.findLastIndex((a) => a.id === id);
    if (at >= 0) this.active.splice(at, 1);
  }

  /** 単独の行に書いた活性や作成。PlantUML は、`...` のすぐ後ではエラーにする */
  changeByLine(line: Line, id: string, change: Life['change']) {
    if (this.items.at(-1)?.kind === 'delay') this.skip(line, 'unreadable');
    else this.change(line, id, change, this.last?.from);
  }

  add(line: Line, message: Omit<Message, 'kind' | 'id' | 'line' | 'range' | 'number'>) {
    this.firstLine ??= line.number;
    this.items.push({
      ...{ kind: 'message', id: `m${this.count++}`, line: line.number, ...message },
      ...{ range: { start: line.start, end: line.end }, number: this.numbers.next() },
    });
  }

  readMessage(line: Line, match: RegExpExecArray) {
    const g = match.groups ?? {};
    const left = this.endOf(line, match, 'left');
    const right = this.endOf(line, match, 'right');
    const isReversed = isArrow(g.leftHead) && !isArrow(g.rightHead);
    const [from, to] = isReversed ? [right, left] : [left, right];
    const marks = [...(g.activation ?? '').matchAll(/\+\+|--|\*\*|!!/g)].map(([mark]) => mark);
    if (marks.includes('**') && to.kind === 'participant') this.change(line, to.id, 'create');
    const dotted = ((g.body ?? '') + (g.body2 ?? '')).length > 1;
    this.add(line, {
      ...{ left, right, dotted },
      leftHead: headOf(g.leftHead, g.leftMark, false),
      rightHead: headOf(g.rightHead, g.rightMark, true),
      isParallel: g.parallel !== undefined && this.count > 0,
      ...{ text: textOf(g.text), written: g.text?.trim() ?? '', isReturn: false },
      place: this.placeOf(line, match),
    });
    this.last = { from, to };
    const head = isReversed ? g.leftHead : g.rightHead;
    const mark = isReversed ? g.leftMark : g.rightMark;
    if (marks.length === 0 && this.isAutoActive && !dotted && isArrow(head) && mark !== 'x')
      marks.push('++');
    for (const mark of marks) {
      if (mark === '++' && to.kind === 'participant') this.change(line, to.id, 'activate', from);
      if (mark === '--' && from.kind === 'participant') this.change(line, from.id, 'deactivate');
      if (mark === '!!' && to.kind === 'participant') this.change(line, to.id, 'destroy');
    }
  }

  placeOf(line: Line, match: RegExpExecArray): Message['place'] {
    const at = (group: string) => rangeOf(line, match, group);
    const start = (at('leftMark') ?? at('leftHead') ?? at('body'))?.start ?? line.start;
    const end = at('rightMark') ?? at('rightHead') ?? at('body2') ?? at('body');
    const arrow = { start, end: end?.end ?? line.end };
    const written = line.text.slice(arrow.start - line.start, arrow.end - line.start);
    const text = at('text');
    // `:` と、その前の空白から消す
    const before = text && line.text.slice(0, text.start - 1 - line.start).trimEnd().length;
    return {
      ...{ arrow, parallel: at('parallel'), style: /\[.*\]/.exec(written)?.[0] ?? '' },
      text: textPlace(line, text, before === null ? null : line.start + before, text ? ' ' : ' : '),
    };
  }

  readReturn(line: Line, match: RegExpExecArray) {
    const text = match.groups?.text ?? '';
    // 活性になっているものがなければ、直前のメッセージに返す
    const active = this.active.at(-1);
    const from: MessageEnd | undefined = active
      ? { kind: 'participant', id: active.id }
      : this.last?.to;
    const to = active?.by ?? this.last?.from;
    if (!from || !to) return this.readUnknown(line);
    this.add(line, {
      ...{ left: from, right: to, leftHead: 'none', rightHead: 'arrow', dotted: true },
      ...{ isParallel: false, text: textOf(text), written: text.trim(), isReturn: true },
      place: {
        ...{ arrow: null, parallel: null, style: '' },
        text: textPlace(line, rangeOf(line, match, 'text'), returnEnd(line), ' '),
      },
    });
    this.last = { from, to };
    if (active) this.change(line, active.id, 'deactivate');
  }

  /** `at` の次から、`end` に合う行までを飛ばし、次に読む行の番号を返す。 */
  readUntil(lines: readonly Line[], at: number, isEnd: (text: string) => boolean): number {
    for (let i = at + 1; i < lines.length; i++) if (isEnd(lines[i]?.text ?? '')) return i + 1;
    this.readUnknown(lines[at] as Line);
    return lines.length;
  }

  readParticipant(lines: readonly Line[], at: number, match: RegExpExecArray) {
    const g = match.groups ?? {};
    const line = lines[at] as Line;
    this.firstLine ??= line.number;
    const count = this.drafts.size;
    const first = nameOf(line, match, 'first') as Name;
    const draft = this.declare(first, nameOf(line, match, 'second'));
    const isKnown = this.drafts.size === count;
    if (isKnown) {
      // PlantUML は、もう一度宣言した参加者を、名前や形は変えずに、いちばん後ろに移す
      this.drafts.delete(draft.id);
      this.drafts.set(draft.id, draft);
      for (const { ids } of this.boxes)
        if (ids.includes(draft.id)) ids.splice(ids.indexOf(draft.id), 1);
      this.openBoxes.at(-1)?.ids.push(draft.id);
    } else {
      draft.shape = g.shape as ParticipantShape;
      draft.shapeRange = rangeOf(line, match, 'shape');
      draft.isBlock = g.open !== undefined;
      draft.order = Number(/\border\s+(-?\d+)/.exec(g.rest ?? '')?.[1] ?? 0);
    }
    if (g.create) this.changeByLine(line, draft.id, 'create');
    const next = g.open ? this.readUntil(lines, at, (text) => /^\s*\]\s*$/.test(text)) : at + 1;
    draft.declarations.push({ start: line.start, end: (lines[next - 1] ?? line).end });
    if (!g.open) return next;
    const label = bodyLines(lines.slice(at + 1, next - 1));
    if (label.length > 0 && !isKnown) draft.label = label;
    return next;
  }

  /** 文が `:` の後にあればそれを、なければ `end` に合う行までを読む。 */
  readText(lines: readonly Line[], at: number, written: string | undefined, end: RegExp) {
    if (written !== undefined) return { next: at + 1, text: textOf(written) };
    const next = this.readUntil(lines, at, (text) => end.test(text));
    return { next, text: bodyLines(lines.slice(at + 1, next - 1)) };
  }

  /** メモか `ref` なら読んで、次に読む行の番号を返す。 */
  readNote(lines: readonly Line[], at: number): number | null {
    const line = lines[at] as Line;
    const idOf = (name: Name | undefined) => (name ? [this.declare(name).id] : []);
    const rangeTo = (next: number) => ({ start: line.start, end: (lines[next - 1] ?? line).end });
    const note = NOTE.exec(line.text);
    if (note) {
      const g = note.groups ?? {};
      const { next, text } = this.readText(lines, at, g.text, /^\s*end\s*[hr]?note\s*$/);
      const place = (g.side as 'left' | 'right' | undefined) ?? (g.first ? 'over' : 'across');
      const ids = ['of', 'first', 'second'].flatMap((k) => idOf(nameOf(line, note, k)));
      // PlantUML も、付く先のメッセージがないメモは出さない
      if (g.side && !g.of && !this.last) this.skip(line, 'note');
      else
        this.items.push({
          ...{ kind: 'note', line: line.number, shape: g.shape as NoteShape, place, ids, text },
          ...{ isParallel: g.parallel !== undefined, range: rangeTo(next) },
        });
      return next;
    }
    const ref = REF.exec(line.text);
    const names = ref && nameOf(line, ref, 'ids');
    if (!names) return null;
    const { next, text } = this.readText(lines, at, ref.groups?.text, /^\s*end\s*ref\s*$/);
    const ids = [...names.text.matchAll(NAMES)].flatMap(({ 0: text, index }) => {
      const start = names.range.start + index;
      return idOf({ text, range: { start, end: start + text.length } });
    });
    this.items.push({ kind: 'ref', line: line.number, range: rangeTo(next), ids, text });
    return next;
  }

  /** 枠と囲みの、始まり・仕切り・終わりなら読む。 */
  readGroup(line: Line): boolean {
    const { text, number } = line;
    const box = BOX.exec(text);
    if (box) {
      const label = (box.groups?.label ?? '').replace(/<<.*?>>/g, '').replace(/\s#\S*\s*$/, '');
      const opened = { line: number, label: textOf(unquote(label.trim())), ids: [] };
      this.boxes.push(opened);
      this.openBoxes.push(opened);
      return true;
    }
    if (END_BOX.test(text)) {
      if (!this.openBoxes.pop()) this.readUnknown(line);
      return true;
    }
    const start = FRAME.exec(text)?.groups;
    if (start) {
      this.frames++;
      const written = (start.text ?? '').trim();
      // `group 名前 [補足]` と書ける
      const named = start.kind === 'group' ? /^([^[]*)(?:\[(.*)\])?$/.exec(written) : null;
      const label = named?.[1]?.trim() || (start.kind ?? '');
      const condition = named ? named[2] : written.replace(/^\[(.*)\]$/, '$1');
      this.items.push({
        ...{ kind: 'frame', line: number, label: textLines(label).join(' ') },
        text: textOf(condition),
      });
      return true;
    }
    const divided = ELSE.exec(text);
    if (!divided && !END.test(text)) return false;
    if (this.frames === 0) this.readUnknown(line);
    else if (divided) {
      const condition = divided.groups?.text?.trim().replace(/^\[(.*)\]$/, '$1');
      this.items.push({ kind: 'else', line: number, text: textOf(condition) });
    } else {
      this.frames--;
      this.items.push({ kind: 'end', line: number });
    }
    return true;
  }

  /** 1 つの文を読み、次に読む行の番号を返す。 */
  readStatement(lines: readonly Line[], at: number): number {
    const line = lines[at] as Line;
    const { text, number } = line;
    if (text.trim() === '') return at + 1;
    // 途方もなく長い行は、読むのに時間がかかるので図にしない
    if (text.length > MAX_LINE) {
      this.readUnknown(line);
      return at + 1;
    }
    const noted = this.readNote(lines, at);
    if (noted !== null) return noted;
    const block = NOT_SEQUENCE.test(text) ? null : knownRawBlock(text);
    if (block) {
      if (!block.isEnd || (/^\s*\/'/.test(text) && /'\//.test(text))) return at + 1;
      return this.readUntil(lines, at, block.isEnd);
    }
    const participant = PARTICIPANT.exec(text);
    if (participant) return this.readParticipant(lines, at, participant);
    const create = CREATE.exec(text);
    const created = create && nameOf(line, create, 'name');
    if (created) {
      this.changeByLine(line, this.declare(created).id, 'create');
      return at + 1;
    }
    const message = MESSAGE.exec(text);
    if (message && (message.groups?.leftHead || message.groups?.rightHead)) {
      this.readMessage(line, message);
      return at + 1;
    }
    const activation = ACTIVATION.exec(text);
    const activated = activation && nameOf(line, activation, 'name');
    if (activated) {
      const { id } = this.declare(activated);
      this.changeByLine(line, id, activation.groups?.verb as Life['change']);
      return at + 1;
    }
    const returned = RETURN.exec(text);
    const divider = DIVIDER.exec(text)?.groups;
    const delay = DELAY.exec(text)?.groups ?? (DELAY.test(text) ? {} : undefined);
    const space = SPACE.exec(text);
    if (returned) this.readReturn(line, returned);
    else if (divider)
      this.items.push({ kind: 'divider', line: number, text: textLines(divider.text ?? '') });
    else if (delay)
      this.items.push({
        ...{ kind: 'delay', line: number },
        text: delay.text?.trim() ? textLines(delay.text) : [],
      });
    else if (space) {
      const height = space.groups?.height;
      this.items.push({ kind: 'space', line: number, height: height ? Number(height) : null });
    } else if (AUTO_ACTIVATE.test(text))
      this.isAutoActive = AUTO_ACTIVATE.exec(text)?.groups?.state === 'on';
    else if (this.readGroup(line)) return at + 1;
    else if (OTHERS.test(text)) this.skip(line, 'other');
    else if (!this.numbers.read(text) && !IGNORED.test(text)) this.readUnknown(line);
    return at + 1;
  }

  read(lines: readonly Line[]): SequenceRead {
    for (let i = 0; i < lines.length; ) i = this.readStatement(lines, i);
    const participants = [...this.drafts.values()]
      .sort((a, b) => a.order - b.order)
      .map(({ order: _, ...participant }): Participant => participant);
    const { items, undrawn, unknown, firstLine } = this;
    const boxes = this.boxes.filter((b) => b.ids.length > 0);
    return { participants, items, boxes, undrawn, unknown, firstLine };
  }
}

// @trace SPEC-SEQ-002 SPEC-SEQ-003 SPEC-SEQ-004 SPEC-SEQ-005 SPEC-SEQ-007 SPEC-SEQ-010 SPEC-SEQ-011 SPEC-SEQ-012
/** シーケンス図として読む。読めない行があっても止まらない。 */
export const readSequence = (lines: readonly Line[]): SequenceRead => new Reader().read(lines);
