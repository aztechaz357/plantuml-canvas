import type {
  FrameStart,
  Life,
  Message,
  MessageEnd,
  Note,
  NoteShape,
  Participant,
  Reference,
  SequenceIR,
  SequenceItem,
} from './ir.ts';

/** 文字の幅。`isBold` は太字 */
type Measure = (text: string, isBold?: boolean) => number;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface PlacedParticipant {
  readonly participant: Participant;
  /** 縦の線の位置 */
  readonly x: number;
  readonly width: number;
  readonly top: number;
  /** 縦の線の、始まりと終わり */
  readonly lifeTop: number;
  readonly lifeBottom: number;
}
export type PlacedItem =
  | {
      readonly kind: 'message';
      readonly message: Message;
      readonly x1: number;
      readonly x2: number;
      readonly y: number;
      readonly isSelf: boolean;
      /** 文の中央。自分へのメッセージでは、左端 */
      readonly textX: number;
    }
  | {
      readonly kind: 'divider' | 'delay';
      readonly line: number;
      readonly text: readonly string[];
      readonly y: number;
      readonly height: number;
    };
/** `y` は上端 */
export type PlacedNote = Rect & {
  readonly kind: NoteShape | 'ref';
  readonly line: number;
  readonly text: readonly string[];
};
export type PlacedFrame = Rect & {
  readonly line: number;
  readonly label: string;
  /** 見出しの札の幅 */
  readonly tabWidth: number;
  readonly text: readonly string[];
  readonly sections: readonly { readonly y: number; readonly text: readonly string[] }[];
};
export type PlacedBox = Rect & { readonly line: number; readonly label: readonly string[] };
export type Row = { readonly line: number; readonly y: number };
export interface SequenceLayout {
  readonly width: number;
  readonly height: number;
  readonly participants: readonly PlacedParticipant[];
  readonly items: readonly PlacedItem[];
  readonly notes: readonly PlacedNote[];
  /** 外側の枠が先 */
  readonly frames: readonly PlacedFrame[];
  readonly boxes: readonly PlacedBox[];
  /** 活性の帯。下にあるものが先 */
  readonly bars: readonly Rect[];
  /** 破棄の ×の中心 */
  readonly crosses: readonly { readonly x: number; readonly y: number }[];
  /** 間に文を足せる所。`y` より上に足すなら、`line` の行の前に書く */
  readonly rows: readonly Row[];
}

export const TEXT_LINE = 18;
/** 人や円筒など、箱でない参加者の絵の高さ */
export const ICON_HEIGHT = 40;
export const HEAD_PADDING = 9;
/** 自分へのメッセージの、折り返しの幅と高さ */
export const SELF_WIDTH = 36;
export const SELF_HEIGHT = 20;
/** 枠の見出しと、仕切りの文の高さ */
export const FRAME_HEAD = 24;
/** `ref` の札の高さ */
export const REF_HEAD = 20;
const MARGIN = 20;
const MIN_HEAD_WIDTH = 60;
const HEAD_GAP = 30;
const MESSAGE_GAP = 14;
/** 文の両側と、矢印の先の余白 */
const TEXT_PADDING = 40;
const NEAR_LENGTH = 40;
const SPACE_HEIGHT = 25;
const BAND_HEIGHT = 34;
/** 縦の線の両側に、いつも空ける幅 */
const SIDE = 12;
const NOTE_PADDING = 12;
const NOTE_GAP = 10;
/** 2 人にかかるメモが、縦の線からはみ出す幅 */
const OVERHANG = 20;
const FRAME_PADDING = 10;
const BAR_WIDTH = 10;
/** 重なった活性の帯を、右にずらす幅 */
const BAR_STEP = 5;
const MIN_BAR_HEIGHT = 20;
/** 枠や区切りの上端から、ここまでなら、その前とみなす */
const ROW_EDGE = 8;

export const headHeight = ({ shape, label }: Participant) =>
  label.length * TEXT_LINE + (shape === 'participant' ? HEAD_PADDING * 2 : ICON_HEIGHT + 4);

