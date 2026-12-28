import type { Point, Range } from '../ir/graph.ts';
import { encodeName, mentionsName, nameProblem } from '../names.ts';
import { readDiagram } from '../read-diagram.ts';
import { textLines } from '../sequence/text.ts';
import { refuseIfAttached, shiftPositions, unwrapLines } from '../serializer/container-edits.ts';
import { Refusal, refuse } from '../serializer/context.ts';
import { LineContext } from '../serializer/line-context.ts';
import { planMoves, planResetPositions, roundPoint } from '../serializer/position-edits.ts';
import {
  applyEdits,
  deleteLines,
  indentAt,
  insertAt,
  type TextEdit,
} from '../serializer/text-edit.ts';
import { type Text, text } from '../text.ts';
import type { StateIR, StateKind, StateNode, StateNote, Transition } from './ir.ts';

/** 状態遷移図での 1 回の操作。 */
export type StateOperation =
  /** `parent` の中に足す。`null` なら、いちばん外側 */
  | { readonly kind: 'addState'; readonly name: string; readonly parent: string | null }
  /** 表示名があればそれだけを、ほかは本文にある名前をすべて変える */
  | { readonly kind: 'renameState'; readonly id: string; readonly name: string }
  /** 中の状態と、出入りする遷移と、説明と、付いたメモも消す */
  | { readonly kind: 'removeState'; readonly id: string }
  /** 囲む状態だけを消し、中の状態を 1 つ外側へ出す。`by` は、外側から見た領域の左上 */
  | { readonly kind: 'unwrapState'; readonly id: string; readonly by: Point }
  /** `from` が `null` なら開始から、`to` が `null` なら終了へ */
  | {
      readonly kind: 'addTransition';
      readonly from: string | null;
      readonly to: string | null;
    }
  /** 空なら、文を消す */
  | { readonly kind: 'setTransitionText'; readonly transitionId: string; readonly text: string }
  | { readonly kind: 'removeTransition'; readonly transitionId: string }
  /** `to` は、囲む状態の領域の左上から数える */
  | { readonly kind: 'moveState'; readonly id: string; readonly to: Point }
  /** 動かした位置をすべて消し、自動の配置に戻す */
  | { readonly kind: 'resetStatePositions' };

export type StatePlan =
  | {
      readonly ok: true;
      readonly edits: readonly TextEdit[];
      /** 書き換えた後の本文と図 */
      readonly source: string;
      readonly state: StateIR;
      /** 足したか、名前を変えたものの、書き換えた後の ID */
      readonly target?: string | undefined;
    }
  | { readonly ok: false; readonly reason: Text };

type Operation<K extends StateOperation['kind']> = Extract<StateOperation, { kind: K }>;

/** 書き換えると、操作したところ以外も変わるとき。 */
export const STATE_UNEXPECTED = text(
  'This would also change the meaning of other states or transitions. Edit the code instead',
  'この操作では、ほかの状態や遷移の意味まで変わってしまうので、コードで直してください',
);
const NOTE_MOVED = (line: number) =>
  text(
    `The note on line ${line + 1} does not say what it belongs to, so it would move to another state. Add "of" to it in the code first`,
    `${line + 1} 行目のメモは付ける相手を書いていないので、別の状態に付いてしまいます。先にコードで of を足してください`,
  );
const UNCLOSED = (line: number) =>
  text(
    `The container on line ${line + 1} is not closed. Fix it in the code`,
    `${line + 1} 行目の囲みが閉じていないので、コードで直してください`,
  );
const OTHER_REGION = text(
  'States in different regions divided by -- or || cannot be connected (PlantUML reports an error)',
  '-- や || で分けた、別の領域の状態とはつなげません（PlantUML がエラーにします）',
);

/** そのまま書くと、命令として読まれる語 */
const RESERVED = new Set(['remove', 'restore', 'hide', 'show']);
const isPlain = (name: string) =>
  /^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*$/u.test(name) && !RESERVED.has(name.toLowerCase());

/** 図に名前を出す種類 */
export const isNamedKind = (kind: StateKind) =>
  kind === 'state' || kind === 'entry' || kind === 'exit';

/** 比べるときに使う、本文中の場所を除いた図 */
type Model = Pick<StateIR, 'direction'> & {
  readonly states: readonly Omit<StateNode, 'place'>[];
  readonly transitions: readonly Omit<Transition, 'place' | 'line' | 'written'>[];
  readonly undrawn: readonly { readonly what: string }[];
  readonly notes: readonly Omit<StateNote, 'line' | 'endLine'>[];
  readonly positions: readonly { readonly nodeId: string; readonly at: Point }[];
};

