import { text } from '@canvext-for-plantuml/core';
import type { AriaLabelConfig } from '@xyflow/react';
import { useMemo } from 'react';
import { useSay } from '../language.ts';

/** React Flow が、ふだんは英語で付ける、ボタンと読み上げの文字 */
const LABELS = {
  'controls.ariaLabel': text('View controls', '見え方の操作'),
  'controls.zoomIn.ariaLabel': text('Zoom in', '拡大'),
  'controls.zoomOut.ariaLabel': text('Zoom out', '縮小'),
  'controls.fitView.ariaLabel': text('Fit view', '全体を表示'),
  'node.a11yDescription.default': text(
    'Press Enter or Space to select, F2 to rename and Delete to delete',
    'Enter か Space で選び、F2 で名前を変え、Delete で消す',
  ),
  'node.a11yDescription.keyboardDisabled': text(
    'Press Enter or Space to select, F2 to rename and Delete to delete',
    'Enter か Space で選び、F2 で名前を変え、Delete で消す',
  ),
  'edge.a11yDescription.default': text(
    'Press Enter or Space to select and Delete to delete',
    'Enter か Space で選び、Delete で消す',
  ),
} as const;

// @trace SPEC-LANG-002
export function useAriaLabels(): Partial<AriaLabelConfig> {
  const say = useSay();
  return useMemo(
    () => Object.fromEntries(Object.entries(LABELS).map(([key, words]) => [key, say(words)])),
    [say],
  );
}