/** 番号を付けた、メッセージの文。 */
export const messageLines = ({ number, text }: Message) =>
  number === null ? text : [`${number} ${text[0] ?? ''}`.trim(), ...text.slice(1)];

/** 枠の条件は `[条件]` と出す。 */
export const conditionLines = (text: readonly string[]) =>
  text.length === 0
    ? []
    : text.map((t, i) => (i === 0 ? '[' : '') + t + (i === text.length - 1 ? ']' : ''));

const noteWidth = (item: Note | Reference, widest: (lines: readonly string[]) => number) =>
  widest(item.text) + NOTE_PADDING * 2 + (item.kind === 'note' && item.shape === 'hnote' ? 16 : 0);
const noteHeight = (item: Note | Reference) =>
  Math.max(1, item.text.length) * TEXT_LINE + 12 + (item.kind === 'ref' ? REF_HEAD : 0);

/** 全体にかかるメモの、図の端からの幅。枠の中では、枠の線の内側に置く */
const acrossMargin = (frames: number) => MARGIN / 2 + frames * (FRAME_PADDING + 2);

/** 参加者の番号の、小さいほうと大きいほう */
type Span = { readonly from: number; readonly to: number };
type PlacedMessage = {
  readonly message: Message;
  readonly l: number | null;
  readonly r: number | null;
  readonly y: number;
  /** 文の上端 */
  readonly top: number;
  /** 両端の、活性の帯の重なり */
  leftLevel: number;
  rightLevel: number;
  /** このメッセージで作られた参加者 */
  readonly made: number | null;
  /** 付いたメモの下端 */
  readonly noteBottoms: { left: number; right: number };
};
type OpenFrame = {
  readonly start: FrameStart;
  readonly y: number;
  readonly depth: number;
  readonly sections: { y: number; text: readonly string[] }[];
  left: number;
  right: number;
};

class Arranger {
  readonly ir: SequenceIR;
  readonly measure: Measure;
  readonly indexes: ReadonlyMap<string, number>;
  readonly widths: readonly number[];
  /** 縦の線の左と右に空ける幅。隣の参加者の幅とは重ねない */
  readonly before: number[];
  readonly after: number[];
  readonly spans: (Span & { readonly need: number })[] = [];
  /** 参加者ごとの、活性の帯の重なりの、いちばん多いとき */
  readonly deepest: number[];
  xs: number[] = [];
  width = 0;
  boxHead = 0;
  /** 全体にかかるメモに要る幅 */
  acrossWidth = 0;

  constructor(ir: SequenceIR, measure: Measure) {
    this.ir = ir;
    this.measure = measure;
    const { participants } = ir;
    this.indexes = new Map(participants.map((p, i) => [p.id, i]));
    this.widths = participants.map((p) =>
      Math.max(MIN_HEAD_WIDTH, Math.ceil(this.widest(p.label, true)) + 28),
    );
    this.before = this.widths.map((w) => w / 2);
    this.after = this.widths.map((w) => w / 2);
    this.deepest = participants.map(() => 0);
    const levels = participants.map(() => 0);
    for (const item of ir.items) {
      const i = item.kind === 'life' ? this.indexes.get(item.id) : undefined;
      if (item.kind !== 'life' || i === undefined) continue;
      if (item.change === 'activate') levels[i] = (levels[i] ?? 0) + 1;
      if (item.change === 'deactivate') levels[i] = Math.max(0, (levels[i] ?? 0) - 1);
      if (item.change === 'destroy') levels[i] = 0;
      this.deepest[i] = Math.max(this.deepest[i] ?? 0, levels[i] ?? 0);
    }
  }

  widest(lines: readonly string[], isBold = false) {
    return Math.max(0, ...lines.map((l) => this.measure(l, isBold)));
  }

  indexOf(end: MessageEnd) {
    return end.kind === 'participant' ? (this.indexes.get(end.id) ?? null) : null;
  }

  spanOf(ids: readonly string[]): Span | null {
    const found = ids.flatMap((id) => this.indexes.get(id) ?? []);
    if (found.length === 0) return null;
    return { from: Math.min(...found), to: Math.max(...found) };
  }

