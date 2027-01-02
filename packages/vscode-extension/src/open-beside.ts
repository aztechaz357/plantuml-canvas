import * as vscode from 'vscode';
import { opensAutomatically } from './auto-open.ts';
import { VIEW_TYPE } from './editor-provider.ts';

/** VS Code のふつうのエディタ */
export const CODE = 'default';

type Content = { readonly viewType: string; readonly uri: vscode.Uri };

/** コードか図のタブなら、その種類とファイル。 */
function contentOf(tab: vscode.Tab | undefined): Content | null {
  const input = tab?.input;
  if (input instanceof vscode.TabInputText) return { viewType: CODE, uri: input.uri };
  if (input instanceof vscode.TabInputCustom) return { viewType: input.viewType, uri: input.uri };
  return null;
}

const isSame = (a: Content | null, b: Content) =>
  a?.viewType === b.viewType && a.uri.toString() === b.uri.toString();

/** 開く列。同じものを開いている列、図ならほかの図がある列の順に選び、なければ `from` の右隣。 */
function columnFor(content: Content, from: vscode.TabGroup): vscode.ViewColumn {
  const { all } = vscode.window.tabGroups;
  const find = (isWanted: (shown: Content | null) => boolean) =>
    all.find(({ tabs }) => tabs.some((tab) => isWanted(contentOf(tab))));
  const same = find((shown) => isSame(shown, content));
  if (same) return same.viewColumn;
  const other = content.viewType === VIEW_TYPE ? find((s) => s?.viewType === VIEW_TYPE) : undefined;
  return other && other.viewColumn !== from.viewColumn ? other.viewColumn : from.viewColumn + 1;
}

const COLUMNS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];

/** VS Code には列ごとのコマンドがあり、8 列目までしかない */
async function focusColumn(column: vscode.ViewColumn) {
  const name = COLUMNS[column - 1];
  if (name) await vscode.commands.executeCommand(`workbench.action.focus${name}EditorGroup`);
}

// @trace SPEC-VSC-002 SPEC-VSC-003 SPEC-VSC-005
async function openBeside(content: Content, from: vscode.TabGroup, preserveFocus: boolean) {
  const { executeCommand } = vscode.commands;
  const { tabGroups } = vscode.window;
  const viewColumn = columnFor(content, from);
  const open = (keepsFocus: boolean) =>
    executeCommand('vscode.openWith', content.uri, content.viewType, {
      viewColumn,
      preserveFocus: keepsFocus,
    });
  // 図のために列を増やすときは、ほかのファイルを開かせないように固定する
  const isNewColumn =
    content.viewType === VIEW_TYPE && !tabGroups.all.some((g) => g.viewColumn === viewColumn);
  if (!isNewColumn) {
    const isUsed = tabGroups.activeTabGroup.viewColumn === from.viewColumn;
    await open(preserveFocus);
    // カーソルを渡さなくても、図の列が使用中になることがある
    const isTaken = tabGroups.activeTabGroup.viewColumn === viewColumn;
    if (preserveFocus && isUsed && isTaken && viewColumn !== from.viewColumn)
      await focusColumn(from.viewColumn);
  } else if (!preserveFocus) {
    await open(false);
    await executeCommand('workbench.action.lockEditorGroup');
  } else if (tabGroups.activeTabGroup.viewColumn !== from.viewColumn) {
    // 固定できるのは使っている列だけ。ほかの列を使っているなら、そちらの邪魔をしない
    await open(true);
  } else {
    // 図の画面は、読み込みが終わったときにもカーソルを取ることがある。
    // 先に空の列を固定し、コードに戻ってから開いて、図の画面には一度もカーソルを渡さない
    await executeCommand('workbench.action.newGroupRight');
    await executeCommand('workbench.action.lockEditorGroup');
    await executeCommand('workbench.action.focusLeftGroup');
    await open(true);
    // 空の列に開くと、カーソルを渡さなくても、その列が使用中になる
    if (tabGroups.activeTabGroup.viewColumn === viewColumn)
      await executeCommand('workbench.action.focusLeftGroup');
  }
}

/** ボタンやコマンドで、今のファイルを `viewType` のエディタで横に開く。もう開いていれば、そこへ移る。 */
export async function openChosen(viewType: string, chosen?: vscode.Uri) {
  const { activeTabGroup } = vscode.window.tabGroups;
  const uri = chosen ?? contentOf(activeTabGroup.activeTab)?.uri;
  if (uri) await openBeside({ viewType, uri }, activeTabGroup, false);
}

/** 利用者が見ているコードの右に、図も出す。 */
async function openDiagramOf(tab: vscode.Tab) {
  const content = contentOf(tab);
  if (content?.viewType !== CODE) return;
  const { uri } = content;
  const document = await vscode.workspace.openTextDocument(uri);
  const settings = vscode.workspace.getConfiguration('canvextPlantuml', uri);
  const opens = opensAutomatically({
    path: uri.path,
    text: document.getText(),
    isWritable: vscode.workspace.fs.isWritableFileSystem(uri.scheme) !== false,
    isEnabled: settings.get('openAutomatically', true),
  });
  const diagram = { viewType: VIEW_TYPE, uri };
  // 利用者が図を同じ列に置いたなら、コードを隠さない
  const isBehind = tab.group.tabs.some((other) => isSame(contentOf(other), diagram));
  // 待つ間に、ほかのファイルへ移っていることがある
  if (opens && tab.isActive && !isBehind) await openBeside(diagram, tab.group, true);
}

/**
 * 列ごとの、前に出ているタブを覚え、替わったタブだけを返す関数を作る。
 * タブの変化は、未保存の印が付いたときなどにも届くため。
 */
function frontWatcher() {
  const fronts = () =>
    new Map(
      vscode.window.tabGroups.all.flatMap(({ viewColumn, activeTab }) => {
        const content = contentOf(activeTab);
        if (!activeTab || !content) return [];
        return [[`${viewColumn} ${content.viewType} ${content.uri}`, activeTab] as const];
      }),
    );
  let known = fronts();
  return () => {
    const now = fronts();
    const switched = [...now].filter(([key]) => !known.has(key)).map(([, tab]) => tab);
    known = now;
    return switched;
  };
}

// @trace SPEC-VSC-005 SPEC-VSC-006
/** コードを開くか、コードに切り替えるたびに、図も出す。 */
export function watchOpenedCode(): vscode.Disposable {
  const { tabGroups } = vscode.window;
  // 列を増やすのは何段階もあるので、前のものが終わってから次を行う
  let last = Promise.resolve();
  const show = (tab: vscode.Tab) => {
    last = last.then(() => openDiagramOf(tab)).catch((error: unknown) => console.error(error));
  };
  const switchedTabs = frontWatcher();
  // 最初のファイルを開いたときに動き始めるので、そのタブはすでに開いている
  const first = tabGroups.activeTabGroup.activeTab;
  if (first) show(first);
  // 図を閉じただけでは、コードのタブは替わらないので、開き直さない
  return tabGroups.onDidChangeTabs(() => {
    for (const tab of switchedTabs()) show(tab);
  });
}
