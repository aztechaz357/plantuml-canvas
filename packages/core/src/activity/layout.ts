import type {
  ActionShape,
  ActivityArrow,
  ActivityBody,
  ActivityBranch,
  ActivityIR,
  ActivityNote,
  ActivityStep,
} from './ir.ts';
import { gapId, stepsOf } from './parts.ts';

type Measure = (text: string, isBold?: boolean) => number;
type Texts = readonly string[];
type Size = { readonly width: number; readonly height: number };
type Xy = { readonly x: number; readonly y: number };
type Box = Xy & Size;

/** 図の中の 1 つ。`text` は、`activityText` に渡す名前 */
export type ActivityPart = { readonly step: number; readonly text: string | null };
/** 線が本文のどこに当たるか */
export type ActivityFlow = {
  /** 処理を足せる所。`gapOf` の形 */
  readonly gap: string | null;
  readonly text: string;
};

export type ActivityMark =
  'start' | 'stop' | 'end' | 'action' | 'connector' | 'note' | 'test' | 'merge';
export type PlacedMark = Box & {
  readonly id: string;
  /** 処理の番号と、文の名前。合わせる所の印やメモなら `null` */
  readonly part: ActivityPart | null;
  readonly mark: ActivityMark;
  readonly shape: ActionShape;
  readonly line: number;
  readonly text: Texts;
};
export type PlacedText = Xy & { readonly text: Texts; readonly width: number };
export interface PlacedWire {
  readonly id: string;
  readonly flow: ActivityFlow | null;
  readonly points: readonly Xy[];
  /** 文の左上 */
  readonly label: PlacedText | null;
  readonly style: ActivityArrow['style'];
  readonly hasHead: boolean;
}
export type PlacedGroup = Box & {
  readonly line: number;
  readonly label: Texts;
  readonly step: number;
};
export type PlacedLane = {
  readonly name: string;
  readonly label: Texts;
  readonly x: number;
  readonly width: number;
};
export interface ActivityLayout extends Size {
  readonly marks: readonly PlacedMark[];
  readonly wires: readonly PlacedWire[];
  /** 外側の囲みが先 */
  readonly groups: readonly PlacedGroup[];
  /** 並行の始まりと終わりの帯 */
  readonly bars: readonly (Box & {
    readonly id: string;
    readonly step: number;
    readonly isThin: boolean;
  })[];
  readonly texts: readonly PlacedText[];
  readonly lanes: readonly PlacedLane[];
  readonly laneHead: number;
}

export const ACTIVITY_LINE = 18;
const MARGIN = 20;
const GAP = 26;
/** 帯やひし形につなぐ線の長さ */
const JOIN = 22;
/** 横に並べたものの間 */
const COLUMN_GAP = 24;
/** 繰り返しの線と、中の処理の間 */
const GUTTER = 18;
const NOTE_GAP = 16;
const MERGE = 24;
const LABEL_X = 6;
const GROUP_PADDING = 14;
const GROUP_HEAD = 28;
/** 何もない枝の、線の両側 */
const BARE = 10;

/** レーンの中央から数えた所。レーンの位置は、幅が決まってから決まる */
type At = { readonly lane: number; readonly dx: number };
/** `flow` は、ここから出る線か、ここへ入る線が当たる所 */
type Spot = At & { readonly y: number; readonly flow?: ActivityFlow | null };
type Extent = { readonly left: number; readonly right: number };
type Label = Spot & { readonly text: Texts; readonly width: number };

type Wire = {
  readonly from: Spot;
  readonly to: Spot;
  /**
   * `down` は下へ、`out` はひし形から枝へ、`in` は枝からひし形へ、`path` は `via` のとおりに引く。
   * ひし形の横に出入りするかは、レーンの位置が決まってから決まる
   */
  readonly kind: 'down' | 'out' | 'in' | 'path';
  readonly via?: readonly Spot[];
  /** ひし形の、中央から端まで */
  readonly half?: Size;
  readonly label?: Label | null;
  readonly style?: ActivityArrow['style'];
  readonly hasHead: boolean;
  readonly flow?: ActivityFlow | null;
};
type Mark = Spot &
  Size & {
    readonly mark: ActivityMark;
    readonly shape: ActionShape;
    readonly line: number;
    readonly text: Texts;
    readonly part: ActivityPart | null;
  };
type Bar = {
  readonly step: number;
  readonly ends: readonly At[];
  readonly y: number;
  readonly isThin: boolean;
  readonly label: Texts;
};
type Group = {
  readonly extents: ReadonlyMap<number, Extent>;
  readonly y: number;
  readonly height: number;
  readonly line: number;
  readonly label: Texts;
  readonly step: number;
};

/** 置き終えたまとまり。上端が `y = 0` */
type Block = {
  height: number;
  extents: Map<number, Extent>;
  entry: Spot | null;
  /** `null` なら、ここで流れが終わる */
  exit: Spot | null;
  marks: Mark[];
  wires: Wire[];
  bars: Bar[];
  groups: Group[];
  /** 繰り返しを途中で抜ける所 */
  breaks: Spot[];
};

