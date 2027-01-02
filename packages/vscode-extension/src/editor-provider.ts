import {
  type DiagramTheme,
  type ExtensionToWebviewMessage,
  languageOf,
  say,
  type ThemeMessage,
  type ToggleThemeMessage,
  text,
  type WebviewToExtensionMessage,
} from '@canvext-for-plantuml/core';
import * as vscode from 'vscode';
import { createDocumentSync, positionOf, type SyncedDocument } from './document-sync.ts';
import type { CodeHighlighter } from './highlight.ts';
import { toggled, toTheme } from './theme.ts';

export const VIEW_TYPE = 'canvextPlantuml.diagram';

// @trace SPEC-LANG-001
/** VS Code の表示言語。変えると VS Code が起動し直すので、途中では変わらない */
const language = languageOf(vscode.env.language);

/** 使用中の列が替わるのを待つ長さ。替わらないときに、後の操作まで止めないため */
const ACTIVATE_TIMEOUT_MS = 1000;

/** 図の列を使用中にする。キーが図に届いていても、ほかの列が使用中のことがある。 */
async function activatePanel(panel: vscode.WebviewPanel): Promise<void> {
  if (panel.active) return;
  await new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      listener.dispose();
      resolve();
    };
    const timer = setTimeout(finish, ACTIVATE_TIMEOUT_MS);
    const listener = panel.onDidChangeViewState(() => {
      if (panel.active) finish();
    });
    panel.reveal(panel.viewColumn);
  });
}

// @trace SPEC-HIST-001 SPEC-HIST-002
/** 1 つの文書の改行は 1 種類なので、`\n` にそろえても行と桁は変わらない。書き込むときは VS Code が戻す。 */
function syncedDocument(
  document: vscode.TextDocument,
  panel: vscode.WebviewPanel,
  highlighter: CodeHighlighter,
): SyncedDocument & { readonly isWriting: () => boolean } {
  let writing = 0;
  const getText = () => document.getText().replaceAll('\r\n', '\n');
  /** 図の列が使用中のときだけ、文書の履歴に効く */
  const runHistory = async (command: 'undo' | 'redo') => {
    await activatePanel(panel);
    await vscode.commands.executeCommand(command);
  };
  return {
    getText,
    /** 図からの書き換えの途中か。そのときも、コードのカーソルは動く */
    isWriting: () => writing > 0,
    highlight: (lines, reveals) => highlighter.show(document, lines, reveals),
    async replace(edits) {
      const text = getText();
      const toPosition = (offset: number) => {
        const { line, character } = positionOf(text, offset);
        return new vscode.Position(line, character);
      };
      const change = new vscode.WorkspaceEdit();
      change.set(
        document.uri,
        edits.map(({ range, insert }) =>
          vscode.TextEdit.replace(
            new vscode.Range(toPosition(range.start), toPosition(range.end)),
            insert,
          ),
        ),
      );
      writing++;
      try {
        return await vscode.workspace.applyEdit(change);
      } finally {
        writing--;
      }
    },
    undo: () => runHistory('undo'),
    redo: () => runHistory('redo'),
    async save() {
      await document.save();
    },
  };
}

const settingsOf = (uri: vscode.Uri) => vscode.workspace.getConfiguration('canvextPlantuml', uri);
// @trace SPEC-VIEW-017
/** 設定に書けなかった、選んだ配色。設定が変わるか、VS Code を閉じるまで、設定の代わりに使う */
let unsavedTheme: DiagramTheme | null = null;
/** 開いている図のすべてに、今の配色を伝える */
const themeChosen = new vscode.EventEmitter<void>();

/** 設定 `canvextPlantuml.theme` */
const themeOf = (uri: vscode.Uri): DiagramTheme =>
  unsavedTheme ?? toTheme(settingsOf(uri).get('theme'));

// @trace SPEC-VIEW-016 SPEC-VIEW-017
/** 図の明暗を逆にして、設定に残す。書けなくても、開いている図の明暗は変える。 */
async function toggleTheme(uri: vscode.Uri): Promise<void> {
  const { kind } = vscode.window.activeColorTheme;
  const isEditorDark =
    kind === vscode.ColorThemeKind.Dark || kind === vscode.ColorThemeKind.HighContrast;
  const settings = settingsOf(uri);
  const written = settings.inspect('theme');
  // フォルダやワークスペースで決めていれば、利用者の設定を変えても効かない
  const target =
    written?.workspaceFolderValue !== undefined
      ? vscode.ConfigurationTarget.WorkspaceFolder
      : written?.workspaceValue !== undefined
        ? vscode.ConfigurationTarget.Workspace
        : vscode.ConfigurationTarget.Global;
  const theme = toggled(themeOf(uri), isEditorDark);
  try {
    await settings.update('theme', theme, target);
    unsavedTheme = null;
    themeChosen.fire();
  } catch (error) {
    unsavedTheme = theme;
    themeChosen.fire();
    // 項目があれば既定の値もある。拡張機能を更新した直後のウィンドウは、増えた項目をまだ知らない
    if (written?.defaultValue === undefined) await offerReload();
    // 設定ファイルが書きかけのときなど
    else
      void vscode.window.showErrorMessage(
        say(
          text(
            `Could not save the diagram colors to the settings: ${error}`,
            `図の配色を設定に書けませんでした: ${error}`,
          ),
          language,
        ),
      );
  }
}