/** ID は書き方で変わるので、囲む状態からの名前の並びで見分ける。 */
function pathsOf({ states }: Model): Map<string, string> {
  const paths = new Map<string, string>();
  for (const { id, name, kind, parent, region } of states) {
    const own = name ? [name, region] : ['', region, kind];
    paths.set(id, JSON.stringify([parent === null ? null : paths.get(parent), ...own]));
  }
  return paths;
}

/** 状態の並びによらずに比べるための文字列。`ignores` のものは比べない */
function textOf(model: Model, ignores?: 'positions' | 'notes'): string {
  const paths = pathsOf(model);
  const pathOf = (id: string | null) => (id === null ? null : (paths.get(id) ?? '?'));
  const targetOf = (target: StateNote['target']) =>
    target?.kind === 'transition'
      ? model.transitions.findIndex((t) => t.id === target.id)
      : pathOf(target?.id ?? null);
  // 同じ状態の行がいくつもあれば、最後のものが効く
  const positions = new Map(
    model.positions.flatMap((p) => {
      const path = paths.get(p.nodeId);
      return path === undefined ? [] : [[path, [p.at.x, p.at.y]] as const];
    }),
  );
  return JSON.stringify([
    model.direction,
    model.states
      .map((s) =>
        JSON.stringify([
          ...[pathOf(s.id), s.kind, s.label, s.descriptions, s.regions, s.isSplitSideways],
        ]),
      )
      .sort(),
    model.transitions.map((t) => [
      ...[pathOf(t.from), pathOf(t.to), t.label, t.dotted, t.fromMark, t.toMark],
      ...[t.isUpward, t.isHidden],
    ]),
    model.undrawn.map((u) => u.what),
    ignores !== undefined ? null : [...positions].sort(([a], [b]) => (a < b ? -1 : 1)),
    ignores === 'notes'
      ? null
      : model.notes.map((n) => [
          ...[targetOf(n.target), n.side, n.text, n.name],
          ...[n.links.map((l) => pathOf(l.state)), n.target ? null : [pathOf(n.parent), n.region]],
        ]),
  ]);
}

/** 1 回の操作の、書き換えの案と、そのとき期待する図 */
type Draft = {
  readonly edits: readonly TextEdit[];
  readonly expected: Model;
  /** 足したか、名前を変えたものの、`expected` での ID */
  readonly target?: string;
  /** 期待どおりにならなかったときの、断る理由 */
  readonly reason?: Text | undefined;
};

/** 文を書く所。`parent` が `null` なら、いちばん外側 */
type Scope = { readonly parent: string | null; readonly region: number };
const isSameScope = (a: Scope, b: Scope) => a.parent === b.parent && a.region === b.region;

/** これから足すものに付ける、本文にはありえない ID */
const ADDED = '\0added';

class Planner extends LineContext {
  readonly ir: StateIR;

  constructor(source: string, ir: StateIR) {
    super(source);
    this.ir = ir;
  }

  state(id: string): StateNode {
    return (
      this.ir.states.find((s) => s.id === id) ??
      refuse(text('That state is not in the code', '状態が本文にありません'))
    );
  }

  transition(id: string): Transition {
    return (
      this.ir.transitions.find((t) => t.id === id) ??
      refuse(text('That transition is not in the code', '遷移が本文にありません'))
    );
  }

  newName(written: string): string {
    const name = written.trim();
    const problem = nameProblem(name);
    if (problem) refuse(problem);
    if (this.ir.states.some((s) => s.name === name))
      refuse(text(`${name} already exists`, `${name} は、もうあります`));
    if (this.ir.notes.some((n) => n.name === name))
      refuse(text(`${name} is already the name of a note`, `${name} は、メモの名前に使っています`));
    this.refuseIfMentioned(name);
    return name;
  }

  /** 図に出していない行が、その名前を指しているかもしれなければ断る。 */
  refuseIfMentioned(name: string) {
    for (const { line, what } of this.ir.undrawn) {
      const written = this.lineAt(line).text;
      if (mentionsName(what === 'note' ? written.replace(/:.*/, '') : written, name))
        refuse(
          text(
            `Line ${line + 1} refers to ${name}. Edit the code first`,
            `${line + 1} 行目が ${name} を指しているので、先にコードで直してください`,
          ),
        );
    }
  }

