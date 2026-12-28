import { readDiagram } from '../read-diagram.ts';
import { textLines } from '../sequence/text.ts';
import { refuseIfAttached, unwrapLines } from '../serializer/container-edits.ts';
import { Refusal, refuse } from '../serializer/context.ts';
import { LineContext } from '../serializer/line-context.ts';
import { applyEdits, indentAt, insertAt, type TextEdit } from '../serializer/text-edit.ts';
import { type Text, text } from '../text.ts';
import type { ActivityBody, ActivityBranch, ActivityIR, ActivityStep, TextPlace } from './ir.ts';
import {
  type ActivityGap,
  activityText,
  arrowAt,
  bodiesOf,
  gapOf,
  isFlowEnd,
  stepsOf,
} from './parts.ts';

/** 図から足せるもの */
export type NewStep = 'action' | 'if' | 'while' | 'fork' | 'stop';

/** アクティビティ図での 1 回の操作。処理は、本文に書いた順の番号で指す。 */
export type ActivityOperation =
  /** `at` は `gapId` の形。`null` なら、流れの最後 */
  | {
      readonly kind: 'addStep';
      readonly at: string | null;
      readonly stepKind: NewStep;
      readonly text: string;
    }
  /** `id` は `activityText` と同じ。なくせる文は、空にすると消す */
  | { readonly kind: 'setText'; readonly id: string; readonly text: string }
  /** `if` に `else` がなければ `else` を、あれば `elseif` を足す */
  | { readonly kind: 'addBranch'; readonly step: number; readonly text: string }
  | { readonly kind: 'removeBranch'; readonly step: number; readonly branch: number }
  /** 中の処理と、付いたメモと、上の線の文も消す */
  | { readonly kind: 'removeStep'; readonly step: number }
  /** partition などの囲みだけを消し、中の処理を残す */
  | { readonly kind: 'unwrapStep'; readonly step: number };

export type ActivityPlan =
  | {
      readonly ok: true;
      readonly edits: readonly TextEdit[];
      /** 書き換えた後の本文と図 */
      readonly source: string;
      readonly activity: ActivityIR;
      /** 足したものの番号 */
      readonly step?: number | undefined;
    }
  | { readonly ok: false; readonly reason: Text };

type Operation<K extends ActivityOperation['kind']> = Extract<ActivityOperation, { kind: K }>;

/** 書き換えると、操作したところ以外も変わるとき。 */
export const ACTIVITY_UNEXPECTED = text(
  'This would also change the meaning of other steps. Edit the code instead',
  'この操作では、ほかの処理の意味まで変わってしまうので、コードで直してください',
);
const NOT_ACTIVITY = text(
  'PlantUML would no longer treat what is left as an activity diagram. Edit the code instead',
  '残った本文を PlantUML がアクティビティ図とみなさなくなるので、コードで直してください',
);
const BAD_TEXT = text(
  'That text clashes with PlantUML syntax and cannot be read correctly. Edit the code instead',
  'その文は、書き方の記号と重なって正しく読めないので、コードで直してください',
);
const UNCLOSED = (line: number) =>
  text(
    `The block that starts on line ${line + 1} is not closed. Fix it in the code`,
    `${line + 1} 行目から始まるまとまりが閉じていないので、コードで直してください`,
  );
const LOCKED = text(
  'Conditions and other text written over several lines can only be changed in the code',
  '何行にも書いた条件などは、コードで直してください',
);

/** 本文に書き込む、条件の答え。表示言語に関わらず同じ */
const YES = 'yes';
const NO = 'no';

type Deep<T> = T extends object ? { -readonly [K in keyof T]: Deep<T[K]> } : T;
type Model = Deep<Pick<ActivityIR, 'lanes' | 'body' | 'undrawn'>>;
const modelOf = ({ lanes, body, undrawn }: ActivityIR) =>
  structuredClone({ lanes, body, undrawn }) as Model;

