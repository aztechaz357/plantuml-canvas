import type { Range } from '../ir/graph.ts';

export type ParticipantShape =
  | 'participant'
  | 'actor'
  | 'boundary'
  | 'control'
  | 'entity'
  | 'database'
  | 'collections'
  | 'queue';

export interface Participant {
  /** メッセージで使う名前 */
  readonly id: string;
  /** 図に出す名前。行ごと */
  readonly label: readonly string[];
  readonly shape: ParticipantShape;
  /** 本文に書いた、図に出す名前。`\n` や飾りの印も、そのまま */
  readonly written: string;
  /** `id` を書いた、すべての場所。引用符も含む */
  readonly names: readonly Range[];
  /** 別名（`as`）を付けたときの、図に出す名前の場所 */
  readonly labelRange: Range | null;
  /** `[` と `]` の間に、名前を何行にも書いている */
  readonly isBlock: boolean;
  /** `actor` などと書いた場所。宣言がなければ `null` */
  readonly shapeRange: Range | null;
  /** 宣言の行の、始まりから終わり */
  readonly declarations: readonly Range[];
}

/** `upper` と `lower` は、片側だけの矢印。`arrowCircle` は、矢印の先に丸が付く */
export type MessageHead =
  'none' | 'arrow' | 'open' | 'upper' | 'lower' | 'cross' | 'circle' | 'arrowCircle';

/** メッセージの端。`edge` は図の端、`near` は参加者のすぐ横 */
export type MessageEnd =
  { readonly kind: 'participant'; readonly id: string } | { readonly kind: 'edge' | 'near' };

export interface Message {
  readonly kind: 'message';
  /** `m0` のように、書いた順の番号を付けたもの */
  readonly id: string;
  /** 0 から数えた行 */
  readonly line: number;
  readonly range: Range;
  /** 本文で左と右に書いた端。`return` では、返す側と受ける側 */
  readonly left: MessageEnd;
  readonly right: MessageEnd;
  readonly leftHead: MessageHead;
  readonly rightHead: MessageHead;
  readonly dotted: boolean;
  /** `&` で始まり、前のメッセージと同じ高さに出す */
  readonly isParallel: boolean;
  /** `autonumber` の番号 */
  readonly number: string | null;
  readonly text: readonly string[];
  /** 本文に書いた文 */
  readonly written: string;
  /** `return` で書いた */
  readonly isReturn: boolean;
  readonly place: MessagePlace;
}

/** 書き換えるときに使う、本文の中の場所 */
export interface MessagePlace {
  /** 矢印。`return` では `null` */
  readonly arrow: Range | null;
  /** 矢印の中の `[#red]` など */
  readonly style: string;
  /** `&` と、その後の空白 */
  readonly parallel: Range | null;
  /** 文を置き換える場所と、その前に足す文字。`clear` は、文をなくすときに消す場所 */
  readonly text: { readonly range: Range; readonly lead: string; readonly clear: Range };
}

/** メッセージの間に出すもの。`divider` は `== 区切り ==`、`delay` は `...`、`space` は `|||` */
export type SequenceItem =
  | Message
  | { readonly kind: 'divider' | 'delay'; readonly line: number; readonly text: readonly string[] }
  | { readonly kind: 'space'; readonly line: number; readonly height: number | null }
  | Life
  | FrameStart
  /** 枠の仕切り（`else`・`also`） */
  | { readonly kind: 'else'; readonly line: number; readonly text: readonly string[] }
  | { readonly kind: 'end'; readonly line: number }
  | Note
  | Reference;

/** 参加者の活性・作成・破棄。`create` は、作るメッセージの前に置く */
export interface Life {
  readonly kind: 'life';
  readonly line: number;
  readonly id: string;
  readonly change: 'activate' | 'deactivate' | 'create' | 'destroy';
}
export interface FrameStart {
  readonly kind: 'frame';
  readonly line: number;
  /** `alt` など。`group` では、付けた名前 */
  readonly label: string;
  /** 条件 */
  readonly text: readonly string[];
}
export type NoteShape = 'note' | 'hnote' | 'rnote';
export interface Note {
  readonly kind: 'note';
  readonly line: number;
  /** 始まりの行から、終わりの行まで */
  readonly range: Range;
  readonly shape: NoteShape;
  /** `left` と `right` で `ids` が空なら、直前のメッセージに付く */
  readonly place: 'left' | 'right' | 'over' | 'across';
  readonly ids: readonly string[];
  /** `/` で始まり、前のメモと同じ高さに出す */
  readonly isParallel: boolean;
  readonly text: readonly string[];
}
export interface Reference {
  readonly kind: 'ref';
  readonly line: number;
  /** 始まりの行から、終わりの行まで */
  readonly range: Range;
  readonly ids: readonly string[];
  readonly text: readonly string[];
}

/** 参加者の囲み（`box`） */
export interface ParticipantBox {
  readonly line: number;
  readonly label: readonly string[];
  readonly ids: readonly string[];
}

/** まだ図に出していない書き方。 */
export interface Undrawn {
  readonly line: number;
  readonly what: 'note' | 'other' | 'unreadable';
}

export interface SequenceIR {
  /** 図に出す順 */
  readonly participants: readonly Participant[];
  readonly items: readonly SequenceItem[];
  readonly boxes: readonly ParticipantBox[];
  readonly undrawn: readonly Undrawn[];
}