  /** 枠の見出しか仕切りに要る幅 */
  frameWidth({ label }: FrameStart, text: readonly string[], isHead: boolean) {
    const tab = isHead ? this.measure(label, true) + 24 : 0;
    return tab + this.widest(conditionLines(text)) + 24;
  }

  /** 右側のメモを置く位置の、縦の線からの幅 */
  sideOffset(at: number, self: Message | null) {
    const text = self ? Math.max(SELF_WIDTH, this.widest(messageLines(self)) + 8) : 0;
    return text + (this.deepest[at] ?? 0) * BAR_STEP + NOTE_GAP;
  }

  /** メモを付ける側。図の外との矢印がある側には付けず、反対に出す */
  sideOf(note: Note, { left, right }: Message): { side: 'left' | 'right'; at: number } | null {
    const [l, r] = [this.indexOf(left), this.indexOf(right)];
    if (l === null) return r === null ? null : { side: 'right', at: r };
    if (r === null) return { side: 'left', at: l };
    const at = note.place === 'left' ? Math.min(l, r) : Math.max(l, r);
    return { side: note.place === 'left' ? 'left' : 'right', at };
  }

  /** 並べる前に、縦の線の間に要る幅を集める。 */
  reserve() {
    const count = this.ir.participants.length;
    const open: { start: FrameStart; from: number; to: number; needs: number[] }[] = [];
    const touch = (i: number, left: number, right: number) => {
      // 枠が重なる分だけ、外側にも空ける
      const frames = open.length * (FRAME_PADDING + 2);
      this.before[i] = Math.max(this.before[i] ?? 0, left + frames);
      this.after[i] = Math.max(this.after[i] ?? 0, right + frames);
      for (const f of open) {
        f.from = Math.min(f.from, i);
        f.to = Math.max(f.to, i);
      }
    };
    const span = ({ from, to }: Span, width: number) => {
      if (from === to) return touch(from, width / 2, width / 2);
      touch(from, OVERHANG, SIDE);
      touch(to, SIDE, OVERHANG);
      this.spans.push({ from, to, need: width - OVERHANG * 2 });
    };
    const close = () => {
      const frame = open.pop();
      if (!frame || count === 0) return;
      const isEmpty = frame.from > frame.to;
      const [from, to] = isEmpty ? [0, count - 1] : [frame.from, frame.to];
      const need = Math.max(...frame.needs);
      // 外側の枠にも、中の枠の参加者を伝える
      touch(from, SIDE + FRAME_PADDING, from === to ? need : SIDE);
      touch(to, SIDE, SIDE + FRAME_PADDING);
      if (from !== to) this.spans.push({ from, to, need });
    };
    const creating = new Set<number>();
    let last: Message | null = null;
    for (const item of this.ir.items) {
      if (item.kind === 'message') {
        last = item;
        this.#reserveMessage(item, touch, creating);
      } else if (item.kind === 'life') {
        const i = this.indexes.get(item.id);
        if (item.change === 'create' && i !== undefined) creating.add(i);
      } else if (item.kind === 'frame')
        open.push({
          ...{ start: item, from: count, to: -1 },
          needs: [this.frameWidth(item, item.text, true)],
        });
      else if (item.kind === 'else') {
        const frame = open.at(-1);
        frame?.needs.push(this.frameWidth(frame.start, item.text, false));
      } else if (item.kind === 'end') close();
      else if (item.kind === 'ref' || item.kind === 'note') {
        const width = noteWidth(item, (l) => this.widest(l));
        const at = this.spanOf(item.ids);
        if (item.kind === 'ref' || item.place === 'over') {
          if (at) span(at, item.kind === 'ref' ? Math.max(width, 80) : width);
        } else if (item.place === 'across') {
          for (let i = 0; i < count; i++) touch(i, SIDE, SIDE);
          this.acrossWidth = Math.max(this.acrossWidth, width + acrossMargin(open.length) * 2);
        } else {
          const attached = at || !last ? null : this.sideOf(item, last);
          const side = attached?.side ?? (item.place === 'left' ? 'left' : 'right');
          const i = attached?.at ?? at?.from;
          if (i === undefined) continue;
          const isSelf = last && attached && this.indexOf(last.left) === this.indexOf(last.right);
          if (side === 'left') touch(i, width + NOTE_GAP, SIDE);
          else touch(i, SIDE, this.sideOffset(i, isSelf ? last : null) + width);
        }
      }
    }
    while (open.length > 0) close();
    for (const box of this.ir.boxes) {
      const at = this.spanOf(box.ids);
      if (!at) continue;
      const need = this.widest(box.label, true) + 8;
      if (at.from === at.to) touch(at.from, need / 2, need / 2);
      else this.spans.push({ ...at, need });
      this.boxHead = Math.max(this.boxHead, box.label.length * TEXT_LINE + 10);
    }
  }