  /** `line` の次に足す。 */
  after(line: number, indent: string, texts: readonly string[]): TextEdit {
    const text = texts.map((t) => this.eol + indent + t).join('');
    return insertAt(this.lineAt(line).end, text);
  }

  get unit() {
    return /^\t/m.test(this.source) ? '\t' : '  ';
  }

  /** `scope` の終わりに書く。`line` は、足した文のすぐ上の行 */
  write({ parent, region }: Scope, text: string): { edits: TextEdit[]; line: number } | null {
    if (parent === null) {
      const { number, text: last } = this.lastLine();
      return { edits: [this.after(number, indentAt(last, 0), [text])], line: number };
    }
    const { place } = this.state(parent);
    const block = place.blocks.findLast((b) => b.region === region);
    if (block) {
      if (block.to === null) return null;
      const outer = indentAt(this.lineAt(block.from).text, 0);
      const inside = this.lines.slice(block.from + 1, block.to).filter((l) => l.text.trim() !== '');
      const inner = inside[0] ? indentAt(inside[0].text, 0) : '';
      const line = inside.at(-1)?.number ?? block.from;
      const indent = inner.length >= outer.length && inside[0] ? inner : outer + this.unit;
      return { edits: [this.after(line, indent, [text])], line };
    }
    // まだ中がないので、`{` と `}` を足す
    const declaration = place.declarations.find((d) => !d.hasText);
    const line = declaration?.line ?? place.first.line;
    const { start, text: written } = this.lineAt(line);
    const indent = indentAt(written, 0);
    if (!declaration) {
      const lines = [`state ${place.first.text} {`, this.unit + text, '}'];
      return { edits: [this.after(line, indent, lines)], line };
    }
    const body = ['{', indent + this.unit + text, `${indent}}`].join(this.eol);
    return { edits: [insertAt(start + written.trimEnd().length, ` ${body}`)], line };
  }

  // @trace SPEC-STATE-013
  /**
   * はじめに現れた文を消すと、残すはずの状態がなくなったり、別の囲みに移ったりする。
   * そうなる状態は、もとの所で宣言する。
   */
  keep({ edits, expected }: Draft): readonly TextEdit[] {
    const paths = pathsOf(expected);
    const named = expected.states.filter((s) => s.name);
    const declare = ({ id }: { readonly id: string }) => {
      const { first } = this.state(id).place;
      const line = this.lineAt(first.line);
      const text = `${indentAt(line.text, 0)}state ${first.text}`;
      const gap = edits.find(({ range: r }) => r.start <= line.start && line.start < r.end);
      const at = gap?.range.start ?? line.start;
      const isLineStart = at === 0 || /[\r\n]/.test(this.source[at - 1] ?? '');
      return insertAt(at, isLineStart ? text + this.eol : this.eol + text);
    };
    const kept = new Set<(typeof named)[number]>();
    // 状態遷移図でなくなるなら、1 つ宣言してから、ほかに足りないものを調べる
    for (let i = 0; i < 2; i++) {
      const added = named.filter((s) => kept.has(s)).map(declare);
      const after = readDiagram(applyEdits(this.source, [...added, ...edits]));
      const known = new Set(after.kind === 'state' ? pathsOf(after.state).values() : []);
      const missing = named.filter((s) => !known.has(paths.get(s.id) ?? ''));
      for (const s of after.kind === 'state' ? missing : missing.slice(0, 1)) kept.add(s);
    }
    return [...named.filter((s) => kept.has(s)).map(declare), ...edits];
  }

  /** 状態を指す書き方。書けなければ断る。 */
  reference({ id, name, parent, place }: StateNode): string {
    if (this.source[place.names[0]?.start ?? 0] === '"')
      refuse(
        text(
          `The state on line ${place.first.line + 1} has no alias (as). Add one in the code before connecting it`,
          `${place.first.line + 1} 行目の状態には別名（as）がないので、コードで付けてからつないでください`,
        ),
      );
    if (this.ir.states.find((s) => s.name === name)?.id === id) return name;
    const { separator } = this.ir;
    if (parent === null || separator === null) return refuse(STATE_UNEXPECTED);
    return this.reference(this.state(parent)) + separator + name;
  }

  /** 外側から順に並べた、囲む状態と領域 */
  scopesOf({ parent, region }: Scope): Scope[] {
    return parent === null
      ? [{ parent, region: 0 }]
      : [...this.scopesOf(this.state(parent)), { parent, region }];
  }

