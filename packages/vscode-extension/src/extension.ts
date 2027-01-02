import * as vscode from 'vscode';
import { diagramEditorProvider, VIEW_TYPE } from './editor-provider.ts';
import { codeHighlighter } from './highlight.ts';
import { CODE, openChosen, watchOpenedCode } from './open-beside.ts';

export function activate({ extensionUri, subscriptions }: vscode.ExtensionContext): void {
  const highlighter = codeHighlighter();
  subscriptions.push(
    highlighter,
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      diagramEditorProvider(extensionUri, highlighter),
    ),
    vscode.commands.registerCommand('canvextPlantuml.openDiagram', (uri?: vscode.Uri) =>
      openChosen(VIEW_TYPE, uri),
    ),
    vscode.commands.registerCommand('canvextPlantuml.openCode', (uri?: vscode.Uri) =>
      openChosen(CODE, uri),
    ),
    watchOpenedCode(),
  );
}
