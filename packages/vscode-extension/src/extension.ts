import * as vscode from 'vscode';
import { diagramEditorProvider, VIEW_TYPE } from './editor-provider.ts';

/** VS Code のふつうのエディタ */
const CODE = 'default';

/** コードか図のタブなら、その種類とファイル。 */
function contentOf({ input }: vscode.Tab): { viewType: string; uri: vscode.Uri } | null {
  if (input instanceof vscode.TabInputText) return { viewType: CODE, uri: input.uri };
  if (input instanceof vscode.TabInputCustom) return { viewType: input.viewType, uri: input.uri };
  return null;
}

// @trace SPEC-VSC-002 SPEC-VSC-003
/** 今のファイルを、`viewType` のエディタで横に開く。もう開いていれば、そこへ移る。 */
async function openBeside(viewType: string, chosen?: vscode.Uri) {
  const { activeTabGroup, all } = vscode.window.tabGroups;
  const uri = chosen ?? (activeTabGroup.activeTab && contentOf(activeTabGroup.activeTab)?.uri);
  if (!uri) return;
  const opened = all.find(({ tabs }) =>
    tabs.some((tab) => {
      const content = contentOf(tab);
      return content?.viewType === viewType && content.uri.toString() === uri.toString();
    }),
  );
  await vscode.commands.executeCommand('vscode.openWith', uri, viewType, {
    viewColumn: opened?.viewColumn ?? vscode.ViewColumn.Beside,
  });
}

export function activate({ extensionUri, subscriptions }: vscode.ExtensionContext): void {
  subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, diagramEditorProvider(extensionUri)),
    vscode.commands.registerCommand('plantumlCanvas.openDiagram', (uri?: vscode.Uri) =>
      openBeside(VIEW_TYPE, uri),
    ),
    vscode.commands.registerCommand('plantumlCanvas.openCode', (uri?: vscode.Uri) =>
      openBeside(CODE, uri),
    ),
  );
}
