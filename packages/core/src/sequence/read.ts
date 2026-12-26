import type { Line } from '../lines.ts';
import { unquote } from '../names.ts';
import { knownRawBlock, type RawBlock } from '../parser/raw-blocks.ts';
import { AutoNumber } from './autonumber.ts';
import type {
  Message,
  MessageEnd,
  MessageHead,
  Participant,
  ParticipantShape,
  SequenceIR,
  SequenceItem,
  Undrawn,
} from './ir.ts';
import { textLines } from './text.ts';

const MAX_LINE = 5000;
const NAME = '(?:"[^"]+"|[\\p{L}\\p{M}\\p{N}_.@]+)';
const SHAPES = 'participant|actor|boundary|control|entity|database|collections|queue';

const PARTICIPANT = new RegExp(
  `^\\s*(?<create>create\\s+)?(?<shape>${SHAPES})\\s+(?<first>${NAME})(?:\\s+as\\s+(?<second>${NAME}))?` +
    '(?<rest>(?:\\s+order\\s+-?\\d+|\\s*<<.*?>>|\\s*\\[\\[.*?\\]\\]|\\s*#[^\\s\\[]+)*)\\s*(?<open>\\[)?\\s*$',
  'u',
);
const CREATE = new RegExp(`^\\s*create\\s+(?<name>${NAME})\\s*$`, 'u');
const MESSAGE = new RegExp(
  '^\\s*(?<parallel>&\\s*)?(?:\\{\\w+\\}\\s*)?' +
    `(?:(?<left>${NAME})(?:\\s+as\\s+(?<leftAs>${NAME}))?\\s*|(?<leftOut>[\\[?])\\s*)` +
    '(?<leftMark>(?<=[\\s\\[?])[ox])?(?<leftHead><<?|\\/\\/?|\\\\\\\\?)?' +
    '(?<body>-+)(?:\\[[^\\]]*\\](?<body2>-*))?' +
    '(?<rightHead>>>?|\\/\\/?|\\\\\\\\?)?(?<rightMark>[ox](?=[\\s\\]?]))?' +
    `\\s*(?:(?<right>${NAME})(?:\\s+as\\s+(?<rightAs>${NAME}))?|(?<rightOut>[\\]?]))` +
    '\\s*(?<activation>(?:\\+\\+|--|\\*\\*|!!)*)\\s*(?:#[^\\s:]+)?\\s*(?::(?<text>.*))?$',
  'u',
);
const ACTIVATION = new RegExp(
  `^\\s*(?<verb>activate|deactivate|destroy)\\s+(?<name>${NAME})(?:\\s+#\\S+){0,2}\\s*$`,
  'u',
);
const RETURN = /^\s*return\b\s*:?(?<text>.*)$/;
const DIVIDER = /^\s*==+(?<text>.*?)=+=\s*$/;
const DELAY = /^\s*(?:\.\.\.|…)(?:(?<text>.*?)(?:\.\.\.|…))?\s*$/;
const SPACE = /^\s*\|\|(?:\||(?<height>\d+)\|\|)\s*$/;

const NOTE_START =
  /^\s*(?:\/\s*)?(?<shape>[hr]?note)\s+(?:over|across|left|right)\b(?![^:]*\bas\b)[^:]*(?<text>:.*)?$/;