  /** 外側から順に並べた、囲む状態 */
  ancestorsOf({ parent }: StateNode): StateNode[] {
    if (parent === null) return [];
    const outer = this.state(parent);
    return [...this.ancestorsOf(outer), outer];
  }

  /** `X.A` の書き方だけで中を作った状態とつなぐと、PlantUML がエラーにすることが多い。 */
  refuseIfDotted(end: StateNode) {
    const { separator, states } = this.ir;
    for (const s of [...this.ancestorsOf(end), end]) {
      const isDotted =
        s.place.blocks.length === 0 && states.some((c) => c.parent === s.id && c.name !== '');
      // いつも `X.A` と書いていれば、`A` とはつなげる
      const isAlone = s.place.names.some(({ end: at }) => this.source[at] !== separator);
      if (isDotted && (isAlone || end === s || end.name === ''))
        refuse(
          text(
            `The contents of ${s.name} are not written in { }, so PlantUML would report an error. Edit the code instead`,
            `${s.name} の中を { } で書いていないので、PlantUML がエラーにします。コードで直してください`,
          ),
        );
    }
  }

  /** `scope` に、その状態の名前を書けるか。2 つ目以降の領域の中は、外から指せない。 */
  canMention(state: StateNode, scope: Scope): boolean {
    const around = this.scopesOf(scope);
    // 2 つ目以降の領域の中から、囲む状態そのものも指せない
    if (around.some((s) => s.parent === state.id && s.region > 0)) return false;
    return this.scopesOf(state).every(({ parent, region }) => {
      const same = around.find((s) => s.parent === parent);
      return (same?.region ?? 0) === region;
    });
  }
}

// @trace SPEC-STATE-008
function planAddState(p: Planner, op: Operation<'addState'>): Draft[] {
  const name = p.newName(op.name);
  const parent = op.parent === null ? null : p.state(op.parent);
  if (parent && parent.kind !== 'state')
    refuse(text('States cannot be added inside this one', 'この状態の中には、状態を足せません'));
  const scope = { parent: op.parent, region: parent ? parent.regions - 1 : 0 };
  const written = p.write(scope, `state ${isPlain(name) ? name : `"${name}"`}`);
  if (!written) return [];
  const made = {
    ...{ id: ADDED, name, kind: 'state' as const, label: textLines(name), descriptions: [] },
    ...{ ...scope, regions: 1, isSplitSideways: false },
  };
  return [
    {
      edits: written.edits,
      expected: { ...p.ir, states: [...p.ir.states, made] },
      target: ADDED,
    },
  ];
}

// @trace SPEC-STATE-010
function planRename(p: Planner, op: Operation<'renameState'>): Draft[] {
  const target = p.state(op.id);
  const { id, name, kind, place } = target;
  if (!isNamedKind(kind))
    refuse(
      text(
        'The name of this kind is not shown in the diagram. Edit the code instead',
        '名前を図に出さない種類なので、コードで直してください',
      ),
    );
  const written = op.name.trim();
  const problem = nameProblem(written);
  if (problem) refuse(problem);
  const label = textLines(written);
  const change = (changed: Partial<StateNode>): Model => ({
    ...p.ir,
    states: p.ir.states.map((s) => (s.id === id ? { ...s, ...changed } : s)),
  });
  const quoted = `"${written}"`;
  if (place.label)
    return [
      { edits: [{ range: place.label, insert: quoted }], expected: change({ label }), target: id },
    ];
  if (written === name) return [{ edits: [], expected: p.ir, target: id }];
  p.newName(written);
  p.refuseIfMentioned(name);
  const replace = (insert: string): Draft => ({
    edits: place.names.map((range) => ({ range, insert })),
    expected: change({ name: written, label }),
    target: id,
  });
  if (p.source[place.names[0]?.start ?? 0] === '"')
    return [replace(isPlain(written) ? written : quoted)];
  const plain = isPlain(written) ? [replace(written)] : [];
  // 線に書けない名前は、今の名前を別名にして、表示名として書く
  const [declaration] = place.declarations;
  if (!declaration && plain.length === 0) p.refuseIfDotted(target);
  const first = p.lineAt(place.first.line);
  const alias = (as: string) => `${quoted} as ${as}`;
  const aliased = declaration
    ? {
        range: declaration.name,
        insert: alias(p.source.slice(declaration.name.start, declaration.name.end)),
      }
    : insertAt(first.start, `${indentAt(first.text, 0)}state ${alias(place.first.text)}${p.eol}`);
  return [...plain, { edits: [aliased], expected: change({ label }), target: id }];
}

