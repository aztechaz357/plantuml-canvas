import type { DiagramTheme } from '@canvext-for-plantuml/core';

/** 設定ファイルには何でも書けるので、知らない値は `auto` とみなす */
export const toTheme = (value: unknown): DiagramTheme =>
  value === 'light' || value === 'dark' ? value : 'auto';

// @trace SPEC-VIEW-016
/**
 * 図の明暗を逆にした設定。VS Code のテーマと同じ明暗になるなら `auto` にして、
 * その後もテーマに合わせて変わるようにする
 */
export function toggled(theme: DiagramTheme, isEditorDark: boolean): DiagramTheme {
  const isDark = theme === 'auto' ? isEditorDark : theme === 'dark';
  if (isDark !== isEditorDark) return 'auto';
  return isDark ? 'light' : 'dark';
}
