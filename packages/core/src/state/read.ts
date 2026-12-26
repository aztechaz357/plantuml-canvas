import type { Line } from '../lines.ts';
import { unquote } from '../names.ts';
import { knownRawBlock, type RawBlock, unknownRawBlock } from '../parser/raw-blocks.ts';
import { textLines } from '../sequence/text.ts';
import type { StateIR, StateKind, StateNode, Transition, UndrawnState } from './ir.ts';

const MAX_LINE = 5000;
const NAME = '[\\p{L}\\p{N}_][\\p{L}\\p{M}\\p{N}_.]*';
const QUOTED = '"[^"]+"';
const STATE = new RegExp(
  `^\\s*(?:state|frame)\\s+(?:(?<label>${QUOTED})\\s+as\\s+(?<id>${NAME})|(?<id2>${NAME})\\s+as\\s+(?<label2>${QUOTED})|(?<id3>${QUOTED}|${NAME}))` +
    '(?<rest>(?:\\s*(?:<<[^<>]*>>|\\[\\[[^\\]]*\\]\\]|#[^\\s{]+))*)\\s*(?:(?<open>\\{|(?<=\\s)begin)\\s*|:(?<text>.*))?$',
  'u',
);
const END = `(?:\\[(?:\\*|H\\*?)\\]|${NAME}(?:\\[H\\*?\\])?)`;
const DIRECTION = '(?:left|right|up|down|le|ri|do|[lrud])';
const STYLE = '(?:\\[[^\\]]*\\])';
const TRANSITION = new RegExp(
  `^\\s*(?<left>${END})\\s*(?<leftMark>x(?=-)|o(?=\\s*<))?\\s*(?<leftHead><)?` +
    `(?<body>-+(?:(?:${STYLE}(?<direction>${DIRECTION})?|(?<direction2>${DIRECTION})${STYLE}?)-*)?)(?<rightHead>>)?` +
    `(?:(?<rightMark>(?<=>)o|(?<=-)x)\\s)?\\s*(?<right>${END})(?:\\s*(?:<<[^<>]*>>|#[^\\s:]+))*\\s*(?::(?<text>.*))?$`,
  'u',
);
const DESCRIPTION = new RegExp(`^\\s*(?<id>${NAME})\\s*:(?<text>.*)$`, 'u');
const CLOSE = /^\s*(?:\}|end\s?state)\s*$/;
const SPLIT = /^\s*(?:--+|\|\|+)\s*$/;
const NOTE = /^\s*(?:floating\s+)?note\b/;
const DIRECTION_LINE = /^\s*(left\s+to\s+right|top\s+to\s+bottom)\s+direction\s*$/;
const SEPARATOR = /^\s*set\s+(?:namespace)?separator\s+(\S+)\s*$/i;
/** 図の中身には関わらない設定 */
const IGNORED = /^\s*(?:hide\s+(?:empty\s+description|footbox|stereotype)|scale\s)/;
/** ほかの要素。図には出さない */
const OTHERS = /^\s*(?:json|yaml|map|hide|show|remove|restore)\s/;

const KINDS: Readonly<Record<string, StateKind>> = {
  ...{ choice: 'choice', fork: 'fork', join: 'join', start: 'start', end: 'end' },
  ...{ history: 'history', 'history*': 'deepHistory' },
  ...{ entrypoint: 'entry', inputpin: 'entry', expansioninput: 'entry' },
  ...{ exitpoint: 'exit', outputpin: 'exit', expansionoutput: 'exit' },
};
const kindOf = (rest: string): StateKind | null =>
  KINDS[/<<\s*([^<>]*?)\s*>>/.exec(rest)?.[1]?.toLowerCase() ?? ''] ?? null;

type Draft = {
  -readonly [K in keyof StateNode]: StateNode[K] extends readonly string[]
    ? string[]
    : StateNode[K];
};

export type StateRead = StateIR & {
  /** `state` の宣言か `[*]` など、状態遷移図にしかない書き方がある */
  readonly hasState: boolean;
  readonly unknown: readonly Line[];
};

const linesOf = (written: string | undefined) => (written?.trim() ? textLines(written) : []);

