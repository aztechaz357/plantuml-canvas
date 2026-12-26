import type { Range } from '../ir/graph.ts';
import { mentionsName, nameProblem } from '../names.ts';
import { readDiagram } from '../read-diagram.ts';
import { textLines } from '../sequence/text.ts';
import { Refusal, refuse } from '../serializer/context.ts';
import { LineContext } from '../serializer/line-context.ts';
import { applyEdits, indentAt, insertAt, type TextEdit } from '../serializer/text-edit.ts';
import type { StateIR, StateKind, StateNode, Transition } from './ir.ts';

/** 状態遷移図での 1 回の操作。 */
export type StateOperation =
  /** `parent` の中に足す。`null` なら、いちばん外側 */
  | { readonly kind: 'addState'; readonly name: string; readonly parent: string | null }
  /** 表示名があればそれだけを、ほかは本文にある名前をすべて変える */
  | { readonly kind: 'renameState'; readonly id: string; readonly name: string }
  /** 中の状態と、出入りする遷移と、説明も消す */
  | { readonly kind: 'removeState'; readonly id: string }
  /** `from` が `null` なら開始から、`to` が `null` なら終了へ */
  | {
      readonly kind: 'addTransition';
      readonly from: string | null;
      readonly to: string | null;
    }
  /** 空なら、文を消す */
  | { readonly kind: 'setTransitionText'; readonly transitionId: string; readonly text: string }
  | { readonly kind: 'removeTransition'; readonly transitionId: string };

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
  | { readonly ok: false; readonly reason: string };

type Operation<K extends StateOperation['kind']> = Extract<StateOperation, { kind: K }>;

/** 書き換えると、操作したところ以外も変わるとき。 */
export const STATE_UNEXPECTED =
  'この操作では、ほかの状態や遷移の意味まで変わってしまうので、コードで直してください';
const OTHER_REGION =
  '-- や || で分けた、別の領域の状態とはつなげません（PlantUML がエラーにします）';

/** そのまま書くと、命令として読まれる語 */
const RESERVED = new Set(['remove', 'restore', 'hide', 'show']);
const isPlain = (name: string) =>
  /^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*$/u.test(name) && !RESERVED.has(name.toLowerCase());

/** 図に名前を出す種類 */
export const isNamedKind = (kind: StateKind) =>
  kind === 'state' || kind === 'entry' || kind === 'exit';

/** 比べるときに使う、本文中の場所を除いた図 */
type Model = Pick<StateIR, 'direction' | 'attached'> & {
  readonly states: readonly Omit<StateNode, 'place'>[];
  readonly transitions: readonly Omit<Transition, 'place' | 'line' | 'written'>[];
  readonly undrawn: readonly { readonly what: string }[];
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

/** 状態の並びによらずに比べるための文字列 */
function textOf(model: Model): string {
  const paths = pathsOf(model);
  const pathOf = (id: string | null) => (id === null ? null : (paths.get(id) ?? '?'));
  const endsOf = (id: string | null) => {
    const found = model.transitions.find((t) => t.id === id);
    return found ? [pathOf(found.from), pathOf(found.to), found.label] : null;
  };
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
    model.attached.map((a) => [pathOf(a.state), endsOf(a.transition)]),
  ]);
}

/** 線の付いていない `[*]` と `[H]` を除く。線がなければ、本文のどこにも現れない。 */
function withoutLoose(model: Model): Model {
  const used = new Set(model.transitions.flatMap((t) => [t.from, t.to]));
  return { ...model, states: model.states.filter((s) => s.name || used.has(s.id)) };
}

