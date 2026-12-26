import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { NODE_GAP, RANK_GAP } from '../../packages/core/src/layout/layout.ts';
import { REDRAW_DELAY } from '../../packages/webview/src/store/editor-store.ts';
import type { Group } from '../tools/trace.ts';

// @verifies SPEC-ARCH-002
describe('UT-CONSTANT 仕様の定数', () => {
  it('コードの値と同じ', () => {
    const groups = globSync('spec/usdm/*.yaml').map(
      (file): Group => parse(readFileSync(file, 'utf8')),
    );
    const written = groups.flatMap((g) => (g.parameters ?? []).map((p) => [p.name, p.value]));
    expect(Object.fromEntries(written)).toEqual({
      node_gap: NODE_GAP,
      rank_gap: RANK_GAP,
      redraw_delay: REDRAW_DELAY,
    });
  });
});
