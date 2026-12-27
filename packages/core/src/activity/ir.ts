import type { Range } from '../ir/graph.ts';

/** 図から書き換えられる文の、本文での場所 */
export interface TextPlace {
  /** 文。まだ書いていなければ、`open` と `close` で挟んで書く所 */
  readonly range: Range;
  /** 改行は `\\n` で表す。まだ書いていなければ `null` */
  readonly written: string | null;
  readonly open: string;
  readonly close: string;
  /** 文をなくすときに消す範囲。`null` なら、なくせない */
  readonly clear: Range | null;
}

/** 中に並びを持つものの、並び 1 つの始まりの行 */
export type ActivityHead = Lines & { readonly lane: number };

export interface StepPlace {
  /** 閉じる行がまだない書きかけなら `false` */
  readonly isClosed: boolean;
  /** 終わった所のレーン */
  readonly endLane: number;
  /** 中の並びの順 */
  readonly heads: readonly ActivityHead[];
  /**
   * `text`・`test`・`yes` など、文の名前から引く。分岐の枝は `test0`・`label1`・`lead1` のように番号を付ける。
   * `null` なら、図からは変えられない
   */
  readonly texts: Readonly<Record<string, TextPlace | null>>;
}

/** 本文の行。0 から数える */
type Lines = { readonly line: number; readonly endLine: number };

/** 前の処理から来る線。書いていなければ、文のない実線 */
export interface ActivityArrow extends Lines {
  readonly text: readonly string[];
  readonly style: 'solid' | 'dashed' | 'dotted' | 'hidden';
  readonly place: TextPlace;
}

export interface ActivityNote extends Lines {
  readonly side: 'left' | 'right';
  readonly text: readonly string[];
}

/** 上から順に進む処理の並び */
export interface ActivityBody {
  readonly steps: readonly ActivityStep[];
  /** 最後の処理から出る線 */
  readonly tail: ActivityArrow | null;
}

/** 分岐の枝。`test` のない枝は `else` */
export interface ActivityBranch {
  readonly line: number;
  /** この条件に来る線の文。`(いいえ) elseif (…)` の、はじめの括弧 */
  readonly lead: readonly string[];
  readonly test: readonly string[] | null;
  readonly label: readonly string[];
  readonly body: ActivityBody;
}

/** 処理の箱の形。本文で、文の終わりに書いた文字 */
export type ActionShape = ';' | '|' | '<' | '>' | '/' | ']' | '}';

export type ActivityStep = Lines & {
  /** `lanes` の番号。レーンがなければ 0 */
  readonly lane: number;
  readonly arrow: ActivityArrow | null;
  readonly notes: readonly ActivityNote[];
  readonly place: StepPlace;
} & (
    | { readonly kind: 'start' | 'stop' | 'end' | 'kill' | 'break' }
    | {
        readonly kind: 'action';
        readonly text: readonly string[];
        readonly shape: ActionShape;
      }
    /** 1 文字の丸 */
    | { readonly kind: 'connector'; readonly text: readonly string[] }
    /** 付く相手のないメモ */
    | { readonly kind: 'note'; readonly text: readonly string[] }
    | { readonly kind: 'if'; readonly branches: readonly ActivityBranch[] }
    | {
        readonly kind: 'switch';
        readonly test: readonly string[];
        readonly branches: readonly Omit<ActivityBranch, 'test' | 'lead'>[];
      }
    | {
        readonly kind: 'while';
        readonly test: readonly string[];
        /** 繰り返すときと、抜けるときの文 */
        readonly yes: readonly string[];
        readonly no: readonly string[];
        readonly body: ActivityBody;
        readonly backward: readonly string[] | null;
      }
    | {
        readonly kind: 'repeat';
        /** `repeat :処理;` の処理 */
        readonly first: readonly string[] | null;
        /** `null` なら、`repeat while` をまだ書いていない */
        readonly test: readonly string[] | null;
        readonly yes: readonly string[];
        readonly no: readonly string[];
        readonly body: ActivityBody;
        readonly backward: readonly string[] | null;
      }
    | {
        readonly kind: 'fork' | 'split';
        readonly bodies: readonly ActivityBody[];
        /** `end merge` なら、帯ではなくひし形で合わせる */
        readonly isMerge: boolean;
        readonly label: readonly string[];
      }
    | { readonly kind: 'group'; readonly label: readonly string[]; readonly body: ActivityBody }
  );

export interface ActivityLane {
  readonly name: string;
  readonly label: readonly string[];
}

export interface UndrawnActivity {
  readonly line: number;
  readonly what: 'other' | 'unreadable';
}

export interface ActivityIR {
  readonly lanes: readonly ActivityLane[];
  readonly body: ActivityBody;
  readonly undrawn: readonly UndrawnActivity[];
}