// @trace SPEC-ACT-014
/** 分かれる線の文を、UML のガードの形 `[はい]` にする。本文で囲んであれば、そのまま */
const guard = (text: Texts): Texts =>
  text.length === 0 || (text[0]?.startsWith('[') && text.at(-1)?.endsWith(']'))
    ? text
    : text.map((t, i) => (i === 0 ? '[' : '') + t + (i === text.length - 1 ? ']' : ''));

const emptyBlock = (): Block => ({
  ...{ height: 0, extents: new Map(), entry: null, exit: null },
  ...{ marks: [], wires: [], bars: [], groups: [], breaks: [] },
});

const spot = (lane: number, dx: number, y: number): Spot => ({ lane, dx, y });

function widen(block: Block, lane: number, left: number, right: number) {
  const now = block.extents.get(lane);
  block.extents.set(lane, {
    left: Math.min(now?.left ?? left, left),
    right: Math.max(now?.right ?? right, right),
  });
}

/** `inner` を `into` に、下へ `y`、レーンごとに `shifts` だけずらして入れる。 */
function place(into: Block, inner: Block, y: number, shifts?: ReadonlyMap<number, number>) {
  const by = (lane: number) => shifts?.get(lane) ?? 0;
  const move = <T extends Spot>(s: T): T => ({ ...s, dx: s.dx + by(s.lane), y: s.y + y });
  const moveExtents = (extents: ReadonlyMap<number, Extent>) =>
    new Map(
      [...extents].map(([lane, { left, right }]) => [
        lane,
        { left: left + by(lane), right: right + by(lane) },
      ]),
    );
  for (const [lane, { left, right }] of moveExtents(inner.extents)) widen(into, lane, left, right);
  into.marks.push(...inner.marks.map(move));
  into.breaks.push(...inner.breaks.map(move));
  into.wires.push(
    ...inner.wires.map((w) => ({
      ...{ ...w, from: move(w.from), to: move(w.to) },
      ...(w.via && { via: w.via.map(move) }),
      ...(w.label && { label: move(w.label) }),
    })),
  );
  into.bars.push(
    ...inner.bars.map((b) => ({
      ...{ ...b, y: b.y + y },
      ends: b.ends.map((e) => ({ ...e, dx: e.dx + by(e.lane) })),
    })),
  );
  into.groups.push(
    ...inner.groups.map((g) => ({ ...g, y: g.y + y, extents: moveExtents(g.extents) })),
  );
  return { entry: inner.entry && move(inner.entry), exit: inner.exit && move(inner.exit) };
}

class Arranger {
  readonly measure: Measure;

  /** 処理の番号 */
  readonly numbers: ReadonlyMap<object, number>;

  constructor(measure: Measure, ir: ActivityIR) {
    this.measure = measure;
    this.numbers = new Map(stepsOf(ir.body).map(({ step }, i) => [step, i]));
  }

  numberOf(step: object): number {
    return this.numbers.get(step) ?? 0;
  }

  partOf(step: object, text: string | null): ActivityPart {
    const number = this.numberOf(step);
    return { step: number, text: text && `${number}.${text}` };
  }

  /** `step` の `index` 番目の並びの始まり。`text` は、入ってくる線の文の名前 */
  startOf(step: object, index: number, text?: string): ActivityFlow {
    const number = this.numberOf(step);
    const gap = gapId({ kind: 'start', step: number, body: index });
    return { gap, text: text ? `${number}.${text}` : gap };
  }

  afterOf(step: object, text?: string): ActivityFlow {
    const number = this.numberOf(step);
    const gap = gapId({ kind: 'after', step: number });
    return { gap, text: text ? `${number}.${text}` : gap };
  }

  textSize(text: Texts): Size {
    return {
      width: Math.max(0, ...text.map((t) => this.measure(t))),
      height: text.length * ACTIVITY_LINE,
    };
  }

  /** 線の右に書く文。`y` は上端 */
  label(at: At, y: number, text: Texts): Label | null {
    if (text.length === 0) return null;
    return { lane: at.lane, dx: at.dx + LABEL_X, y, text, width: this.textSize(text).width };
  }

  /** 文と、その幅を入れる。 */
  wire(block: Block, wire: Wire) {
    const { flow = wire.from.flow ?? wire.to.flow ?? null } = wire;
    block.wires.push({ ...wire, flow });
    const { label } = wire;
    if (label) widen(block, label.lane, label.dx, label.dx + label.width + 4);
  }

  mark(block: Block, mark: Mark) {
    block.marks.push(mark);
    widen(block, mark.lane, mark.dx - mark.width / 2, mark.dx + mark.width / 2);
  }

