import * as vscode from 'vscode';
import { diagramEditorProvider, VIEW_TYPE } from './editor-provider.ts';
import { CODE, openChosen, watchOpenedCode } from './open-beside.ts';

export function activate({ extensionUri, subscriptions }: vscode.ExtensionContext): void {
  subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, diagramEditorProvider(extensionUri)),
    vscode.commands.registerCommand('plantumlCanvas.openDiagram', (uri?: vscode.Uri) =>
      openChosen(VIEW_TYPE, uri),
    ),
    vscode.commands.registerCommand('plantumlCanvas.openCode', (uri?: vscode.Uri) =>
      openChosen(CODE, uri),
    ),
    watchOpenedCode(),
  );
}
