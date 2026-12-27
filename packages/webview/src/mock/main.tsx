import type { LineSpan } from '@plantuml-canvas/core';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../App.tsx';
import { measureText } from '../diagram/measure.ts';
import { createEditorStore } from '../store/editor-store.ts';
import './mock.css';
import { createMockHost } from './mock-host.ts';
import { SAMPLE } from './sample.ts';

const root = document.getElementById('root');
if (!root) throw new Error('#root がありません');

let onText: (text: string) => void = () => {};
let onHighlight: (lines: readonly LineSpan[]) => void = () => {};
// 本物と同じく、メッセージは後から届く
const later =
  <T,>(receive: (message: T) => void) =>
  (message: T) => {
    setTimeout(() => receive(structuredClone(message)), 5);
  };
const host = createMockHost(
  SAMPLE,
  later((m) => store.getState().receive(m)),
  (text) => onText(text),
  (lines) => onHighlight(lines),
);
const store = createEditorStore({ post: later((m) => host.receive(m)), measure: measureText });

/** ブラウザ版では、開いている間だけ覚える */
function toggleTheme() {
  const { dataset } = document.documentElement;
  const isDark = dataset.theme
    ? dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  dataset.theme = isDark ? 'light' : 'dark';
}

function CodeEditor() {
  const [text, setText] = useState(host.getText());
  onText = setText;
  const [lines, setLines] = useState<readonly LineSpan[]>([]);
  onHighlight = setLines;
  return (
    <textarea
      aria-label="コード"
      spellCheck={false}
      // 編集欄の行には色を付けられないので、テストのために、行だけを書いておく
      data-highlight={lines.map(({ from, to }) => `${from + 1}-${to + 1}`).join(' ')}
      value={text}
      onChange={({ target }) => host.setText(target.value)}
      onSelect={({ currentTarget: { value, selectionEnd } }) =>
        host.moveCursor(value.slice(0, selectionEnd).split('\n').length - 1)
      }
    />
  );
}

createRoot(root).render(
  <StrictMode>
    <main className="mock">
      <CodeEditor />
      <App store={store} onToggleTheme={toggleTheme} />
    </main>
  </StrictMode>,
);
store.getState().start();