  #reserveMessage(
    item: Message,
    touch: (i: number, left: number, right: number) => void,
    creating: Set<number>,
  ) {
    const [l, r] = [this.indexOf(item.left), this.indexOf(item.right)];
    const text = this.widest(messageLines(item));
    const barsOf = (i: number | null) => (i === null ? 0 : (this.deepest[i] ?? 0) * BAR_STEP);
    const bars = barsOf(l) + barsOf(r);
    const need = Math.max(text + TEXT_PADDING, NEAR_LENGTH) + bars;
    if (l !== null && l === r) {
      touch(l, SIDE, Math.max(SELF_WIDTH, text + 8) + bars);
      return;
    }
    // 作る参加者には、線でなく箱の端に矢印を付ける
    let head = 0;
    for (const i of [l, r]) if (i !== null && creating.delete(i)) head = (this.widths[i] ?? 0) / 2;
    if (l !== null && r !== null) {
      touch(l, SIDE, SIDE);
      touch(r, SIDE, SIDE);
      this.spans.push({ from: Math.min(l, r), to: Math.max(l, r), need: need + head });
    } else if (r !== null) touch(r, need + head, SIDE);
    else if (l !== null) touch(l, SIDE, need + head);
  }

  arrange(): SequenceLayout {
    this.reserve();
    this.xs = [];
    this.before.forEach((before, i) => {
      const previous = this.xs[i - 1];
      let x =
        previous === undefined
          ? MARGIN + before
          : previous + (this.after[i - 1] ?? 0) + HEAD_GAP + before;
      for (const s of this.spans) if (s.to === i) x = Math.max(x, (this.xs[s.from] ?? 0) + s.need);
      this.xs.push(Math.ceil(x));
    });
    this.width = Math.max(
      MARGIN * 2,
      this.acrossWidth,
      ...this.xs.map((x, i) => x + (this.after[i] ?? 0) + MARGIN),
      ...this.ir.items.map((item) => {
        if (item.kind === 'divider' || item.kind === 'delay')
          return this.widest(item.text, true) + 60;
        return 0;
      }),
    );
    return new Placer(this).place();
  }
}

/** 横の位置が決まった後に、上から順に置く。 */
class Placer {
  readonly a: Arranger;
  readonly headBottom: number;
  readonly messages: PlacedMessage[] = [];
  readonly bands: Exclude<PlacedItem, { kind: 'message' }>[] = [];
  readonly notes: PlacedNote[] = [];
  readonly frames: { depth: number; frame: PlacedFrame }[] = [];
  readonly open: OpenFrame[] = [];
  readonly bars: { level: number; bar: Rect }[] = [];
  /** 参加者ごとの、続いている活性の始まり */
  readonly active: number[][];
  readonly crosses: { x: number; y: number }[] = [];
  /** 矢印の文とメモで、ふさがっている場所 */
  readonly taken: Rect[] = [];
  readonly tops: number[];
  readonly lifeBottoms: (number | null)[];
  readonly creating = new Set<number>();
  readonly rows: Row[] = [];
  /** 次のメッセージで作る参加者の、`create` の行 */
  createLine: number | null = null;
  y: number;
  /** 直前のメモの上端 */
  noteTop: number | null = null;
  /** 直前のメッセージの後に、ほかのものを置いていない */
  isAfterMessage = false;

