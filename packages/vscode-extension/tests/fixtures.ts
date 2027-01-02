import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  test as base,
  _electron as electron,
  expect,
  type FrameLocator,
  type Page,
} from '@playwright/test';
import { resolveCliPathFromVSCodeExecutablePath } from '@vscode/test-electron';

const SETTINGS = {
  'workbench.startupEditor': 'none',
  'security.workspace.trust.enabled': false,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none',
  'extensions.autoUpdate': false,
  'window.titleBarStyle': 'custom',
  'window.dialogStyle': 'custom',
  'editor.autoClosingBrackets': 'never',
  'editor.autoIndent': 'none',
  'editor.acceptSuggestionOnEnter': 'off',
  'editor.quickSuggestions': { other: 'off', comments: 'off', strings: 'off' },
};

export type Workbench = {
  readonly page: Page;
  /** 拡張機能の、図の画面 */
  readonly diagram: FrameLocator;
  /** 保存したファイルの中身そのもの */
  readonly saved: () => string;
  /** 利用者の設定を、動いている間に変える */
  readonly changeSettings: (changed: Record<string, unknown>) => void;
  /** 利用者の設定ファイルの、今の中身 */
  readonly savedSettings: () => Record<string, unknown>;
  /** 図が自動で開くのを待つ */
  readonly waitForDiagram: () => Promise<void>;
};

type Options = {
  content: string;
  fileName: string;
  /** 同じフォルダに置く、ほかのファイル */
  others: Record<string, string>;
  settings: Record<string, unknown>;
  /** VS Code の表示言語 */
  language: string;
  /** 開発用のフォルダからではなく、配布ファイルを入れて動かす */
  isInstalled: boolean;
  /** 更新した直後のように、VS Code が、図の配色の設定項目を知らない */
  lacksThemeSetting: boolean;
};

/** 利用者と同じように、`code --install-extension` で配布ファイルを入れる。 */
function install(root: string) {
  const isWindows = process.platform === 'win32';
  const quote = (text: string) => (isWindows ? `"${text}"` : text);
  const { status, stdout, stderr } = spawnSync(
    quote(resolveCliPathFromVSCodeExecutablePath(process.env.VSCODE_PATH ?? '')),
    [
      `--user-data-dir=${join(root, 'user')}`,
      `--extensions-dir=${join(root, 'extensions')}`,
      `--install-extension=${resolve('../../canvext-for-plantuml.vsix')}`,
    ].map(quote),
    { encoding: 'utf8', shell: isWindows },
  );
  if (status !== 0) throw new Error(`配布ファイルを入れられない: ${stdout}${stderr}`);
}

/**
 * VS Code は、言語パックがなければ英語に戻す。中身が空のものを、入れてあることにする。
 * VS Code 自身の文言は英語のままで、表示言語だけが変わる
 */
function addLanguage(userData: string, language: string) {
  const file = join(userData, `${language}.json`);
  writeFileSync(file, JSON.stringify({ version: '1.0.0', contents: {} }));
  const pack = {
    ...{ hash: language, label: language, translations: { vscode: file } },
    extensions: [{ extensionIdentifier: { id: `test.language-${language}` }, version: '1.0.0' }],
  };
  writeFileSync(join(userData, 'languagepacks.json'), JSON.stringify({ [language]: pack }));
}

/**
 * CI では、同時に動くテストの組ごとに、別の仮の画面を使う。
 * 同じ画面に 2 つの VS Code を開くと、後から開いた方がカーソルを奪う
 */
async function openDisplay() {
  // 空いている番号を Xvfb に選ばせ、使えるようになったら 3 番の口から受け取る
  const xvfb = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1280x1024x24'], {
    stdio: ['ignore', 'ignore', 'inherit', 'pipe'],
  });
  const ready = xvfb.stdio[3];
  if (!ready) throw new Error('仮の画面の番号を受け取れない');
  const [number] = await Promise.race([once(ready, 'data'), once(xvfb, 'exit').then(() => [])]);
  if (number === undefined) throw new Error('仮の画面を開けない');
  return { name: `:${String(number).trim()}`, close: () => xvfb.kill() };
}