/** 線の端。`scopes` は書ける所、`textIn` はそこでの書き方 */
type End = {
  readonly state: StateNode | null;
  readonly scope: Scope | null;
  readonly text: string;
};

// @trace SPEC-STATE-011
function planAddTransition(p: Planner, op: Operation<'addTransition'>): Draft[] {
  const endsOf = (id: string | null): End[] => {
    if (id === null) return [{ state: null, scope: null, text: '[*]' }];
    const state = p.state(id);
    if (state.name) return [{ state, scope: null, text: p.reference(state) }];
    if (state.kind === 'start' || state.kind === 'end')
      return [{ state, scope: state, text: '[*]' }];
    const mark = state.kind === 'history' ? '[H]' : '[H*]';
    const inside = { state, scope: state, text: mark };
    if (state.parent === null) return [inside];
    return [inside, { state, scope: null, text: p.reference(p.state(state.parent)) + mark }];
  };
  if (op.from !== null && p.state(op.from).kind === 'end')
    refuse(text('A transition cannot leave an end', '終了から出る遷移は書けません'));
  if (op.to !== null && p.state(op.to).kind === 'start')
    refuse(text('A transition cannot enter a start', '開始に入る遷移は書けません'));
  if (op.from === null && op.to === null)
    refuse(
      text('A start and an end cannot be connected directly', '開始と終了は、直接つなげません'),
    );

  for (const id of [op.from, op.to]) if (id !== null) p.refuseIfDotted(p.state(id));

  const drafts: Draft[] = [];
  let reason: Text | undefined;
  for (const from of endsOf(op.from))
    for (const to of endsOf(op.to)) {
      const known = [from, to].flatMap(({ state }) => state ?? []);
      const [first, last] = [known[0], known.at(-1)] as [StateNode, StateNode];
      const fixed = [from, to].flatMap((e) => (e.state ? (e.scope ?? []) : (first as Scope)));
      const [only] = fixed;
      if (only && !fixed.every((s) => isSameScope(s, only))) continue;
      const scopes = only
        ? [only]
        : isSameScope(first, last)
          ? [first]
          : [...p.scopesOf(first), ...p.scopesOf(last)];
      for (const { parent, region } of scopes) {
        const scope = { parent, region };
        // `X[H]` は、X を指せれば書ける
        const isOpen = [from, to].every(({ state, scope: own }) => {
          const named =
            state && !state.name && !own && state.parent !== null ? p.state(state.parent) : state;
          return !named || p.canMention(named, scope);
        });
        if (!isOpen) {
          reason = OTHER_REGION;
          continue;
        }
        const written = p.write(scope, `${from.text} --> ${to.text}`);
        if (written) drafts.push(draftOf(p, op, scope, written));
      }
    }
  if (drafts.length === 0 && reason) refuse(reason);
  return drafts.map((d) => ({ ...d, reason }));
}

function draftOf(
  { ir }: Planner,
  { from, to }: Operation<'addTransition'>,
  scope: Scope,
  { edits, line }: { edits: TextEdit[]; line: number },
): Draft {
  const states: Omit<StateNode, 'place'>[] = [...ir.states];
  const idOf = (id: string | null, kind: 'start' | 'end') => {
    if (id !== null) return id;
    const known = ir.states.find((s) => !s.name && s.kind === kind && isSameScope(s, scope));
    if (known) return known.id;
    states.push({
      ...{ id: ADDED, name: '', kind, label: [], descriptions: [] },
      ...{ ...scope, regions: 1, isSplitSideways: false },
    });
    return ADDED;
  };
  const made: Omit<Transition, 'place' | 'line' | 'written'> = {
    ...{ id: ADDED, from: idOf(from, 'start'), to: idOf(to, 'end'), label: [], dotted: false },
    ...{ fromMark: 'none', toMark: 'none', isUpward: false, isHidden: false },
  };
  const at = ir.transitions.filter((t) => t.line <= line).length;
  return {
    edits,
    expected: {
      ...ir,
      states,
      transitions: (ir.transitions as Model['transitions']).toSpliced(at, 0, made),
    },
    target: ADDED,
  };
}

