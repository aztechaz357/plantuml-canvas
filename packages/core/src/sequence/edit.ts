import type { Range } from '../ir/graph.ts';
import type { Line } from '../lines.ts';
import { mentionsName, nameProblem } from '../names.ts';
import { readDiagram } from '../read-diagram.ts';
import { Refusal, refuse } from '../serializer/context.ts';
import { LineContext } from '../serializer/line-context.ts';
import { applyEdits, indentAt, insertAt, type TextEdit } from '../serializer/text-edit.ts';
import { type Text, text } from '../text.ts';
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
  | { readonly kind: 'removeMessage'; readonly messageId: string }
  /** `before` の左へ動かす。`null` なら右端 */
  | { readonly kind: 'moveParticipant'; readonly id: string; readonly before: string | null }
  /** `before` の行の前へ、付いたものごと動かす。`null` なら最後 */
  | {
      readonly kind: 'moveMessage';
      readonly messageId: string;
      readonly before: number | null;
    };

export type SequencePlan =
  | {
      readonly ok: true;
      readonly edits: readonly TextEdit[];
      /** 書き換えた後の本文と図 */
      readonly source: string;
      readonly sequence: SequenceIR;
      /** 動かしたメッセージの、新しい番号 */
      readonly movedTo?: string | undefined;
    }
  | { readonly ok: false; readonly reason: Text };

type Operation<K extends SequenceOperation['kind']> = Extract<SequenceOperation, { kind: K }>;

/** 書き換えると、操作したところ以外も変わるとき。 */
export const SEQUENCE_UNEXPECTED = text(
  'This would also change the meaning of other messages. Edit the code instead',
  'この操作では、ほかのやり取りの意味まで変わってしまうので、コードで直してください',
);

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
  /** 要る宣言は、もう書いてある */
  readonly isDeclared?: boolean;
  /** 一緒に足す、新しい参加者の宣言 */
  readonly added?: string;
};

class Planner extends LineContext {
  readonly ir: SequenceIR;

  constructor(source: string, ir: SequenceIR) {
    super(source);
    this.ir = ir;
  }

  participant(id: string): Participant {
    return (
      this.ir.participants.find((p) => p.id === id) ??
      refuse(text(`${id} is not in the code`, `${id} が本文にありません`))
    );
  }

  message(id: string): Message {
    const found = this.ir.items.find((i): i is Message => i.kind === 'message' && i.id === id);
    return found ?? refuse(text('That message is not in the code', 'メッセージが本文にありません'));
  }

  newName(written: string): string {
    const name = written.trim();
    const problem = nameProblem(name);
    if (problem) refuse(problem);
    if (this.ir.participants.some((p) => p.id === name))
      refuse(text(`${name} already exists`, `${name} は、もうあります`));
    return name;
  }

  /** 読めない行が、その名前を指しているかもしれなければ断る。 */
  refuseIfMentioned(id: string) {
    for (const { line } of this.ir.undrawn)
      if (mentionsName(this.lineAt(line).text, id))
        refuse(
          text(
            `Line ${line + 1} refers to ${id}. Edit the code first`,
            `${line + 1} 行目が ${id} を指しているので、先にコードで直してください`,
          ),
        );
  }