/** 本文中の場所を除いて比べるための文字列 */
function textOf({ lanes, body, undrawn }: Pick<ActivityIR, 'lanes' | 'body' | 'undrawn'>): string {
  const used = new Set(stepsOf(body).map((s) => s.step.lane));
  return JSON.stringify(
    [lanes.filter((_, i) => used.has(i)), undrawn.map((u) => u.what), body],
    (key, value) => {
      if (['line', 'endLine', 'place'].includes(key)) return undefined;
      if (key === 'lane') return lanes[value]?.name ?? '';
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
      // 項目を書いた順にはよらない
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
    },
  );
}

type Draft = {
  readonly edits: readonly TextEdit[];
  readonly expected: Pick<ActivityIR, 'lanes' | 'body' | 'undrawn'>;
  /** 足したもの */
  readonly added?: object;
  /** 期待どおりにならなかったときの、断る理由 */
  readonly reason?: Text;
};

const linesFrom = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
const NOTHING: ActivityBody = { steps: [], tail: null };
const LANE = /^\s*\|[^|]+\|/;
const ENDS: Readonly<Partial<Record<ActivityStep['kind'], Text>>> = {
  ...{ stop: text('stop', 'stop'), end: text('end', 'end'), break: text('break', 'break') },
  kill: text('kill or detach', 'kill や detach'),
};

class Planner extends LineContext {
  readonly ir: ActivityIR;

  constructor(source: string, ir: ActivityIR) {
    super(source);
    this.ir = ir;
  }

  located(number: number) {
    return (
      stepsOf(this.ir.body)[number] ??
      refuse(text('That step is not in the code', '処理が本文にありません'))
    );
  }

  get unit() {
    return /^\t/m.test(this.source) ? '\t' : '  ';
  }

  indentOf(line: number) {
    return indentAt(this.lineAt(line).text, 0);
  }

  /** `line` の次に足す。 */
  after(line: number, indent: string, texts: readonly string[]): TextEdit {
    return insertAt(this.lineAt(line).end, texts.map((t) => this.eol + indent + t).join(''));
  }

  before(line: number, indent: string, texts: readonly string[]): TextEdit {
    return insertAt(this.lineAt(line).start, texts.map((t) => indent + t + this.eol).join(''));
  }

  /** 処理と、付いたメモの、最後の行 */
  lastLineOf({ place, line, endLine, notes }: ActivityStep): number {
    if (!place.isClosed) refuse(UNCLOSED(line));
    return Math.max(endLine, ...notes.map((n) => n.endLine));
  }

  /** `gap` に行を足す。そこのレーンも返す */
  insert(gap: ActivityGap, texts: readonly string[]): { edit: TextEdit; lane: number } {
    if (gap.kind === 'after') {
      const { step } = this.located(gap.step);
      const edit = this.after(this.lastLineOf(step), this.indentOf(step.line), texts);
      return { edit, lane: step.place.endLane };
    }
    if (gap.step === null) {
      const [first] = this.ir.body.steps;
      if (!first) {
        const { number } = this.lastLine();
        const lane = Math.max(0, this.ir.lanes.length - 1);
        return { edit: this.after(number, this.indentOf(number), texts), lane };
      }
      const line = Math.min(first.line, first.arrow?.line ?? first.line);
      return { edit: this.before(line, this.indentOf(line), texts), lane: first.lane };
    }
    const { step } = this.located(gap.step);
    const head =
      step.place.heads[gap.body] ??
      refuse(text('That branch is not in the code', 'その枝が本文にありません'));
    const inner = bodiesOf(step)[gap.body]?.steps[0];
    const indent = inner ? this.indentOf(inner.line) : this.indentOf(head.line) + this.unit;
    return { edit: this.after(head.endLine, indent, texts), lane: head.lane };
  }

  /** 流れの最後。終わりの印があれば、その前 */
  lastGap(): ActivityGap {
    const { steps } = this.ir.body;
    const at = steps.findLastIndex((s) => !isFlowEnd(s));
    const last = steps[at];
    if (!last) return { kind: 'start', step: null, body: 0 };
    return { kind: 'after', step: stepsOf(this.ir.body).findIndex((s) => s.step === last) };
  }

  /** 消す行に、残すはずのものがあれば断る。 */
  refuseOthers(lines: ReadonlySet<number>) {
    const other = this.ir.undrawn.find((u) => lines.has(u.line));
    if (other)
      refuse(
        text(
          `Line ${other.line + 1} has something that is not shown in the diagram. Edit the code first`,
          `${other.line + 1} 行目に、図に出していないものがあるので、先にコードで直してください`,
        ),
      );
  }

