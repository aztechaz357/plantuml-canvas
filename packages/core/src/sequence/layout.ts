import type { Message, MessageEnd, Participant, SequenceIR, SequenceItem } from './ir.ts';

/** 文字の幅。`isBold` は太字 */
type Measure = (text: string, isBold?: boolean) => number;

export interface PlacedParticipant {
  readonly participant: Participant;
  /** 縦の線の位置 */
  readonly x: number;
  readonly width: number;
  readonly top: number;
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
export interface SequenceLayout {
  readonly width: number;
  readonly height: number;
  /** 縦の線が始まる高さ */
  readonly headBottom: number;
  readonly participants: readonly PlacedParticipant[];
  readonly items: readonly PlacedItem[];
}

export const TEXT_LINE = 18;
/** 人や円筒など、箱でない参加者の絵の高さ */
export const ICON_HEIGHT = 40;
export const HEAD_PADDING = 9;
/** 自分へのメッセージの、折り返しの幅と高さ */
export const SELF_WIDTH = 36;
export const SELF_HEIGHT = 20;
const MARGIN = 20;
const MIN_HEAD_WIDTH = 60;
const HEAD_GAP = 30;
const MESSAGE_GAP = 14;
/** 文の両側と、矢印の先の余白 */
const TEXT_PADDING = 40;
const NEAR_LENGTH = 40;
const SPACE_HEIGHT = 25;
const BAND_HEIGHT = 34;

export const headHeight = ({ shape, label }: Participant) =>
  label.length * TEXT_LINE + (shape === 'participant' ? HEAD_PADDING * 2 : ICON_HEIGHT + 4);

/** 番号を付けた、メッセージの文。 */
export const messageLines = ({ number, text }: Message) =>
  number === null ? text : [`${number} ${text[0] ?? ''}`.trim(), ...text.slice(1)];

// @trace SPEC-SEQ-003 SPEC-SEQ-004 SPEC-SEQ-006
/** 参加者を左から、メッセージを上から並べる。文が隣の線に重ならないように、間隔を広げる。 */
export function layoutSequence(
  { participants, items }: SequenceIR,
  measure: Measure,
): SequenceLayout {
  const widest = (lines: readonly string[], isBold = false) =>
    Math.max(0, ...lines.map((l) => measure(l, isBold)));
  const widths = participants.map((p) =>
    Math.max(MIN_HEAD_WIDTH, Math.ceil(widest(p.label, true)) + 28),
  );
  const indexes = new Map(participants.map((p, i) => [p.id, i]));
  const indexOf = (end: MessageEnd) =>
    end.kind === 'participant' ? (indexes.get(end.id) ?? null) : null;
  const messages = items.filter((item) => item.kind === 'message');

  /** 線の左と右に空ける幅 */
  const before = participants.map(() => 0);
  const after = participants.map(() => 0);
  const spans: { from: number; to: number; need: number }[] = [];
  for (const m of messages) {
    const [l, r] = [indexOf(m.left), indexOf(m.right)];
    const text = widest(messageLines(m));
    if (l !== null && l === r) after[l] = Math.max(after[l] ?? 0, SELF_WIDTH, text);
    else if (l !== null && r !== null)
      spans.push({ from: Math.min(l, r), to: Math.max(l, r), need: text + TEXT_PADDING });
    else if (r !== null) before[r] = Math.max(before[r] ?? 0, text + TEXT_PADDING, NEAR_LENGTH);
    else if (l !== null) after[l] = Math.max(after[l] ?? 0, text + TEXT_PADDING, NEAR_LENGTH);
  }
  const xs: number[] = [];
  participants.forEach((_, i) => {
    const half = (widths[i] ?? 0) / 2;
    const previous = xs[i - 1];
    let x = Math.max(half, before[i] ?? 0);
    if (previous !== undefined) {
      const gap = Math.max((widths[i - 1] ?? 0) / 2 + half, (after[i - 1] ?? 0) + (before[i] ?? 0));
      x = previous + gap + HEAD_GAP;
    } else x += MARGIN;
    for (const s of spans) if (s.to === i) x = Math.max(x, (xs[s.from] ?? 0) + s.need);
    xs.push(Math.ceil(x));
  });
  const width = Math.max(
    MARGIN * 2,
    ...xs.map((x, i) => x + Math.max((widths[i] ?? 0) / 2, after[i] ?? 0) + MARGIN),
    ...items.map((item) =>
      item.kind === 'divider' || item.kind === 'delay' ? widest(item.text, true) + 60 : 0,
    ),
  );

  const headBottom = MARGIN + Math.max(0, ...participants.map(headHeight));
  let y = headBottom + MESSAGE_GAP;
  let last = y;
  const place = (item: SequenceItem): PlacedItem[] => {
    if (item.kind === 'space') {
      y += item.height ?? SPACE_HEIGHT;
      return [];
    }
    if (item.kind !== 'message') {
      const height = Math.max(BAND_HEIGHT, item.text.length * TEXT_LINE + 16);
      const placed = { ...item, y: y + height / 2, height };
      y += height + MESSAGE_GAP;
      return [placed];
    }
    const [l, r] = [indexOf(item.left), indexOf(item.right)];
    const at = (i: number | null) => (i === null ? null : (xs[i] ?? 0));
    const isSelf = l !== null && l === r;
    const need = Math.max(NEAR_LENGTH, widest(messageLines(item)) + TEXT_PADDING);
    const outside = (end: MessageEnd, edge: number, near: number) =>
      end.kind === 'near' ? near : edge;
    const x1 = at(l) ?? outside(item.left, 0, (at(r) ?? need) - need);
    const x2 = at(r) ?? outside(item.right, width, x1 + need);
    const textHeight = messageLines(item).length * TEXT_LINE + 4;
    // `&` の付くものは、前のメッセージと同じ高さに出す
    if (!item.isParallel) last = y + textHeight;
    y = Math.max(y, last + (isSelf ? SELF_HEIGHT : 0) + MESSAGE_GAP);
    const textX = isSelf ? x1 + 8 : (x1 + x2) / 2;
    return [{ kind: 'message', message: item, x1, x2, y: last, isSelf, textX }];
  };
  const placed = items.flatMap(place);
  return {
    ...{ width, height: y + MARGIN, headBottom, items: placed },
    participants: participants.map((participant, i) => ({
      ...{ participant, x: xs[i] ?? 0, width: widths[i] ?? 0 },
      top: headBottom - headHeight(participant),
    })),
  };
}
