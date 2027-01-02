import type { LineSpan } from '@canvext-for-plantuml/core';
import * as vscode from 'vscode';

// @trace SPEC-SYNC-005
/** 図で選んだものの行を、コードの側で強調する。カーソルは動かさない。 */
export function codeHighlighter() {
  // 図で選んだものの色（`theme.css` の `--selected`）と同じ
  const mark = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    light: { backgroundColor: '#e07a1f4d' },
    dark: { backgroundColor: '#f0913c4d' },
    overviewRulerColor: '#e07a1f',
    overviewRulerLane: vscode.OverviewRulerLane.Center,
    rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
  });
  /** 文書ごとの強調と、付けたときの版 */
  const shown = new Map<string, { ranges: readonly vscode.Range[]; version: number }>();
  // 隠れていたコードをもう一度出すと、強調は消えている
  const listener = vscode.window.onDidChangeVisibleTextEditors((editors) => {
    for (const editor of editors) {
      const known = shown.get(editor.document.uri.toString());
      if (known?.version === editor.document.version) editor.setDecorations(mark, known.ranges);
    }
  });
  return {
    show(document: vscode.TextDocument, lines: readonly LineSpan[], reveals: boolean) {
      const ranges = lines.map(({ from, to }) => new vscode.Range(from, 0, to, 0));
      const key = document.uri.toString();
      if (ranges.length === 0) shown.delete(key);
      else shown.set(key, { ranges, version: document.version });
      const [first] = ranges;
      for (const editor of vscode.window.visibleTextEditors) {
        if (editor.document !== document) continue;
        editor.setDecorations(mark, ranges);
        if (first && reveals)
          editor.revealRange(first, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      }
    },
    dispose() {
      listener.dispose();
      mark.dispose();
    },
  };
}

export type CodeHighlighter = ReturnType<typeof codeHighlighter>;