  /** 行を消す。消した中にレーンの切り替えがあれば、残す案も作る。 */
  removals(lines: ReadonlySet<number>, expected: Draft['expected']): Draft[] {
    this.refuseOthers(lines);
    const all = [...lines].map((n) => this.lineAt(n));
    const kept = all.filter((l) => !LANE.test(l.text));
    const lanes = all.filter((l) => LANE.test(l.text));
    const last = lanes.at(-1);
    const drafts = [all, all.filter((l) => l !== last), kept];
    return drafts
      .slice(0, last ? 3 : 1)
      .map((gone) => ({ edits: this.removeLines(gone), expected }));
  }
}

/** 足す行と、足した後のモデル */
function template(stepKind: NewStep, text: string, unit: string) {
  const base = { line: 0, endLine: 0, lane: 0, arrow: null, notes: [], place: null };
  const branch = (test: readonly string[] | null, label: string) =>
    ({ line: 0, lead: [], test, label: [label], body: NOTHING }) as const;
  const written = oneLine(text);
  const lines = textLines(written);
  switch (stepKind) {
    case 'action':
      return {
        texts: [`:${written};`],
        step: { ...base, kind: 'action', text: lines, shape: ';' },
      };
    case 'if':
      return {
        texts: [`if (${written}) then (${YES})`, `else (${NO})`, 'endif'],
        step: { ...base, kind: 'if', branches: [branch(lines, YES), branch(null, NO)] },
      };
    case 'while':
      return {
        texts: [`while (${written}) is (${YES})`, `endwhile (${NO})`],
        step: {
          ...{ ...base, kind: 'while', test: lines, yes: [YES], no: [NO] },
          ...{ body: NOTHING, backward: null },
        },
      };
    case 'fork':
      return {
        texts: ['fork', `${unit}:${written};`, 'fork again', 'end fork'],
        step: {
          ...{ ...base, kind: 'fork', isMerge: false, label: [] },
          bodies: [
            { steps: [{ ...base, kind: 'action', text: lines, shape: ';' }], tail: null },
            NOTHING,
          ],
        },
      };
    case 'stop':
      return { texts: ['stop'], step: { ...base, kind: 'stop' } };
  }
}

const oneLine = (text: string) => text.trim().replace(/\r\n|\r|\n/g, '\\n');

// @trace SPEC-ACT-010
function planAdd(p: Planner, op: Operation<'addStep'>): Draft {
  const gap = op.at === null ? p.lastGap() : gapOf(op.at);
  const model = modelOf(p.ir);
  const at = gap && arrowAt(model as ActivityIR, gap);
  if (!at)
    return refuse(text('The place to add it is not in the code', '足す所が本文にありません'));
  if (!op.text.trim() && op.stepKind !== 'stop')
    refuse(text('Enter some text', '文を入れてください'));
  const { steps } = at.body as Deep<ActivityBody>;
  const before = steps[at.index - 1] as ActivityStep | undefined;
  if (isFlowEnd(before)) {
    const end = ENDS[before?.kind ?? 'stop'] ?? text('stop', 'stop');
    refuse(
      text(
        `The flow ends with ${end.en}, so nothing can be added after it`,
        `${end.ja} で流れが終わるので、その次には足せません`,
      ),
    );
  }
  if (op.stepKind === 'stop' && at.index < steps.length)
    refuse(
      text(
        'More steps follow, so the flow cannot end here. Add the end after the last step',
        '後に処理が続くので、ここでは終了できません。流れの最後に足してください',
      ),
    );
  const { texts, step } = template(op.stepKind, op.text, p.unit);
  const { edit, lane } = p.insert(gap as ActivityGap, texts);
  const added = structuredClone({ ...step, lane }) as unknown as Deep<ActivityStep>;
  for (const { step: inner } of stepsOf({ steps: [added as ActivityStep], tail: null }))
    (inner as Deep<ActivityStep>).lane = lane;
  steps.splice(at.index, 0, added);
  return { edits: [edit], expected: model as ActivityIR, added, reason: BAD_TEXT };
}

