import { describe, expect, it } from 'vitest';
import { edgePath } from './edge-path.ts';

const box = (x: number, y: number) => ({ x, y, width: 100, height: 60 });

// @verifies SPEC-MOVE-004
describe('UT-EDGEPATH 線の道筋', () => {
  it('箱の辺どうしを、まっすぐ結ぶ', () => {
    const { start, end, middle } = edgePath(box(0, 0), box(0, 200), 0);
    expect([start, end, middle]).toEqual([
      { x: 50, y: 60, angle: -90 },
      { x: 50, y: 200, angle: 90 },
      { x: 50, y: 130 },
    ]);
  });

  it('ずらした線は重ならず、箱の辺から出る', () => {
    const [a, b] = [edgePath(box(0, 0), box(300, 0), -12), edgePath(box(0, 0), box(300, 0), 12)];
    expect(Math.abs(a.start.y - b.start.y)).toBeCloseTo(24);
    expect(a.start.x).toBe(100);
    expect(b.end.x).toBe(300);
  });

  it('自分に戻る線は、箱の外を回る', () => {
    const { path, middle } = edgePath(box(0, 0), box(0, 0), 0);
    expect(path).toContain('C');
    expect(middle.x).toBeGreaterThan(100);
  });

  it('重なった箱でも、数でない値を作らない', () => {
    expect(edgePath(box(0, 0), box(10, 10), 30).path).not.toContain('NaN');
  });
});