// @trace SPEC-STATE-012
function planText(p: Planner, op: Operation<'setTransitionText'>): Draft[] {
  const { id, place } = p.transition(op.transitionId);
  const written = op.text.trim().replace(/\r\n|\r|\n/g, '\\n');
  const edit = written
    ? { range: place.text, insert: place.lead + written }
    : { range: place.clear, insert: '' };
  const label = written ? textLines(written) : [];
  const transitions = p.ir.transitions.map((t) => (t.id === id ? { ...t, label } : t));
  return [{ edits: [edit], expected: { ...p.ir, transitions }, target: id }];
}

// @trace SPEC-STATE-013
/** 状態と遷移を、説明や、付いたメモごと消す。 */
function planRemoval(
  p: Planner,
  goneStates: ReadonlySet<string>,
  goneTransitions: ReadonlySet<string>,
): Draft[] {
  const { states, transitions, undrawn, notes } = p.ir;
  const isKept = (t: Transition) => !goneTransitions.has(t.id);
  // 線のなくなった `[*]` と `[H]` は、本文のどこにも現れない
  const used = new Set(transitions.filter(isKept).flatMap((t) => [t.from, t.to]));
  const gone = new Set([
    ...goneStates,
    ...states.filter((s) => !s.name && !used.has(s.id)).map((s) => s.id),
  ]);
  const isGoneNote = ({ target, parent }: StateNote) =>
    target
      ? (target.kind === 'state' ? gone : goneTransitions).has(target.id)
      : parent !== null && gone.has(parent);

  const inside = states.filter((s) => gone.has(s.id));
  for (const { from, to } of inside.flatMap((s) => s.place.blocks))
    if (to === null) refuse(UNCLOSED(from));
  for (const { name } of inside) if (name) p.refuseIfMentioned(name);

  const linesOf = ({ place }: StateNode) => [
    ...place.descriptions,
    ...place.declarations.map((d) => d.line),
  ];
  const noteLines = ({ line, endLine }: StateNote) =>
    Array.from({ length: endLine - line + 1 }, (_, i) => line + i);
  const links = notes.flatMap((n) => n.links);
  const isGoneLink = ({ state }: { state: string }) => gone.has(state);
  const lines = new Set([
    ...transitions.filter((t) => !isKept(t)).map((t) => t.line),
    ...inside.flatMap(linesOf),
    ...notes.filter(isGoneNote).flatMap((n) => [...noteLines(n), ...n.links.map((l) => l.line)]),
    ...links.filter(isGoneLink).map((l) => l.line),
  ]);
  for (const { from, to } of inside.flatMap((s) => s.place.blocks))
    for (let n = from; n <= (to ?? from); n++) lines.add(n);
  const keptNotes = notes.filter((n) => !isGoneNote(n));
  const others = [
    ...transitions.filter(isKept).map((t) => t.line),
    ...states.filter((s) => !gone.has(s.id)).flatMap(linesOf),
    ...undrawn.map((u) => u.line),
    ...keptNotes.flatMap((n) => [
      n.line,
      ...n.links.filter((l) => !isGoneLink(l)).map((l) => l.line),
    ]),
  ].filter((n) => lines.has(n));
  if (others.length > 0)
    refuse(
      text(
        `Line ${Math.min(...others) + 1} has a note or something about another state. Edit the code first`,
        `${Math.min(...others) + 1} 行目に、ほかの状態のことやメモを書いているので、先にコードで直してください`,
      ),
    );
  const draft = {
    edits: p.removeLines([...lines].map((n): Range => p.lineAt(n))),
    expected: {
      ...p.ir,
      states: states.filter((s) => !gone.has(s.id)),
      transitions: transitions.filter(isKept),
      notes: keptNotes.map((n) => ({ ...n, links: n.links.filter((l) => !isGoneLink(l)) })),
      positions: p.ir.positions.filter((x) => !gone.has(x.nodeId)),
    },
  };
  return [draft, { ...draft, edits: p.keep(draft) }];
}

function planRemoveState(p: Planner, op: Operation<'removeState'>): Draft[] {
  const gone = new Set([p.state(op.id).id]);
  const { states, transitions } = p.ir;
  // 囲む状態は、中の状態より先に並ぶ
  for (const s of states) if (s.parent !== null && gone.has(s.parent)) gone.add(s.id);
  if (!states.some((s) => s.name && !gone.has(s.id)))
    refuse(text('The last state cannot be deleted', '最後の状態は消せません'));
  const cut = transitions.filter((t) => gone.has(t.from) || gone.has(t.to));
  return planRemoval(p, gone, new Set(cut.map((t) => t.id)));
}