/** 何行にも書いた文は、行ごとの字下げを残して、行のまま書き直す。 */
function rewrite(p: Planner, { range, written }: TextPlace, text: string): TextEdit {
  const old = p.source.slice(range.start, range.end).split(/\r\n|\r|\n/);
  if (written === null || old.length === 1) return { range, insert: text };
  const indents = old.map((l) => /^\s*/.exec(l)?.[0] ?? '');
  const lines = text.split('\\n').map((l) => l.trim());
  const insert = lines.map((l, i) => (indents[i] ?? indents.at(-1) ?? '') + l).join(p.eol);
  return { range, insert };
}

/** 期待する図の、`key` の文を替える。 */
function assignText(step: Deep<ActivityStep>, key: string, lines: string[]) {
  const [, name = '', index] = /^(\D+)(\d*)$/.exec(key) ?? [];
  const target =
    index && (step.kind === 'if' || step.kind === 'switch') ? step.branches[Number(index)] : step;
  // 囲みの文は、見出し
  const field = name === 'text' && step.kind === 'group' ? 'label' : name;
  Object.assign(target ?? {}, { [field]: lines });
}

// @trace SPEC-ACT-011
function planText(p: Planner, op: Operation<'setText'>): Draft {
  const written = oneLine(op.text);
  const lines = written ? textLines(written) : [];
  const model = modelOf(p.ir);
  const gap = gapOf(op.id);
  const place = activityText(p.ir, op.id);
  const done = (edits: readonly TextEdit[]): Draft => ({
    ...{ edits, expected: model as ActivityIR, reason: BAD_TEXT },
  });
  if (gap) {
    const at =
      arrowAt(model as ActivityIR, gap) ??
      refuse(text('That line is not in the code', '線が本文にありません'));
    const body = at.body as Deep<ActivityBody>;
    const next = body.steps[at.index];
    const arrow = next ? next.arrow : body.tail;
    const old = arrowAt(p.ir, gap)?.arrow;
    if (!old) {
      if (!written) return done([]);
      // PlantUML は、図の最後と、流れが終わった後の線を描かない
      if (!next && (at.body === model.body || isFlowEnd(body.steps.at(-1) as ActivityStep)))
        refuse(
          text(
            'No step follows, so this line cannot have text',
            'ここから先に処理がないので、線の文は書けません',
          ),
        );
      const made = { line: 0, endLine: 0, text: lines, style: 'solid', place: null } as never;
      if (next) next.arrow = made;
      else body.tail = made;
      return done([p.insert(gap, [`-> ${written};`]).edit]);
    }
    if (written || !arrow || p.lineAt(old.line).text.includes('[')) {
      if (arrow) arrow.text = lines;
      return done(place ? [textEdit(p, place, written)] : []);
    }
    // 文のない、ふつうの線は、書かなくてよい
    if (next) next.arrow = null;
    else body.tail = null;
    return done(p.removeLines(linesFrom(old.line, old.endLine).map((n) => p.lineAt(n))));
  }
  if (place === null) return refuse(LOCKED);
  if (!place)
    return refuse(
      text(
        'This text cannot be changed in the diagram. Edit the code instead',
        '図からは変えられない文です。コードで直してください',
      ),
    );
  if (!written && !place.clear && place.written !== '')
    refuse(text('Enter some text', '文を入れてください'));
  const [number = '', key = ''] = op.id.split('.');
  const { step } = stepsOf(model.body as ActivityBody)[Number(number)] ?? p.located(-1);
  assignText(step as Deep<ActivityStep>, key, lines);
  if (step.kind === 'group' && !isQuoted(p, place) && !/^[\p{L}\p{N}_ ]+$/u.test(written))
    return done([{ range: place.range, insert: `"${written}"` }]);
  return done([textEdit(p, place, written)]);
}

const isQuoted = ({ source }: Planner, { range }: TextPlace) => source[range.start - 1] === '"';

function textEdit(p: Planner, place: TextPlace, written: string): TextEdit {
  if (written)
    return place.written === null
      ? { range: place.range, insert: place.open + written + place.close }
      : rewrite(p, place, written);
  return { range: place.clear ?? place.range, insert: '' };
}