  constructor(a: Arranger) {
    this.a = a;
    const { participants } = a.ir;
    this.headBottom = MARGIN + a.boxHead + Math.max(0, ...participants.map(headHeight));
    this.tops = participants.map((p) => this.headBottom - headHeight(p));
    this.active = participants.map(() => []);
    this.lifeBottoms = participants.map(() => null);
    this.y = this.headBottom + MESSAGE_GAP;
  }

  x(i: number) {
    return this.a.xs[i] ?? 0;
  }

  /** 開いている枠を、この幅まで広げる。 */
  cover(left: number, right: number) {
    for (const f of this.open) {
      f.left = Math.min(f.left, left);
      f.right = Math.max(f.right, right);
    }
  }

  /** 活性の始まりと終わりの高さ。PlantUML と同じく、直前のメッセージに合わせる */
  lifeY() {
    const last = this.messages.at(-1);
    if (!last) return this.y;
    return last.y + (last.l === last.r ? SELF_HEIGHT : 0);
  }

  // @trace SPEC-SEQ-007
  placeLife({ id, change }: Life) {
    const i = this.a.indexes.get(id);
    if (i === undefined) return;
    const stack = this.active[i] ?? [];
    const y = this.lifeY();
    if (change === 'create') {
      this.creating.add(i);
      return;
    }
    if (change === 'activate') {
      this.lifeBottoms[i] = null;
      stack.push(y);
      const last = this.messages.at(-1);
      // 矢印の先を、始まった帯の端に合わせる
      if (last?.l === i && last.r !== i) last.leftLevel = Math.max(last.leftLevel, stack.length);
      if (last?.r === i) last.rightLevel = Math.max(last.rightLevel, stack.length);
      // 文も一緒にずれるので、ふさがっている場所に加える
      if (last) this.taken.push(this.textRect(last));
      return;
    }
    if (change === 'deactivate') return this.closeBar(i, y);
    while (stack.length > 0) this.closeBar(i, y);
    // 作られてすぐに破棄されるときは、箱の下に出す。間にメモなどがあれば、その下に出す
    const head = headHeight(this.a.ir.participants[i] as Participant);
    const free = this.isAfterMessage ? y : this.y + MESSAGE_GAP / 2;
    const end = Math.max(free, (this.tops[i] ?? 0) + head + MESSAGE_GAP);
    this.crosses.push({ x: this.x(i), y: end });
    this.lifeBottoms[i] = end;
    this.y = Math.max(this.y, end + 24);
  }

  closeBar(i: number, y: number) {
    const stack = this.active[i] ?? [];
    const start = stack.pop();
    if (start === undefined) return;
    const level = stack.length;
    const height = Math.max(MIN_BAR_HEIGHT, y - start);
    const x = this.x(i) - BAR_WIDTH / 2 + level * BAR_STEP;
    this.bars.push({ level, bar: { x, y: start, width: BAR_WIDTH, height } });
    this.y = Math.max(this.y, start + height + MESSAGE_GAP / 2);
  }

