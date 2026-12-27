import type { Range, SavedPosition } from '../ir/graph.ts';

/** `entry`・`exit` は、入れ子の状態の出入り口 */
export type StateKind =
  | 'state'
  | 'start'
  | 'end'
  | 'choice'
  | 'fork'
  | 'join'
  | 'history'
  | 'deepHistory'
  | 'entry'
  | 'exit';

/** `state` で始まる行 */
export interface StateDeclaration {
  readonly line: number;
  /** 名前の場所。`as` があれば、別名のほう */
  readonly name: Range;
  /** `:` に続く説明がある */
  readonly hasText: boolean;
}

/** 中を書いた `{` から `}` まで。`--` や `||` で分けていれば、領域ごと */
export interface StateBlock {
  readonly region: number;
  /** 前後の、`{`・仕切り・`}` の行。閉じていなければ `to` は `null` */
  readonly from: number;
  readonly to: number | null;
}

/** 本文の中の、書いた場所 */
export interface StatePlace {
  /** この状態の名前を書いた所すべて。`A.B` は、点で分けて数える */
  readonly names: readonly Range[];
  /** はじめに現れた行と、そこでの書き方 */
  readonly first: { readonly line: number; readonly text: string };
  /** 表示名を、引用符も含めて指す */
  readonly label: Range | null;
  readonly declarations: readonly StateDeclaration[];
  readonly descriptions: readonly number[];
  readonly blocks: readonly StateBlock[];
}

export interface StateNode {
  readonly id: string;
  /** 本文での名前。`[*]` と `[H]` では空 */
  readonly name: string;
  readonly kind: StateKind;
  /** 図に出す名前 */
  readonly label: readonly string[];
  readonly descriptions: readonly string[];
  /** 囲んでいる状態と、その中の何番目の領域か */
  readonly parent: string | null;
  readonly region: number;
  /** 中を `--` や `||` で分けた数。分けていなければ 1 */
  readonly regions: number;
  /** `||` なら左右に並べる */
  readonly isSplitSideways: boolean;
  readonly place: StatePlace;
}

export interface Transition {
  /** 書いた順の番号。`t0` から */
  readonly id: string;
  /** 0 から数えた行 */
  readonly line: number;
  readonly from: string;
  readonly to: string;
  readonly label: readonly string[];
  readonly dotted: boolean;
  /** `x-->` や `-->o` のように、端に付けた印 */
  readonly fromMark: 'none' | 'cross' | 'circle';
  readonly toMark: 'none' | 'cross' | 'circle';
  /** 配置では、`to` を上に置く。`-up->` など */
  readonly isUpward: boolean;
  /** 配置にだけ使い、表示しない */
  readonly isHidden: boolean;
  /** 文の場所。`text` を `lead` に続けて書き換え、`clear` を消すと文がなくなる */
  readonly place: { readonly text: Range; readonly lead: string; readonly clear: Range };
  /** 本文に書いたままの文 */
  readonly written: string;
}

export interface UndrawnState {
  readonly line: number;
  readonly what: 'note' | 'other' | 'unreadable';
}

export interface StateNote {
  /** はじめと終わりの行 */
  readonly line: number;
  readonly endLine: number;
  /** 付く相手。`null` なら、浮いたメモ */
  readonly target: { readonly kind: 'state' | 'transition'; readonly id: string } | null;
  /** `of` がなく、すぐ前に作った状態に付く */
  readonly isImplicit: boolean;
  readonly side: 'left' | 'right' | 'top' | 'bottom';
  readonly text: readonly string[];
  /** 浮いたメモの名前。`N1 --> A` のように線でつなげる */
  readonly name: string | null;
  readonly links: readonly { readonly state: string; readonly line: number }[];
  /** 書いた所 */
  readonly parent: string | null;
  readonly region: number;
}

export interface StateIR {
  readonly direction: 'TB' | 'LR';
  /** 囲む状態は、中の状態より先に並ぶ */
  readonly states: readonly StateNode[];
  readonly transitions: readonly Transition[];
  readonly undrawn: readonly UndrawnState[];
  readonly notes: readonly StateNote[];
  /** 動かした位置。`nodeId` は状態の ID で、座標は、囲む状態の領域の左上から数える */
  readonly positions: readonly SavedPosition[];
  /** `A.B` の点。使わない設定なら `null` */
  readonly separator: string | null;
}