// @trace SPEC-STATE-016
function planUnwrap(p: Planner, op: Operation<'unwrapState'>): Draft[] {
  const { id, name, parent, region, regions, place } = p.state(op.id);
  const { states, transitions, notes } = p.ir;
  const inside = states.filter((s) => s.parent === id);
  if (inside.length === 0) return planRemoveState(p, { kind: 'removeState', id });
  for (const { from, to } of place.blocks) if (to === null) refuse(UNCLOSED(from));
  p.refuseIfMentioned(name);
  const line = transitions.find((t) => t.from === id || t.to === id)?.line;
  const note =
    notes.find((n) => n.target?.kind === 'state' && n.target.id === id)?.line ??
    notes.flatMap((n) => n.links).find((l) => l.state === id)?.line;
  refuseIfAttached({ ...(line !== undefined && { line }), ...(note !== undefined && { note }) });
  if (regions > 1)
    refuse(
      text(
        'The inside is divided into regions by -- or ||, so the container alone cannot be deleted',
        '中を -- や || で領域に分けているので、囲みだけは消せません',
      ),
    );
  if (inside.some((s) => s.kind === 'entry' || s.kind === 'exit'))
    refuse(
      text(
        'This state has entry or exit points, which cannot be outside it. Delete them first',
        'この状態には出入り口があり、出入り口は囲みの外に出せません。先に消してください',
      ),
    );
  // `X.A` や `X[H]`
  const isInner = (mark: string | undefined) => mark === '[' || mark === p.ir.separator;
  const inner = place.names.find(({ end }) => isInner(p.source[end]));
  if (inner) {
    const written = name + p.source[inner.end];
    const at = (p.lines.findLast((l) => l.start <= inner.start)?.number ?? 0) + 1;
    refuse(
      text(
        `Line ${at} refers to the inside as ${written}…. Edit the code first`,
        `${at} 行目が、中の状態を ${written}… の形で指しているので、先にコードで直してください`,
      ),
    );
  }
  // `[*]` と `[H]` は、囲みごとに 1 つ。外側にもあれば、1 つになってしまう
  const isMerged = inside.some((s) =>
    states.some((o) => o.parent === parent && o.region === region && isSameMark(o, s)),
  );
  if (isMerged)
    refuse(
      text(
        'The outside already has a start, an end or a state with the same name as one inside, so they would become one',
        '中にあるものと同じ、開始や終了や同じ名前の状態が外側にもあり、1 つになってしまうので、囲みだけは消せません',
      ),
    );
  const isInside = (childId: string) => inside.some((s) => s.id === childId);
  const outOf = <T extends { readonly parent: string | null; readonly region: number }>(item: T) =>
    item.parent === id ? { ...item, parent, region } : item;
  const moved = shiftPositions(p, p.ir.positions, isInside, op.by);
  const opened = new Set(place.blocks.map((b) => b.from));
  const own = [...place.descriptions, ...place.declarations.map((d) => d.line)];
  const draft = {
    edits: [
      ...place.blocks.flatMap((b) =>
        unwrapLines(p.source, p.lineAt(b.from), p.lineAt(b.to ?? b.from)),
      ),
      ...p.removeLines(own.filter((n) => !opened.has(n)).map((n): Range => p.lineAt(n))),
      ...moved.edits,
    ],
    expected: {
      ...p.ir,
      states: states.filter((s) => s.id !== id).map(outOf),
      notes: notes.map(outOf),
      positions: moved.positions.filter((x) => x.nodeId !== id),
    },
  };
  return [draft, { ...draft, edits: p.keep(draft) }];
}

/** 同じ囲みの中では、1 つになるもの */
const isSameMark = (a: StateNode, b: StateNode) =>
  a.name === b.name && (a.name !== '' || a.kind === b.kind);

const planRemoveTransition = (p: Planner, op: Operation<'removeTransition'>): Draft[] =>
  planRemoval(p, new Set(), new Set([p.transition(op.transitionId).id]));

// @trace SPEC-STATE-014
function planMove(p: Planner, { id, to }: Operation<'moveState'>): Draft[] {
  p.state(id);
  const { positions } = p.ir;
  const at = roundPoint(to);
  return [
    {
      edits: planMoves({ source: p.source, eol: p.eol, graph: { positions } }, [
        { nodeId: id, to },
      ]),
      expected: { ...p.ir, positions: [...positions, { nodeId: id, at }] },
      target: id,
    },
  ];
}

