import { expect, test, type Workbench } from './fixtures.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
const SHADOW = 'skinparam shadowing false';
const node = ({ diagram }: Workbench, id: string) =>
  diagram.locator(`.react-flow__node[data-id="n:${id}"]`);
const codeLines = ({ page }: Workbench) => page.locator('.monaco-editor .view-line');
const tabs = ({ page }: Workbench) => page.locator('.tab');

/** 図のクラスの名前を変える。図を開いた直後は、カーソルが移って欄が閉じることがあるので、やり直す */
async function rename(vscode: Workbench, id: string, name: string) {
  const field = vscode.diagram.getByRole('textbox', { name: 'クラスの名前' });
  await expect(async () => {
    if (!(await field.isVisible())) await node(vscode, id).locator('header').dblclick();
    await field.fill(name, { timeout: 2_000 });
    await field.press('Enter', { timeout: 2_000 });
    await expect(node(vscode, name)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

// @verifies SPEC-VSC-002
test('ST-VSCODE-01 ボタンでコードの横に図を開き、もう一度押しても増えない', async ({ vscode }) => {
  await vscode.openDiagram();
  await expect(tabs(vscode)).toHaveText(['sample.puml', '図: sample.puml']);
  await expect(vscode.page.locator('.editor-group-container')).toHaveCount(2);
  await expect(node(vscode, 'A')).toBeVisible();
  await expect(vscode.diagram.locator('.react-flow__edge')).toHaveCount(1);

  await tabs(vscode).first().click();
  await vscode.page.getByRole('button', { name: '図エディタを横に開く' }).click();
  await expect(tabs(vscode)).toHaveCount(2);
  // 開いただけでは、文書は変わらない
  await expect(vscode.page.locator('.tab.dirty')).toHaveCount(0);
});

// @verifies SPEC-SYNC-001 SPEC-VIEW-007
test('ST-VSCODE-02 コードを打つと図が変わり、書きかけの間は直前の図を残す', async ({ vscode }) => {
  const { page, diagram } = vscode;
  await vscode.openDiagram();
  await codeLines(vscode).filter({ hasText: 'class B' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type('\nclass C {');
  await expect(diagram.getByRole('alert')).toBeVisible();
  await expect(node(vscode, 'A')).toBeVisible();
  await page.keyboard.type('\n+run()\n}');
  await expect(node(vscode, 'C')).toContainText('+run()');
  await expect(diagram.getByRole('alert')).toHaveCount(0);
});

// @verifies SPEC-SYNC-001 SPEC-HIST-001 SPEC-HIST-002
test('ST-VSCODE-03 図を変えると文書が変わり、図から元に戻し、やり直し、保存できる', async ({
  vscode,
}) => {
  const { page, saved } = vscode;
  const before = saved();
  await vscode.openDiagram();
  await rename(vscode, 'A', 'User');
  await expect(codeLines(vscode).filter({ hasText: 'User --> B' })).toBeVisible();
  await expect(page.locator('.tab.dirty')).toHaveCount(2);
  expect(saved()).toBe(before);

  await node(vscode, 'User').click({ position: { x: 20, y: 10 } });
  await page.keyboard.press('Control+z');
  await expect(node(vscode, 'A')).toBeVisible();
  await expect(page.locator('.tab.dirty')).toHaveCount(0);
  await page.keyboard.press('Control+y');
  await expect(node(vscode, 'User')).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect.poll(saved).toBe(uml(SHADOW, 'class User', 'class B', 'User --> B'));
  await expect(page.locator('.tab.dirty')).toHaveCount(0);
});

// @verifies SPEC-HIST-002
test('ST-VSCODE-04 名前を打っている途中の Ctrl+S は、その名前を入れて保存する', async ({
  vscode,
}) => {
  await vscode.openDiagram();
  const field = vscode.diagram.getByRole('textbox', { name: 'クラスの名前' });
  let attempt = 0;
  // 開いた直後にカーソルが移ると、欄は Ctrl+S の前に確定して閉じる。そのときは、別の名前でやり直す
  await expect(async () => {
    const name = `Typed${++attempt}`;
    await vscode.diagram.locator('.class-box header').first().dblclick({ timeout: 2_000 });
    await field.fill(name, { timeout: 2_000 });
    await field.press('Control+s', { timeout: 2_000 });
    await expect.poll(vscode.saved, { timeout: 2_000 }).toContain(`${name} --> B`);
  }).toPass({ timeout: 30_000 });
});

// @verifies SPEC-MOVE-002
test('ST-VSCODE-05 ドラッグした位置を文書に保存し、開き直しても同じ所に出る', async ({
  vscode,
}) => {
  const { page, diagram, saved } = vscode;
  await vscode.openDiagram();
  // 横に開いた直後は、列の幅が決まるまで図が動く
  const at = async () => (await node(vscode, 'A').boundingBox()) ?? { x: 0, y: 0, width: 0 };
  await expect(async () => {
    const first = await at();
    await page.waitForTimeout(200);
    expect(await at()).toEqual(first);
  }).toPass();
  const { x, y } = await at();
  await page.mouse.move(x + 20, y + 10);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 5 });
  await page.mouse.move(x + 90, y + 60, { steps: 5 });
  await page.mouse.up();
  await expect(codeLines(vscode).filter({ hasText: '@canvas-pos' })).toHaveCount(1);
  await page.keyboard.press('Control+s');
  await expect.poll(saved).toMatch(/@enduml\n' @canvas-pos A -?\d+ -?\d+\n$/);

  const placed = () => node(vscode, 'A').evaluate((e) => (e as HTMLElement).style.transform);
  const before = await placed();
  // タブを隠すと、図の画面は捨てられる。戻すと、文書から作り直す
  // キーで隠すと、図の画面が応答する前に消えて、Playwright が待ち続けることがある
  const bar = page.locator('.editor-group-container').nth(1).locator('.tabs-container');
  const { width, height } = (await bar.boundingBox()) ?? { width: 0, height: 0 };
  await bar.dblclick({ position: { x: width - 8, y: height / 2 } });
  await expect(diagram.getByRole('toolbar', { name: '図への操作' })).toHaveCount(0);
  await tabs(vscode).filter({ hasText: '図: ' }).click();
  await expect(node(vscode, 'A')).toBeVisible();
  expect(await placed()).toBe(before);
});

test.describe('CRLF の .plantuml', () => {
  test.use({
    fileName: '注文.plantuml',
    content: uml('  title 残す行  ', 'class 甲', "' メモ", 'class 乙', '甲 --> 乙').replaceAll(
      '\n',
      '\r\n',
    ),
  });
  // @verifies SPEC-SAFE-001 SPEC-HIST-002
  test('ST-VSCODE-06 変えた所以外は、改行も含めてそのまま残る', async ({ vscode }) => {
    await vscode.openDiagram();
    await rename(vscode, '乙', '注文');
    await node(vscode, '注文').click({ position: { x: 20, y: 10 } });
    await vscode.diagram.getByRole('button', { name: 'メンバーを足す' }).click();
    const field = vscode.diagram.getByRole('textbox', { name: '新しいメンバー' });
    await field.fill('+合計()');
    await field.press('Enter');
    await expect(node(vscode, '注文')).toContainText('+合計()');
    await vscode.page.keyboard.press('Escape');
    await node(vscode, '注文').click({ position: { x: 20, y: 10 } });
    await vscode.page.keyboard.press('Control+s');
    await expect
      .poll(vscode.saved)
      .toBe(
        uml(
          '  title 残す行  ',
          'class 甲',
          "' メモ",
          'class 注文 {',
          '  +合計()',
          '}',
          '甲 --> 注文',
        ).replaceAll('\n', '\r\n'),
      );
  });
});

test.describe('.pu のファイル', () => {
  test.use({ fileName: 'sample.pu' });
  // @verifies SPEC-VSC-001 SPEC-VSC-003
  test('ST-VSCODE-07 図だけを開いた所から、コードを横に開ける', async ({ vscode }) => {
    const { page } = vscode;
    await vscode.openDiagram();
    await tabs(vscode).first().click({ button: 'middle' });
    await expect(tabs(vscode)).toHaveText(['図: sample.pu']);
    await page.getByRole('button', { name: 'コードを横に開く' }).click();
    await expect(tabs(vscode)).toHaveText(['図: sample.pu', 'sample.pu']);
    await expect(codeLines(vscode).first()).toBeVisible();
  });
});

test.describe('配布ファイル', () => {
  test.use({ isInstalled: true });
  // @verifies SPEC-VSC-004
  test('ST-VSCODE-08 入れると、図が開き、編集して保存できる', async ({ vscode }) => {
    await expect(vscode.page).not.toHaveTitle(/Extension Development Host/);
    await vscode.openDiagram();
    await rename(vscode, 'A', 'User');
    await node(vscode, 'User').click({ position: { x: 20, y: 10 } });
    await vscode.page.keyboard.press('Control+s');
    await expect.poll(vscode.saved).toBe(uml(SHADOW, 'class User', 'class B', 'User --> B'));
  });
});
