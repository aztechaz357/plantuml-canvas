import * as fc from 'fast-check';
import type { ActivityOperation, NewStep } from '../activity/edit.ts';
import type { ActivityIR } from '../activity/ir.ts';
import { bodiesOf, stepsOf } from '../activity/parts.ts';

type Lines = readonly string[];
type Options = { readonly hasLanes: boolean; readonly hasBreaks: boolean };

const word = fc.constantFrom('A', '長い長い長い処理の名前', '二\\n行', 'x');
const label = fc.constantFrom('', ' (はい)', ' (とても長い条件の文です)');
const joined = (parts: readonly Lines[]): Lines => parts.flat();

/** でたらめに入れ子にした、正しいアクティビティ図の行 */
export function activityLines({ hasLanes, hasBreaks }: Options): fc.Arbitrary<Lines> {
  const leaf = fc.oneof(
    { weight: 8, arbitrary: word.map((w): Lines => [`:${w};`]) },
    {
      weight: 2,
      arbitrary: word.map((w): Lines => [`:${w};`, `note right : ${w}`, 'note left: l']),
    },
    { weight: 2, arbitrary: word.map((w): Lines => [`->${w};`]) },
    fc.constantFrom<Lines>(['stop'], ['(A)'], [':多行', 'B|'], [':A;', 'kill'], ['-[dashed]->']),
    ...(hasLanes
      ? [{ weight: 3, arbitrary: fc.constantFrom<Lines>(['|b|'], ['|c|'], ['|a|']) }]
      : []),
    ...(hasBreaks ? [fc.constant<Lines>([':A;', 'break'])] : []),
  );
  const { body } = fc.letrec<{ body: Lines; item: Lines }>((tie) => ({
    body: fc.array(tie('item'), { maxLength: 4 }).map(joined),
    item: fc.oneof(
      { maxDepth: 3, withCrossShrink: true },
      { weight: 4, arbitrary: leaf },
      fc
        .tuple(label, tie('body'), label, tie('body'))
        .map(([a, x, b, y]) => [`if (${a}?) then${a}`, ...x, `else${b}`, ...y, 'endif']),
      fc
        .tuple(tie('body'), label, tie('body'))
        .map(([x, b, y]) => ['if (q) then (y)', ...x, `elseif (r) then${b}`, ...y, 'endif']),
      fc
        .tuple(label, tie('body'), label)
        .map(([a, x, b]) => [`while (w)${a && ` is${a}`}`, ...x, `endwhile${b}`]),
      fc
        .tuple(tie('body'), label, fc.boolean())
        .map(([x, a, isBack]) => [
          ...['repeat', ...x, ...(isBack ? ['backward:戻る;'] : [])],
          `repeat while (r)${a && ` is${a} not${a}`}`,
        ]),
      fc
        .tuple(
          fc.constantFrom('fork', 'split'),
          fc.array(tie('body'), { minLength: 1, maxLength: 3 }),
        )
        .map(([kind, all]) => [
          ...[kind, ...all.flatMap((b, i) => (i === 0 ? b : [`${kind} again`, ...b]))],
          `end ${kind}`,
        ]),
      fc
        .array(tie('body'), { minLength: 1, maxLength: 4 })
        .map((all) => ['switch (s)', ...all.flatMap((b, i) => [`case (${i})`, ...b]), 'endswitch']),
      tie('body').map((b) => ['partition "囲み" {', ...b, '}']),
    ),
  }));
  return body.map((b) => [...(hasLanes ? ['|a|'] : []), 'start', ...b]);
}

const KINDS: readonly NewStep[] = ['action', 'if', 'while', 'fork', 'stop'];
const TEXTS = ['新しい', '長い 文 です', 'a;b', 'f(x)', '二\\n行', 'x: "y"', ''];

/** 数の組から決まる、図に合った操作 */
export function activityOperationFor(
  ir: ActivityIR,
  [kind, a = 0, b = 0, c = 0]: readonly number[],
): ActivityOperation {
  const steps = stepsOf(ir.body);
  const pick = <T>(all: readonly T[], n: number) => all[n % all.length] as T;
  const text = pick(TEXTS, c);
  const gaps = steps.flatMap(({ step }, i) => [
    `a${i}`,
    ...bodiesOf(step).map((_, k) => `b${i}.${k}`),
  ]);
  const texts = steps.flatMap(({ step }, i) =>
    Object.keys(step.place.texts).map((key) => `${i}.${key}`),
  );
  const forks = steps.flatMap(({ step }, i) => (bodiesOf(step).length > 1 ? [i] : []));
  if (steps.length === 0) return { kind: 'addStep', at: null, stepKind: 'action', text: '処理' };
  const groups = steps.flatMap(({ step }, i) => (step.kind === 'group' ? [i] : []));
  switch ((kind ?? 0) % 8) {
    case 7:
      if (groups.length > 0) return { kind: 'unwrapStep', step: pick(groups, a) };
      break;
    case 0:
      return {
        ...{ kind: 'addStep', at: pick([...gaps, null], a), stepKind: pick(KINDS, b) },
        text: text || '処理',
      };
    case 1:
      return { kind: 'setText', id: pick(gaps, a), text };
    case 2:
      if (texts.length > 0) return { kind: 'setText', id: pick(texts, a), text };
      break;
    case 3:
      if (forks.length > 0) return { kind: 'addBranch', step: pick(forks, a), text };
      break;
    case 4:
      if (forks.length > 0) return { kind: 'removeBranch', step: pick(forks, a), branch: b % 3 };
  }
  return { kind: 'removeStep', step: a % steps.length };
}