// @trace SPEC-ACT-012
function planAddBranch(p: Planner, op: Operation<'addBranch'>): Draft {
  const { step } = p.located(op.step);
  const { place, line } = step;
  if (!place.isClosed) refuse(UNCLOSED(line));
  const model = modelOf(p.ir);
  const expected = model as ActivityIR;
  const target = stepsOf(expected.body)[op.step]?.step as Deep<ActivityStep> | undefined;
  const written = oneLine(op.text);
  const lines = written ? textLines(written) : [];
  const indent = p.indentOf(line);
  const reason = BAD_TEXT;
  if (target?.kind === 'if') {
    const hasElse = target.branches.at(-1)?.test === null;
    const body = structuredClone(NOTHING) as Deep<ActivityBody>;
    const made = { line: 0, lead: [], body } satisfies Partial<Deep<ActivityBranch>>;
    if (!hasElse) {
      target.branches.push({ ...made, test: null, label: [NO] });
      return { edits: [p.before(step.endLine, indent, [`else (${NO})`])], expected };
    }
    target.branches.splice(-1, 0, { ...made, test: lines, label: [YES] });
    const at = place.heads.at(-1)?.line ?? step.endLine;
    return {
      ...{ edits: [p.before(at, indent, [`elseif (${written}) then (${YES})`])], expected, reason },
    };
  }
  const body = structuredClone(NOTHING) as Deep<ActivityBody>;
  if (target?.kind === 'switch') {
    target.branches.push({ line: 0, label: lines, body });
    const head = place.heads.at(-1);
    const own = head ? p.indentOf(head.line) : indent;
    return { edits: [p.before(step.endLine, own, [`case (${written})`])], expected, reason };
  }
  if (target?.kind !== 'fork' && target?.kind !== 'split')
    return refuse(
      text(
        'Only decisions and parallel flows can have more branches',
        '枝を足せるのは、分岐と並行だけです',
      ),
    );
  target.bodies.push(body);
  return { edits: [p.before(step.endLine, indent, [`${target.kind} again`])], expected };
}

// @trace SPEC-ACT-012
function planRemoveBranch(p: Planner, op: Operation<'removeBranch'>): Draft[] {
  const { step } = p.located(op.step);
  const { heads, isClosed } = step.place;
  if (!isClosed) refuse(UNCLOSED(step.line));
  const [head, next] = [heads[op.branch], heads[op.branch + 1]];
  const expected = modelOf(p.ir) as ActivityIR;
  const target = stepsOf(expected.body)[op.step]?.step as Deep<ActivityStep> | undefined;
  if (!head || !target)
    return refuse(text('That branch is not in the code', 'その枝が本文にありません'));
  const isFirst = op.branch === 0;
  if (target.kind === 'if' && isFirst)
    refuse(
      text(
        'The first branch of an if cannot be deleted on its own. Delete the whole decision or edit the code',
        'if の、はじめの枝だけを消すことはできません。分岐ごと消すか、コードで直してください',
      ),
    );
  if (heads.length === 1) refuse(text('The last branch cannot be deleted', '最後の枝は消せません'));
  if (target.kind === 'if' || target.kind === 'switch') target.branches.splice(op.branch, 1);
  else if (target.kind === 'fork' || target.kind === 'split') target.bodies.splice(op.branch, 1);
  else refuse(text('That is not a branch', '枝ではありません'));
  // `fork` は、はじめの行が閉じる行と組なので、次の `fork again` を消す
  const isFork = target.kind === 'fork' || target.kind === 'split';
  const [from, to] =
    isFork && isFirst && next
      ? [head.endLine + 1, next.line]
      : [head.line, (next?.line ?? step.endLine) - 1];
  return p.removals(new Set(linesFrom(from, to)), expected);
}