  /** 1 つの印だけのまとまり */
  single(
    step: Pick<ActivityStep, 'lane' | 'line'>,
    part: ActivityPart | null,
    mark: ActivityMark,
    size: Size,
    text: Texts = [],
    shape: ActionShape = ';',
  ): Block {
    const block = emptyBlock();
    const at = spot(step.lane, 0, 0);
    this.mark(block, { ...at, ...size, mark, shape, text, part, line: step.line });
    block.height = size.height;
    block.entry = at;
    block.exit = { ...at, y: size.height };
    return block;
  }

  actionSize(text: Texts, shape: ActionShape = ';'): Size {
    const { width, height } = this.textSize(text);
    return {
      width: Math.max(50, width + (shape === ';' || shape === ']' ? 28 : 44)),
      height: Math.max(ACTIVITY_LINE, height) + 16,
    };
  }

  testSize(text: Texts): Size {
    if (text.length === 0) return { width: MERGE, height: MERGE };
    const { width, height } = this.textSize(text);
    // 文の四隅が、ひし形の辺の内側に入る大きさ
    return { width: Math.ceil(width / 0.6) + 12, height: Math.ceil(height / 0.4) + 4 };
  }

  /** 縦の線だけを足す。文があれば、入る長さにする。 */
  extend(block: Block, arrow: Pick<ActivityArrow, 'text' | 'style'>, flow: ActivityFlow) {
    const from = block.exit;
    if (!from) return;
    const top = block.height;
    block.height += this.textSize(arrow.text).height + 12;
    const to = { ...from, y: block.height, flow };
    const label = this.label(from, top + 4, arrow.text);
    this.wire(block, { from, to, kind: 'down', label, style: arrow.style, hasHead: false, flow });
    block.exit = to;
  }

  /** 上から順に並べる。`lane` は、処理がないときに線を通すレーン。`start` は、入ってくる線 */
  body({ steps, tail }: ActivityBody, lane: number, start: ActivityFlow | null = null): Block {
    const block = emptyBlock();
    const own = start && { ...start, text: start.gap ?? start.text };
    if (steps.length === 0) {
      block.entry = { ...spot(lane, 0, 0), flow: start };
      block.exit = block.entry;
      widen(block, lane, -BARE, BARE);
      if (tail && own) this.extend(block, tail, own);
      return block;
    }
    const [first] = steps;
    if (first?.arrow) {
      block.entry = { ...spot(first.lane, 0, 0), flow: start };
      block.exit = block.entry;
      this.extend(block, first.arrow, own ?? { gap: 'b', text: 'b' });
    }
    for (const [i, step] of steps.entries()) {
      if (step.kind === 'kill' || step.kind === 'break') {
        // 何もない枝の `break` も、枝の入り口から出る
        block.entry ??= i === 0 ? { ...spot(step.lane, 0, 0), flow: start } : null;
        const from = block.exit ?? (i === 0 ? block.entry : null);
        if (from) widen(block, from.lane, from.dx - BARE, from.dx + BARE);
        if (step.kind === 'break' && from) block.breaks.push(from);
        block.exit = null;
        if (step.notes.length === 0) continue;
      }
      const inner = this.withNotes(this.step(step), step);
      const from = block.exit;
      const arrow = i === 0 ? null : step.arrow;
      const text = arrow?.text ?? [];
      const top = block.height;
      const height = this.textSize(text).height;
      const gap = i === 0 && !from ? 0 : height > 0 ? height + 28 : GAP;
      const { entry, exit } = place(block, inner, top + gap);
      if (from && entry) {
        const label = this.label(from, top + 4, text);
        const style = arrow?.style ?? 'solid';
        this.wire(block, { from, to: entry, kind: 'down', label, style, hasHead: true });
      }
      if (i === 0) block.entry ??= entry && { ...entry, flow: start };
      block.exit = exit && { ...exit, flow: this.afterOf(step) };
      block.height = top + gap + inner.height;
    }
    const last = steps.at(-1);
    if (tail && last) this.extend(block, tail, this.afterOf(last));
    return block;
  }

  // @trace SPEC-ACT-007
  /** メモを、相手の左右に縦に並べる。 */
  withNotes(inner: Block, { notes, lane, kind }: ActivityStep): Block {
    if (notes.length === 0) return inner;
    const sizeOf = ({ text }: ActivityNote): Size => {
      const { width, height } = this.textSize(text);
      return { width: width + 28, height: Math.max(ACTIVITY_LINE, height) + 12 };
    };
    const bySide = Map.groupBy(notes, (n) => n.side);
    const heightOf = (all: readonly ActivityNote[]) =>
      all.reduce((sum, n) => sum + sizeOf(n).height + 8, -8);
    const tallest = Math.max(...[...bySide.values()].map(heightOf));
    const block = emptyBlock();
    // 大きなまとまりのメモは、上端にそろえる
    const isCentered = !['if', 'switch', 'while', 'repeat', 'fork', 'split', 'group'].includes(
      kind,
    );
    const top = isCentered ? Math.max(0, (tallest - inner.height) / 2) : 0;
    Object.assign(block, place(block, inner, top));
    block.height = Math.max(inner.height + top, tallest);
    const { left, right } = inner.extents.get(lane) ?? { left: 0, right: 0 };
    for (const [side, all] of bySide) {
      let y = isCentered ? top + (inner.height - heightOf(all)) / 2 : 0;
      for (const note of all) {
        const size = sizeOf(note);
        const dx =
          side === 'left' ? left - NOTE_GAP - size.width / 2 : right + NOTE_GAP + size.width / 2;
        const { text, line } = note;
        const at = { ...spot(lane, dx, y), ...size, part: null };
        this.mark(block, { ...at, mark: 'note', shape: ';', text, line });
        y += size.height + 8;
      }
    }
    return block;
  }

