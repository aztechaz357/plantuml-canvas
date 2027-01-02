import { expect, test, type Workbench } from './fixtures.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
const SHADOW = 'skinparam shadowing false';
const node = ({ diagram }: Workbench, id: string) =>
  diagram.locator(`.react-flow__node[data-id="n:${id}"]`);
const codeLines = ({ page }: Workbench) => page.locator('.monaco-editor .view-line');
const groups = ({ page }: Workbench) => page.locator('.editor-group-container');
const tabs = ({ page }: Workbench) => page.locator('.tab');

/** 図のクラスの名前を変える。図を開いた直後は、カーソルが移って欄が閉じることがあるので、やり直す */
async function rename(vscode: Workbench, id: string, name: string) {
  const field = vscode.diagram.getByRole('textbox', { name: 'Class name' });
  await expect(async () => {
    // 欄は、閉じるときに名前を確定する。Enter の前に閉じても、変わっていればよい
    if (await node(vscode, name).isVisible()) return;
    if (!(await field.isVisible()))
      await node(vscode, id).locator('header').dblclick({ timeout: 2_000 });
    await field.fill(name, { timeout: 2_000 });
    await field.press('Enter', { timeout: 2_000 });
    await expect(node(vscode, name)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

test.describe('自動で開かない設定', () => {
  test.use({ settings: { 'canvextPlantuml.openAutomatically': false } });
  // @verifies SPEC-VSC-002 SPEC-VSC-006
  test('ST-VSCODE-01 ボタンでコードの横に図を開き、もう一度押しても増えない', async ({
    vscode,
  }) => {
    const button = vscode.page.getByRole('button', { name: 'Open Diagram Editor to the Side' });
    await expect(button).toBeVisible({ timeout: 30_000 });
    await vscode.page.waitForTimeout(2_000);
    await expect(tabs(vscode)).toHaveText(['sample.puml']);
    await button.click();
    await vscode.waitForDiagram();
    await expect(tabs(vscode)).toHaveText(['sample.puml', 'Diagram: sample.puml']);
    await expect(groups(vscode)).toHaveCount(2);
    await expect(node(vscode, 'A')).toBeVisible();
    await expect(vscode.diagram.locator('.react-flow__edge')).toHaveCount(1);

    await tabs(vscode).first().click();
    await button.click();
    await expect(tabs(vscode)).toHaveCount(2);
    // 開いただけでは、文書は変わらない
    await expect(vscode.page.locator('.tab.dirty')).toHaveCount(0);
  });
});

test.describe('いくつかのファイル', () => {
  test.use({
    others: { 'second.pu': uml('class Second'), 'map.puml': '@startmindmap\n* A\n@endmindmap\n' },
  });
  // @verifies SPEC-VSC-005 SPEC-VSC-006 SPEC-VSC-007
  test('ST-VSCODE-09 開くと図も右に開き、閉じたら開き直さず、次のファイルの図は同じ列に開く', async ({
    vscode,
  }) => {
    const { page } = vscode;
    const typeAndUndo = async (key: string) => {
      await page.keyboard.type(key);
      await expect(codeLines(vscode).filter({ hasText: key })).toHaveCount(1);
      await page.keyboard.press('Control+z');
      await expect(page.locator('.tab.dirty')).toHaveCount(0);
    };
    await vscode.waitForDiagram();
    await expect(tabs(vscode)).toHaveText(['sample.puml', 'Diagram: sample.puml']);
    await expect(groups(vscode)).toHaveCount(2);
    // カーソルを動かさずに、コードを打てる
    await expect(node(vscode, 'A')).toBeVisible();
    await typeAndUndo("'");

    await tabs(vscode).filter({ hasText: 'Diagram: ' }).click({ button: 'middle' });
    await expect(tabs(vscode)).toHaveText(['sample.puml']);
    await codeLines(vscode).first().click();
    await typeAndUndo("'");
    await page.waitForTimeout(2_000);
    await expect(tabs(vscode)).toHaveText(['sample.puml']);

    const open = async (name: string) => {
      await page.getByRole('treeitem', { name }).dblclick();
      const code = groups(vscode).first().locator('.tab.active');
      await expect(code).toHaveText(name);
    };
    // 図にできないファイルでは開かない。後から開いたクラス図の図だけが出る
    await open('map.puml');
    await open('second.pu');
    await expect(node(vscode, 'Second')).toBeVisible({ timeout: 20_000 });
    await open('sample.puml');
    await expect(tabs(vscode).filter({ hasText: 'Diagram: sample.puml' })).toBeVisible();
    // 図の列がもうあるときも、カーソルはコードに残る
    await page.waitForTimeout(1_000);
    await expect(groups(vscode).first()).toHaveClass(/(^| )active( |$)/);
    await typeAndUndo("'");
    await expect(tabs(vscode)).toHaveText([
      'sample.puml',
      'map.puml',
      'second.pu',
      'Diagram: second.pu',
      'Diagram: sample.puml',
    ]);
    await expect(groups(vscode)).toHaveCount(2);
  });
});

// @verifies SPEC-SYNC-001 SPEC-VIEW-007
test('ST-VSCODE-02 コードを打つと図が変わり、書きかけの間は直前の図を残す', async ({ vscode }) => {
  const { page, diagram } = vscode;
  await vscode.waitForDiagram();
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
  await vscode.waitForDiagram();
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

// @verifies SPEC-HIST-003
test('ST-VSCODE-14 クラスを足して名前を付けた操作を、Ctrl+Z 1 回で戻せる', async ({ vscode }) => {
  const { page, diagram, saved } = vscode;
  await vscode.waitForDiagram();
  const dirty = page.locator('.tab.dirty');
  await diagram.getByRole('button', { name: '+ Class' }).click();
  const field = diagram.getByRole('textbox', { name: 'Class name' });
  await field.fill('Order');
  await field.press('Enter');
  await expect(codeLines(vscode).filter({ hasText: 'class Order' })).toBeVisible();
  await expect(dirty).toHaveCount(2);
  await node(vscode, 'Order').click({ position: { x: 20, y: 10 } });
  await page.keyboard.press('Control+z');
  await expect(node(vscode, 'Order')).toHaveCount(0);
  await expect(codeLines(vscode).filter({ hasText: /Order|Class1/ })).toHaveCount(0);
  await expect(dirty).toHaveCount(0);

  // 名前を付けている途中で、コードの側を押しても、足したものは残る
  await diagram.getByRole('button', { name: '+ Class' }).click();
  await field.fill('Item');
  await codeLines(vscode).filter({ hasText: 'class A' }).click();
  await expect(codeLines(vscode).filter({ hasText: 'class Item' })).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect.poll(saved).toBe(uml(SHADOW, 'class A', 'class B', 'A --> B', 'class Item'));
});

// @verifies SPEC-HIST-002
test('ST-VSCODE-04 名前を打っている途中の Ctrl+S は、その名前を入れて保存する', async ({
  vscode,
}) => {
  await vscode.waitForDiagram();
  const field = vscode.diagram.getByRole('textbox', { name: 'Class name' });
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

test.describe('幅を決めたタブ', () => {
  // 窓が狭いと、図のタブが列の右端まで届き、空いた所をダブルクリックできない
  test.use({
    settings: {
      'workbench.editor.tabSizing': 'fixed',
      'workbench.editor.tabSizingFixedMaxWidth': 100,
    },
  });
  // @verifies SPEC-MOVE-002
  test('ST-VSCODE-05 ドラッグした位置を文書に保存し、開き直しても同じ所に出る', async ({
    vscode,
  }) => {
    const { page, diagram, saved } = vscode;
    await vscode.waitForDiagram();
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
    await expect(diagram.getByRole('toolbar', { name: 'Diagram tools' })).toHaveCount(0);
    await tabs(vscode).filter({ hasText: 'Diagram: ' }).click();
    await expect(node(vscode, 'A')).toBeVisible();
    expect(await placed()).toBe(before);
  });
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
    await vscode.waitForDiagram();
    await rename(vscode, '乙', '注文');
    await node(vscode, '注文').click({ position: { x: 20, y: 10 } });
    await vscode.diagram.getByRole('button', { name: 'Add method' }).click();
    const field = vscode.diagram.getByRole('textbox', { name: 'New method' });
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
    await vscode.waitForDiagram();
    await tabs(vscode).first().click({ button: 'middle' });
    await expect(tabs(vscode)).toHaveText(['Diagram: sample.pu']);
    await page.getByRole('button', { name: 'Open Code to the Side' }).click();
    await expect(tabs(vscode)).toHaveText(['Diagram: sample.pu', 'sample.pu']);
    await expect(codeLines(vscode).first()).toBeVisible();
  });
});

test.describe('シーケンス図のファイル', () => {
  test.use({ content: uml('Alice -> Bob : hello') });
  // @verifies SPEC-VSC-005 SPEC-SEQ-001
  test('ST-VSCODE-10 図が自動で開き、コードに合わせて変わる', async ({ vscode }) => {
    const { page, diagram } = vscode;
    await expect(diagram.locator('.participant')).toHaveText(['Alice', 'Bob'], { timeout: 45_000 });
    await codeLines(vscode).filter({ hasText: 'hello' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type('\nBob --> Carol : hi');
    await expect(diagram.locator('.participant')).toHaveText(['Alice', 'Bob', 'Carol']);
    await expect(diagram.locator('.message')).toHaveCount(2);
  });
});

test.describe('配布ファイル', () => {
  test.use({ isInstalled: true });
  // @verifies SPEC-VSC-004
  test('ST-VSCODE-08 入れると、図が開き、編集して保存できる', async ({ vscode }) => {
    await expect(vscode.page).not.toHaveTitle(/Extension Development Host/);
    await vscode.waitForDiagram();
    await rename(vscode, 'A', 'User');
    await node(vscode, 'User').click({ position: { x: 20, y: 10 } });
    await vscode.page.keyboard.press('Control+s');
    await expect.poll(vscode.saved).toBe(uml(SHADOW, 'class User', 'class B', 'User --> B'));
  });

  // @verifies SPEC-CHECK-001 SPEC-CHECK-002 SPEC-CHECK-005
  test('ST-VSCODE-20 本物の PlantUML で描いた図を見て、コードを変えると描き直す', async ({
    vscode,
  }) => {
    const { diagram, page } = vscode;
    await vscode.waitForDiagram();
    await diagram.getByRole('button', { name: 'Check with PlantUML' }).click();
    const picture = diagram.getByRole('img', { name: 'Diagram drawn by PlantUML' });
    await expect(picture).toBeVisible({ timeout: 30_000 });
    const width = () => picture.evaluate((img: HTMLImageElement) => img.naturalWidth);
    await expect.poll(width).toBeGreaterThan(20);
    // 配置の部品（Graphviz）が動かないと、PlantUML は、線の代わりに誤りを示す図を出す
    const source = async () => decodeURIComponent((await picture.getAttribute('src')) ?? '');
    expect(await source()).toContain('data-link-type="dependency"');

    await codeLines(vscode).filter({ hasText: 'class B' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type('illing');
    await expect.poll(source).toContain('Billing');
  });
});

test.describe('シーケンス図', () => {
  test.use({ content: uml("' 残す", 'A -> B : 頼む') });
  // @verifies SPEC-SYNC-001 SPEC-SEQ-008 SPEC-SEQ-013
  test('ST-VSCODE-11 シーケンス図を変えると文書が変わり、保存できる', async ({ vscode }) => {
    const { page, diagram, saved } = vscode;
    await vscode.waitForDiagram();
    const actions = diagram.getByRole('toolbar', { name: 'Selection tools' });
    await diagram.locator('[data-message="m0"] text').click();
    await actions.getByRole('combobox', { name: 'Arrow kind' }).selectOption('Dashed -->');
    await expect(codeLines(vscode).filter({ hasText: 'A --> B : 頼む' })).toBeVisible();
    await diagram.locator('[data-participant="B"]').click();
    await actions.getByRole('combobox', { name: 'Participant kind' }).selectOption('Person');
    await page.keyboard.press('Control+s');
    await expect.poll(saved).toBe(uml('participant A', 'actor B', "' 残す", 'A --> B : 頼む'));
    await expect(page.locator('.tab.dirty')).toHaveCount(0);
  });
});

test.describe('暗いテーマ', () => {
  test.use({ settings: { 'workbench.colorTheme': 'Default Dark Modern' } });
  // @verifies SPEC-VIEW-011
  test('ST-VSCODE-12 テーマに合わせた配色で開き、切り替えるとすぐに変わる', async ({ vscode }) => {
    const { page, diagram } = vscode;
    await vscode.waitForDiagram();
    const body = diagram.locator('body');
    await expect(body).toHaveCSS('background-color', 'rgb(31, 31, 31)');
    await page.keyboard.press('F1');
    await page.keyboard.type('Toggle between Light/Dark Themes');
    await page.keyboard.press('Enter');
    await expect(body).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(node(vscode, 'A')).toBeVisible();
    await expect(page.locator('.tab.dirty')).toHaveCount(0);
  });
});

test.describe('暗いテーマで、明暗を切り替えるボタン', () => {
  test.use({ settings: { 'workbench.colorTheme': 'Default Dark Modern' } });
  // @verifies SPEC-VIEW-016
  test('ST-VSCODE-16 ボタンで図だけの明暗が変わって設定に残り、戻すとテーマに合わせる', async ({
    vscode,
  }) => {
    const { page, diagram, savedSettings } = vscode;
    await vscode.waitForDiagram();
    const body = diagram.locator('body');
    const button = diagram.getByRole('button', { name: 'Switch between light and dark' });
    const saved = () => savedSettings()['canvextPlantuml.theme'];
    await button.click();
    await expect(body).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect.poll(saved).toBe('light');
    await button.click();
    await expect(body).toHaveCSS('background-color', 'rgb(31, 31, 31)');
    await expect.poll(saved).not.toBe('light');
    await expect(page.locator('.tab.dirty')).toHaveCount(0);
  });
});

test.describe('更新した直後で、VS Code が配色の設定項目を知らないとき', () => {
  test.use({
    settings: { 'workbench.colorTheme': 'Default Dark Modern' },
    lacksThemeSetting: true,
  });
  // @verifies SPEC-VIEW-017
  test('ST-VSCODE-19 ボタンで図の明暗はその場で変わり、案内のボタンで再読み込みできる', async ({
    vscode,
  }) => {
    const { page, diagram } = vscode;
    const [white, dark] = ['rgb(255, 255, 255)', 'rgb(31, 31, 31)'];
    await vscode.waitForDiagram();
    const body = diagram.locator('body');
    const button = diagram.getByRole('button', { name: 'Switch between light and dark' });
    await button.click();
    await expect(body).toHaveCSS('background-color', white);
    await button.click();
    await expect(body).toHaveCSS('background-color', dark);
    await button.click();
    await expect(body).toHaveCSS('background-color', white);

    // 閉じて開き直しても、選んだ配色のまま
    await tabs(vscode).filter({ hasText: 'Diagram: ' }).click({ button: 'middle' });
    await expect(tabs(vscode)).toHaveCount(1);
    await page.getByRole('button', { name: 'Open Diagram Editor to the Side' }).click();
    await vscode.waitForDiagram();
    await expect(body).toHaveCSS('background-color', white);

    // 再読み込みすると、覚えていた配色は消え、テーマに合わせて開く
    await page.getByRole('button', { name: 'Reload Window' }).first().click();
    await expect(body).toHaveCSS('background-color', dark, { timeout: 45_000 });
  });
});

test.describe('ワークスペースで配色を決めているとき', () => {
  test.use({
    settings: { 'workbench.colorTheme': 'Default Dark Modern' },
    others: { '.vscode/settings.json': '{ "canvextPlantuml.theme": "light" }' },
  });
  // @verifies SPEC-VIEW-016
  test('ST-VSCODE-17 ボタンは、効いているワークスペースの設定を書き換える', async ({ vscode }) => {
    await vscode.waitForDiagram();
    const body = vscode.diagram.locator('body');
    await expect(body).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await vscode.diagram.getByRole('button', { name: 'Switch between light and dark' }).click();
    await expect(body).toHaveCSS('background-color', 'rgb(31, 31, 31)');
    expect(vscode.savedSettings()).not.toHaveProperty(['canvextPlantuml.theme']);
  });
});

test.describe('暗いテーマで、図だけ明るい配色', () => {
  test.use({
    settings: { 'workbench.colorTheme': 'Default Dark Modern', 'canvextPlantuml.theme': 'light' },
    others: { 'second.pu': uml('class Second') },
  });
  // @verifies SPEC-VIEW-015
  test('ST-VSCODE-15 設定で選んだ配色で開き、設定を変えるとすぐに変わる', async ({ vscode }) => {
    const { page, diagram, changeSettings } = vscode;
    const body = diagram.locator('body');
    const [white, dark] = ['rgb(255, 255, 255)', 'rgb(31, 31, 31)'];
    /** VS Code は、設定ファイルを続けて書き換えると、見落とすことがある。図に出るまで書き直す */
    const change = (theme: string, color: string) =>
      expect(async () => {
        changeSettings({ 'canvextPlantuml.theme': theme });
        await expect(body).toHaveCSS('background-color', color, { timeout: 3_000 });
      }).toPass({ timeout: 20_000 });
    await vscode.waitForDiagram();
    await expect(body).toHaveCSS('background-color', white);
    await change('auto', dark);
    await change('light', white);

    // 隠れている間に設定を変えても、見せたときに合っている
    await page.getByRole('treeitem', { name: 'second.pu' }).dblclick();
    await expect(node(vscode, 'Second')).toBeVisible({ timeout: 20_000 });
    await change('dark', dark);
    await tabs(vscode).filter({ hasText: 'Diagram: sample.puml' }).click();
    await expect(node(vscode, 'A')).toBeVisible({ timeout: 20_000 });
    await expect(body).toHaveCSS('background-color', dark);
    await expect(page.locator('.tab.dirty')).toHaveCount(0);
  });
});

test.describe('日本語の表示言語', () => {
  test.use({ language: 'ja' });
  // @verifies SPEC-LANG-001
  test('ST-VSCODE-18 図のタブの名前と、図の画面の文言が日本語になる', async ({ vscode }) => {
    await vscode.waitForDiagram();
    await expect(tabs(vscode)).toHaveText(['sample.puml', '図: sample.puml']);
    await expect(vscode.diagram.getByRole('button', { name: '＋ クラス' })).toBeVisible();
    await expect(vscode.diagram.locator('html')).toHaveAttribute('lang', 'ja');
  });
});

test.describe('長いファイル', () => {
  test.use({
    content: uml(
      'class A',
      ...Array.from({ length: 80 }, (_, i) => `' ${i}`),
      'class B',
      'A --> B',
    ),
  });
  // @verifies SPEC-SYNC-005 SPEC-SYNC-006 SPEC-SAFE-001
  test('ST-VSCODE-13 図で選ぶとその行を見せて強調し、カーソルを動かすと図で強調する', async ({
    vscode,
  }) => {
    const { page } = vscode;
    const line = (text: string) => codeLines(vscode).filter({ hasText: text });
    const mark = page.locator('.monaco-editor .view-overlays .cdr[class*="TextEditorDecoration"]');
    const selected = (id: string) => node(vscode, id).locator('.class-box.selected');
    await vscode.waitForDiagram();
    await line('class A').click();
    await expect(selected('A')).toBeVisible();
    await expect(mark).toHaveCount(0);
    await expect(line('class B')).toHaveCount(0);

    await node(vscode, 'B').locator('header').click();
    await expect(line('class B')).toBeVisible();
    await expect(mark).toHaveCount(1);
    const [row, box] = [await line('class B').boundingBox(), await mark.boundingBox()];
    expect(Math.abs((row?.y ?? 0) - (box?.y ?? 99))).toBeLessThan(3);

    // カーソルは、はじめの所に残っている
    await tabs(vscode).first().click();
    // フォーカスが移る前に打つと、キーが届かない
    await expect(page.locator('.monaco-editor.focused')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(line('class A')).toBeVisible();
    await expect(selected('A')).toBeVisible();
    await expect(mark).toHaveCount(0);
    await page.keyboard.press('Control+End');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(vscode.diagram.locator('.relation.selected')).toHaveCount(1);
    await expect(page.locator('.tab.dirty')).toHaveCount(0);
  });
});
