import type { ComponentKind, LinkHead } from '@canvext-for-plantuml/core';

type Size = { readonly width: number; readonly height: number };

/** 波打った縁。1 辺を、同じ幅の弧に分ける */
function cloudPath({ width: w, height: h }: Size): string {
  const [left, top, right, bottom] = [9, 9, w - 9, h - 9];
  const side = (from: readonly [number, number], to: readonly [number, number]) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const count = Math.max(1, Math.round(length / 34));
    const r = length / count / 1.7;
    return Array.from({ length: count }, (_, i) => {
      const t = (i + 1) / count;
      const [x, y] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      return `A${r} ${r} 0 0 1 ${x} ${y}`;
    }).join('');
  };
  return `M${left} ${top}${side([left, top], [right, top])}${side([right, top], [right, bottom])}${side([right, bottom], [left, bottom])}${side([left, bottom], [left, top])}Z`;
}

const rect = ({ width: w, height: h }: Size) => `M0 0H${w}V${h}H0Z`;
const roundRect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - r * 2}a${r} ${r} 0 0 1 ${r} ${r}v${h - r * 2}a${r} ${r} 0 0 1 ${-r} ${r}h${r * 2 - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${r * 2 - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`;

/** 右上に付ける、部品の印 */
const componentIcon = (w: number) =>
  `M${w - 23} 7h14v11h-14zM${w - 26} 9.5h6v2.5h-6zM${w - 26} 13.5h6v2.5h-6z`;
const pageIcon = (w: number) => `M${w - 22} 6h8l5 5v10h-13zM${w - 14} 6v5h5`;

/** 種類ごとの形。はじめの 1 本が、塗りつぶす縁 */
function pathsOf(kind: ComponentKind, size: Size, tab?: Size): readonly string[] {
  const { width: w, height: h } = size;
  switch (kind) {
    case 'component':
      return [rect(size), componentIcon(w)];
    case 'artifact':
      return [rect(size), pageIcon(w)];
    case 'database':
      return [
        `M0 8C0 -2.6 ${w} -2.6 ${w} 8V${h - 8}C${w} ${h + 2.6} 0 ${h + 2.6} 0 ${h - 8}Z`,
        `M0 8C0 18.6 ${w} 18.6 ${w} 8`,
      ];
    case 'queue':
      return [
        `M6 0H${w - 6}C${w + 2} 0 ${w + 2} ${h} ${w - 6} ${h}H6C-2 ${h} -2 0 6 0Z`,
        `M${w - 6} 0C${w - 14} 0 ${w - 14} ${h} ${w - 6} ${h}`,
      ];
    case 'node':
      return [
        `M0 10L10 0H${w}V${h - 10}L${w - 10} ${h}H0Z`,
        `M0 10H${w - 10}V${h}M${w - 10} 10L${w} 0`,
      ];
    case 'cloud':
      return [cloudPath({ width: w, height: h })];
    case 'folder':
    case 'package': {
      const { width: right, height: low } = tab ?? { width: Math.min(w * 0.45, 70), height: 14 };
      return [`M0 0H${right - 8}L${right} ${low}H${w}V${h}H0Z`, `M0 ${low}H${right}`];
    }
    case 'frame': {
      const label = Math.min(w * 0.35, 48);
      return [rect(size), `M0 14H${label - 8}L${label} 6V0`];
    }
    case 'file':
      return [`M0 0H${w - 12}L${w} 12V${h}H0Z`, `M${w - 12} 0V12H${w}`];
    case 'collections':
      return [`M6 6V0H${w}V${h - 6}H${w - 6}V${h}H0V6Z`, `M6 6H${w - 6}V${h - 6}`];
    case 'hexagon':
      return [`M12 0H${w - 12}L${w} ${h / 2}L${w - 12} ${h}H12L0 ${h / 2}Z`];
    case 'process':
      return [`M0 0H${w - 13}L${w} ${h / 2}L${w - 13} ${h}H0L13 ${h / 2}Z`];
    case 'action':
      return [`M0 0H${w - 13}L${w} ${h / 2}L${w - 13} ${h}H0Z`];
    case 'person':
      return [
        `${roundRect(0, 22, w, h - 22, Math.min(12, (h - 22) / 2))}M${w / 2 - 11} 11a11 11 0 1 0 22 0a11 11 0 1 0 -22 0Z`,
      ];
    case 'storage':
      return [roundRect(0, 0, w, h, Math.min(h / 2, 24))];
    case 'card':
      return [roundRect(0, 0, w, h, 8)];
    case 'stack':
      return [`M8 0V${h - 3}a3 3 0 0 0 3 3H${w - 11}a3 3 0 0 0 3 -3V0`, `M0 0H8M${w - 8} 0H${w}`];
    case 'usecase':
      return [`M0 ${h / 2}a${w / 2} ${h / 2} 0 1 0 ${w} 0a${w / 2} ${h / 2} 0 1 0 ${-w} 0Z`];
    case 'label':
      return [];
    default:
      return [rect(size)];
  }
}

/** 絵の下に名前を書くもの。左上から数える */
const FIGURES: Partial<Record<ComponentKind, readonly string[]>> = {
  interface: ['M1 12a11 11 0 1 0 22 0a11 11 0 1 0 -22 0Z'],
  actor: ['M10 8a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z', 'M18 16V33M2 22H34M18 33L5 49M18 33L31 49'],
  boundary: ['M18 15a14 14 0 1 0 28 0a14 14 0 1 0 -28 0Z', 'M1 3V27M1 15H18'],
  control: ['M1 19a14 14 0 1 0 28 0a14 14 0 1 0 -28 0Z', 'M19 1L13 5L19 9'],
  entity: ['M1 15a14 14 0 1 0 28 0a14 14 0 1 0 -28 0Z', 'M1 31H29'],
};

// @trace SPEC-COMP-002 SPEC-COMP-003
export function ComponentShapeView({
  kind,
  width,
  height,
  isFigure,
  tab,
}: Size & { kind: ComponentKind; isFigure: boolean; tab?: Size }) {
  const paths = (isFigure ? FIGURES[kind] : undefined) ?? pathsOf(kind, { width, height }, tab);
  return (
    <svg className="shape" width={width} height={height} aria-hidden="true">
      {paths.map((d, i) => (
        <path key={d} className={i === 0 ? 'body' : 'detail'} d={d} />
      ))}
    </svg>
  );
}

type HeadShape = {
  /** 線の端を、手前で止める長さ */
  readonly trim: number;
  readonly path: string;
  readonly style: 'filled' | 'hollow' | 'line';
};
const circle = (x: number, r: number) =>
  `M${x - r} 0a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
/** 相手を受ける弧。`x` が中心 */
const socket = (x: number, r: number) => {
  const [dx, dy] = [r * Math.cos(1.1), r * Math.sin(1.1)];
  return `M${x - dx} ${-dy}A${r} ${r} 0 0 0 ${x - dx} ${dy}`;
};
/** 右を向いた矢印の頭。先が (0, 0) */
const HEADS: Record<Exclude<LinkHead, 'none'>, HeadShape> = {
  arrow: { trim: 0, path: 'M-11 -5.5L0 0L-11 5.5', style: 'line' },
  thinArrow: { trim: 0, path: 'M-10 -5L0 0L-10 5', style: 'line' },
  triangle: { trim: 13, path: 'M0 0L-13 -7V7Z', style: 'hollow' },
  diamond: { trim: 16, path: 'M0 0L-8 -5L-16 0L-8 5Z', style: 'hollow' },
  filledDiamond: { trim: 16, path: 'M0 0L-8 -5L-16 0L-8 5Z', style: 'filled' },
  plus: { trim: 14, path: `${circle(-7, 7)}M-14 0H0M-7 -7V7`, style: 'hollow' },
  square: { trim: 9, path: 'M0 -4.5H-9V4.5H0Z', style: 'hollow' },
  circle: { trim: 10, path: circle(-5, 5), style: 'hollow' },
  filledCircle: { trim: 10, path: circle(-5, 5), style: 'filled' },
  // インターフェースの丸（半径 12）を、少し離れて囲む
  socket: { trim: 5, path: socket(12, 17), style: 'line' },
  circleSocket: { trim: 15, path: `${circle(-5, 5)}${socket(-5, 10)}`, style: 'hollow' },
};
/** 端の印が、どの向きでも収まる、端を中心にした正方形の辺 */
export const HEAD_SIZE = 36;
/** 途中の印が収まる正方形の辺 */
export const MIDDLE_SIZE = 24;
export const headTrim = (head: LinkHead) => (head === 'none' ? 0 : HEADS[head].trim);

// @trace SPEC-COMP-004 SPEC-COMP-015
export function Head({ head, transform }: { head: LinkHead; transform: string }) {
  if (head === 'none') return null;
  const { path, style } = HEADS[head];
  return <path className={`head ${style}`} d={path} transform={transform} />;
}

/** `-(0)-` のように、線の途中に付ける印 */
export function MiddleMark({
  left,
  right,
  transform,
}: {
  left: boolean;
  right: boolean;
  transform: string;
}) {
  return (
    <g transform={transform}>
      <path className="head hollow" d={circle(0, 6)} />
      {left && <path className="head line" d={socket(0, 10)} />}
      {right && <path className="head line" d={socket(0, 10)} transform="rotate(180)" />}
    </g>
  );
}
