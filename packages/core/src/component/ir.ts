/** 部品の種類。PlantUML のキーワードと同じ。`[A]` は `component`、`(A)` は `usecase` */
export type ComponentKind =
  | 'component'
  | 'interface'
  | 'actor'
  | 'usecase'
  | 'agent'
  | 'artifact'
  | 'boundary'
  | 'card'
  | 'cloud'
  | 'collections'
  | 'control'
  | 'database'
  | 'entity'
  | 'file'
  | 'folder'
  | 'frame'
  | 'hexagon'
  | 'label'
  | 'node'
  | 'package'
  | 'person'
  | 'queue'
  | 'process'
  | 'action'
  | 'rectangle'
  | 'stack'
  | 'storage'
  | 'port'
  | 'portout';

/** 部品か囲み。中に部品があれば、囲みとして描く */
export interface ComponentElement {
  /** 本文での名前。囲みとも重ならない。名前のない囲みでは、改行と行の番号 */
  readonly id: string;
  readonly kind: ComponentKind;
  /** 図に出す文。`[` から `]` までに書いた文なら、その全体 */
  readonly label: readonly string[];
  readonly stereotypes: readonly string[];
  /** 囲んでいる部品 */
  readonly parent: string | null;
  /** はじめて現れた行と、宣言の終わりの行 */
  readonly line: number;
  readonly endLine: number;
}

export type LinkHead =
  | 'none'
  | 'arrow'
  | 'thinArrow'
  | 'triangle'
  | 'diamond'
  | 'filledDiamond'
  | 'plus'
  | 'square'
  | 'circle'
  | 'filledCircle'
  | 'socket'
  | 'circleSocket';

export interface ComponentLink {
  /** 書いた順の番号。`l0` から */
  readonly id: string;
  readonly line: number;
  /** 本文で左に書いたほう */
  readonly left: string;
  readonly right: string;
  readonly leftHead: LinkHead;
  readonly rightHead: LinkHead;
  /** `-(0)-` のように、線の途中に付けた印。`(` は左、`)` は右の受け口 */
  readonly middle: { readonly left: boolean; readonly right: boolean } | null;
  readonly label: readonly string[];
  readonly leftText: string;
  readonly rightText: string;
  readonly stroke: 'solid' | 'dashed' | 'thick';
  /** 右に書いたほうを、左に書いたほうの上や左に置く。`-up->` など */
  readonly isTurned: boolean;
  /** 横に並べる。`->` や `-left->` */
  readonly isLevel: boolean;
  /** 何段離すか。`--->` なら 2 */
  readonly length: number;
  /** 配置にだけ使い、表示しない */
  readonly isHidden: boolean;
}

export interface ComponentNote {
  /** はじめと終わりの行 */
  readonly line: number;
  readonly endLine: number;
  /** 付く相手。`null` なら、浮いたメモ */
  readonly target: { readonly kind: 'element' | 'link'; readonly id: string } | null;
  readonly side: 'left' | 'right' | 'top' | 'bottom';
  readonly text: readonly string[];
  /** 浮いたメモの名前。`N .. A` のように線でつなげる */
  readonly name: string | null;
  /** 線でつないだ部品 */
  readonly links: readonly string[];
  /** 書いた所を囲んでいる部品 */
  readonly parent: string | null;
}

export interface UndrawnComponent {
  readonly line: number;
  readonly what: 'メモ' | 'そのほか' | '読めない行';
}

/** コンポーネント図。PlantUML では、ユースケース図と配置図も同じ書き方の図 */
export interface ComponentIR {
  readonly direction: 'TB' | 'LR';
  /** 囲みは、中の部品より先に並ぶ */
  readonly elements: readonly ComponentElement[];
  readonly links: readonly ComponentLink[];
  readonly notes: readonly ComponentNote[];
  readonly undrawn: readonly UndrawnComponent[];
}