  step(step: ActivityStep): Block {
    switch (step.kind) {
      case 'start':
        return this.single(step, this.partOf(step, null), 'start', { width: 22, height: 22 });
      case 'stop':
      case 'end': {
        const block = this.single(step, this.partOf(step, null), step.kind, {
          width: 24,
          height: 24,
        });
        block.exit = null;
        return block;
      }
      case 'kill':
      case 'break':
        return emptyBlock();
      case 'action':
        return this.single(
          step,
          this.partOf(step, 'text'),
          'action',
          this.actionSize(step.text, step.shape),
          step.text,
          step.shape,
        );
      case 'connector':
        return this.single(
          step,
          this.partOf(step, null),
          'connector',
          { width: 26, height: 26 },
          step.text,
        );
      case 'note': {
        const { width, height } = this.textSize(step.text);
        const size = { width: width + 28, height: Math.max(ACTIVITY_LINE, height) + 12 };
        return this.single(step, null, 'note', size, step.text);
      }
      case 'if':
        return this.branches(step, step.branches);
      case 'switch':
        return this.fan(step);
      case 'while':
        return this.whileLoop(step);
      case 'repeat':
        return this.repeatLoop(step);
      case 'fork':
      case 'split':
        return this.fork(step);
      case 'group':
        return this.group(step);
    }
  }

  // @trace SPEC-ACT-004
  /** `elseif` は、`else` の中の `if` として並べる。 */
  branches(
    step: ActivityStep & { readonly kind: 'if' },
    branches: readonly ActivityBranch[],
    index = 0,
  ): Block {
    const { lane } = step;
    const [first, second] = branches.slice(index);
    const bodyOf = (branch: ActivityBranch | undefined, i: number) =>
      this.body(branch?.body ?? NOTHING, lane, branch ? this.startOf(step, i, `label${i}`) : null);
    const own = { label: guard(first?.label ?? []), block: bodyOf(first, index) };
    const next = index + 1;
    const other =
      second?.test == null
        ? { label: guard(second?.label ?? []), block: bodyOf(second, next) }
        : { label: guard(second.lead), block: this.branches(step, branches, next) };
    // `elseif` へ入る線には、処理を足せない
    if (second?.test != null && other.block.entry)
      other.block.entry = {
        ...other.block.entry,
        flow: { gap: null, text: `${this.numberOf(step)}.lead${next}` },
      };
    const isBare = (body: ActivityBody | undefined) => !body || (!body.steps[0] && !body.tail);
    const isBareElse = !second || (second.test === null && isBare(second.body));
    const at = { lane, line: first?.line ?? step.line, part: this.partOf(step, `test${index}`) };
    return this.columns(at, first?.test ?? [], [own, other], index === 0, isBareElse);
  }

  fan(step: ActivityStep & { readonly kind: 'switch' }): Block {
    const columns = step.branches.map(({ label, body }, i) => ({
      label: guard(label),
      block: this.body(body, step.lane, this.startOf(step, i, `label${i}`)),
    }));
    const at = { ...step, part: this.partOf(step, 'test') };
    return this.columns(at, step.test, columns, true, false);
  }

  /** 横に並べるための、レーンごとのずらす幅。`least` は、2 つの枝の線を中央から離す幅 */
  shifts(columns: readonly Block[], home: number, least: number, isBareLast: boolean) {
    const all = columns.map(() => new Map<number, number>());
    const lanes = new Set(columns.flatMap((c) => [...c.extents.keys()]));
    for (const lane of lanes) {
      const inside = columns.flatMap((c, i) => {
        const extent = c.extents.get(lane);
        return extent ? [{ i, ...extent, line: c.entry?.lane === lane ? c.entry.dx : 0 }] : [];
      });
      const [a, b] = inside;
      if (!a || !b) continue;
      const atLeast = lane === home ? least : 0;
      if (inside.length === 2) {
        const isOnAxis = isBareLast && b.i === columns.length - 1;
        const first = isOnAxis ? 0 : Math.min(-a.right - COLUMN_GAP / 2, -atLeast - a.line);
        const start = isOnAxis ? a.right + COLUMN_GAP / 2 : COLUMN_GAP / 2;
        all[a.i]?.set(lane, first);
        all[b.i]?.set(lane, Math.max(start - b.left, atLeast - b.line));
        continue;
      }
      let edge = 0;
      const axes = inside.map(({ left, right }) => {
        const at = edge - left;
        edge += right - left + COLUMN_GAP;
        return at;
      });
      const center = ((axes[0] ?? 0) + (axes.at(-1) ?? 0)) / 2;
      for (const [n, { i }] of inside.entries()) all[i]?.set(lane, (axes[n] ?? 0) - center);
    }
    return all;
  }