class Reader {
  readonly drafts = new Map<string, Draft>();
  /** 点を含まない名前から、状態へ */
  readonly names = new Map<string, Draft>();
  readonly transitions: Transition[] = [];
  readonly undrawn: UndrawnState[] = [];
  readonly unknown: Line[] = [];
  readonly open: { readonly state: Draft; readonly line: Line }[] = [];
  direction: StateIR['direction'] = 'TB';
  separator: string | null = '.';
  hasState = false;

  skip({ number: line }: Line, what: UndrawnState['what']) {
    this.undrawn.push({ line, what });
  }

  readUnknown(line: Line) {
    this.unknown.push(line);
    this.skip(line, '読めない行');
  }

  create(id: string, label: string[], kind: StateKind, parent: Draft | null): Draft {
    const draft: Draft = {
      ...{ id, kind, label, descriptions: [], parent: parent?.id ?? null },
      ...{ region: parent ? parent.regions - 1 : 0, regions: 1, isSplitSideways: false },
    };
    this.drafts.set(id, draft);
    return draft;
  }

  /** 名前の指す状態。はじめて現れたら、今の所に作る。 */
  find(name: string): Draft {
    const scope = this.open.at(-1)?.state ?? null;
    const parts =
      this.separator && !name.startsWith('"') ? name.split(this.separator).filter(Boolean) : [name];
    let found: Draft | null = null;
    for (const [i, part] of parts.entries()) {
      const id = unquote(part);
      const known = this.names.get(id);
      if (known && (i === 0 || known.parent === found?.id)) {
        found = known;
        continue;
      }
      const key: string = i === 0 ? id : `${found?.id}.${id}`;
      found =
        this.drafts.get(key) ?? this.create(key, textLines(id), 'state', i === 0 ? scope : found);
      if (!this.names.has(id)) this.names.set(id, found);
    }
    return found as Draft;
  }

  /** `[*]` や `[H]`。領域ごとに 1 つずつある。 */
  special(kind: StateKind, scope: Draft | null): Draft {
    this.hasState = true;
    const id = `${scope?.id ?? ''}#${scope ? scope.regions - 1 : 0}#${kind}`;
    return this.drafts.get(id) ?? this.create(id, [], kind, scope);
  }

  // @trace SPEC-STATE-003
  /** 線の端。`[*]` は、線の元なら開始、先なら終了 */
  endOf(written: string, isTarget: boolean): Draft {
    const scope = this.open.at(-1)?.state ?? null;
    if (written === '[*]') return this.special(isTarget ? 'end' : 'start', scope);
    const history = /\[H(\*?)\]$/.exec(written);
    if (!history) return this.find(written);
    const name = written.slice(0, history.index);
    return this.special(history[1] ? 'deepHistory' : 'history', name ? this.find(name) : scope);
  }

  // @trace SPEC-STATE-002
  readState(line: Line, { groups: g = {} }: RegExpExecArray) {
    this.hasState = true;
    const state = this.find(g.id ?? g.id2 ?? g.id3 ?? '');
    const label = g.label ?? g.label2;
    if (label) state.label = textLines(unquote(label));
    state.kind = kindOf(g.rest ?? '') ?? state.kind;
    state.descriptions.push(...linesOf(g.text));
    if (g.open) this.open.push({ state, line });
  }