  /** `number` の行の前に足す。枠の仕切りと終わりの前では、枠の中の字下げにそろえる。 */
  insertBefore(number: number, text: string): TextEdit {
    const line = this.lineAt(number);
    const target = this.lineAt(this.commentsOf(number));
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

  declarationOf({ id, written, labelRange, shape }: Participant, as = shape): string {
    return `${as} ${labelRange ? `"${written}" as ${encode(id)}` : encode(id)}`;
  }

  // @trace SPEC-SEQ-015
  /** 宣言のない参加者を、今の順で宣言する。順番や、だれもやり取りしなくなった参加者を保つため。 */
  declare({ edits, gone, shape, added }: Draft): TextEdit | null {
    const lines = this.ir.participants
      .filter((p) => p.declarations.length === 0 && p.id !== gone)
      .map((p) => this.declarationOf(p, shape?.id === p.id ? shape.shape : p.shape));
    if (added) lines.push(added);
    if (lines.length === 0) return null;
    const { at, indent } = this.declarationPlace();
    const text = lines.map((l) => indent + l + this.eol).join('');
    const isAfterText = at === this.source.length && !/[\r\n]$/.test(this.source);
    // 消す行の間なら、その前に足す
    const gap = edits.find(({ range }) => range.start < at && at < range.end);
    return insertAt(gap?.range.start ?? at, isAfterText ? this.eol + text : text);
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

type Built = {
  readonly drafts: readonly Draft[];
  readonly expected: readonly Shape[];
  readonly movedTo?: string | undefined;
};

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
  if (target.isBlock)
    refuse(
      text(
        'A name written over several lines can only be changed in the code',
        '何行にも書いた名前は、コードで直してください',
      ),
    );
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
    refuse(
      text(
        'It is declared after it first appears. Edit the code instead',
        'はじめに現れた後で宣言しているので、コードで直してください',
      ),
    );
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
  if (!arrow)
    return refuse(
      text('The arrow of a return cannot be changed', 'return の矢印は、種類を変えられません'),
    );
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
  if (create)
    refuse(
      text(
        `Delete the create on line ${create.line + 1} in the code first`,
        `${create.line + 1} 行目の create を、先にコードで消してください`,
      ),
    );
  for (const [start, end] of p.activations())
    if (removed.has(start) && !removed.has(end))
      refuse(
        text(
          `The activation that starts with this message ends on line ${end.line + 1}. Edit that line first`,
          `このメッセージで始まる活性を ${end.line + 1} 行目で終えているので、先にそちらを直してください`,
        ),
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
  if (participants.length === 1)
    refuse(text('The last participant cannot be deleted', '最後の参加者は消せません'));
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
        text(
          `Line ${item.line + 1} also covers other participants. Edit the code first`,
          `${item.line + 1} 行目は、ほかの参加者にもかかっているので、先にコードで直してください`,
        ),
      );
    removed.add(item);
  }
  for (const item of removed)
    if (isMade(item) && !isMade(item, id))
      refuse(
        text(
          `Line ${item.line + 1} creates another participant. Edit the code first`,
          `${item.line + 1} 行目がほかの参加者を作っているので、先にコードで直してください`,
        ),
      );
  for (const [start, end] of p.activations())
    if (removed.has(start) !== removed.has(end))
      refuse(
        text(
          `This would change the activation from line ${start.line + 1} to line ${end.line + 1}. Edit the code first`,
          `${start.line + 1} 行目から ${end.line + 1} 行目までの活性が変わってしまうので、先にコードで直してください`,
        ),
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

/** 並べ替えても変わってはいけない、項目の置かれ方 */
type Place = {
  /** 囲んでいる枠の、始まりか else */
  readonly frames: readonly SequenceItem[];
  /** やり取りする参加者の、続いている活性と、作るか消した所 */
  readonly lives: readonly SequenceItem[];
  /** 活性やメモが付くメッセージ */
  readonly owner: SequenceItem | null;
};

function placesOf(items: readonly SequenceItem[]): Map<SequenceItem, Place> {
  const places = new Map<SequenceItem, Place>();
  const frames: SequenceItem[] = [];
  const open = new Map<string, SequenceItem[]>();
  const made = new Map<string, SequenceItem>();
  let owner: SequenceItem | null = null;
  for (const [i, item] of items.entries()) {
    const ids =
      item.kind === 'message'
        ? [item.left, item.right].flatMap((e) => (e.kind === 'participant' ? [e.id] : []))
        : [];
    const lives = ids.flatMap((id) => [...(open.get(id) ?? []), made.get(id) ?? []].flat());
    const isOwned =
      (item.kind === 'life' && item.change !== 'create') ||
      (item.kind === 'note' && item.place !== 'across' && item.ids.length === 0);
    // `create` は、次のメッセージに付く
    const next = isMade(item) ? (items.slice(i).find((x) => x.kind === 'message') ?? null) : null;
    places.set(item, { frames: [...frames], lives, owner: isOwned ? owner : next });
    if (item.kind === 'message') owner = item;
    else if (item.kind === 'frame') frames.push(item);
    else if (item.kind === 'else') frames.splice(-1, 1, item);
    else if (item.kind === 'end') frames.pop();
    else if (item.kind === 'life') {
      if (item.change === 'activate') open.set(item.id, [...(open.get(item.id) ?? []), item]);
      else if (item.change !== 'create') open.get(item.id)?.pop();
      if (item.change === 'create' || item.change === 'destroy') made.set(item.id, item);
    }
  }
  return places;
}

/** 2 つの並びの、はじめに違うもの。同じなら `undefined` */
const firstChange = (a: readonly SequenceItem[], b: readonly SequenceItem[]) =>
  a.find((x, i) => x !== b[i]) ?? b.find((x, i) => x !== a[i]);

// @trace SPEC-SEQ-018 SPEC-SEQ-019
function planMoveMessage(p: Planner, { messageId, before }: Operation<'moveMessage'>): Built {
  const { items } = p.ir;
  const message = p.message(messageId);
  // `&` で並べたものは、まとめて動かす
  const messages = items.filter((i): i is Message => i.kind === 'message');
  let head = messages.indexOf(message);
  while (head > 0 && messages[head]?.isParallel) head--;
  let tail = head + 1;
  while (messages[tail]?.isParallel) tail++;
  const group = new Set<SequenceItem>(messages.slice(head, tail));
  const notes = new Set(p.notesOn(group));
  const unit = new Set<SequenceItem>();
  let owner: SequenceItem | null = null;
  items.forEach((item, i) => {
    if (item.kind === 'message') owner = item;
    // `create` は、次のメッセージに付く
    const target = isMade(item) ? items.slice(i).find((x) => x.kind === 'message') : owner;
    const isPart = item === target || item.kind === 'life' || notes.has(item);
    if (isPart && target && group.has(target)) unit.add(item);
  });

  const rest = items.filter((i) => !unit.has(i));
  const found = before === null ? -1 : rest.findIndex((i) => i.line >= before);
  const moved = rest.toSpliced(found < 0 ? rest.length : found, 0, ...unit);
  const shape = shapeOf(p.ir);
  const movedTo = `m${moved.filter((i) => i.kind === 'message').indexOf(message)}`;
  if (moved.every((item, i) => item === items[i]))
    return { drafts: [{ edits: [] }], expected: [shape], movedTo };

  const [was, now] = [placesOf(items), placesOf(moved)];
  for (const item of moved) {
    const [a, b] = [was.get(item), now.get(item)];
    if (!a || !b) continue;
    const frame = firstChange(a.frames, b.frames);
    if (frame)
      refuse(
        text(
          `This would move it in or out of the frame that starts on line ${frame.line + 1} and change the meaning. Edit the code instead`,
          `${frame.line + 1} 行目からの枠を出入りして意味が変わるので、コードで直してください`,
        ),
      );
    const life = firstChange(a.lives, b.lives);
    if (life)
      refuse(
        text(
          `This would move it across the activation or similar on line ${life.line + 1} and change the meaning. Edit the code instead`,
          `${life.line + 1} 行目の活性などをまたいで意味が変わるので、コードで直してください`,
        ),
      );
    if (a.owner !== b.owner) refuse(SEQUENCE_UNEXPECTED);
  }

  const lines = new Set<Line>();
  for (const item of unit) {
    const range = 'range' in item ? item.range : p.lineAt(item.line);
    for (const line of p.lines)
      if (range.start <= line.start && line.end <= range.end) lines.add(line);
  }
  // すぐ上のコメントも一緒に動かす。図の始まりのすぐ下なら、図の見出しとみなして残す
  const first = Math.min(...[...lines].map((l) => l.number));
  for (let n = p.commentsOf(first); n < first; n++) lines.add(p.lineAt(n));
  const sorted = [...lines].sort((a, b) => a.number - b.number);
  const moving = sorted.map((l) => l.text).join(p.eol);
  const end = p.lastLine().number;
  const last = p.lines.findLast((l) => l.number <= end && l.text.trim() !== '' && !lines.has(l));
  if (!last) return refuse(SEQUENCE_UNEXPECTED);
  // 動かすものの中の行を指していたら、その次に残る文の前へ
  const isInside = before !== null && lines.has(p.lineAt(before));
  const target = isInside ? (rest[found]?.line ?? null) : before;
  const insert =
    target === null
      ? insertAt(last.end, p.eol + moving)
      : insertAt(p.lineAt(p.commentsOf(target)).start, moving + p.eol);
  return {
    drafts: [{ edits: [insert, ...p.removeLines(sorted)] }],
    expected: [
      { ...shape, items: moved.map((i) => shape.items[items.indexOf(i)] as Shape['items'][0]) },
    ],
    movedTo,
  };
}

// @trace SPEC-SEQ-009 SPEC-SEQ-019
function planMoveParticipant(p: Planner, { id, before }: Operation<'moveParticipant'>): Built {
  const { participants, boxes, items } = p.ir;
  const target = p.participant(id);
  const shape = shapeOf(p.ir);
  const rest = participants.filter((x) => x !== target);
  const at = before === null ? rest.length : rest.indexOf(p.participant(before));
  // `before` が自分なら、動かさない
  const order = at < 0 ? participants : rest.toSpliced(at, 0, target);
  if (order.every((x, i) => x === participants[i]))
    return { drafts: [{ edits: [] }], expected: [shape] };

  if (target.declarations.length > 1)
    refuse(
      text(
        `${id} is declared in several places. Edit the code instead`,
        `${id} を何か所も宣言しているので、コードで直してください`,
      ),
    );
  for (const { declarations } of participants)
    for (const { start, end } of declarations)
      if (/\sorder\s+-?\d/.test(p.source.slice(start, end)))
        refuse(
          text(
            'The participants are arranged with order. Edit the code instead',
            'order で並べているので、コードで直してください',
          ),
        );
  const boxOf = (x: Participant) => boxes.find((b) => b.ids.includes(x.id));
  const isWhole = (all: readonly Participant[], ids: readonly string[]) => {
    const places = ids.map((i) => all.findIndex((x) => x.id === i));
    return Math.max(...places) - Math.min(...places) === ids.length - 1;
  };
  for (const box of boxes)
    if (isWhole(participants, box.ids) && !isWhole(order, box.ids))
      refuse(
        text(
          `This would move it in or out of the box on line ${box.line + 1}. Edit the code instead`,
          `${box.line + 1} 行目の box を出入りするので、コードで直してください`,
        ),
      );

  const firstLine = Math.min(...items.map((i) => i.line));
  const isLeading = (x: Participant) =>
    x.declarations.some((d) => d.start < (p.lines[firstLine]?.start ?? Number.POSITIVE_INFINITY));
  if (participants.some((x) => x.declarations.length > 0 && !isLeading(x)))
    refuse(
      text(
        'A participant is declared after the first message. Edit the code instead',
        'はじめのやり取りより後に宣言した参加者があるので、コードで直してください',
      ),
    );

  /** 動かす参加者と、`declares` なら宣言のない参加者を、動かさない宣言の間に書く */
  const draftOf = (declares: boolean): Draft => {
    const isFixed = (x: Participant) => x !== target && x.declarations.length > 0;
    const edits: TextEdit[] = [];
    const place = p.declarationPlace();
    order.forEach((x, i) => {
      if (isFixed(x) || (x !== target && !declares)) return;
      const written = x.declarations[0];
      const box = boxOf(x);
      const next = order.slice(i + 1).find(isFixed);
      const previous = order.slice(0, i).findLast(isFixed);
      let start = place.at;
      let indent = place.indent;
      const besideOf = (d: Range | undefined, isAfter: boolean) => {
        const line = p.lines.find((l) => (isAfter ? l.end === d?.end : l.start === d?.start));
        if (!line || !d) return;
        start = isAfter ? line.next : line.start;
        indent = indentAt(p.source, d.start);
      };
      if (next && boxOf(next) === box) besideOf(next.declarations[0], false);
      else if (box && previous && boxOf(previous) === box) besideOf(previous.declarations[0], true);
      else if (next) {
        // 隣は囲みの中なので、囲みの前に書く
        const line = p.lineAt(boxOf(next)?.line ?? firstLine);
        start = line.start;
        indent = indentAt(line.text, 0);
      }
      const text = written
        ? p.source.slice(written.start, written.end)
        : indent + p.declarationOf(x);
      const isAfterText = start === p.source.length && !/[\r\n]$/.test(p.source);
      edits.push(insertAt(start, (isAfterText ? p.eol : '') + text + p.eol));
    });
    return { edits: [...edits, ...p.removeLines(target.declarations)], isDeclared: true };
  };
  const rank = (x: string) => order.findIndex((o) => o.id === x);
  return {
    drafts: [draftOf(false), draftOf(true)],
    expected: [
      {
        ...shape,
        participants: order.map((x) => ({ id: x.id, label: x.label, shape: x.shape })),
        boxes: shape.boxes.map((b) => ({ ...b, ids: b.ids.toSorted((a, c) => rank(a) - rank(c)) })),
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
    case 'moveParticipant':
      return planMoveParticipant(p, op);
    case 'moveMessage':
      return planMoveMessage(p, op);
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
  if (read.kind !== 'sequence')
    return {
      ok: false,
      reason: text('This is not a sequence diagram', 'シーケンス図ではありません'),
    };
  const planner = new Planner(source, read.sequence);
  try {
    const { drafts, expected, movedTo } = build(planner, op);
    const wanted = new Set(expected.map(textOfShape));
    const isBroken = hasBrokenCreate(read.sequence.items);
    const plans = drafts.flatMap((draft) => {
      const declared = draft.isDeclared ? null : planner.declare(draft);
      const all = draft.mustDeclare ? [] : [draft.edits];
      return declared ? [...all, [declared, ...draft.edits]] : all;
    });
    for (const edits of plans) {
      if (edits.length === 0) return { ok: true, edits, source, sequence: read.sequence, movedTo };
      const edited = applyEdits(source, edits);
      const after = readDiagram(edited);
      if (after.kind !== 'sequence' || !wanted.has(textOfShape(shapeOf(after.sequence)))) continue;
      if (!isBroken && hasBrokenCreate(after.sequence.items)) continue;
      return { ok: true, edits, source: edited, sequence: after.sequence, movedTo };
    }
    return { ok: false, reason: SEQUENCE_UNEXPECTED };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.reason };
    throw error;
  }
}
