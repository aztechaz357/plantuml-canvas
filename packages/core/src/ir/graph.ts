import type { Text } from '../text.ts';
/** 本文中の範囲。先頭からの文字数で、`end` は含まない。 */
export type Range = { readonly start: number; readonly end: number };

export type Point = { readonly x: number; readonly y: number };

/** 図から足し、変えられる種類。`abstract` は `abstract class` */
export type EditableKind = 'class' | 'interface' | 'abstract' | 'enum';
/** `other` は `entity` や `annotation` など。表示だけにする。 */
export type NodeKind = EditableKind | 'other';

export interface Member {
  /** `Foo#0` のように、書いた順の番号を付けたもの */
  readonly id: string;
  /** `separator` は `--` や `..` などの区切り線 */
  readonly kind: 'field' | 'method' | 'separator';
  readonly text: string;
  readonly range: Range;
  /** 消すときに一緒に消す行。改行は含まない */
  readonly line: Range;
}

/** 本文にノードの名前が書かれた 1 か所。引用符を含む。 */
export interface Mention {
  readonly nodeId: string;
  readonly range: Range;
}

/** `class Foo { … }` の 1 か所。 */
export interface Declaration {
  /** `abstract class` など、種類を表す語 */
  readonly keyword: Range;
  /** `"表示名" as Foo` の、引用符を含む表示名 */
  readonly labelRange: Range | null;
  /** 行の先頭から、閉じる `}` の行の終わりまで */
  readonly range: Range;
  /** 最初の行の終わり */
  readonly headEnd: number;
  readonly body:
    | { readonly kind: 'none' }
    /** `{}` と 1 行で書いたもの */
    | { readonly kind: 'inline'; readonly range: Range }
    /** `closeLine` は閉じる `}` の行の始まり */
    | { readonly kind: 'block'; readonly closeLine: number };
  readonly packageId: string | null;
}

export interface GraphNode {
  /** ふつうは `name` と同じ。同じ名前のものがほかにもあれば、`P.Foo` のように package を付ける */
  readonly id: string;
  /** 本文に書く名前 */
  readonly name: string;
  /** 図に出す名前 */
  readonly label: string;
  readonly kind: NodeKind;
  readonly keyword: string;
  /** ステレオタイプ・色・型引数など、名前の後ろに書いたもの */
  readonly modifiers: string;
  readonly members: readonly Member[];
  readonly packageId: string | null;
  /** 関係線などにだけ現れるノードでは、空 */
  readonly declarations: readonly Declaration[];
  /** 図から変えられない理由。位置を動かすことと、線をつなぐことはできる */
  readonly locked: Text | null;
  /** 名前だけでは、どのノードか決まらない。線もつなげない */
  readonly isAmbiguous: boolean;
}

export type EdgeKind =
  | 'inheritance'
  | 'realization'
  | 'association'
  | 'dependency'
  | 'composition'
  | 'aggregation'
  | 'link';

export type EdgeHead = 'none' | 'triangle' | 'arrow' | 'diamond' | 'hollowDiamond' | 'other';

export interface GraphEdge {
  readonly id: string;
  /** 線の種類から見た向き。`A <|-- B` は B から A */
  readonly from: string;
  readonly to: string;
  readonly kind: EdgeKind;
  readonly fromHead: EdgeHead;
  readonly toHead: EdgeHead;
  readonly dotted: boolean;
  readonly fromText: string;
  readonly toText: string;
  readonly label: string;
  /** 本文では `to` を左に書いている */
  readonly isReversed: boolean;
  /** `-up->` のように書いた向き */
  readonly direction: 'left' | 'right' | 'up' | 'down' | null;
  /** `-[hidden]-`。配置にだけ使い、表示しない */
  readonly isHidden: boolean;
  /** 本文での場所。`class A extends B` のように宣言に書いた線では `null` */
  readonly place: {
    readonly arrow: Range;
    /** `-[#red]up-` のように、先の形を除いた部分の、線を表す文字の範囲 */
    readonly strokes: readonly Range[];
    /** `: ラベル` の、前の空白を含む範囲 */
    readonly label: Range | null;
    readonly statement: Range;
  } | null;
  /** 宣言に書いた線の、本文での場所。ほかの線では `null` */
  readonly parent: ParentPlace | null;
}

/** `class A extends B, C` の `B` のように、宣言に書いた親の 1 つ。 */
export interface ParentPlace {
  readonly word: 'extends' | 'implements';
  readonly keyword: Range;
  /** `extends B, C` の、前の空白を含む範囲。同じ語に並べた親では同じ */
  readonly clause: Range;
  /** `B<T>` のような、型引数を含む範囲 */
  readonly item: Range;
}

export interface Package {
  readonly id: string;
  readonly label: string;
  readonly parent: string | null;
  readonly nodeIds: readonly string[];
  /** 引用符を含む、図に出す名前 */
  readonly labelRange: Range;
  /** `as` で別の名前を付けている */
  readonly hasAlias: boolean;
  readonly open: Range;
  readonly close: Range;
  readonly locked: Text | null;
}

/** 図にしない行が指すクラス。 */
export interface Target {
  readonly nodeId: string;
  /** 書いてある名前。`note left : x` のように、すぐ前のクラスに付くメモでは `null` */
  readonly name: Range | null;
  /** 引用符で囲んだ名前を書ける。`note left of A::run` や `remove A` では書けない */
  readonly canQuote: boolean;
  /** メモの終わりまで */
  readonly block: Range;
}

/** 図にしない行。本文には、そのまま残る。 */
export interface RawLine {
  readonly line: number;
  readonly range: Range;
  readonly text: string;
  /**
   * `statement` だけが、ノードを名前で指すことがある。
   * `text` はメモや題名の文、`setting` は `skinparam` や `!include` など
   */
  readonly kind: 'comment' | 'text' | 'setting' | 'statement';
  /** この行が中にあるクラス */
  readonly nodeId: string | null;
  /** 何行にもわたるメモでは、はじめの行だけにある */
  readonly target: Target | null;
}

/** `' @canvas-pos Foo 120 240` */
export interface SavedPosition extends Mention {
  readonly at: Point;
  readonly pointRange: Range;
  readonly line: Range;
}

/** 図にした文。 */
export interface Statement {
  readonly kind: 'class' | 'relation' | 'member' | 'container';
  readonly range: Range;
  /** この文を書いた package */
  readonly packageId: string | null;
  readonly mentions: readonly Mention[];
}

export interface Problem {
  /** 0 から数えた行 */
  readonly line: number;
  readonly message: Text;
  /** クラス図ではないとき。`other` は、シーケンス図かどうか決まらない */
  readonly diagram?: 'sequence' | 'other';
}

export interface GraphIR {
  readonly direction: 'TB' | 'LR';
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly packages: readonly Package[];
  readonly rawLines: readonly RawLine[];
  readonly positions: readonly SavedPosition[];
  readonly statements: readonly Statement[];
  /** `@startuml` と `@enduml` の間。`@startuml` がなければ、本文の全体 */
  readonly diagram: Range;
  /** 書きかけなどで、正しく読めない所。あれば、図からは変えられない */
  readonly problems: readonly Problem[];
}
