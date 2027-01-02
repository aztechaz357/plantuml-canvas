import type { MessageHead, ParticipantShape } from '@canvext-for-plantuml/core';

/** 上の中央が原点で、高さ 40 に収まる絵 */
const ICONS: Readonly<Record<Exclude<ParticipantShape, 'participant'>, string>> = {
  actor: 'M0 2a6 6 0 1 0 .01 0M0 14V27M-11 18H11M0 27L-9 38M0 27L9 38',
  boundary: 'M4 6a14 14 0 1 0 .01 0M-20 8V32M-20 20H-10',
  control: 'M0 8a14 14 0 1 0 .01 0M6 2L0 8L6 13',
  entity: 'M0 6a14 14 0 1 0 .01 0M-14 36H14',
  database: 'M-16 8V32A16 5 0 0 0 16 32V8A16 5 0 0 0 -16 8A16 5 0 0 0 16 8',
  collections: 'M-14 12H12V36H-14ZM-10 12V6H18V30H12',
  queue: 'M-18 8H16A5 12 0 0 1 16 32H-18A5 12 0 0 1 -18 8M16 8A5 12 0 0 0 16 32',
};

export function ParticipantIcon({
  shape,
  x,
  top,
}: {
  shape: Exclude<ParticipantShape, 'participant'>;
  x: number;
  top: number;
}) {
  return <path className="icon" d={ICONS[shape]} transform={`translate(${x} ${top})`} />;
}

/** 先が原点で、右を向いた形 */
const HEADS: Readonly<Record<Exclude<MessageHead, 'none'>, string>> = {
  arrow: 'M0 0L-11 -5L-11 5Z',
  open: 'M-10 -6L0 0L-10 6',
  upper: 'M0 0L-11 -6',
  lower: 'M0 0L-11 6',
  cross: 'M-14 -6L-4 6M-14 6L-4 -6',
  circle: 'M0 0a4 4 0 1 0 -8 0a4 4 0 1 0 8 0',
  arrowCircle: 'M0 0a4 4 0 1 0 -8 0a4 4 0 1 0 8 0M-8 0L-18 -5L-18 5Z',
};

export function MessageHeadMark({
  head,
  x,
  y,
  pointsRight,
}: {
  head: MessageHead;
  x: number;
  y: number;
  pointsRight: boolean;
}) {
  if (head === 'none') return null;
  return (
    <path
      className={`message-head message-head-${head}`}
      d={HEADS[head]}
      transform={`translate(${x} ${y})${pointsRight ? '' : ' scale(-1 1)'}`}
    />
  );
}
