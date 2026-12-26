import type { ExtensionToWebviewMessage, WebviewToExtensionMessage } from '@plantuml-canvas/core';
import * as vscode from 'vscode';
import { createDocumentSync, positionOf, type SyncedDocument } from './document-sync.ts';

export const VIEW_TYPE = 'plantumlCanvas.diagram';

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
function syncedDocument(document: vscode.TextDocument, panel: vscode.WebviewPanel): SyncedDocument {
  const getText = () => document.getText().replaceAll('\r\n', '\n');
  /** 図の列が使用中のときだけ、文書の履歴に効く */
  const runHistory = async (command: 'undo' | 'redo') => {
    await activatePanel(panel);
    await vscode.commands.executeCommand(command);
  };
  return {
    getText,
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
      return vscode.workspace.applyEdit(change);
    },
    undo: () => runHistory('undo'),
    redo: () => runHistory('redo'),
    async save() {
      await document.save();
    },
  };
}

function pageOf(webview: vscode.Webview, media: vscode.Uri): string {
  const uriOf = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(media, file));
  const policy = [
    "default-src 'none'",
    `script-src ${webview.cspSource}`,
    // React Flow が、要素ごとの位置を style で指定する
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `img-src ${webview.cspSource} data:`,
  ].join('; ');
  return `<!doctype html>
<html lang="ja">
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
export function diagramEditorProvider(extensionUri: vscode.Uri): vscode.CustomTextEditorProvider {
  const media = vscode.Uri.joinPath(extensionUri, 'media');
  return {
    resolveCustomTextEditor(document, panel) {
      const { webview } = panel;
      // コードのタブと同じ名前では、どちらが図か分からない
      panel.title = `図: ${document.uri.path.split('/').at(-1)}`;
      webview.options = { enableScripts: true, localResourceRoots: [media] };

      let isClosed = false;
      const sync = createDocumentSync(
        syncedDocument(document, panel),
        (message: ExtensionToWebviewMessage) => {
          // 書き換えを待つ間に閉じられることがある
          if (!isClosed) void webview.postMessage(message);
        },
      );
      const listeners = [
        webview.onDidReceiveMessage((message: WebviewToExtensionMessage) => sync.receive(message)),
        vscode.workspace.onDidChangeTextDocument((event) => {
          // 未保存の印が変わっただけでも届く
          if (event.document === document && event.contentChanges.length > 0) sync.changed();
        }),
      ];
      panel.onDidDispose(() => {
        isClosed = true;
        for (const listener of listeners) listener.dispose();
      });
      // 受け取る用意ができてから、画面を読み込む
      webview.html = pageOf(webview, media);
    },
  };
}