  /** `canShare` は、すぐ前がメッセージで、同じ高さに並べてよいとき */
  placeMessage(message: Message, canShare: boolean) {
    const { a } = this;
    const [l, r] = [a.indexOf(message.left), a.indexOf(message.right)];
    const isSelf = l !== null && l === r;
    const made = isSelf ? undefined : [l, r].find((i) => i !== null && this.creating.has(i));
    const head = made == null ? 0 : headHeight(a.ir.participants[made] as Participant);
    const height = Math.max(messageLines(message).length * TEXT_LINE + 4, head / 2);
    const last = this.messages.at(-1);
    const levelOf = (i: number | null) => (i === null ? 0 : (this.active[i]?.length ?? 0));
    const put = (y: number): PlacedMessage => ({
      ...{ message, l, r, y, top: y - height, made: made ?? null },
      ...{ leftLevel: levelOf(l), rightLevel: levelOf(r) },
      noteBottoms: { left: y - height, right: y - height },
    });
    // `&` の付くものは、文が重ならなければ、前のメッセージと同じ高さに出す
    let placed = put(canShare && last ? last.y : this.y + height);
    if (canShare) {
      const isLow = !last || placed.top >= last.top;
      // この後に始まる活性で文がずれるので、ずれた後の場所で確かめる
      const shifted = { ...placed, ...this.levelsAfter(message, l, r) };
      if (!isLow || !this.isFree(this.textRect(shifted))) placed = put(this.y + height);
    }
    const { y } = placed;
    this.messages.push(placed);
    this.taken.push(this.textRect(placed));
    if (made != null) {
      this.creating.delete(made);
      this.tops[made] = y - head / 2;
    }
    const bottom = y + Math.max(isSelf ? SELF_HEIGHT : 0, head / 2) + MESSAGE_GAP;
    this.y = Math.max(this.y, bottom);
    for (const i of [l, r]) {
      if (i === null) continue;
      this.lifeBottoms[i] = null;
      this.cover(this.x(i) - SIDE, this.x(i) + SIDE);
    }
    const { x1, x2 } = this.endsOf(placed);
    const text = this.textRect(placed);
    this.cover(text.x, text.x + text.width);
    if (isSelf) this.cover(x1, Math.max(x1, x2) + SELF_WIDTH);
    if (message.left.kind === 'near' || message.right.kind === 'near')
      this.cover(Math.min(x1, x2), Math.max(x1, x2));
  }

  /** 次のメッセージまでに始まる活性も含めた、両端の帯の重なり。`placeLife` と同じに数える */
  levelsAfter(message: Message, l: number | null, r: number | null) {
    const { items } = this.a.ir;
    const deepest = (end: number | null) => {
      if (end === null) return 0;
      let level = this.active[end]?.length ?? 0;
      let most = level;
      for (const item of items.slice(items.indexOf(message) + 1)) {
        if (item.kind === 'message') break;
        if (item.kind !== 'life' || this.a.indexes.get(item.id) !== end) continue;
        if (item.change === 'activate') most = Math.max(most, ++level);
        else if (item.change === 'deactivate') level = Math.max(0, level - 1);
        else if (item.change === 'destroy') level = 0;
      }
      return most;
    };
    return { leftLevel: deepest(l), rightLevel: deepest(r) };
  }

  isFree(r: Rect) {
    return this.taken.every(
      (t) =>
        t.x >= r.x + r.width ||
        t.x + t.width <= r.x ||
        t.y >= r.y + r.height ||
        t.y + t.height <= r.y,
    );
  }

  /** 矢印の文と、その下の線までの場所 */
  textRect(placed: PlacedMessage): Rect {
    const width = this.a.widest(messageLines(placed.message));
    const { textX } = this.endsOf(placed);
    const isSelf = placed.l !== null && placed.l === placed.r;
    const height = placed.y - placed.top + (isSelf ? SELF_HEIGHT : 0);
    return { x: isSelf ? textX : textX - width / 2, y: placed.top, width, height };
  }

  /** 矢印の両端。活性の帯があれば、その端に付ける */
  endsOf({ message, l, r, leftLevel, rightLevel, made }: PlacedMessage) {
    const { a } = this;
    const right = (i: number, level: number) => this.x(i) + level * BAR_STEP;
    const left = (i: number, level: number) =>
      this.x(i) + (level > 0 ? (level - 1) * BAR_STEP - BAR_WIDTH / 2 : 0);
    if (l !== null && l === r) {
      const x1 = right(l, leftLevel);
      return { x1, x2: right(l, rightLevel), textX: Math.max(x1, right(l, rightLevel)) + 8 };
    }
    const need = Math.max(NEAR_LENGTH, a.widest(messageLines(message)) + TEXT_PADDING);
    const toRight = l === null || r === null || l < r;
    let x1 = l === null ? 0 : toRight ? right(l, leftLevel) : left(l, leftLevel);
    let x2 = r === null ? a.width : toRight ? left(r, rightLevel) : right(r, rightLevel);
    if (made !== null) {
      // 作られた参加者の、箱の端に付ける
      const half = (a.widths[made] ?? 0) / 2;
      if (made === l) x1 = this.x(l) + (toRight ? half : -half);
      else x2 = this.x(made) + (toRight ? -half : half);
    }
    if (l === null && message.left.kind === 'near') x1 = x2 - need;
    if (r === null && message.right.kind === 'near') x2 = x1 + need;
    return { x1, x2, textX: (x1 + x2) / 2 };
  }