  /** 条件のひし形の下に、枝を横に並べ、下で合わせる。 */
  columns(
    { lane, line, part }: Pick<ActivityStep, 'lane' | 'line'> & { readonly part: ActivityPart },
    test: Texts,
    columns: readonly { readonly label: Texts; readonly block: Block }[],
    hasMerge: boolean,
    isBareLast: boolean,
  ): Block {
    const size = this.testSize(test);
    const block = emptyBlock();
    const own = { ...spot(lane, 0, 0), ...size, part };
    this.mark(block, { ...own, mark: 'test', shape: ';', text: test, line });
    block.entry = spot(lane, 0, 0);
    const half = { width: size.width / 2, height: size.height / 2 };
    const center = spot(lane, 0, half.height);
    const labelHeight = Math.max(0, ...columns.map((c) => this.textSize(c.label).height));
    const top = size.height + 12 + Math.max(16, labelHeight + 12);
    for (const { block: inner, label } of columns) {
      const at = inner.entry;
      if (at) widen(inner, at.lane, at.dx - BARE, at.dx + LABEL_X + this.textSize(label).width);
    }
    const blocks = columns.map((c) => c.block);
    const shifts = this.shifts(blocks, lane, half.width + 14, isBareLast);
    const exits: Spot[] = [];
    let bottom = top;
    for (const [i, { block: inner, label }] of columns.entries()) {
      const { entry, exit } = place(block, inner, top, shifts[i]);
      bottom = Math.max(bottom, top + inner.height);
      const isBare = inner.marks.length === 0;
      if (entry)
        this.wire(block, {
          ...{ from: center, to: entry, kind: 'out', half, hasHead: !isBare },
          label: this.label(entry, size.height + 14, label),
        });
      if (exit) exits.push(exit);
    }
    block.height = bottom;
    this.join(block, lane, line, exits, hasMerge && exits.length > 1);
    return block;
  }

  /** 枝の終わりを、下で 1 本に合わせる。 */
  join(block: Block, lane: number, line: number, exits: readonly Spot[], hasMerge: boolean) {
    const [only, second] = exits;
    if (!only) {
      block.exit = null;
      return;
    }
    const bottom = block.height;
    if (!second) {
      const to = { ...only, y: bottom };
      if (only.y < bottom) this.wire(block, { from: only, to, kind: 'down', hasHead: false });
      block.exit = to;
      return;
    }
    const size = hasMerge ? MERGE : 0;
    const top = bottom + JOIN;
    const half = { width: size / 2, height: size / 2 };
    const to = spot(lane, 0, top + half.height);
    if (hasMerge) {
      const at = { ...spot(lane, 0, top), width: size, height: size, part: null };
      this.mark(block, { ...at, mark: 'merge', shape: ';', text: [], line });
    } else widen(block, lane, -BARE, BARE);
    for (const from of exits) this.wire(block, { from, to, kind: 'in', half, hasHead: hasMerge });
    block.height = top + size;
    block.exit = spot(lane, 0, block.height);
  }

  /** 繰り返しの線の途中に、`backward` の処理を置く。線の、レーンの中央からの幅を返す。 */
  backward(
    block: Block,
    step: ActivityStep & { readonly kind: 'while' | 'repeat' },
    least: number,
    [top, bottom]: readonly [number, number],
  ): { readonly dx: number; readonly box: Mark | null } {
    const { lane, line, backward } = step;
    const edge = Math.max(block.extents.get(lane)?.right ?? 0, least) + GUTTER;
    if (!backward) {
      widen(block, lane, 0, edge + 4);
      return { dx: edge, box: null };
    }
    const size = this.actionSize(backward);
    const dx = edge + size.width / 2;
    const at = spot(lane, dx, (top + bottom - size.height) / 2);
    const part = this.partOf(step, 'backward');
    const box: Mark = { ...at, ...size, mark: 'action', shape: ';', text: backward, line, part };
    this.mark(block, box);
    return { dx, box };
  }

