import { useEffect } from 'react';
import { Diagram } from './diagram/Diagram.tsx';
import { EditorContext, useEditor, useEditorStore } from './store/context.ts';
import type { EditorStore } from './store/editor-store.ts';

const isTyping = ({ target }: KeyboardEvent) =>
  target instanceof HTMLElement && target.matches('input, textarea, select');

function historyKey(event: KeyboardEvent): 'undo' | 'redo' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  return key === 'y' && !event.shiftKey ? 'redo' : null;
}

function Editor() {
  const store = useEditorStore();
  const isReady = useEditor((s) => s.isReady);
  const problem = useEditor((s) => s.problem);
  const notice = useEditor((s) => s.notice);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { history, save, select, edit, removeSelection, selection } = store.getState();
      if (isTyping(event)) {
        // 書き換えている文字を本文に入れてから、保存を頼む
        const isSave = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's';
        const isField = event.target instanceof HTMLElement && event.target.matches('.label-field');
        if (!isSave || !isField || event.isComposing) return;
        event.preventDefault();
        (event.target as HTMLElement).blur();
        save();
        return;
      }
      const action = historyKey(event);
      if (action) {
        // VS Code は、ここでの Ctrl+Z を、文書ではなく画面の中の文字に使ってしまう
        event.preventDefault();
        event.stopImmediatePropagation();
        history(action);
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        removeSelection();
      } else if (event.key === 'Escape') select(null);
      else if (event.key === 'F2') {
        if (selection?.kind === 'nodes' && selection.ids.length === 1)
          edit({ kind: 'node', id: selection.ids[0] ?? '' });
        else if (selection && selection.kind !== 'nodes') edit(selection);
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [store]);

  // はじめの本文が届くまで、空の図を見せない
  if (!isReady) return null;
  return (
    <section className="editor" aria-label="図" data-stale={problem !== null}>
      <Diagram />
      <footer>
        {problem && <p role="alert">{problem}（直るまで、図からは変えられません）</p>}
        {notice && notice !== problem && <p role="status">{notice}</p>}
      </footer>
    </section>
  );
}

export const App = ({ store }: { store: EditorStore }) => (
  <EditorContext value={store}>
    <Editor />
  </EditorContext>
);