  // @trace SPEC-SEQ-011
  placeNote(item: Note | Reference) {
    const { a } = this;
    const last = this.messages.at(-1);
    const own = noteWidth(item, (l) => a.widest(l));
    const height = noteHeight(item);
    const at = a.spanOf(item.ids);
    const isSide = item.kind === 'note' && (item.place === 'left' || item.place === 'right');
    const base = { line: item.line, text: item.text, height };
    const kind = item.kind === 'ref' ? item.kind : item.shape;
    const attached = isSide && !at && last ? a.sideOf(item, last.message) : null;
    if (isSide && !at && !attached) return;
    let x = acrossMargin(this.open.length);
    let width = own;
    if (isSide) {
      const i = attached?.at ?? at?.from ?? 0;
      const side = attached?.side ?? item.place;
      this.cover(this.x(i) - SIDE, this.x(i) + SIDE);
      const isSelf = attached && last && last.l === last.r;
      if (side === 'left') x = this.x(i) - NOTE_GAP - own;
      else x = this.x(i) + a.sideOffset(i, isSelf ? last.message : null);
    } else if (at) {
      width = Math.max(own, item.kind === 'ref' ? 80 : 0);
      if (at.from !== at.to)
        width = Math.max(width, this.x(at.to) - this.x(at.from) + OVERHANG * 2);
      x = (this.x(at.from) + this.x(at.to) - width) / 2;
    } else width = Math.max(own, a.width - x * 2);
    // メッセージの横か、前のメモの横に、空いていれば置く
    let beside: number | null = null;
    if (attached && last && this.isAfterMessage) beside = last.noteBottoms[attached.side];
    else if (item.kind === 'note' && item.isParallel) beside = this.noteTop;
    const isBeside = beside !== null && this.isFree({ x, y: beside, width, height });
    const y = isBeside && beside !== null ? beside : this.y;
    this.notes.push({ ...base, kind, x, y, width });
    this.taken.push({ x, y, width, height });
    this.cover(x, x + width);
    this.noteTop = y;
    this.y = Math.max(this.y, y + height + MESSAGE_GAP);
    if (attached && last && isBeside) last.noteBottoms[attached.side] = y + height + 4;
    else this.isAfterMessage = false;
  }

  // @trace SPEC-SEQ-010
  closeFrame() {
    const frame = this.open.pop();
    if (!frame) return;
    const { start, sections, depth, y } = frame;
    const { a } = this;
    const count = a.xs.length;
    const isEmpty = frame.left > frame.right;
    const left = (isEmpty ? this.x(0) - SIDE : frame.left) - FRAME_PADDING;
    const need = Math.max(
      a.frameWidth(start, start.text, true),
      ...sections.map((s) => a.frameWidth(start, s.text, false)),
    );
    const right = Math.max(
      (isEmpty ? this.x(count - 1) + SIDE : frame.right) + FRAME_PADDING,
      left + need,
    );
    const height = this.y - 4 - y;
    this.frames.push({
      depth,
      frame: {
        ...{ line: start.line, label: start.label, text: start.text, sections },
        ...{ x: left, y, width: right - left, height },
        tabWidth: a.measure(start.label, true) + 24,
      },
    });
    this.cover(left, right);
    this.y += FRAME_PADDING;
  }

  // @trace SPEC-SEQ-014
  /** 前のものに付くメモと、`&` や `/` で並べるものの前には、足すと付く先が変わるので足せない。 */
  addRow(item: Exclude<SequenceItem, Life>, top: number) {
    const isAttached = item.kind === 'note' && item.place !== 'across' && item.ids.length === 0;
    const isBeside = 'isParallel' in item && item.isParallel;
    if (!isAttached && !isBeside) {
      const y = item.kind === 'message' ? (this.messages.at(-1)?.y ?? top) : top + ROW_EDGE;
      this.rows.push({ line: this.createLine ?? item.line, y });
    }
    if (item.kind === 'message') this.createLine = null;
  }

