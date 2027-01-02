import type {
  ExtensionToWebviewMessage,
  ThemeMessage,
  ToggleThemeMessage,
  WebviewToExtensionMessage,
} from '@canvext-for-plantuml/core';
import { languageOf } from '@canvext-for-plantuml/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { measureText } from './diagram/measure.ts';
import { LanguageContext } from './language.ts';
import { createEditorStore } from './store/editor-store.ts';

declare function acquireVsCodeApi(): {
  postMessage(message: WebviewToExtensionMessage | ToggleThemeMessage): void;
};

const root = document.getElementById('root');
if (!root) throw new Error('#root is missing');

const vscode = acquireVsCodeApi();
// 拡張機能が、VS Code の表示言語に合わせて付ける
const language = languageOf(document.documentElement.lang);
const store = createEditorStore({
  post: (m) => vscode.postMessage(m),
  measure: measureText,
  language,
});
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
    <LanguageContext value={language}>
      <App store={store} onToggleTheme={() => vscode.postMessage({ type: 'toggleTheme' })} />
    </LanguageContext>
  </StrictMode>,
);
store.getState().start();
