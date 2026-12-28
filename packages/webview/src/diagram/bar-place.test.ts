import { describe, expect, it } from 'vitest';
import { type Box, barShift } from './bar-place.ts';

const box = (left: number, top: number, width: number, height: number): Box => ({
  ...{ left, top },
  ...{ right: left + width, bottom: top + height },
});
const area = box(0, 0, 1000, 600);
const bar = box(300, 200, 400, 40);

// @verifies SPEC-COMP-016 SPEC-VIEW-005
describe('UT-BARPLACE 操作の欄を置く所', () => {
  it('重ならなければ動かさない', () => {
    expect(barShift(bar, area, [box(490, 260, 20, 20)])).toEqual({ x: 0, y: 0 });
  });

  it('はみ出すなら、中へ戻す', () => {
    expect(barShift(box(-50, 590, 400, 40), area, [])).toEqual({ x: 50, y: -30 });
  });

  it('重なるなら、近いほうへ避ける', () => {
    // 印は 225 から 245 まで
    expect(barShift(bar, area, [box(490, 225, 20, 20)])).toEqual({ x: 0, y: -23 });
    expect(barShift(bar, area, [box(490, 195, 20, 20)])).toEqual({ x: 0, y: 23 });
  });

  it('避けた先がはみ出すなら、反対へ避ける', () => {
    expect(barShift(box(300, 5, 400, 40), area, [box(490, 25, 20, 20)])).toEqual({ x: 0, y: 48 });
  });

  it('避けた先に別の印があれば、それも避ける', () => {
    const marks = [box(490, 225, 20, 20), box(490, 170, 20, 20)];
    expect(barShift(bar, area, marks)).toEqual({ x: 0, y: 53 });
  });

  it('避ける所がなければ、中には収める', () => {
    expect(barShift(box(300, -20, 400, 40), box(0, 0, 420, 60), [box(0, 0, 420, 60)])).toEqual({
      ...{ x: -280, y: 20 },
    });
  });
});
