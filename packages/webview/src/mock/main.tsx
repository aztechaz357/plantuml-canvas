import { type LineSpan, languageOf, say, text } from '@canvext-for-plantuml/core';
import { StrictMode, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../App.tsx';
import { measureText } from '../diagram/measure.ts';
import { LanguageContext } from '../language.ts';
import { createEditorStore } from '../store/editor-store.ts';
import { createCodeEditor } from './code-editor.ts';
import './mock.css';
import { createMockHost } from './mock-host.ts';
import { SAMPLE } from './sample.ts';

const root = document.getElementById('root');
if (!root) throw new Error('#root is missing');

const language = languageOf(navigator.language);
document.documentElement.lang = language;
document.title = say(
  text('Canvext for PlantUML (browser version)', 'Canvext for PlantUML（ブラウザ版）'),
  language,
);

let onText: (text: string) => void = () => {};
let onHighlight: (lines: readonly LineSpan[], reveals: boolean) => void = () => {};
// 本物と同じく、メッセージは後から届く
const later =
  <T,>(receive: (message: T) => void) =>
  (message: T) => {
    setTimeout(() => receive(structuredClone(message)), 5);
  };
const host = createMockHost(
  say(SAMPLE, language),
  later((m) => store.getState().receive(m)),
  (text) => onText(text),
  (lines, reveals) => onHighlight(lines, reveals),
);
const store = createEditorStore({
  post: later((m) => host.receive(m)),
  measure: measureText,
  language,
});

/** ブラウザ版では、開いている間だけ覚える */
function toggleTheme() {
  const { dataset } = document.documentElement;
  const isDark = dataset.theme
    ? dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  dataset.theme = isDark ? 'light' : 'dark';
}

function CodeEditor() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const editor = createCodeEditor({
      parent: ref.current,
      label: say(text('Code', 'コード'), language),
      text: host.getText(),
      onText: host.setText,
      onCursor: host.moveCursor,
    });
    onText = editor.setText;
    onHighlight = editor.highlight;
    return () => {
      onText = () => {};
      onHighlight = () => {};
      editor.destroy();
    };
  }, []);
  return <div className="code" ref={ref} />;
}

createRoot(root).render(
  <StrictMode>
    <LanguageContext value={language}>
      <main className="mock">
        <CodeEditor />
        <App store={store} onToggleTheme={toggleTheme} />
      </main>
    </LanguageContext>
  </StrictMode>,
);
store.getState().start();
