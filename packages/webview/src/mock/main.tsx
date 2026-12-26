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
);
const store = createEditorStore({ post: later((m) => host.receive(m)), measure: measureText });

function CodeEditor() {
  const [text, setText] = useState(host.getText());
  onText = setText;
  return (
    <textarea
      aria-label="コード"
      spellCheck={false}
      value={text}
      onChange={({ target }) => host.setText(target.value)}
    />
  );
}

createRoot(root).render(
  <StrictMode>
    <main className="mock">
      <CodeEditor />
      <App store={store} />
    </main>
  </StrictMode>,
);
store.getState().start();
