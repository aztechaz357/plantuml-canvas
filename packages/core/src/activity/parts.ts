import type { ActivityBody, ActivityIR, ActivityStep, TextPlace } from './ir.ts';

/** 流れの中の 1 か所。`step` の次か、`step` の `body` 番目の並びの始まり。`step` が `null` なら図の始まり */
export type ActivityGap =
  | { readonly kind: 'after'; readonly step: number }
  | { readonly kind: 'start'; readonly step: number | null; readonly body: number };

/** 中の並び。順番は、本文に書いた順 */
export function bodiesOf(step: ActivityStep): readonly ActivityBody[] {
  switch (step.kind) {
    case 'if':
    case 'switch':
      return step.branches.map((b) => b.body);
    case 'while':
    case 'repeat':
    case 'group':
      return [step.body];
    case 'fork':
    case 'split':
      return step.bodies;
    default:
      return [];
  }
}

export type LocatedStep = {
  readonly step: ActivityStep;
  /** 入っている並びと、その中での順番 */
  readonly body: ActivityBody;
  readonly index: number;
};

/** すべての処理を、本文に書いた順に並べる。この順番を、図の中の番号に使う */
export function stepsOf(body: ActivityBody): LocatedStep[] {
  return body.steps.flatMap((step, index) => [
    { step, body, index },
    ...bodiesOf(step).flatMap(stepsOf),
  ]);
}

/** `a3` は 3 番の次、`b3.1` は 3 番の 1 番目の並びの始まり、`b` は図の始まり */
export const gapId = (gap: ActivityGap) =>
  gap.kind === 'after' ? `a${gap.step}` : gap.step === null ? 'b' : `b${gap.step}.${gap.body}`;

export function gapOf(id: string): ActivityGap | null {
  const [, kind, step, body] = /^([ab])(\d+)?(?:\.(\d+))?$/.exec(id) ?? [];
  if (kind === 'a' && step !== undefined) return { kind: 'after', step: Number(step) };
  if (kind !== 'b') return null;
  return { kind: 'start', step: step === undefined ? null : Number(step), body: Number(body ?? 0) };
}

/** 流れの途中の線にある文。次の処理に付いているか、並びの終わりに残っている */
export function arrowAt(ir: ActivityIR, gap: ActivityGap) {
  const steps = stepsOf(ir.body);
  const own = gap.step === null ? null : steps[gap.step];
  if (own === undefined) return null;
  const [body, index] =
    gap.kind === 'after' && own
      ? [own.body, own.index + 1]
      : [own ? bodiesOf(own.step)[gap.kind === 'start' ? gap.body : 0] : ir.body, 0];
  if (!body) return null;
  const next = body.steps[index];
  return { body, index, arrow: next ? next.arrow : body.tail };
}

/**
 * `3.test` は 3 番の処理の文、`a3` や `b3.1` は線の文。
 * `undefined` なら文がなく、`null` なら図からは変えられない。
 */
export function activityText(ir: ActivityIR, id: string): TextPlace | null | undefined {
  const gap = gapOf(id);
  if (gap) return arrowAt(ir, gap)?.arrow?.place;
  const [step = '', key = ''] = id.split('.');
  return stepsOf(ir.body)[Number(step)]?.step.place.texts[key];
}

/** ここで流れが終わるもの */
export const isFlowEnd = (step: ActivityStep | undefined) =>
  step !== undefined && ['stop', 'end', 'kill', 'break'].includes(step.kind);
