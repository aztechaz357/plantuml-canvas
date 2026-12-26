import * as fc from 'fast-check';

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