  /** `from` から、右の線を上って `to` へ戻る。`via` は、右の線に出るまで */
  back(
    block: Block,
    { dx, box }: { readonly dx: number; readonly box: Mark | null },
    from: Spot,
    via: readonly Spot[],
    to: Spot,
    label: Label | null = null,
    flow = from.flow ?? null,
  ) {
    const low = { ...to, dx, y: via.at(-1)?.y ?? from.y };
    const high = { ...to, dx };
    if (!box) {
      this.wire(block, {
        from,
        to,
        via: [...via, low, high],
        kind: 'path',
        label,
        hasHead: true,
        flow,
      });
      return;
    }
    const under = { ...box, y: box.y + box.height };
    this.wire(block, {
      from,
      to: under,
      via: [...via, low],
      kind: 'path',
      label,
      hasHead: true,
      flow,
    });
    this.wire(block, { from: box, to, via: [high], kind: 'path', hasHead: true });
  }

  /** ひし形の横から出る線の、上に書く文 */
  sideLabel(block: Block, lane: number, y: number, text: Texts, at: number, isLeft: boolean) {
    if (text.length === 0) return null;
    const { width, height } = this.textSize(text);
    const dx = isLeft ? at - 4 - width : at + 4;
    widen(block, lane, dx, dx + width);
    return { ...spot(lane, dx, y - height - 1), text, width };
  }

  // @trace SPEC-ACT-004
  whileLoop(step: ActivityStep & { readonly kind: 'while' }): Block {
    const { lane, test, body } = step;
    const [yes, no] = [guard(step.yes), guard(step.no)];
    const inner = this.body(body, lane, this.startOf(step, 0, 'yes'));
    const { breaks } = inner;
    inner.breaks = [];
    const own = { ...step, part: this.partOf(step, 'test') };
    const block = this.columns(own, test, [{ label: yes, block: inner }], false, false);
    const { width, height } = this.testSize(test);
    const middle = height / 2;
    // 文がひし形の上にはみ出す分だけ、全体を下げる
    const noLabel = this.sideLabel(block, lane, middle, no, -width / 2, true);
    const lift = Math.max(0, -(noLabel?.y ?? 0));
    // 途中で抜ける所も、枝のずれに合わせる（枝は 1 つなので、横にはずれない）
    const top = block.height - inner.height;
    const last = block.exit;
    const bottom = block.height + 12;
    if (last) {
      const gutter = this.backward(block, step, width / 2, [middle, bottom]);
      const to = spot(lane, width / 2, middle);
      this.back(block, gutter, last, [{ ...last, y: bottom }], to);
    }
    const from = { ...spot(lane, -width / 2, middle), flow: this.afterOf(step, 'no') };
    this.leave(block, lane, from, noLabel, bottom + 14);
    this.leaveBreaks(block, lane, breaks, top);
    return this.lower(block, lift);
  }

  /** 左の線を下って、`y` で中央に戻る。 */
  leave(block: Block, lane: number, from: Spot, label: Label | null, y: number) {
    const dx = (block.extents.get(lane)?.left ?? 0) - GUTTER;
    widen(block, lane, dx - 4, 0);
    const to = spot(lane, 0, y);
    const via = [spot(lane, dx, from.y), spot(lane, dx, y)];
    this.wire(block, { from, to, via, kind: 'path', label, hasHead: false });
    block.height = y;
    block.exit = to;
  }

  leaveBreaks(block: Block, lane: number, breaks: readonly Spot[], top: number) {
    const dx = (block.extents.get(lane)?.left ?? 0) + 4;
    for (const b of breaks) {
      const from = { ...b, y: b.y + top };
      const y = from.y + 10;
      const to = spot(lane, dx, y);
      this.wire(block, { from, to, via: [{ ...from, y }], kind: 'path', hasHead: true });
    }
  }

  lower(inner: Block, by: number): Block {
    if (by === 0) return inner;
    const block = emptyBlock();
    Object.assign(block, place(block, inner, by));
    block.height = inner.height + by;
    return block;
  }

  // @trace SPEC-ACT-004
  repeatLoop(step: ActivityStep & { readonly kind: 'repeat' }): Block {
    const { lane, line, first, test, body } = step;
    const [yes, no] = [guard(step.yes), guard(step.no)];
    const inner = this.body(body, lane, this.startOf(step, 0));
    const { breaks } = inner;
    inner.breaks = [];
    const headSize = first ? this.actionSize(first) : { width: MERGE, height: MERGE };
    const part = this.partOf(step, first && 'first');
    const block = this.single(step, part, first ? 'action' : 'merge', headSize, first ?? []);
    const head = spot(lane, headSize.width / 2, headSize.height / 2);
    const top = headSize.height + GAP;
    const { entry, exit } = place(block, inner, top);
    if (block.exit && entry)
      this.wire(block, { from: block.exit, to: entry, kind: 'down', hasHead: true });
    block.height = top + inner.height;
    block.exit = exit;
    if (test) {
      const size = this.testSize(test);
      const y = block.height + Math.max(GAP, this.textSize(yes).height - size.height / 2 + 14);
      const at = spot(lane, 0, y);
      const own = { ...at, ...size, part: this.partOf(step, 'test') };
      this.mark(block, { ...own, mark: 'test', shape: ';', text: test, line });
      if (exit) this.wire(block, { from: exit, to: at, kind: 'down', hasHead: true });
      const side = spot(lane, size.width / 2, y + size.height / 2);
      const label = this.sideLabel(block, lane, side.y, yes, side.dx, false);
      const gutter = this.backward(block, step, side.dx, [head.y, side.y]);
      const flow = { gap: null, text: `${this.numberOf(step)}.yes` };
      this.back(block, gutter, side, [], head, label, flow);
      block.height = y + size.height;
      block.exit = { ...at, y: block.height };
      if (no.length > 0) this.extend(block, { text: no, style: 'solid' }, this.afterOf(step, 'no'));
    }
    if (breaks.length === 0) return block;
    const from = block.exit;
    const y = block.height + 16;
    const dx = (block.extents.get(lane)?.left ?? 0) - GUTTER;
    widen(block, lane, dx - 4, 0);
    const to = spot(lane, 0, y);
    if (from)
      this.wire(block, { from, to, kind: 'down', hasHead: false, flow: this.afterOf(step) });
    for (const b of breaks) {
      const at = { ...b, y: b.y + top };
      const turn = at.y + 10;
      const via = [{ ...at, y: turn }, spot(lane, dx, turn), spot(lane, dx, y)];
      this.wire(block, { from: at, to, via, kind: 'path', hasHead: false });
    }
    block.height = y;
    block.exit = to;
    return block;
  }

