import { describe, expect, test } from 'vitest';
import { toggled, toTheme } from './theme.ts';

// @verifies SPEC-VIEW-016
describe('UT-THEME 図の明暗の切り替え', () => {
  test.each([
    ['auto', true, 'light'],
    ['auto', false, 'dark'],
    ['light', true, 'auto'],
    ['dark', false, 'auto'],
    ['dark', true, 'light'],
    ['light', false, 'dark'],
  ] as const)('%s（VS Code が暗い: %s）は %s になる', (theme, isEditorDark, expected) => {
    expect(toggled(theme, isEditorDark)).toBe(expected);
  });

  test('知らない値は auto とみなす', () => {
    expect(['light', 'dark', 'auto', 'blue', null].map(toTheme)).toEqual([
      ...['light', 'dark', 'auto', 'auto', 'auto'],
    ]);
  });
});