async function offerReload(): Promise<void> {
  const reload = say(text('Reload Window', 'ウィンドウを再読み込み'), language);
  const chosen = await vscode.window.showWarningMessage(
    say(
      text(
        'The diagram colors changed, but could not be saved because Canvext for PlantUML was just updated. Reload the window, then choose the colors again.',
        '図の配色を変えましたが、Canvext for PlantUML を更新した直後のため、設定には残せませんでした。ウィンドウを再読み込みしてから、もう一度選んでください。',
      ),
      language,
    ),
    reload,
  );
  if (chosen === reload) await vscode.commands.executeCommand('workbench.action.reloadWindow');
}

function pageOf(webview: vscode.Webview, media: vscode.Uri, theme: DiagramTheme): string {
  const uriOf = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(media, file));
  const policy = [
    "default-src 'none'",
    // 'wasm-unsafe-eval' は、同梱した PlantUML の配置の部品（Graphviz）のため。スクリプトの eval は許さない
    `script-src ${webview.cspSource} 'wasm-unsafe-eval'`,
    // React Flow が、要素ごとの位置を style で指定する
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `img-src ${webview.cspSource} data:`,
  ].join('; ');
  return `<!doctype html>
<html lang="${language}" data-theme="${theme}">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${policy}" />
    <link rel="stylesheet" href="${uriOf('main.css')}" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${uriOf('main.js')}"></script>
  </body>
</html>`;
}

// @trace SPEC-SYNC-001
/** 文書を図で見せるエディタ。文書そのもの（未保存の印、保存、履歴）は VS Code が持つ。 */
export function diagramEditorProvider(
  extensionUri: vscode.Uri,
  highlighter: CodeHighlighter,
): vscode.CustomTextEditorProvider {
  const media = vscode.Uri.joinPath(extensionUri, 'media');
  return {
    resolveCustomTextEditor(document, panel) {
      const { webview } = panel;
      // コードのタブと同じ名前では、どちらが図か分からない
      const name = document.uri.path.split('/').at(-1);
      panel.title = say(text(`Diagram: ${name}`, `図: ${name}`), language);
      webview.options = { enableScripts: true, localResourceRoots: [media] };

      let isClosed = false;
      const synced = syncedDocument(document, panel, highlighter);
      const sync = createDocumentSync(synced, (message: ExtensionToWebviewMessage) => {
        // 書き換えを待つ間に閉じられることがある
        if (!isClosed) void webview.postMessage(message);
      });
      // @trace SPEC-VIEW-015
      const sendTheme = () => {
        const message: ThemeMessage = { type: 'theme', theme: themeOf(document.uri) };
        void webview.postMessage(message);
      };
      const listeners = [
        webview.onDidReceiveMessage((message: WebviewToExtensionMessage | ToggleThemeMessage) => {
          if (message.type === 'toggleTheme') {
            void toggleTheme(document.uri);
            return;
          }
          // 隠れた図は、次に見せるときに初めの HTML から読み直される。その間に設定が変わっていることがある
          if (message.type === 'ready') sendTheme();
          sync.receive(message);
        }),
        vscode.workspace.onDidChangeConfiguration((event) => {
          if (!event.affectsConfiguration('canvextPlantuml.theme', document.uri)) return;
          unsavedTheme = null;
          sendTheme();
        }),
        themeChosen.event(sendTheme),
        vscode.workspace.onDidChangeTextDocument((event) => {
          // 未保存の印が変わっただけでも届く
          if (event.document === document && event.contentChanges.length > 0) sync.changed();
        }),
        // @trace SPEC-SYNC-006
        vscode.window.onDidChangeTextEditorSelection(({ textEditor, selections, kind }) => {
          if (textEditor.document !== document || synced.isWriting()) return;
          // 図からの操作でもカーソルは動く。利用者がコードで動かしたときだけ伝える
          const isByHand =
            kind === vscode.TextEditorSelectionChangeKind.Mouse ||
            kind === vscode.TextEditorSelectionChangeKind.Keyboard;
          const isInCode = !panel.active && vscode.window.activeTextEditor === textEditor;
          const [cursor] = selections;
          if (cursor && (isByHand || isInCode)) sync.moved(cursor.active.line);
        }),
      ];
      panel.onDidDispose(() => {
        isClosed = true;
        highlighter.show(document, [], false);
        for (const listener of listeners) listener.dispose();
      });
      // 受け取る用意ができてから、画面を読み込む
      webview.html = pageOf(webview, media, themeOf(document.uri));
    },
  };
}