  placeItem(item: SequenceItem) {
    if (item.kind === 'life') {
      if (item.change === 'create') this.createLine ??= item.line;
      return this.placeLife(item);
    }
    const top = this.y;
    this.#place(item);
    this.addRow(item, top);
  }

  #place(item: Exclude<SequenceItem, Life>) {
    if (item.kind === 'note' || item.kind === 'ref') return this.placeNote(item);
    this.noteTop = null;
    const canShare = this.isAfterMessage;
    this.isAfterMessage = item.kind === 'message';
    if (item.kind === 'message') this.placeMessage(item, canShare && item.isParallel);
    else if (item.kind === 'space') this.y += item.height ?? SPACE_HEIGHT;
    else if (item.kind === 'frame') {
      const { y } = this;
      this.open.push({
        ...{ start: item, y, depth: this.open.length, sections: [] },
        ...{ left: Number.POSITIVE_INFINITY, right: Number.NEGATIVE_INFINITY },
      });
      this.y += FRAME_HEAD + Math.max(0, item.text.length - 1) * TEXT_LINE + 6;
    } else if (item.kind === 'else') {
      this.open.at(-1)?.sections.push({ y: this.y, text: item.text });
      this.y += item.text.length * TEXT_LINE + 8;
    } else if (item.kind === 'end') this.closeFrame();
    else {
      const height = Math.max(BAND_HEIGHT, item.text.length * TEXT_LINE + 16);
      this.bands.push({ ...item, y: this.y + height / 2, height });
      this.y += height + MESSAGE_GAP;
    }
  }

  // @trace SPEC-SEQ-012
  boxesOf(height: number): PlacedBox[] {
    const { ir, before, after } = this.a;
    return ir.boxes.flatMap(({ line, label, ids }) => {
      const at = this.a.spanOf(ids);
      if (!at) return [];
      const x = this.x(at.from) - (before[at.from] ?? 0) - 6;
      const right = this.x(at.to) + (after[at.to] ?? 0) + 6;
      const y = MARGIN / 2;
      return { line, label, x, y, width: right - x, height: height - MARGIN };
    });
  }

  place(): SequenceLayout {
    const { a } = this;
    for (const item of a.ir.items) this.placeItem(item);
    while (this.open.length > 0) this.closeFrame();
    this.active.forEach((stack, i) => {
      while (stack.length > 0) this.closeBar(i, this.y);
    });
    const height = this.y + MARGIN;
    const messages = this.messages.map((m): PlacedItem => {
      const isSelf = m.l !== null && m.l === m.r;
      return { kind: 'message', message: m.message, ...this.endsOf(m), y: m.y, isSelf };
    });
    return {
      ...{ width: a.width, height, notes: this.notes, crosses: this.crosses, rows: this.rows },
      items: [...this.bands, ...messages],
      frames: this.frames.sort((p, q) => p.depth - q.depth).map((f) => f.frame),
      bars: this.bars.sort((p, q) => p.level - q.level).map((b) => b.bar),
      boxes: this.boxesOf(height),
      participants: a.ir.participants.map((participant, i) => {
        const top = this.tops[i] ?? 0;
        return {
          ...{ participant, x: this.x(i), width: a.widths[i] ?? 0, top },
          lifeTop: top + headHeight(participant),
          lifeBottom: this.lifeBottoms[i] ?? height,
        };
      }),
    };
  }
}

// @trace SPEC-SEQ-003 SPEC-SEQ-004 SPEC-SEQ-006
/** 参加者を左から、メッセージを上から並べる。文が隣の線に重ならないように、間隔を広げる。 */
export const layoutSequence = (ir: SequenceIR, measure: Measure): SequenceLayout =>
  new Arranger(ir, measure).arrange();