/** 設定項目 `canvextPlantuml.theme` だけを除いた、拡張機能の写しを作る。 */
function copyWithoutTheme(folder: string) {
  for (const name of ['dist', 'media', 'icons', 'package.nls.json', 'package.nls.ja.json'])
    cpSync(name, join(folder, name), { recursive: true });
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
  delete manifest.contributes.configuration.properties['canvextPlantuml.theme'];
  writeFileSync(join(folder, 'package.json'), JSON.stringify(manifest));
  return folder;
}

/** ほかの設定や拡張機能の影響を受けない VS Code を、テストごとに開く。 */
export const test = base.extend<Options & { vscode: Workbench }, { display: string | undefined }>({
  display: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright は、使う値の一覧を分割代入で受け取る
    async ({}, use) => {
      if (process.platform !== 'linux' || !process.env.CI) {
        await use(process.env.DISPLAY);
        return;
      }
      const display = await openDisplay();
      await use(display.name);
      display.close();
    },
    { scope: 'worker' },
  ],
  content: [
    '@startuml\nskinparam shadowing false\nclass A\nclass B\nA --> B\n@enduml\n',
    { option: true },
  ],
  fileName: ['sample.puml', { option: true }],
  others: [{}, { option: true }],
  settings: [{}, { option: true }],
  language: ['en', { option: true }],
  isInstalled: [false, { option: true }],
  lacksThemeSetting: [false, { option: true }],
  vscode: async (
    { content, fileName, others, settings, language, isInstalled, lacksThemeSetting, display },
    use,
  ) => {
    const root = mkdtempSync(join(tmpdir(), 'pc-'));
    const file = join(root, 'work', fileName);
    mkdirSync(join(root, 'work'));
    mkdirSync(join(root, 'user', 'User'), { recursive: true });
    for (const [name, text] of Object.entries({ ...others, [fileName]: content })) {
      mkdirSync(dirname(join(root, 'work', name)), { recursive: true });
      writeFileSync(join(root, 'work', name), text);
    }
    const changeSettings = (changed: Record<string, unknown>) =>
      writeFileSync(
        join(root, 'user', 'User', 'settings.json'),
        JSON.stringify({ ...SETTINGS, ...settings, ...changed }),
      );
    changeSettings({});
    if (language !== 'en') addLanguage(join(root, 'user'), language);
    if (isInstalled) install(root);
    const source = lacksThemeSetting ? copyWithoutTheme(join(root, 'source')) : resolve('.');
    // VS Code の中から動かすと、この印のせいで画面のない Node.js として起動してしまう
    const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
    const app = await electron.launch({
      executablePath: process.env.VSCODE_PATH ?? '',
      env: { ...env, ...(display && { DISPLAY: display }) } as Record<string, string>,
      args: [
        ...(isInstalled ? [] : [`--extensionDevelopmentPath=${source}`]),
        `--user-data-dir=${join(root, 'user')}`,
        `--extensions-dir=${join(root, 'extensions')}`,
        `--locale=${language}`,
        '--disable-workspace-trust',
        '--skip-welcome',
        '--skip-release-notes',
        '--no-sandbox',
        '--disable-gpu',
        join(root, 'work'),
        '--goto',
        file,
      ],
    });
    try {
      const page = await app.firstWindow();
      const diagram = page.frameLocator('iframe.webview').frameLocator('iframe');
      await use({
        page,
        diagram,
        changeSettings,
        savedSettings: () =>
          JSON.parse(readFileSync(join(root, 'user', 'User', 'settings.json'), 'utf8')),
        saved: () => readFileSync(file, 'utf8'),
        waitForDiagram: async () => {
          const name = language === 'ja' ? '図への操作' : 'Diagram tools';
          await expect(diagram.getByRole('toolbar', { name })).toBeVisible({
            timeout: 45_000,
          });
        },
      });
    } finally {
      await app.close();
      try {
        rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch (error) {
        // Windows では、閉じた後もしばらく使用中のことがある。一時フォルダなので、残っても困らない
        console.warn(`一時フォルダを消せなかった: ${error}`);
      }
    }
  },
});

export { expect };
