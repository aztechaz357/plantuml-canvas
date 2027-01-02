import { text } from '@canvext-for-plantuml/core';
import { useEffect } from 'react';
import { ActivityDiagram } from './activity/ActivityDiagram.tsx';
import { ComponentDiagram } from './component/ComponentDiagram.tsx';
import { Diagram } from './diagram/Diagram.tsx';
import { ToggleThemeContext } from './diagram/ThemeButton.tsx';
import { useSay } from './language.ts';
import { Preview } from './preview/Preview.tsx';
import { SequenceDiagram, UndrawnLines } from './sequence/SequenceDiagram.tsx';
import { StateDiagram } from './state/StateDiagram.tsx';
import { EditorContext, useEditor, useEditorStore } from './store/context.ts';
import type { EditorStore } from './store/editor-store.ts';
import './theme.css';

const isTyping = ({ target }: KeyboardEvent) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'));

// @trace SPEC-HIST-001
function historyKey(event: KeyboardEvent): 'undo' | 'redo' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  return key === 'y' && !event.shiftKey ? 'redo' : null;
}

// @trace SPEC-HIST-002
const isSaveKey = (event: KeyboardEvent) =>
  (event.ctrlKey || event.metaKey) &&
  !event.shiftKey &&
  !event.altKey &&
  event.key.toLowerCase() === 's';

// @trace SPEC-VIEW-007 SPEC-VIEW-009 SPEC-EDIT-008
function Editor() {
  const say = useSay();
  const store = useEditorStore();
  const isReady = useEditor((s) => s.isReady);
  const problem = useEditor((s) => s.problem);
  const notice = useEditor((s) => s.notice);
  const isSequence = useEditor((s) => s.sequence !== null);
  const isState = useEditor((s) => s.state !== null);
  const isActivity = useEditor((s) => s.activity !== null);
  const isComponent = useEditor((s) => s.component !== null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { history, save, select, edit, removeSelection, selection } = store.getState();
      if (isSaveKey(event) && !event.isComposing) {
        // VS Code に任せると、図からの書き換えが文書に届く前に保存されることがある
        event.preventDefault();
        event.stopImmediatePropagation();
        // 書き換えている文字を、先に本文へ入れる
        if (event.target instanceof HTMLElement && event.target.matches('.label-field'))
          event.target.blur();
        save();
        return;
      }
      if (isTyping(event)) return;
      const action = historyKey(event);
      // @trace SPEC-CHECK-004
      if (store.getState().previewed !== null) {
        // VS Code にも渡さない。後ろの文書が元に戻ってしまう
        if (action) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        return;
      }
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
    <section
      className="editor"
      aria-label={say(text('Diagram', '図'))}
      data-stale={problem !== null}
    >
      {isSequence ? (
        <SequenceDiagram />
      ) : isState ? (
        <StateDiagram />
      ) : isActivity ? (
        <ActivityDiagram />
      ) : isComponent ? (
        <ComponentDiagram />
      ) : (
        <Diagram />
      )}
      <footer>
        <UndrawnLines />
        {problem && (
          <p role="alert">
            {say(
              text(
                `${problem.en} (The diagram cannot be edited until this is fixed)`,
                `${problem.ja}（直るまで、図からは変えられません）`,
              ),
            )}
          </p>
        )}
        {notice && notice.en !== problem?.en && <p role="status">{say(notice)}</p>}
      </footer>
      <Preview />
    </section>
  );
}

// @trace SPEC-VIEW-011
/** 明暗の配色は `theme.css` で決める。 */
export const App = ({
  store,
  onToggleTheme,
}: {
  store: EditorStore;
  onToggleTheme: () => void;
}) => (
  <EditorContext value={store}>
    <ToggleThemeContext value={onToggleTheme}>
      <Editor />
    </ToggleThemeContext>
  </EditorContext>
);
