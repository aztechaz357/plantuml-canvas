import type {
  ExtensionToWebviewMessage,
  ThemeMessage,
  ToggleThemeMessage,
  WebviewToExtensionMessage,
} from '@plantuml-canvas/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { measureText } from './diagram/measure.ts';
import { createEditorStore } from './store/editor-store.ts';

declare function acquireVsCodeApi(): {
  postMessage(message: WebviewToExtensionMessage | ToggleThemeMessage): void;
};

const root = document.getElementById('root');
if (!root) throw new Error('#root がありません');

const vscode = acquireVsCodeApi();
const store = createEditorStore({ post: (m) => vscode.postMessage(m), measure: measureText });
window.addEventListener(
  'message',
  ({ data }: MessageEvent<ExtensionToWebviewMessage | ThemeMessage>) => {
    // @trace SPEC-VIEW-015
    if (data.type === 'theme') document.documentElement.dataset.theme = data.theme;
    else store.getState().receive(data);
  },
);
createRoot(root).render(
  <StrictMode>
    <App store={store} onToggleTheme={() => vscode.postMessage({ type: 'toggleTheme' })} />
  </StrictMode>,
);
store.getState().start();
