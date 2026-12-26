import { downloadAndUnzipVSCode } from '@vscode/test-electron';

/**
 * テスト専用の VS Code を `.vscode-test` に用意する。はじめの 1 回だけ取得する。
 * 別に用意した VS Code を使うときは、環境変数 `VSCODE_PATH` に実行ファイルを指定する。
 */
export default async function getVSCode(): Promise<void> {
  process.env.VSCODE_PATH ??= await downloadAndUnzipVSCode('1.132.0');
}
