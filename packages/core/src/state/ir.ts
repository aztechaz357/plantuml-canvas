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

export interface StateNode {
  readonly id: string;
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
}

export interface UndrawnState {
  readonly line: number;
  readonly what: 'メモ' | 'そのほか' | '読めない行';
}

export interface StateIR {
  readonly direction: 'TB' | 'LR';
  /** 囲む状態は、中の状態より先に並ぶ */
  readonly states: readonly StateNode[];
  readonly transitions: readonly Transition[];
  readonly undrawn: readonly UndrawnState[];
}