  readTransition(line: Line, { groups: g = {} }: RegExpExecArray) {
    const isReversed = g.leftHead !== undefined;
    // 書いた順に作る。図に並ぶ順が決まるため
    const left = this.endOf(g.left ?? '', isReversed).id;
    const right = this.endOf(g.right ?? '', !isReversed).id;
    const markOf = (mark: string | undefined): Transition['fromMark'] =>
      mark === undefined ? 'none' : mark === 'x' ? 'cross' : 'circle';
    const [leftMark, rightMark] = [markOf(g.leftMark), markOf(g.rightMark)];
    const styles = [...(g.body ?? '').matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]).join(',');
    // `A <-- B` は A を上に置く。`-up->` と `-left->` なら逆
    const isTurned = /^[lu]/.test(g.direction ?? g.direction2 ?? '');
    this.transitions.push({
      ...{ id: `t${this.transitions.length}`, line: line.number },
      ...(isReversed
        ? { from: right, to: left, fromMark: rightMark, toMark: leftMark }
        : { from: left, to: right, fromMark: leftMark, toMark: rightMark }),
      label: linesOf(g.text),
      dotted: /\b(?:dashed|dotted)\b/.test(styles),
      isUpward: isReversed !== isTurned,
      isHidden: /\bhidden\b/.test(styles),
    });
  }

  /** `at` の行から始まる部分を飛ばし、次に読む行の番号を返す。 */
  skipBlock(lines: readonly Line[], at: number, { isEnd }: RawBlock): number {
    const text = lines[at]?.text ?? '';
    if (!isEnd || (/^\s*\/'/.test(text) && /'\//.test(text))) return at + 1;
    for (let i = at + 1; i < lines.length; i++) if (isEnd(lines[i]?.text ?? '')) return i + 1;
    this.readUnknown(lines[at] as Line);
    return lines.length;
  }

  /** 1 つの文を読み、次に読む行の番号を返す。 */
  readStatement(lines: readonly Line[], at: number): number {
    const line = lines[at] as Line;
    const { text } = line;
    if (text.trim() === '') return at + 1;
    // 途方もなく長い行は、読むのに時間がかかるので図にしない
    if (text.length > MAX_LINE) {
      this.readUnknown(line);
      return at + 1;
    }
    const direction = DIRECTION_LINE.exec(text)?.[1];
    const separator = SEPARATOR.exec(text)?.[1];
    if (direction) this.direction = direction.startsWith('left') ? 'LR' : 'TB';
    else if (separator) this.separator = separator === 'none' ? null : separator;
    if (direction || separator || IGNORED.test(text)) return at + 1;
    if (NOTE.test(text)) {
      this.skip(line, 'メモ');
      return this.skipBlock(
        lines,
        at,
        knownRawBlock(text.replace(/\bfloating\s+/, '')) ?? unknownRawBlock(text),
      );
    }
    if (OTHERS.test(text)) {
      this.skip(line, 'そのほか');
      return this.skipBlock(lines, at, unknownRawBlock(text));
    }
    const state = STATE.exec(text);
    const transition = state ? null : TRANSITION.exec(text);
    const isOneWay =
      transition &&
      (transition.groups?.leftHead === undefined) !== (transition.groups?.rightHead === undefined);
    const description = state || isOneWay ? null : DESCRIPTION.exec(text);
    const inside = this.open.at(-1)?.state;
    if (state) this.readState(line, state);
    else if (transition && isOneWay) this.readTransition(line, transition);
    else if (CLOSE.test(text) && inside) this.open.pop();
    else if (SPLIT.test(text) && inside) {
      // 向きは、はじめの 1 本で決まる
      if (inside.regions === 1) inside.isSplitSideways = text.includes('|');
      inside.regions++;
    } else {
      const block = knownRawBlock(text);
      if (block) return this.skipBlock(lines, at, block);
      if (description)
        this.find(description.groups?.id ?? '').descriptions.push(
          ...linesOf(description.groups?.text),
        );
      else {
        this.readUnknown(line);
        return this.skipBlock(lines, at, unknownRawBlock(text));
      }
    }
    return at + 1;
  }

  read(lines: readonly Line[]): StateRead {
    for (let i = 0; i < lines.length; ) i = this.readStatement(lines, i);
    for (const { line } of this.open) this.skip(line, '読めない行');
    const { direction, transitions, undrawn, unknown, hasState } = this;
    // 中に状態があれば、印ではなく箱で囲む
    for (const { parent } of this.drafts.values())
      if (parent !== null) (this.drafts.get(parent) as Draft).kind = 'state';
    undrawn.sort((a, b) => a.line - b.line);
    return {
      direction,
      states: [...this.drafts.values()],
      transitions,
      undrawn,
      unknown,
      hasState,
    };
  }
}

// @trace SPEC-STATE-002 SPEC-STATE-003 SPEC-STATE-004 SPEC-STATE-005 SPEC-STATE-006
/** 状態遷移図として読む。読めない行があっても止まらない。 */
export const readState = (lines: readonly Line[]): StateRead => new Reader().read(lines);