  // @trace SPEC-ACT-005
  fork(step: ActivityStep & { readonly kind: 'fork' | 'split' }): Block {
    const { lane, line, bodies, isMerge, label, kind } = step;
    const block = emptyBlock();
    const blocks = bodies.map((b, i) => this.body(b, lane, this.startOf(step, i)));
    for (const inner of blocks) {
      const at = inner.entry;
      if (at) widen(inner, at.lane, at.dx - 20, at.dx + 20);
    }
    const isThin = kind === 'split';
    const thickness = isThin ? 2 : 6;
    const top = thickness + JOIN;
    const shifts = this.shifts(blocks, lane, 0, false);
    const placed = blocks.map((b, i) => place(block, b, top, shifts[i]));
    const barOf = (spots: readonly (Spot | null)[], y: number, text: Texts): Bar => ({
      ends: [spot(lane, 0, 0), ...spots.filter((s) => s !== null)],
      ...{ y, isThin, label: text, step: this.numberOf(step) },
    });
    block.bars.push(
      barOf(
        placed.map((p) => p.entry),
        0,
        [],
      ),
    );
    for (const [i, { entry }] of placed.entries()) {
      const hasHead = (blocks[i]?.marks.length ?? 0) > 0;
      if (entry)
        this.wire(block, { from: { ...entry, y: thickness }, to: entry, kind: 'down', hasHead });
    }
    block.entry = spot(lane, 0, 0);
    block.height = top + Math.max(...blocks.map((b) => b.height));
    const exits = placed.flatMap((p) => p.exit ?? []);
    if (isMerge || exits.length === 0) {
      this.join(block, lane, line, exits, true);
      return block;
    }
    const y = block.height + JOIN;
    for (const from of exits)
      this.wire(block, { from, to: { ...from, y }, kind: 'down', hasHead: true });
    block.bars.push(barOf(exits, y, label));
    const last = Math.max(lane, ...exits.map((e) => e.lane));
    const right = block.extents.get(last)?.right ?? 0;
    if (label.length > 0) widen(block, last, 0, right + this.textSize(label).width + 10);
    block.height = y + thickness;
    block.exit = spot(lane, 0, block.height);
    return block;
  }

  // @trace SPEC-ACT-005
  group(step: ActivityStep & { readonly kind: 'group' }): Block {
    const { lane, line, label, body } = step;
    const inner = this.body(body, lane, this.startOf(step, 0));
    const block = emptyBlock();
    const { entry, exit } = place(block, inner, GROUP_HEAD);
    const lanes = [...block.extents.keys()];
    const [from, to] = [Math.min(...lanes), Math.max(...lanes)];
    for (let i = from; i <= to; i++) {
      const { left, right } = block.extents.get(i) ?? { left: 0, right: 0 };
      widen(block, i, left - GROUP_PADDING, right + GROUP_PADDING);
    }
    // 見出しが、中央を通る線に重ならないようにする
    widen(block, from, -(this.textSize(label).width + 24), 0);
    block.height = GROUP_HEAD + inner.height + GROUP_PADDING;
    block.groups.unshift({
      ...{ extents: new Map(block.extents), y: 0, height: block.height, line, label },
      step: this.numberOf(step),
    });
    block.entry = entry;
    block.exit = exit;
    if (exit) {
      const end = { ...exit, y: block.height };
      this.wire(block, { from: exit, to: end, kind: 'down', hasHead: false });
      block.exit = end;
    }
    return block;
  }
}

const NOTHING: ActivityBody = { steps: [], tail: null };