const REF_START = /^\s*ref(?:\s*#\S+)?\s+over\s[^:]*(?<text>:.*)?$/;
const FRAME = /^\s*(?:alt|else|opt|loop|par2?|also|break|critical|group|end)(?:\s.*|#.*)?$/;
const BOX = /^\s*(?:box(?:\s.*)?|end\s*box)$/;
const OTHERS = /^\s*(?:newpage(?:\s.*)?|autoactivate\s+(?:on|off)|\{\w+\}\s*<->\s*\{\w+\}.*)$/;
/** 図には関わらない設定 */
const IGNORED = /^\s*(?:hide|show)\s+\S/;
/** これがあれば、PlantUML はシーケンス図として読まない */
const NOT_SEQUENCE =
  /^\s*(?:(?:left\s+to\s+right|top\s+to\s+bottom)\s+direction|allow_?mixing\b|[hr]?note\b)/i;

type Draft = { id: string; label: string[]; shape: ParticipantShape; order: number };

function headOf(head: string | undefined, mark: string | undefined, isRight: boolean): MessageHead {
  if (mark === 'x') return 'cross';
  if (mark === 'o') return head ? 'arrowCircle' : 'circle';
  if (!head) return 'none';
  if (/^[<>]/.test(head)) return head.length > 1 ? 'open' : 'arrow';
  return head.startsWith('\\') === isRight ? 'upper' : 'lower';
}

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

  skip({ number }: Line, what: Undrawn['what']) {
    if (this.undrawn.at(-1)?.line !== number) this.undrawn.push({ line: number, what });
  }

  readUnknown(line: Line) {
    this.unknown.push(line);
    this.skip(line, '読めない行');
  }

  /** `"表示名" as A` と `A as "表示名"` の、どちらの順でも読む。 */
  declare(first: string, second?: string): Draft {
    const swapped = second?.startsWith('"') && !first.startsWith('"');
    const id = unquote(swapped ? first : (second ?? first));
    const known = this.drafts.get(id);
    const label = textLines(unquote((swapped ? second : first) ?? ''));
    if (known) {
      if (second !== undefined) known.label = label;
      return known;
    }
    const draft: Draft = { id, label, shape: 'participant', order: 0 };
    this.drafts.set(id, draft);
    return draft;
  }

  endOf(name: string | undefined, alias: string | undefined, outside?: string): MessageEnd {
    if (name === undefined) return { kind: outside === '?' ? 'near' : 'edge' };
    return { kind: 'participant', id: this.declare(name, alias).id };
  }

  activate(id: string, by: MessageEnd) {
    this.active.push({ id, by });
  }

  deactivate(id: string) {
    const at = this.active.findLastIndex((a) => a.id === id);
    if (at >= 0) this.active.splice(at, 1);
  }

  add(line: Line, message: Omit<Message, 'kind' | 'id' | 'line' | 'range' | 'number'>) {
    this.firstLine ??= line.number;
    this.items.push({
      ...{ kind: 'message', id: `m${this.count++}`, line: line.number, ...message },
      ...{ range: { start: line.start, end: line.end }, number: this.numbers.next() },
    });
  }

  readMessage(line: Line, { groups: g = {} }: RegExpExecArray) {
    const left = this.endOf(g.left, g.leftAs, g.leftOut);
    const right = this.endOf(g.right, g.rightAs, g.rightOut);
    this.add(line, {
      ...{ left, right, dotted: ((g.body ?? '') + (g.body2 ?? '')).length > 1 },
      leftHead: headOf(g.leftHead, g.leftMark, false),
      rightHead: headOf(g.rightHead, g.rightMark, true),
      isParallel: g.parallel !== undefined && this.count > 0,
      text: g.text?.trim() ? textLines(g.text) : [],
    });
    const isReversed = isArrow(g.leftHead) && !isArrow(g.rightHead);
    const [from, to] = isReversed ? [right, left] : [left, right];
    this.last = { from, to };
    if (!g.activation) return;
    this.skip(line, '活性');
    for (const [mark] of g.activation.matchAll(/\+\+|--|!!/g)) {
      if (mark === '++' && to.kind === 'participant') this.activate(to.id, from);
      if (mark === '--' && from.kind === 'participant') this.deactivate(from.id);
      if (mark === '!!' && to.kind === 'participant') this.deactivate(to.id);
    }
  }

  readReturn(line: Line, text: string) {
    // 活性になっているものがなければ、直前のメッセージに返す
    const from: MessageEnd | undefined = this.active.at(-1)
      ? { kind: 'participant', id: this.active.at(-1)?.id ?? '' }
      : this.last?.to;
    const to = this.active.pop()?.by ?? this.last?.from;
    if (!from || !to) return this.readUnknown(line);
    this.add(line, {
      ...{ left: from, right: to, leftHead: 'none', rightHead: 'arrow', dotted: true },
      ...{ isParallel: false, text: text.trim() ? textLines(text) : [] },
    });
    this.last = { from, to };
  }

  /** `at` の次から、`end` に合う行までを飛ばし、次に読む行の番号を返す。 */
  readUntil(lines: readonly Line[], at: number, isEnd: (text: string) => boolean): number {
    for (let i = at + 1; i < lines.length; i++) if (isEnd(lines[i]?.text ?? '')) return i + 1;
    this.readUnknown(lines[at] as Line);
    return lines.length;
  }

  readParticipant(lines: readonly Line[], at: number, { groups: g = {} }: RegExpExecArray) {
    const line = lines[at] as Line;
    this.firstLine ??= line.number;
    const draft = this.declare(g.first ?? '', g.second);
    draft.shape = g.shape as ParticipantShape;
    draft.order = Number(/\border\s+(-?\d+)/.exec(g.rest ?? '')?.[1] ?? 0);
    if (g.create) this.skip(line, '活性');
    if (!g.open) return at + 1;
    const next = this.readUntil(lines, at, (text) => /^\s*\]\s*$/.test(text));
    const label = lines
      .slice(at + 1, next - 1)
      .map(({ text }) => text.trim().replace(/^=+\s*/, ''))
      .filter((text) => text !== '' && !/^(?:--+|==+|\.\.+|__+)$/.test(text));
    if (label.length > 0) draft.label = label.flatMap(textLines);
    return next;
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
    const block = this.#blockOf(line);
    if (block) {
      if (!block.isEnd || (/^\s*\/'/.test(text) && /'\//.test(text))) return at + 1;
      return this.readUntil(lines, at, block.isEnd);
    }
    const participant = PARTICIPANT.exec(text);
    if (participant) return this.readParticipant(lines, at, participant);
    const created = CREATE.exec(text)?.groups?.name;
    if (created) {
      this.declare(created);
      this.skip(line, '活性');
      return at + 1;
    }
    const message = MESSAGE.exec(text);
    if (message && (message.groups?.leftHead || message.groups?.rightHead)) {
      this.readMessage(line, message);
      return at + 1;
    }
    const activation = ACTIVATION.exec(text)?.groups;
    if (activation) {
      const { id } = this.declare(activation.name ?? '');
      if (activation.verb === 'activate') this.activate(id, this.last?.from ?? { kind: 'edge' });
      else this.deactivate(id);
      this.skip(line, '活性');
      return at + 1;
    }
    const returned = RETURN.exec(text)?.groups;
    const divider = DIVIDER.exec(text)?.groups;
    const delay = DELAY.exec(text)?.groups ?? (DELAY.test(text) ? {} : undefined);
    const space = SPACE.exec(text);
    if (returned) this.readReturn(line, returned.text ?? '');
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
    } else if (BOX.test(text)) this.skip(line, '囲み');
    else if (FRAME.test(text)) this.skip(line, '枠');
    else if (OTHERS.test(text)) this.skip(line, 'そのほか');
    else if (!this.numbers.read(text) && !IGNORED.test(text)) this.readUnknown(line);
    return at + 1;
  }

  #blockOf(line: Line): RawBlock | null {
    const note = NOTE_START.exec(line.text)?.groups;
    const ref = REF_START.exec(line.text)?.groups;
    if (note || ref) {
      this.skip(line, note ? 'メモ' : '参照');
      const end = note ? /^\s*end\s*[hr]?note\s*$/ : /^\s*end\s*ref\s*$/;
      const isSingle = (note ?? ref)?.text !== undefined;
      return {
        ...{ kind: 'statement', bodyKind: 'text' },
        isEnd: isSingle ? null : (text) => end.test(text),
      };
    }
    return NOT_SEQUENCE.test(line.text) ? null : knownRawBlock(line.text);
  }

  read(lines: readonly Line[]): SequenceRead {
    for (let i = 0; i < lines.length; ) i = this.readStatement(lines, i);
    const participants = [...this.drafts.values()]
      .sort((a, b) => a.order - b.order)
      .map(({ id, label, shape }): Participant => ({ id, label, shape }));
    const { items, undrawn, unknown, firstLine } = this;
    return { participants, items, undrawn, unknown, firstLine };
  }
}

// @trace SPEC-SEQ-002 SPEC-SEQ-003 SPEC-SEQ-004 SPEC-SEQ-005
/** シーケンス図として読む。読めない行があっても止まらない。 */
export const readSequence = (lines: readonly Line[]): SequenceRead => new Reader().read(lines);
