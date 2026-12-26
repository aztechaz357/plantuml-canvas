import type { Range } from '../ir/graph.ts';
import { type Line, splitLines } from '../lines.ts';
import { mentionsName, nameProblem } from '../names.ts';
import { findDiagram } from '../parser/parse.ts';
import { readDiagram } from '../read-diagram.ts';
import { Refusal, refuse } from '../serializer/context.ts';
import {
  applyEdits,
  deleteLines,
  eolOf,
  indentAt,
  insertAt,
  lastLineEnd,
  type TextEdit,
} from '../serializer/text-edit.ts';
import type {
  Message,
  MessageEnd,
  MessageHead,
  Participant,
  ParticipantShape,
  SequenceIR,
  SequenceItem,
} from './ir.ts';
import { BOX, ELSE, END, END_BOX, FRAME } from './read.ts';
import { textLines } from './text.ts';

/** 図から選べる矢印 */
export type ArrowKind = 'solid' | 'dotted' | 'open' | 'openDotted' | 'lost' | 'both';

/** シーケンス図での 1 回の操作。 */
export type SequenceOperation =
  | { readonly kind: 'addParticipant'; readonly name: string }
  /** 別名（`as`）があれば表示名だけを、ほかは本文にある名前をすべて変える */
  | { readonly kind: 'renameParticipant'; readonly id: string; readonly name: string }
  | { readonly kind: 'setShape'; readonly id: string; readonly shape: ParticipantShape }
  /** やり取りするメッセージと、付いたメモも消す */
  | { readonly kind: 'removeParticipant'; readonly id: string }
  /** `before` の行の前に足す。`null` なら最後に足す */
  | {
      readonly kind: 'addMessage';
      readonly from: string;
      readonly to: string;
      readonly before: number | null;
    }
  | { readonly kind: 'setArrow'; readonly messageId: string; readonly arrow: ArrowKind }
  /** 空なら、文を消す */
  | { readonly kind: 'setMessageText'; readonly messageId: string; readonly text: string }
  | { readonly kind: 'removeMessage'; readonly messageId: string };

export type SequencePlan =
  | {
      readonly ok: true;
      readonly edits: readonly TextEdit[];
      /** 書き換えた後の本文と図 */
      readonly source: string;
      readonly sequence: SequenceIR;
    }
  | { readonly ok: false; readonly reason: string };

type Operation<K extends SequenceOperation['kind']> = Extract<SequenceOperation, { kind: K }>;

/** 書き換えると、操作したところ以外も変わるとき。 */
export const SEQUENCE_UNEXPECTED =
  'この操作では、ほかのやり取りの意味まで変わってしまうので、コードで直してください';

/** 右向きに書いたときの、線・先・後ろ。`leftHead` は、送る側の先 */
const ARROWS: Readonly<
  Record<ArrowKind, { dotted: boolean; head: string; from: MessageHead; to: MessageHead }>
> = {
  solid: { dotted: false, head: '>', from: 'none', to: 'arrow' },
  dotted: { dotted: true, head: '>', from: 'none', to: 'arrow' },
  open: { dotted: false, head: '>>', from: 'none', to: 'open' },
  openDotted: { dotted: true, head: '>>', from: 'none', to: 'open' },
  lost: { dotted: false, head: '>x', from: 'none', to: 'cross' },
  both: { dotted: false, head: '>', from: 'arrow', to: 'arrow' },
};

/** `A <- B` のように、右から左へ書いたもの */
const isReversed = ({ leftHead, rightHead }: Message) =>
  leftHead !== 'none' && leftHead !== 'circle' && (rightHead === 'none' || rightHead === 'circle');

/** 選べる矢印のうちの、どれか。どれでもなければ `null` */
export function arrowKindOf(message: Message): ArrowKind | null {
  const { leftHead, rightHead, dotted } = message;
  const [from, to] = isReversed(message) ? [rightHead, leftHead] : [leftHead, rightHead];
  const all = Object.entries(ARROWS) as [ArrowKind, (typeof ARROWS)[ArrowKind]][];
  return all.find(([, a]) => a.dotted === dotted && a.from === from && a.to === to)?.[0] ?? null;
}

