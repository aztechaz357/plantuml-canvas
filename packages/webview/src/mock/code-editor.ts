import type { LineSpan } from '@canvext-for-plantuml/core';
import { history, historyKeymap, insertNewline, standardKeymap } from '@codemirror/commands';
import { syntaxHighlighting } from '@codemirror/language';
import {
  Annotation,
  EditorSelection,
  EditorState,
  RangeSet,
  StateEffect,
  StateField,
} from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, keymap } from '@codemirror/view';
import { classHighlighter } from '@lezer/highlight';
import { plantuml } from './plantuml-language.ts';

/** 図の側から届いた本文。文書の側には返さない */
const fromHost = Annotation.define<true>();
const setLit = StateEffect.define<DecorationSet>();
const litLine = Decoration.line({ class: 'lit' });
const litLines = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(lit, { changes, effects }) {
    const sent = effects.find((e) => e.is(setLit));
    return sent ? sent.value : lit.map(changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

/** 変わった所だけの書き換え。ほかの所にあるカーソルを動かさない */
function changeOf(before: string, after: string) {
  const shorter = Math.min(before.length, after.length);
  let from = 0;
  while (from < shorter && before[from] === after[from]) from++;
  let same = 0;
  while (same < shorter - from && before.at(-1 - same) === after.at(-1 - same)) same++;
  return { from, to: before.length - same, insert: after.slice(from, after.length - same) };
}

type Options = {
  readonly parent: HTMLElement;
  readonly label: string;
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly onCursor: (line: number) => void;
};

// @trace SPEC-SYNC-005 SPEC-SYNC-006
/** ブラウザ版のコード欄。VS Code のコードの側の代わりをする。 */
export function createCodeEditor({ parent, label, text, onText, onCursor }: Options) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [
        history(),
        // 改行で字下げを足さない
        keymap.of([{ key: 'Enter', run: insertNewline }, ...historyKeymap, ...standardKeymap]),
        plantuml,
        syntaxHighlighting(classHighlighter),
        litLines,
        EditorView.contentAttributes.of({ 'aria-label': label }),
        EditorView.updateListener.of((update) => {
          const { state, transactions, docChanged, selectionSet, focusChanged } = update;
          if (transactions.some((t) => t.annotation(fromHost))) return;
          if (docChanged) onText(state.doc.toString());
          if (docChanged || selectionSet || (focusChanged && update.view.hasFocus))
            onCursor(state.doc.lineAt(state.selection.main.to).number - 1);
        }),
      ],
    }),
  });
  return {
    setText(next: string) {
      const before = view.state.doc.toString();
      if (next === before) return;
      view.dispatch({ changes: changeOf(before, next), annotations: fromHost.of(true) });
    },
    /** 図で選んだものの行を強調する。カーソルは動かさない */
    highlight(lines: readonly LineSpan[], reveals: boolean) {
      const { doc } = view.state;
      const starts = new Set<number>();
      for (const { from, to } of lines)
        for (let i = from; i <= to && i < doc.lines; i++) starts.add(doc.line(i + 1).from);
      const sorted = [...starts].sort((a, b) => a - b);
      const effects: StateEffect<unknown>[] = [
        setLit.of(RangeSet.of(sorted.map((at) => litLine.range(at)))),
      ];
      const [first] = sorted;
      if (reveals && first !== undefined)
        effects.push(EditorView.scrollIntoView(EditorSelection.cursor(first), { yMargin: 60 }));
      view.dispatch({ effects, annotations: fromHost.of(true) });
    },
    destroy: () => view.destroy(),
  };
}