/** 1 回の操作の、書き換えの案と、そのとき期待する図 */
type Draft = {
  readonly edits: readonly TextEdit[];
  readonly expected: Model;
  /** 足したか、名前を変えたものの、`expected` での ID */
  readonly target?: string;
  /** 期待どおりにならなかったときの、断る理由 */
  readonly reason?: string | undefined;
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
    return this.ir.states.find((s) => s.id === id) ?? refuse('状態が本文にありません');
  }

  transition(id: string): Transition {
    return this.ir.transitions.find((t) => t.id === id) ?? refuse('遷移が本文にありません');
  }

  newName(written: string): string {
    const name = written.trim();
    const problem = nameProblem(name);
    if (problem) refuse(problem);
    if (this.ir.states.some((s) => s.name === name)) refuse(`${name} は、もうあります`);
    this.refuseIfMentioned(name);
    return name;
  }

  /** 図に出していない行が、その名前を指しているかもしれなければ断る。 */
  refuseIfMentioned(name: string) {
    for (const { line, what } of this.ir.undrawn) {
      const { text } = this.lineAt(line);
      if (mentionsName(what === 'メモ' ? text.replace(/:.*/, '') : text, name))
        refuse(`${line + 1} 行目が ${name} を指しているので、先にコードで直してください`);
    }
  }

  /** 消すものにメモが付いていれば断る。残すと、別のものに付いてしまう。 */
  refuseIfNoted(ids: ReadonlySet<string>) {
    const note = this.ir.attached.find((a) => ids.has(a.state ?? a.transition ?? ''));
    if (note) refuse(`${note.line + 1} 行目のメモが付いているので、先にコードで直してください`);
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
    const after = readDiagram(applyEdits(this.source, edits));
    const paths = pathsOf(expected);
    const known = new Set(after.kind === 'state' ? pathsOf(after.state).values() : []);
    const named = expected.states.filter((s) => s.name);
    const missing =
      after.kind === 'state'
        ? named.filter((s) => !known.has(paths.get(s.id) ?? ''))
        : named.slice(0, 1);
    const added = missing.map(({ id }) => {
      const { first } = this.state(id).place;
      const line = this.lineAt(first.line);
      const text = `${indentAt(line.text, 0)}state ${first.text}`;
      const gap = edits.find(({ range: r }) => r.start <= line.start && line.start < r.end);
      const at = gap?.range.start ?? line.start;
      const isLineStart = at === 0 || /[\r\n]/.test(this.source[at - 1] ?? '');
      return insertAt(at, isLineStart ? text + this.eol : this.eol + text);
    });
    return [...added, ...edits];
  }

  /** 状態を指す書き方。書けなければ断る。 */
  reference({ id, name, parent, place }: StateNode): string {
    if (this.source[place.names[0]?.start ?? 0] === '"')
      refuse(
        `${place.first.line + 1} 行目の状態には別名（as）がないので、コードで付けてからつないでください`,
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
          `${s.name} の中を { } で書いていないので、PlantUML がエラーにします。コードで直してください`,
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
  if (parent && parent.kind !== 'state') refuse('この状態の中には、状態を足せません');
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
  if (!isNamedKind(kind)) refuse('名前を図に出さない種類なので、コードで直してください');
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
  if (op.from !== null && p.state(op.from).kind === 'end') refuse('終了から出る遷移は書けません');
  if (op.to !== null && p.state(op.to).kind === 'start') refuse('開始に入る遷移は書けません');
  if (op.from === null && op.to === null) refuse('開始と終了は、直接つなげません');

  for (const id of [op.from, op.to]) if (id !== null) p.refuseIfDotted(p.state(id));

  const drafts: Draft[] = [];
  let reason: string | undefined;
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
function planRemoveTransition(p: Planner, op: Operation<'removeTransition'>): Draft[] {
  const target = p.transition(op.transitionId);
  p.refuseIfNoted(new Set([target.id]));
  const transitions = p.ir.transitions.filter((t) => t !== target);
  const draft = {
    edits: p.removeLines([p.lineAt(target.line)]),
    expected: withoutLoose({ ...p.ir, transitions }),
  };
  return [draft, { ...draft, edits: p.keep(draft) }];
}

// @trace SPEC-STATE-013
function planRemoveState(p: Planner, op: Operation<'removeState'>): Draft[] {
  const target = p.state(op.id);
  const { states, transitions, undrawn } = p.ir;
  const gone = new Set([target.id]);
  // 囲む状態は、中の状態より先に並ぶ
  for (const s of states) if (s.parent !== null && gone.has(s.parent)) gone.add(s.id);
  if (!states.some((s) => s.name && !gone.has(s.id))) refuse('最後の状態は消せません');
  const inside = states.filter((s) => gone.has(s.id));
  const isGone = (t: Transition) => gone.has(t.from) || gone.has(t.to);
  for (const { from, to } of inside.flatMap((s) => s.place.blocks))
    if (to === null) refuse(`${from + 1} 行目の囲みが閉じていないので、コードで直してください`);
  for (const { name } of inside) if (name) p.refuseIfMentioned(name);
  p.refuseIfNoted(new Set([...gone, ...transitions.filter(isGone).map((t) => t.id)]));

  const linesOf = ({ place }: StateNode) => [
    ...place.descriptions,
    ...place.declarations.map((d) => d.line),
  ];
  const lines = new Set([...transitions.filter(isGone).map((t) => t.line)]);
  for (const s of inside) {
    for (const line of linesOf(s)) lines.add(line);
    for (const { from, to } of s.place.blocks)
      for (let n = from; n <= (to ?? from); n++) lines.add(n);
  }
  const others = [
    ...transitions.filter((t) => !isGone(t)).map((t) => t.line),
    ...states.filter((s) => !gone.has(s.id)).flatMap(linesOf),
    ...undrawn.map((u) => u.line),
  ].filter((n) => lines.has(n));
  if (others.length > 0)
    refuse(
      `${Math.min(...others) + 1} 行目に、ほかの状態のことやメモを書いているので、先にコードで直してください`,
    );
  const draft = {
    edits: p.removeLines([...lines].map((n): Range => p.lineAt(n))),
    expected: withoutLoose({
      ...p.ir,
      states: states.filter((s) => !gone.has(s.id)),
      transitions: transitions.filter((t) => !isGone(t)),
    }),
  };
  return [draft, { ...draft, edits: p.keep(draft) }];
}

function build(p: Planner, op: StateOperation): Draft[] {
  switch (op.kind) {
    case 'addState':
      return planAddState(p, op);
    case 'renameState':
      return planRename(p, op);
    case 'removeState':
      return planRemoveState(p, op);
    case 'addTransition':
      return planAddTransition(p, op);
    case 'setTransitionText':
      return planText(p, op);
    case 'removeTransition':
      return planRemoveTransition(p, op);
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

// @trace SPEC-STATE-008 SPEC-STATE-010 SPEC-STATE-011 SPEC-STATE-012 SPEC-STATE-013 SPEC-SAFE-002
/**
 * 状態遷移図での操作を、本文の書き換えにする。
 * 書き換えた本文を読み直し、期待する図と同じになる案だけを使う。どれも違えば断る。
 */
export function planStateEdit(source: string, op: StateOperation): StatePlan {
  const read = readDiagram(source);
  if (read.kind !== 'state') return { ok: false, reason: '状態遷移図ではありません' };
  try {
    const drafts = build(new Planner(source, read.state), op);
    for (const draft of drafts) {
      const edited = applyEdits(source, draft.edits);
      const after = readDiagram(edited);
      if (after.kind !== 'state' || textOf(after.state) !== textOf(draft.expected)) continue;
      const target = draft.target === undefined ? undefined : targetIn(after.state, draft);
      return { ok: true, edits: draft.edits, source: edited, state: after.state, target };
    }
    return { ok: false, reason: drafts[0]?.reason ?? STATE_UNEXPECTED };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.message };
    throw error;
  }
}