// @trace SPEC-ACT-013
function planRemoveStep(p: Planner, op: Operation<'removeStep'>): Draft[] {
  const { step, body, index } = p.located(op.step);
  p.lastLineOf(step);
  const expected = modelOf(p.ir) as ActivityIR;
  const place = stepsOf(expected.body)[op.step];
  if (!place) return refuse(text('That step is not in the code', '処理が本文にありません'));
  // 箱のない `kill` と `break` は、この処理の終わり方なので、一緒に消す
  const next = body.steps[index + 1];
  const isEnding = !isFlowEnd(step) && (next?.kind === 'kill' || next?.kind === 'break');
  const gone = isEnding && next ? [step, next] : [step];
  (place.body.steps as ActivityStep[]).splice(index, gone.length);
  const lines = gone.flatMap(({ line, endLine, arrow, notes }) => [
    ...linesFrom(line, endLine),
    ...(arrow ? linesFrom(arrow.line, arrow.endLine) : []),
    ...notes.flatMap((n) => linesFrom(n.line, n.endLine)),
  ]);
  return p.removals(new Set(lines), expected);
}

// @trace SPEC-ACT-015
function planUnwrap(p: Planner, op: Operation<'unwrapStep'>): Draft[] {
  const { step, index } = p.located(op.step);
  if (step.kind !== 'group')
    return refuse(
      text(
        'Only a container such as a partition can be deleted without its contents',
        '中身を残して消せるのは、partition などの囲みだけです',
      ),
    );
  if (step.body.steps.length === 0) return planRemoveStep(p, { kind: 'removeStep', step: op.step });
  p.lastLineOf(step);
  const [note] = step.notes;
  if (note) refuseIfAttached({ note: note.line });
  const expected = modelOf(p.ir) as ActivityIR;
  const outside = stepsOf(expected.body)[op.step]?.body as Deep<ActivityBody>;
  const { steps } = outside;
  const group = steps[index] as Deep<Extract<ActivityStep, { kind: 'group' }>>;
  const [first] = group.body.steps;
  // 囲みに入る線は、中のはじめの処理に入る線になる
  if (first && step.arrow) first.arrow ??= group.arrow;
  // 囲みの終わりから出る線は、次の処理に入る線か、外側の終わりから出る線になる
  const next = steps[index + 1];
  if (group.body.tail && next) next.arrow ??= group.body.tail;
  else outside.tail ??= group.body.tail;
  steps.splice(index, 1, ...group.body.steps);
  const edits = unwrapLines(p.source, p.lineAt(step.line), p.lineAt(step.endLine));
  return [{ edits, expected }];
}

function build(p: Planner, op: ActivityOperation): Draft[] {
  switch (op.kind) {
    case 'addStep':
      return [planAdd(p, op)];
    case 'setText':
      return [planText(p, op)];
    case 'addBranch':
      return [planAddBranch(p, op)];
    case 'removeBranch':
      return planRemoveBranch(p, op);
    case 'removeStep':
      return planRemoveStep(p, op);
    case 'unwrapStep':
      return planUnwrap(p, op);
  }
}

// @trace SPEC-ACT-010 SPEC-ACT-011 SPEC-ACT-012 SPEC-ACT-013 SPEC-SAFE-002
/**
 * アクティビティ図での操作を、本文の書き換えにする。
 * 書き換えた本文を読み直し、期待する図と同じになる案だけを使う。どれも違えば断る。
 */
export function planActivityEdit(source: string, op: ActivityOperation): ActivityPlan {
  const read = readDiagram(source);
  if (read.kind !== 'activity')
    return {
      ok: false,
      reason: text('This is not an activity diagram', 'アクティビティ図ではありません'),
    };
  try {
    let reason: Text | undefined;
    for (const { edits, expected, added, ...draft } of build(
      new Planner(source, read.activity),
      op,
    )) {
      const edited = applyEdits(source, edits);
      const after = readDiagram(edited);
      if (after.kind !== 'activity') {
        reason = draft.reason ?? NOT_ACTIVITY;
        continue;
      }
      if (textOf(after.activity) !== textOf(expected)) {
        reason = draft.reason;
        continue;
      }
      const step = added && stepsOf(expected.body).findIndex((s) => s.step === added);
      return { ok: true, edits, source: edited, activity: after.activity, step };
    }
    return { ok: false, reason: reason ?? ACTIVITY_UNEXPECTED };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.reason };
    throw error;
  }
}