const planReset = ({ source, ir }: Planner): Draft[] => [
  { edits: planResetPositions({ source, graph: ir }), expected: { ...ir, positions: [] } },
];

/** 状態の ID が変わるか、状態がなくなるときに、残した位置の行も合わせる。 */
function fixPositions(p: Planner, { edits, expected }: Draft, after: StateIR): TextEdit[] {
  const paths = pathsOf(expected);
  const idByPath = new Map([...pathsOf(after)].map(([id, path]) => [path, id]));
  const isTouched = ({ start, end }: Range) =>
    edits.some(({ range: r }) => r.start < r.end && r.start <= start && end <= r.end);
  return p.ir.positions.flatMap((saved): TextEdit[] => {
    if (isTouched(saved.line)) return [];
    const isKnown = p.ir.states.some((s) => s.id === saved.nodeId);
    // 今はない状態の位置は、同じ名前の状態ができたときに消す
    if (!isKnown)
      return after.states.some((s) => s.id === saved.nodeId)
        ? [deleteLines(p.source, saved.line)]
        : [];
    const id = idByPath.get(paths.get(saved.nodeId) ?? '');
    if (id === saved.nodeId) return [];
    return id === undefined
      ? [deleteLines(p.source, saved.line)]
      : [{ range: saved.range, insert: encodeName(id) }];
  });
}

function build(p: Planner, op: StateOperation): Draft[] {
  switch (op.kind) {
    case 'addState':
      return planAddState(p, op);
    case 'renameState':
      return planRename(p, op);
    case 'removeState':
      return planRemoveState(p, op);
    case 'unwrapState':
      return planUnwrap(p, op);
    case 'addTransition':
      return planAddTransition(p, op);
    case 'setTransitionText':
      return planText(p, op);
    case 'removeTransition':
      return planRemoveTransition(p, op);
    case 'moveState':
      return planMove(p, op);
    case 'resetStatePositions':
      return planReset(p);
  }
}

/** `expected` での ID を、書き換えた後の図での ID にする。 */
function targetIn(after: StateIR, { expected, target }: Draft): string | undefined {
  const at = expected.transitions.findIndex((t) => t.id === target);
  if (at >= 0) return after.transitions[at]?.id;
  const path = pathsOf(expected).get(target ?? '');
  const paths = pathsOf(after);
  return after.states.find((s) => paths.get(s.id) === path)?.id;
}

// @trace SPEC-STATE-008 SPEC-STATE-010 SPEC-STATE-011 SPEC-STATE-012 SPEC-STATE-013 SPEC-STATE-014 SPEC-SAFE-002
/**
 * 状態遷移図での操作を、本文の書き換えにする。
 * 書き換えた本文を読み直し、期待する図と同じになる案だけを使う。どれも違えば断る。
 */
export function planStateEdit(source: string, op: StateOperation): StatePlan {
  const read = readDiagram(source);
  if (read.kind !== 'state')
    return { ok: false, reason: text('This is not a state diagram', '状態遷移図ではありません') };
  try {
    const planner = new Planner(source, read.state);
    const drafts = build(planner, op);
    let noteReason: Text | undefined;
    for (const draft of drafts) {
      const first = readDiagram(applyEdits(source, draft.edits));
      if (first.kind !== 'state') continue;
      if (textOf(first.state, 'positions') !== textOf(draft.expected, 'positions')) {
        if (textOf(first.state, 'notes') === textOf(draft.expected, 'notes'))
          noteReason = NOTE_MOVED(read.state.notes.find((n) => n.isImplicit)?.line ?? 0);
        continue;
      }
      const edits = [...draft.edits, ...fixPositions(planner, draft, first.state)];
      const edited = applyEdits(source, edits);
      const after = readDiagram(edited);
      if (after.kind !== 'state' || textOf(after.state) !== textOf(draft.expected)) continue;
      const target = draft.target === undefined ? undefined : targetIn(after.state, draft);
      return { ok: true, edits, source: edited, state: after.state, target };
    }
    const open = read.state.states.flatMap((s) => s.place.blocks).find((b) => b.to === null);
    const openReason = open && UNCLOSED(open.from);
    return {
      ok: false,
      reason: noteReason ?? drafts[0]?.reason ?? openReason ?? STATE_UNEXPECTED,
    };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.reason };
    throw error;
  }
}