/** 同じ所や、まっすぐ続く途中の点を除く。 */
function tidy(points: readonly Xy[]): Xy[] {
  const all: Xy[] = [];
  for (const p of points) {
    const [a, b] = [all.at(-2), all.at(-1)];
    if (b && b.x === p.x && b.y === p.y) continue;
    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) all.pop();
    all.push({ x: p.x, y: p.y });
  }
  return all;
}

function pointsOf(wire: Wire, at: (s: Spot) => Xy): Xy[] {
  const [a, b] = [at(wire.from), at(wire.to)];
  const { kind, half = { width: 0, height: 0 }, via = [] } = wire;
  if (kind === 'path') return tidy([a, ...via.map(at), b]);
  if (kind === 'down') {
    const y = Math.max(a.y, b.y - 14);
    return tidy([a, { x: a.x, y }, { x: b.x, y }, b]);
  }
  if (kind === 'out') {
    const side = b.x < a.x ? -half.width : half.width;
    if (Math.abs(b.x - a.x) > half.width + 4)
      return tidy([{ x: a.x + side, y: a.y }, { x: b.x, y: a.y }, b]);
    const y = a.y + half.height;
    return tidy([{ x: a.x, y }, { x: a.x, y: y + 8 }, { x: b.x, y: y + 8 }, b]);
  }
  const side = a.x < b.x ? -half.width : half.width;
  if (Math.abs(b.x - a.x) > half.width + 4)
    return tidy([a, { x: a.x, y: b.y }, { x: b.x + side, y: b.y }]);
  const y = b.y - half.height;
  return tidy([a, { x: a.x, y: y - 12 }, { x: b.x, y: y - 12 }, { x: b.x, y }]);
}

// @trace SPEC-ACT-006 SPEC-ACT-009
/** 上から下へ並べる。レーンがあれば、レーンごとに列を分ける。 */
export function layoutActivity(ir: ActivityIR, measure: Measure): ActivityLayout {
  const block = new Arranger(measure, ir).body({ ...ir.body, tail: null }, 0);
  // PlantUML も、1 つだけのレーンは描かない
  const hasLanes = ir.lanes.length > 1;
  const count = Math.max(1, ir.lanes.length);
  const headLines = Math.max(0, ...ir.lanes.map((l) => l.label.length));
  const laneHead = hasLanes ? headLines * ACTIVITY_LINE + 14 : 0;
  const lanes: PlacedLane[] = [];
  const axes: number[] = [];
  let x = hasLanes ? 0 : MARGIN;
  for (let i = 0; i < count; i++) {
    const { left, right } = block.extents.get(i) ?? { left: 0, right: 0 };
    const lane = hasLanes ? ir.lanes[i] : undefined;
    const padding = hasLanes ? MARGIN : 0;
    const own = right - left + padding * 2;
    const width = Math.max(own, ...(lane?.label.map((t) => measure(t, true) + 28) ?? []));
    axes.push(x + (width - own) / 2 + padding - left);
    if (lane) lanes.push({ ...lane, x, width });
    x += width;
  }
  const top = laneHead + MARGIN;
  const at = ({ lane, dx, y }: Spot): Xy => ({ x: (axes[lane] ?? 0) + dx, y: y + top });
  const texts: PlacedText[] = [];
  const bars = block.bars.map(({ ends, y, isThin, label, step }, i) => {
    const xs = ends.map((e) => at({ ...e, y }).x);
    const left = Math.min(...xs) - 20;
    const width = Math.max(...xs) + 20 - left;
    const height = isThin ? 2 : 6;
    if (label.length > 0)
      texts.push({
        ...{ x: left + width + 6, y: y + top + height / 2 - ACTIVITY_LINE / 2, text: label },
        width: Math.max(...label.map((t) => measure(t))),
      });
    return { id: `b${i}`, step, x: left, y: y + top, width, height, isThin };
  });
  return {
    width: x + (hasLanes ? 0 : MARGIN),
    height: top + block.height + MARGIN,
    marks: block.marks.map(({ lane, dx, y, flow: _, ...m }, i) => {
      const p = at({ lane, dx, y });
      return { ...m, id: `m${i}`, x: p.x - m.width / 2, y: p.y };
    }),
    wires: block.wires.map((w, i): PlacedWire => {
      const { label } = w;
      const placed = label ? { ...at(label), text: label.text, width: label.width } : null;
      const { style = 'solid', hasHead, flow = null } = w;
      return { id: `w${i}`, flow, points: pointsOf(w, at), label: placed, style, hasHead };
    }),
    groups: block.groups.map(({ extents, y, height, line, label, step }) => {
      const [from, to] = [Math.min(...extents.keys()), Math.max(...extents.keys())];
      const left = (axes[from] ?? 0) + (extents.get(from)?.left ?? 0);
      const right = (axes[to] ?? 0) + (extents.get(to)?.right ?? 0);
      return { line, label, step, x: left, y: y + top, width: right - left, height };
    }),
    ...{ bars, texts, lanes, laneHead },
  };
}