/** 名前のままでは、文の書き出しなどと取り違えられる語 */
const RESERVED = new Set(
  (
    'participant actor boundary control entity database collections queue create activate ' +
    'deactivate destroy return alt else opt loop par par2 also break critical group end box ' +
    'note hnote rnote ref over left right of as order autonumber autoactivate newpage title ' +
    'caption header footer legend skinparam hide show mainframe'
  ).split(' '),
);
// `x` と `o` は、矢印の先の形とも読める
const encode = (name: string) =>
  /^[\p{L}\p{M}\p{N}_.@]+$/u.test(name) && !RESERVED.has(name.toLowerCase()) && !/^[xo]$/.test(name)
    ? name
    : `"${name}"`;

/** 比べるときに使う、本文中の場所や番号を除いた図 */
type Shape = {
  participants: { id: string; label: readonly string[]; shape: ParticipantShape }[];
  boxes: { label: readonly string[]; ids: readonly string[] }[];
  items: Record<string, unknown>[];
  undrawn: string[];
};

function shapeOfItem(item: SequenceItem): Record<string, unknown> {
  const { line: _, ...rest } = item;
  if (rest.kind === 'message') {
    const { id: _id, range: _range, number: _number, place: _place, written: _w, ...kept } = rest;
    return kept;
  }
  if (rest.kind !== 'note' && rest.kind !== 'ref') return rest;
  const { range: _range, ...kept } = rest;
  return kept;
}

const shapeOf = ({ participants, boxes, items, undrawn }: SequenceIR): Shape => ({
  participants: participants.map(({ id, label, shape }) => ({ id, label, shape })),
  boxes: boxes.map(({ label, ids }) => ({ label, ids })),
  items: items.map(shapeOfItem),
  undrawn: undrawn.map((u) => u.what),
});

/** `create` した参加者の次のメッセージが、その参加者を作らない。PlantUML はエラーにする */
function hasBrokenCreate(items: readonly SequenceItem[]) {
  const waiting = new Set<string>();
  for (const item of items) {
    if (item.kind === 'life' && item.change === 'create') waiting.add(item.id);
    if (item.kind !== 'message') continue;
    for (const end of [item.left, item.right])
      if (end.kind === 'participant') waiting.delete(end.id);
    if (waiting.size > 0) return true;
  }
  return false;
}

const touches = ({ left, right }: Message, id: string) =>
  [left, right].some((e) => e.kind === 'participant' && e.id === id);

/** 1 回の操作の、書き換えの案。`declares` なら、宣言のない参加者の宣言も足してよい */
type Draft = {
  readonly edits: readonly TextEdit[];
  /** 宣言を足さなくてよい参加者 */
  readonly gone?: string;
  /** 宣言するときの、種類 */
  readonly shape?: { readonly id: string; readonly shape: ParticipantShape };
  /** 宣言を足す案だけを試す */
  readonly mustDeclare?: boolean;
  /** 一緒に足す、新しい参加者の宣言 */
  readonly added?: string;
};

class Planner {
  readonly source: string;
  readonly ir: SequenceIR;
  readonly eol: string;
  readonly diagram: Range;
  readonly lines: readonly Line[];

  constructor(source: string, ir: SequenceIR) {
    this.source = source;
    this.ir = ir;
    this.eol = eolOf(source);
    this.lines = splitLines(source);
    this.diagram = findDiagram(source, this.lines).diagram;
  }

  participant(id: string): Participant {
    return this.ir.participants.find((p) => p.id === id) ?? refuse(`${id} が本文にありません`);
  }

  message(id: string): Message {
    const found = this.ir.items.find((i): i is Message => i.kind === 'message' && i.id === id);
    return found ?? refuse('メッセージが本文にありません');
  }

  lineAt(number: number): Line {
    return this.lines[number] ?? refuse('その行が本文にありません');
  }

  newName(written: string): string {
    const name = written.trim();
    const problem = nameProblem(name);
    if (problem) refuse(problem);
    if (this.ir.participants.some((p) => p.id === name)) refuse(`${name} は、もうあります`);
    return name;
  }

  /** 読めない行が、その名前を指しているかもしれなければ断る。 */
  refuseIfMentioned(id: string) {
    for (const { line } of this.ir.undrawn)
      if (mentionsName(this.lineAt(line).text, id))
        refuse(`${line + 1} 行目が ${id} を指しているので、先にコードで直してください`);
  }

  /** すぐ上に続くコメントの、はじめの行 */
  aboveComments(number: number): Line {
    let at = number;
    while (at > 0 && /^\s*'/.test(this.lines[at - 1]?.text ?? '')) at--;
    return this.lineAt(at);
  }

  /** いちばん最後の文の次に足す。 */
  append(text: string): TextEdit {
    const { source, diagram, eol } = this;
    const at = lastLineEnd(source, diagram.start, diagram.end);
    const last = this.lines.findLast((l) => l.start <= at) as Line;
    return insertAt(last.end, eol + indentAt(last.text, 0) + text);
  }

  /** `number` の行の前に足す。枠の仕切りと終わりの前では、枠の中の字下げにそろえる。 */
  insertBefore(number: number, text: string): TextEdit {
    const line = this.lineAt(number);
    const target = this.aboveComments(number);
    let indent = indentAt(line.text, 0);
    if (ELSE.test(line.text) || END.test(line.text)) {
      const above = this.lines.slice(0, target.number).findLast((l) => l.text.trim() !== '');
      const isOpening = above && (FRAME.test(above.text) || ELSE.test(above.text));
      const inner = above ? indentAt(above.text, 0) : '';
      if (isOpening) indent = inner + (/^\t/m.test(this.source) ? '\t' : '  ');
      else if (inner.length > indent.length) indent = inner;
    }
    return insertAt(target.start, indent + text + this.eol);
  }

  /** 参加者の宣言を足す所。先に並ぶ宣言の後か、はじめの文の前 */
  declarationPlace(): { at: number; indent: string } {
    const { participants, items } = this.ir;
    const first = Math.min(...items.map((i) => i.line), ...this.ir.undrawn.map((u) => u.line));
    const leading = participants
      .flatMap((p) => p.declarations)
      .filter((d) => d.start < (this.lines[first]?.start ?? Number.POSITIVE_INFINITY))
      .sort((a, b) => a.start - b.start)
      .at(-1);
    if (!leading) {
      const line = this.aboveComments(Number.isFinite(first) ? first : 0);
      return { at: line.start, indent: indentAt(line.text, 0) };
    }
    let last = this.lines.find((l) => l.end === leading.end) as Line;
    let indent = indentAt(this.source, leading.start);
    // 囲みの中には足さない
    for (const line of this.lines.slice(last.number + 1)) {
      if (BOX.test(line.text)) break;
      if (!END_BOX.test(line.text)) continue;
      last = line;
      indent = indentAt(line.text, 0);
      break;
    }
    return { at: last.next, indent };
  }

  // @trace SPEC-SEQ-015
  /** 宣言のない参加者を、今の順で宣言する。順番や、だれもやり取りしなくなった参加者を保つため。 */
  declare({ edits, gone, shape, added }: Draft): TextEdit | null {
    const lines = this.ir.participants
      .filter((p) => p.declarations.length === 0 && p.id !== gone)
      .map((p) => {
        const alias = p.labelRange ? `"${p.written}" as ${encode(p.id)}` : encode(p.id);
        return `${shape?.id === p.id ? shape.shape : p.shape} ${alias}`;
      });
    if (added) lines.push(added);
    if (lines.length === 0) return null;
    const { at, indent } = this.declarationPlace();
    const text = lines.map((l) => indent + l + this.eol).join('');
    const isAfterText = at === this.source.length && !/[\r\n]$/.test(this.source);
    // 消す行の間なら、その前に足す
    const gap = edits.find(({ range }) => range.start < at && at < range.end);
    return insertAt(gap?.range.start ?? at, isAfterText ? this.eol + text : text);
  }

  /** 行の集まりを消す。続いた行は、まとめて消す。 */
  removeLines(ranges: readonly Range[]): TextEdit[] {
    const isGone = (l: Line) => ranges.some((r) => r.start <= l.start && l.end <= r.end);
    const merged: { start: number; end: number; next: number }[] = [];
    for (const line of this.lines) {
      if (!isGone(line)) continue;
      const last = merged.at(-1);
      if (last?.next === line.start && line.number > 0) {
        last.end = line.end;
        last.next = line.next;
      } else merged.push({ start: line.start, end: line.end, next: line.next });
    }
    return merged.map((r) => deleteLines(this.source, r));
  }

  /** メッセージに付いた、`of` のないメモ */
  notesOn(messages: ReadonlySet<SequenceItem>) {
    let last: SequenceItem | null = null;
    return this.ir.items.filter((item) => {
      if (item.kind === 'message') last = item;
      const isSide = item.kind === 'note' && (item.place === 'left' || item.place === 'right');
      return isSide && item.ids.length === 0 && last !== null && messages.has(last);
    });
  }

  /** 活性の、始まりと終わりの組 */
  activations() {
    const open: SequenceItem[] = [];
    const pairs: [SequenceItem, SequenceItem][] = [];
    for (const item of this.ir.items) {
      if (item.kind !== 'life') continue;
      if (item.change === 'activate') open.push(item);
      const isEnd = item.change === 'deactivate' || item.change === 'destroy';
      const at = isEnd ? open.findLastIndex((o) => o.kind === 'life' && o.id === item.id) : -1;
      if (at >= 0) pairs.push([...open.splice(at, 1), item] as [SequenceItem, SequenceItem]);
    }
    return pairs;
  }

  /** 前のメッセージが消えたら、`&` を外す。残すと、別のメッセージと並んでしまう。 */
  unpair(removed: ReadonlySet<SequenceItem>): { edits: TextEdit[]; messages: Set<SequenceItem> } {
    const edits: TextEdit[] = [];
    const messages = new Set<SequenceItem>();
    let isHeadless = false;
    for (const item of this.ir.items) {
      if (item.kind !== 'message') continue;
      if (!item.isParallel) isHeadless = false;
      if (removed.has(item)) {
        isHeadless ||= !item.isParallel;
        continue;
      }
      if (isHeadless && item.isParallel && item.place.parallel) {
        edits.push({ range: item.place.parallel, insert: '' });
        messages.add(item);
      }
      isHeadless = false;
    }
    return { edits, messages };
  }
}

type Built = { readonly drafts: readonly Draft[]; readonly expected: readonly Shape[] };

function planAdd(p: Planner, op: Operation<'addParticipant'>): Built {
  const name = p.newName(op.name);
  p.refuseIfMentioned(name);
  const added = `participant ${encode(name)}`;
  const before = shapeOf(p.ir);
  const made = { id: name, label: textLines(name), shape: 'participant' as const };
  return {
    // 上で宣言しても並びが変わらなければそうし、変わるなら最後に書く
    drafts: [{ edits: [], added, mustDeclare: true }, { edits: [p.append(added)] }],
    // `order` があると、右端とは限らない
    expected: before.participants
      .concat(made)
      .map((_, i) => ({ ...before, participants: before.participants.toSpliced(i, 0, made) }))
      .reverse(),
  };
}

function planRename(p: Planner, op: Operation<'renameParticipant'>): Built {
  const target = p.participant(op.id);
  const written = op.name.trim();
  const problem = nameProblem(written);
  if (problem) refuse(problem);
  if (target.isBlock) refuse('何行にも書いた名前は、コードで直してください');
  const before = shapeOf(p.ir);
  const label = textLines(written);
  if (target.labelRange) {
    const participants = before.participants.map((x) => (x.id === op.id ? { ...x, label } : x));
    return {
      drafts: [{ edits: [{ range: target.labelRange, insert: `"${written}"` }] }],
      expected: [{ ...before, participants }],
    };
  }
  if (written === op.id) return { drafts: [{ edits: [] }], expected: [before] };
  p.newName(written);
  p.refuseIfMentioned(op.id);
  const swap = (id: unknown) => (id === op.id ? written : id);
  const swapEnd = (end: unknown) => ({ ...(end as MessageEnd), id: swap((end as Participant).id) });
  const rename = (item: Record<string, unknown>) => {
    const next = { ...item };
    if ('id' in next) next.id = swap(next.id);
    if (Array.isArray(next.ids)) next.ids = next.ids.map(swap);
    for (const side of ['left', 'right'])
      if (next[side] && 'id' in (next[side] as object)) next[side] = swapEnd(next[side]);
    return next;
  };
  return {
    drafts: [encode(written), `"${written}"`].map((insert) => ({
      edits: target.names.map((range) => ({ range, insert })),
    })),
    expected: [
      {
        ...{ undrawn: before.undrawn, items: before.items.map(rename) },
        boxes: before.boxes.map((b) => ({ ...b, ids: b.ids.map(swap) as string[] })),
        participants: before.participants.map((x) =>
          x.id === op.id ? { ...x, id: written, label } : x,
        ),
      },
    ],
  };
}

function planShape(p: Planner, { id, shape }: Operation<'setShape'>): Built {
  const { shapeRange, declarations } = p.participant(id);
  if (!shapeRange && declarations.length > 0)
    refuse('はじめに現れた後で宣言しているので、コードで直してください');
  const before = shapeOf(p.ir);
  return {
    drafts: shapeRange
      ? [{ edits: [{ range: shapeRange, insert: shape }] }]
      : [{ edits: [], shape: { id, shape }, mustDeclare: true }],
    expected: [
      {
        ...before,
        participants: before.participants.map((x) => (x.id === id ? { ...x, shape } : x)),
      },
    ],
  };
}

function planMessage(p: Planner, { from, to, before: line }: Operation<'addMessage'>): Built {
  p.participant(from);
  p.participant(to);
  const text = `${encode(from)} -> ${encode(to)}`;
  const before = shapeOf(p.ir);
  const found = line === null ? -1 : p.ir.items.findIndex((i) => i.line >= line);
  const at = found < 0 ? before.items.length : found;
  const message = {
    ...{ kind: 'message', left: { kind: 'participant', id: from } },
    ...{ right: { kind: 'participant', id: to }, dotted: false, leftHead: 'none' },
    ...{ rightHead: 'arrow', isParallel: false, text: [], isReturn: false },
  };
  // `autoactivate on` の間は、活性も始まる
  const life = { kind: 'life', id: to, change: 'activate' };
  return {
    drafts: [{ edits: [line === null ? p.append(text) : p.insertBefore(line, text)] }],
    expected: [[message], [message, life]].map((added) => ({
      ...before,
      items: before.items.toSpliced(at, 0, ...added),
    })),
  };
}

/** `message` だけを変えた図 */
const withMessage = (p: Planner, message: Message, change: Record<string, unknown>): Shape => {
  const before = shapeOf(p.ir);
  const at = p.ir.items.indexOf(message);
  return { ...before, items: before.items.map((i, n) => (n === at ? { ...i, ...change } : i)) };
};

function planArrow(p: Planner, op: Operation<'setArrow'>): Built {
  const message = p.message(op.messageId);
  const { arrow, style } = message.place;
  if (!arrow) return refuse('return の矢印は、種類を変えられません');
  const { dotted, head, from, to } = ARROWS[op.arrow];
  const reversed = isReversed(message);
  const body = `-${style}${dotted ? '-' : ''}`;
  const isBoth = op.arrow === 'both';
  const mirrored = [...head.replaceAll('>', '<')].reverse().join('');
  let insert = reversed
    ? `${mirrored}${body}${isBoth ? '>' : ''}`
    : `${isBoth ? '<' : ''}${body}${head}`;
  // `x` は、名前とくっつくと名前の一部に読まれる
  if (insert.startsWith('x') && !/\s/.test(p.source[arrow.start - 1] ?? '')) insert = ` ${insert}`;
  if (insert.endsWith('x') && !/\s/.test(p.source[arrow.end] ?? '')) insert += ' ';
  const heads = reversed ? { leftHead: to, rightHead: from } : { leftHead: from, rightHead: to };
  return {
    drafts: [{ edits: [{ range: arrow, insert }] }],
    expected: [withMessage(p, message, { ...heads, dotted })],
  };
}

function planText(p: Planner, op: Operation<'setMessageText'>): Built {
  const message = p.message(op.messageId);
  const written = op.text.trim().replace(/\r\n|\r|\n/g, '\\n');
  const { range, lead, clear } = message.place.text;
  const edit = written === '' ? { range: clear, insert: '' } : { range, insert: lead + written };
  return {
    drafts: [{ edits: [edit] }],
    expected: [withMessage(p, message, { text: written === '' ? [] : textLines(written) })],
  };
}

/** `removed` を除いた図 */
function withoutItems(
  p: Planner,
  removed: ReadonlySet<SequenceItem>,
  unpaired: ReadonlySet<SequenceItem>,
): Shape {
  const before = shapeOf(p.ir);
  return {
    ...before,
    items: before.items.flatMap((shape, i) => {
      const item = p.ir.items[i] as SequenceItem;
      if (removed.has(item)) return [];
      return [unpaired.has(item) ? { ...shape, isParallel: false } : shape];
    }),
  };
}

const isMade = (item: SequenceItem, id?: string) =>
  item.kind === 'life' && item.change === 'create' && (id === undefined || item.id === id);

function planRemoveMessage(p: Planner, op: Operation<'removeMessage'>): Built {
  const message = p.message(op.messageId);
  const { items } = p.ir;
  const notes = p.notesOn(new Set([message]));
  const removed = new Set<SequenceItem>([
    message,
    ...notes,
    ...items.filter((i) => i.kind === 'life' && i.line === message.line),
  ]);
  const before = items.slice(0, items.indexOf(message));
  const made = before.slice(before.findLastIndex((i) => i.kind === 'message') + 1);
  const create = made.find((i) => isMade(i) && i.line !== message.line);
  if (create) refuse(`${create.line + 1} 行目の create を、先にコードで消してください`);
  for (const [start, end] of p.activations())
    if (removed.has(start) && !removed.has(end))
      refuse(
        `このメッセージで始まる活性を ${end.line + 1} 行目で終えているので、先にそちらを直してください`,
      );
  const { edits, messages } = p.unpair(removed);
  const ranges = [message.range, ...notes.flatMap((n) => ('range' in n ? [n.range] : []))];
  return {
    drafts: [{ edits: [...p.removeLines(ranges), ...edits] }],
    expected: [withoutItems(p, removed, messages)],
  };
}

function planRemoveParticipant(p: Planner, { id }: Operation<'removeParticipant'>): Built {
  const target = p.participant(id);
  const { items, participants } = p.ir;
  if (participants.length === 1) refuse('最後の参加者は消せません');
  p.refuseIfMentioned(id);
  const messages = new Set<SequenceItem>(
    items.filter((i) => i.kind === 'message' && touches(i, id)),
  );
  const lines = new Set([...messages].map((m) => m.line));
  const removed = new Set<SequenceItem>([...messages, ...p.notesOn(messages)]);
  for (const item of items) {
    if (item.kind === 'life' && (item.id === id || lines.has(item.line))) removed.add(item);
    if ((item.kind !== 'note' && item.kind !== 'ref') || !item.ids.includes(id)) continue;
    if (item.ids.some((other) => other !== id))
      refuse(
        `${item.line + 1} 行目は、ほかの参加者にもかかっているので、先にコードで直してください`,
      );
    removed.add(item);
  }
  for (const item of removed)
    if (isMade(item) && !isMade(item, id))
      refuse(`${item.line + 1} 行目がほかの参加者を作っているので、先にコードで直してください`);
  for (const [start, end] of p.activations())
    if (removed.has(start) !== removed.has(end))
      refuse(
        `${start.line + 1} 行目から ${end.line + 1} 行目までの活性が変わってしまうので、先にコードで直してください`,
      );
  const { edits, messages: unpaired } = p.unpair(removed);
  const ranges = [...removed].map((i) => ('range' in i ? i.range : p.lineAt(i.line)));
  const after = withoutItems(p, removed, unpaired);
  return {
    drafts: [
      { edits: [...p.removeLines([...ranges, ...target.declarations]), ...edits], gone: id },
    ],
    expected: [
      {
        ...after,
        participants: after.participants.filter((x) => x.id !== id),
        boxes: after.boxes
          .map((b) => ({ ...b, ids: b.ids.filter((x) => x !== id) }))
          .filter((b) => b.ids.length > 0),
      },
    ],
  };
}

function build(p: Planner, op: SequenceOperation): Built {
  switch (op.kind) {
    case 'addParticipant':
      return planAdd(p, op);
    case 'renameParticipant':
      return planRename(p, op);
    case 'setShape':
      return planShape(p, op);
    case 'removeParticipant':
      return planRemoveParticipant(p, op);
    case 'addMessage':
      return planMessage(p, op);
    case 'setArrow':
      return planArrow(p, op);
    case 'setMessageText':
      return planText(p, op);
    case 'removeMessage':
      return planRemoveMessage(p, op);
  }
}

/** 項目の順番によらずに比べるための文字列 */
const textOfShape = (shape: Shape) =>
  JSON.stringify(shape, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );

// @trace SPEC-SEQ-008 SPEC-SEQ-013 SPEC-SEQ-014 SPEC-SEQ-016 SPEC-SAFE-002
/**
 * シーケンス図での操作を、本文の書き換えにする。
 * 書き換えた本文を読み直し、期待する図と同じになる案だけを使う。どれも違えば断る。
 */
export function planSequenceEdit(source: string, op: SequenceOperation): SequencePlan {
  const read = readDiagram(source);
  if (read.kind !== 'sequence') return { ok: false, reason: 'シーケンス図ではありません' };
  const planner = new Planner(source, read.sequence);
  try {
    const { drafts, expected } = build(planner, op);
    const wanted = new Set(expected.map(textOfShape));
    const isBroken = hasBrokenCreate(read.sequence.items);
    const plans = drafts.flatMap((draft) => {
      const declared = planner.declare(draft);
      const all = draft.mustDeclare ? [] : [draft.edits];
      return declared ? [...all, [declared, ...draft.edits]] : all;
    });
    for (const edits of plans) {
      if (edits.length === 0) return { ok: true, edits, source, sequence: read.sequence };
      const edited = applyEdits(source, edits);
      const after = readDiagram(edited);
      if (after.kind !== 'sequence' || !wanted.has(textOfShape(shapeOf(after.sequence)))) continue;
      if (!isBroken && hasBrokenCreate(after.sequence.items)) continue;
      return { ok: true, edits, source: edited, sequence: after.sequence };
    }
    return { ok: false, reason: SEQUENCE_UNEXPECTED };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.message };
    throw error;
  }
}
