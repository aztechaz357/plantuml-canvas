import { test as base, expect, type Page } from '@playwright/test';
import { code, expectCode, focusCode, litLines, putCursor, readCode } from './code-pane.ts';

/** 画面のエラーと、React の警告が 1 つもないことも確かめる */
const test = base.extend<{ noErrors: undefined }>({
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
      });
      await page.goto('/');
      await use(undefined);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');
const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="n:${id}"]`);
const frame = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="p:${id}"]`);
const actions = (page: Page) => page.getByRole('toolbar', { name: '選んだものへの操作' });
const relationOf = (page: Page) => actions(page).getByRole('combobox', { name: '線の種類' });
const tools = (page: Page) => page.getByRole('toolbar', { name: '図への操作' });

/** はじめの見本を `source` に替え、`id` のクラスが図に出るまで待つ */
async function open(page: Page, source: string, id: string) {
  await code(page).fill(source);
  await expect(node(page, id)).toBeVisible();
  await expect(node(page, 'User')).toHaveCount(0);
  await fitView(page);
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}
const head = async (page: Page, id: string) => {
  const box = await node(page, id).boundingBox();
  if (!box) throw new Error(`${id} が見えない`);
  return { x: box.x + box.width / 2, y: box.y + 12 };
};
const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** 図の種類が変わると、左上に描いてから画面に収める。位置を測る前に、収まるのを待つ */
const fitted = (page: Page) =>
  expect(page.locator('.react-flow__viewport')).not.toHaveCSS(
    'transform',
    /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
  );

/** 描いた直後は「全体を表示」が効かないことがあるので、収まるのも待つ */
async function fitView(page: Page) {
  await page.getByRole('button', { name: '全体を表示' }).click();
  await fitted(page);
}

// @verifies SPEC-VIEW-001 SPEC-VIEW-002 SPEC-VIEW-003
test('ST-VIEW-01 クラス・メンバー・線・package を表示する', async ({ page }) => {
  await expect(page.locator('.class-box')).toHaveCount(5);
  await expect(node(page, 'User')).toContainText('+rename(name : String) : void');
  await expect(node(page, 'OrderRepository')).toContainText('«interface»');
  await expect(page.locator('.react-flow__edge')).toHaveCount(4);
  await expect(page.getByText('発注する', { exact: true })).toBeVisible();
  await expect(page.getByText('0..*', { exact: true })).toBeVisible();
  await expect(frame(page, 'domain')).toContainText('ドメイン');
  // 枠は、中のクラスを囲む
  const [outer, inner] = [
    await frame(page, 'domain').boundingBox(),
    await node(page, 'User').boundingBox(),
  ];
  expect(outer && inner && outer.x < inner.x && outer.y < inner.y).toBe(true);
});

// @verifies SPEC-VIEW-003 SPEC-VIEW-005
test('ST-VIEW-11 package の名前を、枠の左上のタブに収める', async ({ page }) => {
  const long = 'とても長い名前の'.repeat(8);
  await open(
    page,
    uml('package P {', 'class A', '}', `package "${long}" as L {`, 'class B', '}'),
    'B',
  );
  const widths = async (id: string) => {
    const [outer, tab, body] = await Promise.all(
      ['.package-box', '.package-box > header', '.package-body'].map((s) =>
        frame(page, id).locator(s).boundingBox(),
      ),
    );
    if (!outer || !tab || !body) throw new Error(`${id} の枠が見えない`);
    // タブは左上にあり、枠の本体のすぐ上に付く
    expect(tab.x).toBeCloseTo(outer.x, 0);
    expect(tab.y).toBeCloseTo(outer.y, 0);
    expect(tab.y + tab.height).toBeCloseTo(body.y, 0);
    expect(tab.x + tab.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
    return { outer: outer.width, tab: tab.width };
  };
  const short = await widths('P');
  expect(short.tab).toBeLessThan(short.outer / 2);
  const full = await widths('L');
  expect(full.tab).toBeCloseTo(full.outer, 0);

  // 名前を書き換える欄も、枠に収まる
  await frame(page, 'P').locator('header').dblclick();
  await expect(page.getByRole('textbox', { name: 'package の名前' })).toBeVisible();
  await widths('P');
});

// @verifies SPEC-VIEW-005
test('ST-VIEW-02 文字が、箱からはみ出さない', async ({ page }) => {
  const overflows = await page.locator('.member span, .class-box strong').evaluateAll(
    (all) =>
      all.filter((e) => {
        const box = e.closest('.class-box')?.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(e);
        const text = range.getBoundingClientRect();
        return !box || text.right > box.right || text.left < box.left || text.bottom > box.bottom;
      }).length,
  );
  expect(overflows).toBe(0);
});

// @verifies SPEC-VIEW-018 SPEC-VIEW-005
test('ST-VIEW-12 属性と操作を分け、静的なメンバーに下線を引き、箱に収める', async ({ page }) => {
  const members = ['  +{abstract} run() : void', '  -{static} count : int', '  +stop()'];
  await open(page, uml('abstract class Job {', ...members, '}'), 'Job');
  const lists = node(page, 'Job').locator('ul');
  await expect(lists).toHaveText(['-count : int×', '+run() : void {abstract}×+stop()×']);
  await expect(node(page, 'Job').locator('u')).toHaveText(['count']);
  await expect(node(page, 'Job').getByText('+run()')).toHaveCSS('font-style', 'italic');
  const [box, last] = [
    await node(page, 'Job').boundingBox(),
    await lists.last().locator('li').last().boundingBox(),
  ];
  expect(box && last && last.y + last.height <= box.y + box.height).toBe(true);

  // 書き換える欄には、本文のまま出す
  await node(page, 'Job').getByText('count').dblclick();
  await expect(page.getByRole('textbox', { name: 'メンバー' })).toHaveValue(
    '-{static} count : int',
  );
});

// @verifies SPEC-SEQ-020 SPEC-STATE-015 SPEC-ACT-014 SPEC-COMP-015
test('ST-VIEW-13 どの図も、UML の形で描く', async ({ page }) => {
  await code(page).fill(uml('A -> B : x', 'alt y', 'B --> A', 'end'));
  for (const box of ['.participant rect:not(.hit)', '.frame rect'])
    expect(await page.locator(box).first().getAttribute('rx')).toBeNull();

  await code(page).fill(uml('[*] --> S', 'S --> [*]'));
  await expect(page.locator('.transition .arrow').first()).toHaveCSS('fill', 'none');

  await code(page).fill(uml('start', 'if (q) then (はい)', ':A;', 'endif', 'stop'));
  await expect(page.locator('.wire .head').first()).toHaveCSS('fill', 'none');
  await expect(page.locator('.wire text')).toHaveText(['[はい]']);
  // ひし形の角は 4 つ
  expect((await page.locator('.test path').getAttribute('d'))?.match(/L/g)).toHaveLength(3);

  await code(page).fill(uml('package "名前" as P {', '[C]', '}', '[D] ..> C'));
  await expect(page.locator('.component-link .head')).toHaveCSS('fill', 'none');
  const place = async (selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`${selector} が見えない`);
    return box;
  };
  const [tab, name] = [
    await place('.component-package .detail'),
    await place('.component-package strong > div'),
  ];
  // 名前は、タブの下の線より上にある
  expect(name.y + name.height).toBeLessThanOrEqual(tab.y + 1);
  expect(tab.width).toBeLessThan((await place('.component-package')).width);
});

// @verifies SPEC-EDIT-001 SPEC-EDIT-002 SPEC-EDIT-003
test('ST-EDIT-01 クラスを足して名前を付け、メンバーを足し、変え、消す', async ({ page }) => {
  await open(page, uml('class A'), 'A');
  await tools(page).getByRole('button', { name: '＋ インターフェース' }).click();
  await page.getByRole('textbox', { name: 'クラスの名前' }).fill('顧客 台帳');
  await page.keyboard.press('Enter');
  await expectCode(page).toBe(uml('class A', 'interface "顧客 台帳"'));

  await actions(page).getByRole('button', { name: 'メソッドを足す' }).click();
  await page.getByRole('textbox', { name: '新しいメソッド' }).fill('+find()');
  await page.keyboard.press('Enter');
  await expectCode(page).toBe(uml('class A', 'interface "顧客 台帳" {', '  +find()', '}'));

  await node(page, '顧客 台帳').getByText('+find()').dblclick();
  await page.getByRole('textbox', { name: 'メンバー' }).fill('+find(id)');
  await page.keyboard.press('Enter');
  await expectCode(page).toMatch(/\+find\(id\)/);

  await node(page, '顧客 台帳').getByText('+find(id)').hover();
  await page.getByRole('button', { name: '+find(id) を消す' }).click();
  await expectCode(page).toBe(uml('class A', 'interface "顧客 台帳" {', '}'));
});

// @verifies SPEC-EDIT-003
test('ST-EDIT-14 属性とメソッドを、別のボタンから足す', async ({ page }) => {
  await open(page, uml('class A', 'enum Color'), 'A');
  await node(page, 'A').click({ position: { x: 20, y: 10 } });
  await actions(page).getByRole('button', { name: '属性を足す' }).click();
  await page.getByRole('textbox', { name: '新しい属性' }).fill('-id : int');
  await page.keyboard.press('Enter');
  await actions(page).getByRole('button', { name: 'メソッドを足す' }).click();
  const field = page.getByRole('textbox', { name: '新しいメソッド' });
  await expect(field).toHaveAttribute('placeholder', '+name() : void');
  // かっこを書かなくても、メソッドになる
  await field.fill('+logout : void');
  await page.keyboard.press('Enter');
  await expectCode(page).toBe(
    uml('class A {', '  -id : int', '  +logout() : void', '}', 'enum Color'),
  );
  await expect(node(page, 'A').locator('ul')).toHaveText(['-id : int×', '+logout() : void×']);

  await node(page, 'Color').click({ position: { x: 20, y: 10 } });
  await expect(actions(page).getByRole('button', { name: '値を足す' })).toBeVisible();
  await expect(actions(page).getByRole('button', { name: 'メソッドを足す' })).toHaveCount(0);
});

// @verifies SPEC-EDIT-011 SPEC-HIST-001
test('ST-EDIT-07 enum と抽象クラスを足し、値を変え、種類を変えて、元に戻す', async ({ page }) => {
  await open(page, uml('class A'), 'A');
  await tools(page).getByRole('button', { name: '＋ enum' }).click();
  await page.getByRole('textbox', { name: 'クラスの名前' }).fill('Color');
  await page.keyboard.press('Enter');
  await actions(page).getByRole('button', { name: '値を足す' }).click();
  await page.getByRole('textbox', { name: '新しい値' }).fill('RED');
  await page.keyboard.press('Enter');
  const color = ['enum Color {', '  RED', '}'];
  await expectCode(page).toBe(uml('class A', ...color));
  await node(page, 'Color').getByText('RED').dblclick();
  await page.getByRole('textbox', { name: 'メンバー' }).fill('BLUE');
  await page.keyboard.press('Enter');
  color[1] = '  BLUE';
  await expectCode(page).toBe(uml('class A', ...color));

  await tools(page).getByRole('button', { name: '＋ 抽象クラス' }).click();
  await page.getByRole('textbox', { name: 'クラスの名前' }).fill('Base');
  await page.keyboard.press('Enter');
  await expectCode(page).toBe(uml('class A', ...color, 'abstract class Base'));
  await expect(node(page, 'Color')).toContainText('«enumeration»');
  await expect(node(page, 'Base')).not.toContainText('«');
  await expect(node(page, 'Base').locator('strong')).toHaveCSS('font-style', 'italic');

  const kind = actions(page).getByRole('combobox', { name: 'クラスの種類' });
  await expect(kind).toHaveValue('abstract');
  await kind.selectOption({ label: 'インターフェース' });
  await expectCode(page).toBe(uml('class A', ...color, 'interface Base'));
  await expect(node(page, 'Base')).toContainText('«interface»');
  await kind.selectOption({ label: 'クラス' });
  await expectCode(page).toBe(uml('class A', ...color, 'class Base'));
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(uml('class A', ...color, 'interface Base'));
});

// @verifies SPEC-HIST-003
test('ST-HIST-01 クラスや package を足して名前を付けた操作を、1 回で元に戻す', async ({ page }) => {
  const before = uml('class A', "' 残す");
  await open(page, before, 'A');
  const undo = async () => {
    await page.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('Control+z');
  };
  await tools(page).getByRole('button', { name: '＋ クラス' }).click();
  const field = page.getByRole('textbox', { name: 'クラスの名前' });
  await expect(field).toHaveValue('Class1');
  await field.fill('B');
  await field.press('Enter');
  await expectCode(page).toBe(uml('class A', "' 残す", 'class B'));
  await undo();
  await expectCode(page).toBe(before);
  await expect(node(page, 'B')).toHaveCount(0);

  await node(page, 'A').click();
  await actions(page).getByRole('button', { name: 'package で囲む' }).click();
  await page.getByRole('textbox', { name: 'package の名前' }).fill('P');
  await page.keyboard.press('Enter');
  await expectCode(page).toBe(uml('package P {', '  class A', '}', "' 残す"));
  await undo();
  await expectCode(page).toBe(before);

  await expect(frame(page, 'P')).toHaveCount(0);

  // 名前を付けずにやめたら、仮の名前で残る
  await tools(page).getByRole('button', { name: '＋ クラス' }).click();
  await field.press('Escape');
  await expectCode(page).toBe(uml('class A', "' 残す", 'class Class1'));
  await undo();
  await expectCode(page).toBe(before);
});

// @verifies SPEC-EDIT-004 SPEC-EDIT-005 SPEC-EDIT-007
test('ST-EDIT-02 ドラッグでつなぎ、種類とラベルを変え、消す', async ({ page }) => {
  await open(page, uml('class A', 'class B'), 'B');
  await node(page, 'A').hover();
  const handle = await node(page, 'A').locator('.react-flow__handle-right').boundingBox();
  if (!handle) throw new Error('つまみが見えない');
  await drag(page, { x: handle.x + 5, y: handle.y + 5 }, await head(page, 'B'));
  await expectCode(page).toBe(uml('class A', 'class B', 'A --> B'));

  await relationOf(page).selectOption({ label: '実装 ..|>' });
  await expectCode(page).toBe(uml('class A', 'class B', 'A ..|> B'));
  await expect(page.locator('.head-triangle')).toHaveCount(1);

  await actions(page).getByRole('button', { name: 'ラベル' }).click();
  await page.getByRole('textbox', { name: '線のラベル' }).fill('使う');
  await page.keyboard.press('Enter');
  await expectCode(page).toBe(uml('class A', 'class B', 'A ..|> B : 使う'));

  await page.keyboard.press('Delete');
  await expectCode(page).toBe(uml('class A', 'class B'));
});

// @verifies SPEC-EDIT-012 SPEC-SAFE-004 SPEC-HIST-001
test('ST-EDIT-08 宣言に書いた線の種類を変え、消し、元に戻す', async ({ page }) => {
  const others = ['class B', 'interface C'];
  const before = uml('class A extends B implements C {', '  +x', '}', ...others);
  await open(page, before, 'C');
  await page.locator('.react-flow__edge[data-id="A->B#0"]').focus();
  await page.keyboard.press('Enter');
  await expect(relationOf(page).getByRole('option')).toHaveText([/^継承/, /^実装/]);
  await expect(actions(page).getByRole('button', { name: 'ラベル' })).toHaveCount(0);

  await relationOf(page).selectOption({ label: '実装 ..|>' });
  const changed = uml('class A implements C, B {', '  +x', '}', ...others);
  await expectCode(page).toBe(changed);
  await expect(relationOf(page)).toHaveValue('realization');
  await page.keyboard.press('Delete');
  const removed = uml('class A implements C {', '  +x', '}', ...others);
  await expectCode(page).toBe(removed);
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(changed);
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(before);
});

// @verifies SPEC-EDIT-010 SPEC-HIST-001
test('ST-EDIT-06 6 種類の線を選んで引き、ほかの種類に変える', async ({ page }) => {
  const connected = (line: string) => uml('class A', 'class B', line);
  await open(page, uml('class A', 'class B'), 'B');
  await tools(page).getByLabel('つなぐ線').selectOption({ label: 'コンポジション *--' });
  await node(page, 'A').hover();
  const handle = await node(page, 'A').locator('.react-flow__handle-right').boundingBox();
  if (!handle) throw new Error('つまみが見えない');
  await drag(page, { x: handle.x + 5, y: handle.y + 5 }, await head(page, 'B'));
  await expectCode(page).toBe(connected('A *-- B'));
  await expect(page.locator('.head-diamond')).toHaveCount(1);
  for (const [label, line] of [
    ['集約 o--', 'A o-- B'],
    ['依存 ..>', 'A ..> B'],
    ['関連 -->', 'A --> B'],
    ['継承 --|>', 'A --|> B'],
    ['実装 ..|>', 'A ..|> B'],
    ['コンポジション *--', 'A *-- B'],
  ] as const) {
    await relationOf(page).selectOption({ label });
    await expectCode(page).toBe(connected(line));
  }
  // 種類を選ぶ欄にいても、元に戻せる
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(connected('A ..|> B'));
});

// @verifies SPEC-VIEW-005
test('ST-VIEW-09 線を選んだときの欄が、クラスの箱に隠れない', async ({ page }) => {
  await open(page, uml('left to right direction', 'class A', 'class B', 'A --> B : x'), 'B');
  await page.locator('.edge-label').click();
  await expect(actions(page)).toBeVisible();
  const isShown = await actions(page).evaluate((bar) => {
    const { left, right, bottom } = bar.getBoundingClientRect();
    return [left + 4, right - 4].every((x) =>
      bar.contains(document.elementFromPoint(x, bottom - 4)),
    );
  });
  expect(isShown).toBe(true);
});

// @verifies SPEC-MOVE-002 SPEC-HIST-001
test('ST-MOVE-01 ドラッグした位置が本文に入り、Ctrl+Z で戻る', async ({ page }) => {
  const source = uml('class A', 'class B', 'A --> B');
  await open(page, source, 'B');
  const from = await head(page, 'A');
  await drag(page, from, { x: from.x + 60, y: from.y + 40 });
  await expectCode(page).toMatch(/' @canvas-pos A -?\d+ -?\d+\n$/);
  const moved = await head(page, 'A');
  expect(Math.round(moved.x - from.x)).toBe(60);
  expect(Math.round(moved.y - from.y)).toBe(40);

  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(source);
  await page.keyboard.press('Control+y');
  await expectCode(page).toMatch(/@canvas-pos A/);
  await tools(page).getByRole('button', { name: '自動配置に戻す' }).click();
  await expectCode(page).toBe(source);
});

// @verifies SPEC-MOVE-003
test('ST-MOVE-02 package を動かすと、中のクラスも一緒に動く', async ({ page }) => {
  await open(page, uml('package P {', 'class A', 'class B', '}', 'class C'), 'C');
  const [a, b, c] = [await head(page, 'A'), await head(page, 'B'), await head(page, 'C')];
  const box = await frame(page, 'P').boundingBox();
  if (!box) throw new Error('枠が見えない');
  await drag(page, { x: box.x + 30, y: box.y + 12 }, { x: box.x + 80, y: box.y + 62 });
  await expectCode(page).toMatch(/@canvas-pos A .*\n' @canvas-pos B .*\n$/);
  await nextFrame(page);
  expect(Math.round((await head(page, 'A')).x - a.x)).toBe(50);
  expect(Math.round((await head(page, 'B')).y - b.y)).toBe(50);
  expect(await head(page, 'C')).toEqual(c);
});

// @verifies SPEC-EDIT-006
test('ST-EDIT-03 選んだクラスを package で囲み、出し入れし、囲みだけを消す', async ({ page }) => {
  await open(page, uml('class A', 'class B', 'A --> B'), 'B');
  await node(page, 'A').click({ position: { x: 20, y: 10 } });
  await node(page, 'B').click({ position: { x: 20, y: 10 }, modifiers: ['Shift'] });
  await expect(actions(page)).toContainText('2 個のクラス');
  await actions(page).getByRole('button', { name: 'package で囲む' }).click();
  await page.getByRole('textbox', { name: 'package の名前' }).fill('枠');
  await page.keyboard.press('Enter');
  await expectCode(page).toBe(uml('package 枠 {', '  class A', '  class B', '}', 'A --> B'));

  await node(page, 'B').click({ position: { x: 20, y: 10 } });
  await actions(page)
    .getByRole('combobox', { name: '入れる package' })
    .selectOption('package の外');
  await expectCode(page).toBe(uml('class B', 'package 枠 {', '  class A', '}', 'A --> B'));

  await frame(page, '枠').click({ position: { x: 20, y: 10 } });
  const remove = actions(page).getByRole('button', { name: '囲みだけ消す' });
  await expect(remove).toHaveAttribute('title', '中のものは残ります');
  await remove.click();
  await expectCode(page).toBe(uml('class B', 'class A', 'A --> B'));
});

// @verifies SPEC-EDIT-006 SPEC-COMP-017 SPEC-STATE-016 SPEC-ACT-015
test('ST-EDIT-15 どの図の囲みも、囲みだけでも、中身ごとでも消せる', async ({ page }) => {
  const at = { position: { x: 12, y: 8 } };
  const cases = [
    [['package P {', '  class A', '}', 'class B'], () => frame(page, 'P').click(at)],
    [['package P {', '  [A]', '}', '[B]'], () => part(page, 'P').click(at)],
    [['state P {', '  state A', '}', 'state B'], () => stateBox(page, 'P').click(at)],
    [
      ['partition P {', '  :A;', '}', ':B;'],
      () => page.getByRole('button', { name: '囲み P' }).click(at),
    ],
  ] as const;
  for (const [lines, choose] of cases) {
    const [, inside, , after] = lines;
    await code(page).fill(uml(...lines));
    await choose();
    await actions(page).getByRole('button', { name: '囲みだけ消す' }).click();
    await expectCode(page).toBe(uml(inside.trim(), after));
    await page.keyboard.press('Control+z');
    await expectCode(page).toBe(uml(...lines));
    await choose();
    await expect(actions(page).getByRole('button', { name: '中身ごと消す' })).toBeVisible();
    await page.keyboard.press('Delete');
    await expectCode(page).toBe(uml(after));
  }

  // 囲みにつながる線があると、断る
  await code(page).fill(uml('node P {', '  [A]', '}', '[B] --> P'));
  await part(page, 'P').click(at);
  await actions(page).getByRole('button', { name: '囲みだけ消す' }).click();
  await expect(page.getByRole('status')).toContainText('5 行目の線');
});

// @verifies SPEC-VIEW-007
test('ST-VIEW-03 書きかけの間は図を残して操作を止め、直すと続けられる', async ({ page }) => {
  await open(page, uml('class A'), 'A');
  await code(page).fill('@startuml\nclass A {\n');
  await expect(page.getByRole('alert')).toContainText('2 行目');
  await expect(node(page, 'A')).toBeVisible();
  await expect(tools(page).getByRole('button', { name: '＋ クラス' })).toBeDisabled();
  await code(page).fill(uml('class A', 'class B'));
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(node(page, 'B')).toBeVisible();
});

// @verifies SPEC-VIEW-009
test('ST-VIEW-04 ほかの種類の図は、図にせず、理由を出す', async ({ page }) => {
  await code(page).fill('@startmindmap\n* A\n@endmindmap\n');
  await expect(page.getByRole('alert')).toContainText('状態遷移図・コンポーネント図だけ');
  await expect(tools(page).getByRole('button', { name: '＋ クラス' })).toBeDisabled();
});

// @verifies SPEC-SEQ-001 SPEC-SEQ-002 SPEC-SEQ-003 SPEC-SEQ-004 SPEC-SEQ-005 SPEC-VIEW-010
test('ST-SEQ-01 シーケンス図を表示し、本文に合わせて変え、クラス図にも戻る', async ({ page }) => {
  const participants = page.locator('.participant');
  await code(page).fill(
    uml(
      'actor 利用者',
      '利用者 -> Api : 頼む',
      '== 後半 ==',
      'Api --> 利用者 : 返す',
      'Api -> Api',
    ),
  );
  await expect(participants).toHaveText(['利用者', 'Api']);
  await expect(tools(page)).toContainText('参加者');
  await expect(page.locator('.message')).toHaveCount(3);
  await expect(page.locator('.message').first()).toHaveText('頼む');
  await expect(page.getByText('後半', { exact: true })).toBeVisible();
  await expect(page.getByText('図に出していない行')).toHaveCount(0);
  // 画面に収まる
  const pane = await page.locator('.react-flow').boundingBox();
  const sheet = await page.locator('svg.sequence').boundingBox();
  expect(pane && sheet && sheet.x >= pane.x && sheet.y >= pane.y).toBe(true);

  await code(page).fill(uml('A -> B : x', 'alt 条件', 'B -> C', 'end', 'C -'));
  await expect(participants).toHaveText(['A', 'B', 'C']);
  await expect(page.locator('.frame')).toHaveText('alt[条件]');
  await expect(page.locator('footer')).toContainText('読めない行（6 行目）');
  await code(page).fill(uml('class A'));
  await expect(node(page, 'A')).toBeVisible();
  await expect(participants).toHaveCount(0);
});

// @verifies SPEC-SEQ-007 SPEC-SEQ-010 SPEC-SEQ-011 SPEC-SEQ-012
test('ST-SEQ-02 活性・枠・メモ・囲みを、文がはみ出さずに表示する', async ({ page }) => {
  await code(page).fill(
    uml(
      ...['box 社内', 'participant A', 'end box', 'A -> B ++ : 頼む', 'note left : 左のメモ'],
      ...['alt とても長い条件の文です', 'B -> C ** : 作る', 'else 別の条件', 'B -> C !!', 'end'],
      ...['return 済', 'hnote over A, B : 2 人にかかる', 'ref over B', '別の図', 'end ref'],
    ),
  );
  await expect(page.locator('.box')).toHaveText('社内');
  await expect(page.locator('.frame')).toHaveText('alt[とても長い条件の文です][別の条件]');
  await expect(page.locator('.note')).toHaveText(['左のメモ', '2 人にかかる', 'ref別の図']);
  await expect(page.locator('.bar-active')).toHaveCount(1);
  await expect(page.locator('.destroy')).toHaveCount(1);
  await expect(page.getByText('図に出していない行')).toHaveCount(0);
  // 文が、自分の枠やメモの中に収まる
  const overflows = await page.locator('.frame, .note, .box, .participant').evaluateAll((all) =>
    all.flatMap((group) => {
      const outer = group.querySelector('rect, path:not(.icon)')?.getBoundingClientRect();
      return [...group.querySelectorAll('text')].flatMap((text) => {
        const inner = text.getBoundingClientRect();
        const isInside =
          outer &&
          inner.left >= outer.left - 1 &&
          inner.right <= outer.right + 1 &&
          inner.top >= outer.top - 1 &&
          inner.bottom <= outer.bottom + 1;
        return isInside ? [] : [text.textContent];
      });
    }),
  );
  expect(overflows).toEqual([]);
});

const person = (page: Page, id: string) => page.locator(`[data-participant="${id}"]`);
const message = (page: Page, id: string) => page.locator(`[data-message="${id}"]`);
/** `id` の縦の線の上で、`message` から `down` だけ下の所 */
async function onLine(page: Page, id: string, from: string, down: number) {
  const line = await page.locator(`[data-lifeline="${id}"]`).boundingBox();
  const at = await message(page, from).locator('.line').boundingBox();
  if (!line || !at) throw new Error(`${id} か ${from} が見えない`);
  return { x: line.x + line.width / 2, y: at.y + down };
}

// @verifies SPEC-SEQ-008 SPEC-SEQ-015
test('ST-SEQ-03 参加者を足し、名前と種類を変え、消し、元に戻せる', async ({ page }) => {
  const before = uml("' 残す", 'A -> B : x', 'note over B : B のメモ');
  await code(page).fill(before);
  await tools(page).getByRole('button', { name: '＋ 参加者' }).click();
  const field = page.getByRole('textbox', { name: '参加者の名前' });
  await expect(field).toBeFocused();
  await field.fill('倉庫 係');
  await field.press('Enter');
  const added = ['participant A', 'participant B', 'participant "倉庫 係"', "' 残す"];
  await expectCode(page).toBe(uml(...added, 'A -> B : x', 'note over B : B のメモ'));

  await person(page, 'B').dblclick();
  await field.fill('A');
  await field.press('Enter');
  await expect(page.getByRole('status')).toContainText('A は、もうあります');
  await field.fill('窓口');
  await field.press('Enter');
  await expectCode(page).toBe(
    uml(...added.with(1, 'participant 窓口'), 'A -> 窓口 : x', 'note over 窓口 : B のメモ'),
  );
  await actions(page).getByRole('combobox', { name: '参加者の種類' }).selectOption('データベース');
  await expect(person(page, '窓口')).toHaveAttribute('data-shape', 'database');

  await page.keyboard.press('Delete');
  await expectCode(page).toBe(uml('participant A', 'participant "倉庫 係"', "' 残す"));
  await expect(actions(page)).toHaveCount(0);
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } });
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');
  await expectCode(page).toBe(before);
  await page.keyboard.press('Control+y');
  await expect(person(page, '倉庫 係')).toBeVisible();
});

// @verifies SPEC-SEQ-013 SPEC-SEQ-014 SPEC-SEQ-016
test('ST-SEQ-04 線から線へのドラッグでメッセージを足し、変え、消せる', async ({ page }) => {
  await code(page).fill(
    uml('A -> B : 一', "' 二の前", 'B -> C : 二', 'C -> A ++ : 三', 'return 四'),
  );
  await expect(message(page, 'm3')).toBeVisible();
  await drag(page, await onLine(page, 'C', 'm0', 14), await onLine(page, 'A', 'm0', 14));
  const field = page.getByRole('textbox', { name: 'メッセージの文' });
  await expect(field).toBeFocused();
  await field.fill('間');
  await field.press('Enter');
  const rest = ["' 二の前", 'B -> C : 二', 'C -> A ++ : 三', 'return 四'];
  await expectCode(page).toBe(uml('A -> B : 一', 'C -> A : 間', ...rest));

  const kind = actions(page).getByRole('combobox', { name: '矢印の種類' });
  await kind.selectOption('届かない ->x');
  await expectCode(page).toBe(uml('A -> B : 一', 'C ->x A : 間', ...rest));
  await actions(page).getByRole('button', { name: '消す' }).click();
  await expectCode(page).toBe(uml('A -> B : 一', ...rest));

  // 始めた活性を後で終えているので、消せない
  await message(page, 'm2').locator('text').click();
  await page.keyboard.press('Delete');
  await expect(page.getByRole('status')).toContainText('6 行目');
  // return は、矢印の種類を変えられない
  await message(page, 'm3').locator('text').click();
  await expect(kind).toHaveCount(0);
  await page.keyboard.press('F2');
  await field.fill('済み');
  await field.press('Enter');
  await expectCode(page).toBe(uml('A -> B : 一', ...rest.with(3, 'return 済み')));

  // 自分へ。動かさずに離すと、何も足さない
  const start = await onLine(page, 'B', 'm0', 14);
  await page.mouse.click(start.x, start.y);
  await expect(field).toHaveCount(0);
  await drag(page, start, { x: start.x, y: start.y + 8 });
  await expect(field).toBeFocused();
  await field.press('Escape');
  await expectCode(page).toBe(uml('A -> B : 一', 'B -> B', ...rest.with(3, 'return 済み')));
});

// @verifies SPEC-SEQ-009 SPEC-SEQ-018 SPEC-SEQ-019
test('ST-SEQ-06 ドラッグで並べ替え、枠を出入りするときは断り、元に戻せる', async ({ page }) => {
  const lines = ['actor A', 'participant B', 'participant C'];
  const talk = ['A -> B : 一', 'B -> C : 二', 'alt 条件', '  C -> A : 三', 'end'];
  const before = uml(...lines, ...talk);
  await code(page).fill(before);
  const center = async (part: 'participant' | 'message', id: string) => {
    const item = page.locator(`[data-${part}="${id}"]`);
    const box = await (part === 'message' ? item.locator('text') : item).boundingBox();
    if (!box) throw new Error(`${id} が見えない`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await expect(person(page, 'C')).toBeVisible();
  await fitted(page);
  const [a, c] = [await center('participant', 'A'), await center('participant', 'C')];
  await drag(page, a, { x: c.x + 20, y: a.y });
  const moved = uml('participant B', 'participant C', 'actor A', ...talk);
  await expectCode(page).toBe(moved);
  await expect(person(page, 'A')).toHaveAttribute('aria-pressed', 'true');

  // 途中でやめると、変わらない
  const second = await center('message', 'm1');
  await page.mouse.move(second.x, second.y);
  await page.mouse.down();
  await page.mouse.move(second.x, second.y - 60, { steps: 4 });
  await expect(page.locator('.mark')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.mark')).toHaveCount(0);
  await expectCode(page).toBe(moved);

  const first = await center('message', 'm0');
  await drag(page, second, { x: second.x, y: first.y - 4 });
  const swapped = [talk[1], talk[0], ...talk.slice(2)] as string[];
  const reordered = uml('participant B', 'participant C', 'actor A', ...swapped);
  await expectCode(page).toBe(reordered);
  await expect(message(page, 'm0')).toHaveAttribute('aria-pressed', 'true');

  await drag(page, await center('message', 'm2'), { x: second.x, y: first.y - 4 });
  await expect(page.getByRole('status')).toContainText('7 行目からの枠');
  await expectCode(page).toBe(reordered);
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(moved);
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(before);

  // マウスを使わずに。枠は丸ごと越える
  await expect(page.locator('.participant')).toHaveText(['A', 'B', 'C']);
  await person(page, 'C').focus();
  await page.keyboard.press('Enter');
  await actions(page).getByRole('button', { name: '左へ動かす' }).press('Enter');
  const sorted = ['actor A', 'participant C', 'participant B'];
  await expectCode(page).toBe(uml(...sorted, ...talk));
  await message(page, 'm1').focus();
  await page.keyboard.press('Enter');
  await actions(page).getByRole('button', { name: '下へ動かす' }).press('Enter');
  await expectCode(page).toBe(uml(...sorted, talk[0] ?? '', ...talk.slice(2), talk[1] ?? ''));
});

// @verifies SPEC-SEQ-008 SPEC-SEQ-014
test('ST-SEQ-05 マウスを使わずに、メッセージを足せる', async ({ page }) => {
  await code(page).fill(uml('A -> B : 一'));
  await person(page, 'B').focus();
  await page.keyboard.press('Enter');
  await expect(person(page, 'B')).toHaveAttribute('aria-pressed', 'true');
  await actions(page).getByRole('combobox', { name: 'メッセージを送る相手' }).selectOption('A へ');
  await page.keyboard.type('返事');
  await page.keyboard.press('Enter');
  await expectCode(page).toBe(uml('A -> B : 一', 'B -> A : 返事'));
});

// @verifies SPEC-SAFE-004
test('ST-EDIT-04 断られた名前は、理由を出して欄を残す', async ({ page }) => {
  await open(page, uml('class A', 'class B'), 'B');
  await node(page, 'A').locator('header').dblclick();
  const field = page.getByRole('textbox', { name: 'クラスの名前' });
  await field.fill('B');
  await field.press('Enter');
  await expect(page.getByRole('status')).toContainText('もう使われています');
  await expect(field).toBeVisible();
  await field.fill('C');
  await field.press('Enter');
  await expectCode(page).toBe(uml('class C', 'class B'));
});

// @verifies SPEC-VIEW-013 SPEC-VIEW-014 SPEC-MOVE-001
test('ST-VIEW-10 同じ名前のクラスを別々に表示し、別々に動かす', async ({ page }) => {
  const source = uml('package P {', 'class A extends B', '}', 'class B');
  await open(page, source, 'P.B');
  await expect(page.locator('.react-flow__node[data-id^="n:"]')).toHaveCount(3);
  await expect(node(page, 'P.B').locator('header')).toHaveText('B');
  await expect(page.locator('.react-flow__edge[data-id="A->P.B#0"]')).toHaveCount(1);

  const from = await head(page, 'B');
  await drag(page, from, { x: from.x + 40, y: from.y + 60 });
  await expectCode(page).toMatch(/' @canvas-pos B -?\d+ -?\d+\n$/);
  await expectCode(page).not.toMatch(/@canvas-pos P\.B/);
  await node(page, 'B').click({ position: { x: 20, y: 10 } });
  await expect(actions(page)).toContainText('同じ名前のクラス');
});

// @verifies SPEC-VIEW-004
test('ST-VIEW-05 表示だけのクラスは、理由を出す', async ({ page }) => {
  await open(page, uml('class A', 'annotation Mark'), 'Mark');
  await node(page, 'Mark').click({ position: { x: 20, y: 10 } });
  await expect(actions(page)).toContainText('abstract class・enum だけ');
  await node(page, 'Mark').dblclick({ position: { x: 20, y: 10 } });
  await expect(page.getByRole('status')).toContainText('abstract class・enum だけ');
});

// @verifies SPEC-EDIT-008
test('ST-EDIT-05 キーボードだけで、選んで名前を変え、消す', async ({ page }) => {
  await open(page, uml('class A', 'class B'), 'B');
  await node(page, 'A').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('F2');
  await page.getByRole('textbox', { name: 'クラスの名前' }).fill('X');
  await page.keyboard.press('Enter');
  await expectCode(page).toBe(uml('class X', 'class B'));
  await page.keyboard.press('Delete');
  await expectCode(page).toBe(uml('class B'));
});

// @verifies SPEC-SYNC-001
test('ST-VIEW-06 コードを続けて打っても、図が追いつく', async ({ page }) => {
  await open(page, uml('class A'), 'A');
  await code(page).fill('');
  await code(page).pressSequentially('@startuml\nclass A\nA --> Typed\n@enduml');
  await expect(node(page, 'Typed')).toBeVisible();
  await expectCode(page).toBe('@startuml\nclass A\nA --> Typed\n@enduml');
});

// @verifies SPEC-VIEW-005
test('ST-VIEW-07 多重度・ラベル・操作の欄が、互いに重ならない', async ({ page }) => {
  await page.locator('.edge-label', { hasText: '発注する' }).click();
  await expect(actions(page)).toBeVisible();
  const boxes = await Promise.all(
    [
      page.locator('.edge-label'),
      page.locator('.edge-end').nth(0),
      page.locator('.edge-end').nth(1),
      actions(page),
    ].map((l) => l.boundingBox()),
  );
  boxes.forEach((a, i) => {
    for (const b of boxes.slice(i + 1)) {
      if (!a || !b) throw new Error('見えない');
      const overlaps =
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      // 欄は、線の端の多重度には重なってよい
      if (i === 0) expect(overlaps).toBe(false);
    }
  });
});

// @verifies SPEC-MOVE-005 SPEC-VIEW-005
test('ST-MOVE-04 線とラベルが、間のクラスに隠れず、ドラッグの間もよける', async ({ page }) => {
  /** 線かラベルが、つないでいないクラスに重なる数 */
  const hidden = () =>
    page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.react-flow__node-class')].map((e) => ({
        id: (e as HTMLElement).dataset.id?.slice(2) ?? '',
        rect: e.getBoundingClientRect(),
      }));
      const labels = [...document.querySelectorAll('.edge-label, .edge-end')].filter((e) => {
        const r = e.getBoundingClientRect();
        return boxes.some(
          ({ rect: b }) =>
            r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top,
        );
      });
      const lines = [...document.querySelectorAll('.react-flow__edge')].filter((edge) => {
        const ends = edge.getAttribute('data-id')?.replace(/#.*/, '').split('->') ?? [];
        const path = edge.querySelector('.react-flow__edge-path') as SVGPathElement;
        const matrix = path.getScreenCTM() as DOMMatrix;
        const length = path.getTotalLength();
        return Array.from({ length: 200 }, (_, i) =>
          path.getPointAtLength((length * i) / 199).matrixTransform(matrix),
        ).some((p) =>
          boxes.some(
            ({ id, rect: b }) =>
              !ends.includes(id) && p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom,
          ),
        );
      });
      return { labels: labels.length, lines: lines.length };
    });
  const lines = ['A --> B', 'B --> C', 'A "1" --> "0..*" C : 飛び越える'];
  await open(page, uml('class A', 'class B', 'class C', ...lines), 'C');
  await expect(page.locator('.edge-label')).toBeVisible();
  expect(await hidden()).toEqual({ labels: 0, lines: 0 });

  const from = await head(page, 'B');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const x of [20, 50, 90, 60, 0, -60, -120]) {
    await page.mouse.move(from.x + x, from.y, { steps: 3 });
    await nextFrame(page);
    expect(await hidden(), `${x}`).toEqual({ labels: 0, lines: 0 });
  }
  await page.mouse.up();
  await expectCode(page).toMatch(/' @canvas-pos B /);
  expect(await hidden()).toEqual({ labels: 0, lines: 0 });
});

// @verifies SPEC-VIEW-005
test('ST-VIEW-08 狭い画面でも、操作の欄がはみ出さない', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  await fitView(page);
  for (const target of [node(page, 'User'), node(page, 'OrderRepository'), frame(page, 'domain')]) {
    await target.click({ position: { x: 12, y: 8 } });
    const [bar, pane] = [
      await actions(page).boundingBox(),
      await page.locator('.react-flow').boundingBox(),
    ];
    if (!bar || !pane) throw new Error('見えない');
    expect(bar.x).toBeGreaterThanOrEqual(pane.x);
    expect(bar.x + bar.width).toBeLessThanOrEqual(pane.x + pane.width);
    await page.keyboard.press('Escape');
  }
});

// @verifies SPEC-HIST-002
test('ST-SAVE-01 Ctrl+S は、VS Code に直接は渡さず、書き換えと同じ順番の列に並べる', async ({
  page,
}) => {
  // VS Code は、画面の中のキーを自分でも受け取る。書き換えが届く前に保存されないように、ここで止める
  await page.evaluate(() => {
    window.addEventListener('keydown', (e) => {
      if (e.key.toLowerCase() === 's') document.title += e.shiftKey ? '[S]' : '[s]';
    });
    document.title = '';
  });
  await node(page, 'User').click({ position: { x: 20, y: 10 } });
  await page.keyboard.press('Control+s');
  await page.keyboard.press('Control+Shift+S');
  await expect(page).toHaveTitle('[S]');
});

// @verifies SPEC-STATE-001 SPEC-STATE-002 SPEC-STATE-003 SPEC-STATE-004 SPEC-STATE-005 SPEC-STATE-006
test('ST-STATE-01 状態遷移図を表示し、本文に合わせて変え、ほかの図にも戻る', async ({ page }) => {
  await code(page).fill(
    uml(
      ...[
        '[*] --> A : 始める',
        'state "長い名前の状態" as A : 説明の文です',
        'state X {',
        '[*] --> B',
      ],
      ...['--', 'state C', '}', 'A --> X', 'A -[dashed]-> A : 自分', 'state c <<choice>>'],
      ...['X --> c', 'c --> [*]', 'c --> X[H]', 'floating note : メモ'],
    ),
  );
  const states = page.locator('.state-node');
  await expect(page.locator('.state-state')).toHaveText([
    ...['長い名前の状態説明の文です', 'X', 'B', 'C'],
  ]);
  await expect(page.locator('.state-start')).toHaveCount(2);
  await expect(page.locator('.state-end')).toHaveCount(1);
  await expect(page.locator('.state-choice')).toHaveCount(1);
  await expect(page.locator('.state-history')).toHaveText('H');
  await expect(page.locator('.split')).toHaveCount(1);
  await expect(page.locator('.transition')).toHaveCount(7);
  await expect(page.locator('.transition-label')).toHaveText(['始める', '自分']);
  await expect(page.locator('footer')).toContainText('メモ（15 行目）');
  // 文が、箱からはみ出さない
  const overflows = await states.evaluateAll((all) =>
    all.flatMap((node) => {
      const outer = node.getBoundingClientRect();
      return [...node.querySelectorAll('strong > div, .descriptions > div')].flatMap((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const inner = range.getBoundingClientRect();
        const isInside =
          inner.left >= outer.left &&
          inner.right <= outer.right &&
          inner.top >= outer.top &&
          inner.bottom <= outer.bottom + 1;
        return isInside ? [] : [e.textContent];
      });
    }),
  );
  expect(overflows).toEqual([]);

  await code(page).fill(uml('[*] --> A', 'A --'));
  await expect(page.locator('.state-state')).toHaveText(['A']);
  await expect(page.locator('footer')).toContainText('読めない行（3 行目）');
  await code(page).fill(uml('A -> B'));
  await expect(page.locator('.participant')).toHaveCount(2);
  await expect(states).toHaveCount(0);
  await code(page).fill(uml('class A'));
  await expect(node(page, 'A')).toBeVisible();
});

const stateBox = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
/** 状態の下のつまみから、別の状態へ線を引く */
async function link(page: Page, from: string, to: string) {
  const handle = await stateBox(page, from).locator('.react-flow__handle-bottom').boundingBox();
  const target = await stateBox(page, to).boundingBox();
  if (!handle || !target) throw new Error('状態が見えない');
  await drag(
    page,
    { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 },
    { x: target.x + target.width / 2, y: target.y + target.height / 2 },
  );
}

// @verifies SPEC-STATE-008 SPEC-STATE-010 SPEC-STATE-013 SPEC-HIST-001
test('ST-STATE-02 状態を足し、名前を変え、消し、元に戻せる', async ({ page }) => {
  const before = uml("' 残す", '[*] --> A : x', 'A : 説明', 'state X {', '  state B', '}');
  await code(page).fill(before);
  await expect(stateBox(page, 'X')).toBeVisible();
  const field = page.getByRole('textbox', { name: '状態の名前' });
  await tools(page).getByRole('button', { name: '＋ 状態' }).click();
  await expect(field).toBeFocused();
  await field.fill('待ち');
  await field.press('Enter');
  const added = before.replace('@enduml', 'state 待ち\n@enduml');
  await expectCode(page).toBe(added);
  await expect(actions(page)).toContainText('待ち');

  await stateBox(page, 'A').dblclick();
  await field.fill('B');
  await field.press('Enter');
  await expect(page.getByRole('status')).toContainText('B は、もうあります');
  await field.fill('受付');
  await field.press('Enter');
  const renamed = added.replace('--> A', '--> 受付').replace('A : 説明', '受付 : 説明');
  await expectCode(page).toBe(renamed);

  // 囲む状態は、見出しを押して選ぶ
  await stateBox(page, 'X').click({ position: { x: 12, y: 8 } });
  await actions(page).getByRole('button', { name: '中に足す' }).click();
  await field.press('Escape');
  const inner = renamed.replace('  state B\n', '  state B\n  state 状態1\n');
  await expectCode(page).toBe(inner);

  await stateBox(page, '受付').click();
  await page.keyboard.press('Delete');
  const removed = uml("' 残す", 'state X {', '  state B', '  state 状態1', '}', 'state 待ち');
  await expectCode(page).toBe(removed);
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(inner);
  await page.keyboard.press('Control+y');
  await expectCode(page).toBe(removed);

  // 囲む状態を消すと、中の状態も消える
  await stateBox(page, '待ち').click();
  await expect(actions(page).getByRole('button', { name: '消す', exact: true })).toBeVisible();
  await stateBox(page, 'X').click({ position: { x: 12, y: 8 } });
  await actions(page).getByRole('button', { name: '中身ごと消す' }).click();
  await expectCode(page).toBe(uml("' 残す", 'state 待ち'));
});

// @verifies SPEC-STATE-011 SPEC-STATE-012 SPEC-STATE-013
test('ST-STATE-03 ドラッグで遷移を足し、文を変え、消せる', async ({ page }) => {
  const lines = ['[*] --> A', 'A --> B', 'B --> [*]', 'state C', 'note on link : x'];
  await code(page).fill(uml(...lines.slice(0, 4)));
  await expect(stateBox(page, 'C')).toBeVisible();
  const field = page.getByRole('textbox', { name: '遷移の文' });
  await link(page, 'B', 'A');
  await expect(field).toBeFocused();
  await field.fill('やり直す');
  await field.press('Enter');
  const linked = [...lines.slice(0, 4), 'B --> A : やり直す'];
  await expectCode(page).toBe(uml(...linked));

  // 開始と終了にもつなげる
  await link(page, '#0#start', 'C');
  await expectCode(page).toBe(uml(...linked, '[*] --> C'));
  await link(page, 'C', '#0#end');
  await expectCode(page).toBe(uml(...linked, '[*] --> C', 'C --> [*]'));
  await page.keyboard.press('Delete');
  await expectCode(page).toBe(uml(...linked, '[*] --> C'));
  await link(page, 'C', '#0#start');
  await expect(page.getByRole('status')).toContainText('開始に入る遷移は書けません');

  await page.locator('.transition-label', { hasText: 'やり直す' }).dblclick();
  await field.fill('');
  await field.press('Enter');
  await expectCode(page).toBe(uml(...lines.slice(0, 4), 'B --> A', '[*] --> C'));

  // 図に終了がなくても、選んだ状態の欄からつなげる
  await code(page).fill(uml('state A', 'state B'));
  await expect(page.locator('.state-end')).toHaveCount(0);
  await stateBox(page, 'A').click();
  await actions(page).getByRole('combobox', { name: '遷移の先' }).selectOption('終了 [*]');
  // 足した線の操作の欄を閉じる
  await page.keyboard.press('Escape');
  await stateBox(page, 'A').click();
  await actions(page).getByRole('button', { name: '開始からつなぐ' }).click();
  await expectCode(page).toBe(uml('state A', 'state B', 'A --> [*]', '[*] --> A'));

  // 安全に消せないときは、行番号を出して断る
  await code(page).fill(uml('A --> B', 'state A', 'remove A'));
  await expect(page.locator('footer')).toContainText('そのほか（4 行目）');
  await stateBox(page, 'A').click();
  await actions(page).getByRole('button', { name: '消す' }).click();
  await expect(page.getByRole('status')).toContainText('4 行目が A を指している');
});

// @verifies SPEC-STATE-009
test('ST-STATE-04 状態に付くメモ、遷移に付くメモ、浮いたメモを表示する', async ({ page }) => {
  await code(page).fill(
    uml(
      ...[
        '[*] --> A : 始める',
        'note on link : 遷移のメモ',
        'note right of A',
        '長いメモの文です',
        '2 行目',
      ],
      ...['end note', 'state X {', 'state B', 'note "浮いたメモ" as N', 'N --> B', '}', 'A --> X'],
    ),
  );
  const notes = page.locator('.state-note');
  await expect(notes).toHaveText(['遷移のメモ', '長いメモの文です2 行目', '浮いたメモ']);
  await expect(page.locator('.note-line')).toHaveCount(2);
  await expect(page.locator('.transition')).toHaveCount(2);
  await expect(page.getByText('図に出していない行')).toHaveCount(0);
  // 文がメモに収まり、メモが状態と重ならない
  const problems = await notes.evaluateAll((all) =>
    all.flatMap((note) => {
      const outer = note.getBoundingClientRect();
      const texts = [...note.querySelectorAll(':scope > div:not(.react-flow__handle)')];
      const isWide = texts.some((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const inner = range.getBoundingClientRect();
        return inner.right > outer.right || inner.bottom > outer.bottom;
      });
      const isCovered = [...document.querySelectorAll('.state-node:not(.composite)')].some((e) => {
        const box = e.getBoundingClientRect();
        return (
          box.left < outer.right &&
          outer.left < box.right &&
          box.top < outer.bottom &&
          outer.top < box.bottom
        );
      });
      return isWide || isCovered ? [note.textContent] : [];
    }),
  );
  expect(problems).toEqual([]);
  // メモを押しても、操作の欄は出ない
  await notes.first().click();
  await expect(actions(page)).toHaveCount(0);
});

// @verifies SPEC-STATE-014 SPEC-HIST-001
test('ST-STATE-05 状態をドラッグした位置が本文に残り、開き直しても同じ所に出る', async ({
  page,
}) => {
  const source = uml('state X {', 'A --> B', 'note right of A : メモ', '}', 'X --> C');
  await code(page).fill(source);
  await expect(stateBox(page, 'C')).toBeVisible();
  await fitView(page);
  const at = async (id: string) => {
    const box = await stateBox(page, id).boundingBox();
    if (!box) throw new Error(`${id} が見えない`);
    return { x: Math.round(box.x), y: Math.round(box.y) };
  };
  const by = (a: { x: number; y: number }, b: { x: number; y: number }) => [b.x - a.x, b.y - a.y];
  const grab = async (id: string, dx: number, dy: number) => {
    const { x, y } = await at(id);
    await drag(page, { x: x + 20, y: y + 8 }, { x: x + 20 + dx, y: y + 8 + dy });
  };
  const [x, a, b, c] = [await at('X'), await at('A'), await at('B'), await at('C')];

  // 囲む状態は、中ごと動く
  await grab('X', 60, 30);
  await expectCode(page).toMatch(/@enduml\n' @canvas-pos X -?\d+ -?\d+\n$/);
  await nextFrame(page);
  expect(by(x, await at('X'))).toEqual([60, 30]);
  expect(by(b, await at('B'))).toEqual([60, 30]);
  expect(await at('C')).toEqual(c);

  await grab('A', 40, 20);
  await expectCode(page).toMatch(/' @canvas-pos X .*\n' @canvas-pos A \d+ \d+\n$/);
  await nextFrame(page);
  expect(by(a, await at('A'))).toEqual([100, 50]);
  expect(by(b, await at('B'))).toEqual([60, 30]);

  // 図を作り直しても、同じ所に出る
  const [saved, moved] = [await readCode(page), await at('A')];
  await code(page).fill(uml('class Z'));
  await expect(node(page, 'Z')).toBeVisible();
  await code(page).fill(saved);
  await expect(stateBox(page, 'A')).toBeVisible();
  await fitView(page);
  await nextFrame(page);
  expect(by(await at('X'), await at('A'))).toEqual(by({ x: x.x + 60, y: x.y + 30 }, moved));

  await tools(page).getByRole('button', { name: '自動配置に戻す' }).click();
  await expectCode(page).toBe(source);
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(saved);
});

// @verifies SPEC-ACT-001 SPEC-ACT-002 SPEC-ACT-004 SPEC-ACT-005 SPEC-ACT-006 SPEC-ACT-008
test('ST-ACT-01 アクティビティ図を表示し、本文に合わせて変え、ほかの図にも戻る', async ({
  page,
}) => {
  const lines = [
    ...[
      '|客|',
      'start',
      ':注文する;',
      '|店|',
      'if (在庫？) then (はい)',
      ':包む;',
      'else (いいえ)',
    ],
    ...['while (足りない？) is (はい)', ':取り寄せる;', 'endwhile', 'endif', 'fork', ':送る;'],
    ...['fork again', ':知らせる;', 'end fork', 'note right: メモ', 'goto x', 'stop'],
  ];
  await code(page).fill(uml(...lines));
  const sheet = page.locator('svg.activity');
  await expect(sheet.locator('.action')).toHaveText([
    ...['注文する', '包む', '取り寄せる', '送る', '知らせる'],
  ]);
  await expect(sheet.locator('.test')).toHaveText(['在庫？', '足りない？']);
  await expect(sheet.locator('.lane')).toHaveText(['客', '店']);
  await expect(sheet.locator('.bar')).toHaveCount(2);
  await expect(sheet.locator('.note')).toHaveText(['メモ']);
  await expect(sheet.locator('.start, .stop')).toHaveCount(2);
  await expect(page.locator('footer')).toContainText('そのほか（19 行目）');

  // 本文を変えると、図も変わる。書きかけの間も消えない
  await code(page).fill(uml(...lines.with(5, ':箱に入れる')));
  await expect(sheet.locator('.action').first()).toHaveText('注文する');
  await code(page).fill(uml(...lines.with(5, ':箱に入れる;')));
  await expect(sheet.locator('.action').nth(1)).toHaveText('箱に入れる');

  await code(page).fill(uml('(*) --> "A"'));
  await expect(page.getByRole('alert')).toContainText('古い書き方');
  await expect(sheet).toBeVisible();
  await code(page).fill(uml('class A'));
  await expect(node(page, 'A')).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

// @verifies SPEC-ACT-002 SPEC-ACT-003 SPEC-ACT-007 SPEC-ACT-009
test('ST-ACT-02 処理とメモの文が、自分の箱からはみ出さない', async ({ page }) => {
  await code(page).fill(
    uml(
      ...[
        'start',
        ':とても長い処理の文です。ABC iiii WWWW',
        '2 行目;',
        'note left: 長いメモの文 WWWW',
      ],
      ...['->線に付けた文;', ':手続き|', ':入力<', ':出力>', ':斜め/', ':四角]', ':書類}', '(X)'],
      ...['switch (長い条件の文 WWWW？)', 'case (1)', ':A;', 'case (2)', ':B;', 'endswitch'],
      ...['partition "囲みの見出し" {', ':C;', '}', 'end'],
    ),
  );
  await expect(page.locator('.activity .action')).toHaveCount(10);
  await expect(page.locator('.wire', { hasText: '線に付けた文' })).toBeVisible();
  const problems = await page.locator('.activity .mark').evaluateAll((all) =>
    all.flatMap((mark) => {
      const outer = mark.querySelector('rect, path, circle')?.getBoundingClientRect();
      const isWide = [...mark.querySelectorAll('text')].some((e) => {
        const inner = e.getBoundingClientRect();
        return (
          !outer ||
          inner.left < outer.left ||
          inner.right > outer.right ||
          inner.top < outer.top - 1 ||
          inner.bottom > outer.bottom + 1
        );
      });
      return isWide ? [mark.textContent] : [];
    }),
  );
  expect(problems).toEqual([]);
});

// @verifies SPEC-COMP-001 SPEC-COMP-002 SPEC-COMP-003 SPEC-COMP-004 SPEC-COMP-007 SPEC-COMP-008
test('ST-COMP-01 コンポーネント図を表示し、本文に合わせて変え、ほかの図にも戻る', async ({
  page,
}) => {
  const lines = [
    ...['actor 客', 'package "画面" {', '[Web]', '}', 'node "サーバー" as S {', '[注文] as O'],
    ...['database "注文 DB" as Db', 'portin http', '}', '客 --> Web', 'Web ..> http : HTTPS'],
    ...['O "1" *-- "0..*" Db : 書く', 'http --> O', 'O -(0)- [X]', 'note right of Db : 毎晩'],
    ...['note on link : 線のメモ', 'hide O'],
  ];
  await code(page).fill(uml(...lines));
  const item = (name: string) => page.locator(`.react-flow__node[aria-label="${name}"]`);
  for (const name of ['アクター 客', 'パッケージ 画面', 'コンポーネント Web', 'ノード サーバー'])
    await expect(item(name)).toBeVisible();
  await expect(item('データベース 注文 DB')).toContainText('注文 DB');
  await expect(item('ポート http')).toContainText('http');
  await expect(page.locator('.component-link')).toHaveCount(5);
  await expect(page.locator('.component-link.dashed')).toHaveCount(1);
  await expect(page.locator('.transition-label')).toHaveText(['HTTPS', '書く']);
  await expect(page.locator('.component-link text')).toHaveText(['1', '0..*']);
  await expect(page.locator('.state-note')).toHaveText(['毎晩', '線のメモ']);
  await expect(page.locator('footer')).toContainText('そのほか（18 行目）');

  // 本文を変えると、図も変わる。書きかけの間も消えない
  await code(page).fill(uml(...lines, 'component "新しい'));
  await expect(page.locator('footer')).toContainText('読めない行（19 行目）');
  await expect(item('コンポーネント Web')).toBeVisible();
  await code(page).fill(uml(...lines, 'component "新しい" as N'));
  await expect(item('コンポーネント 新しい')).toBeVisible();

  await code(page).fill(uml('class A'));
  await expect(node(page, 'A')).toBeVisible();
  await expect(page.locator('.component-node')).toHaveCount(0);
});

// @verifies SPEC-COMP-002 SPEC-COMP-005
test('ST-COMP-02 どの種類でも、部品の文が箱からはみ出さない', async ({ page }) => {
  const kinds = [
    ...['component', 'usecase', 'agent', 'artifact', 'card', 'cloud', 'collections', 'database'],
    ...['file', 'folder', 'frame', 'hexagon', 'label', 'node', 'package', 'person', 'queue'],
    ...['process', 'action', 'rectangle', 'stack', 'storage'],
  ];
  const text = '長い名前の部品 WWWW\\n2 行目';
  await code(page).fill(uml(...kinds.map((k, i) => `${k} "${text}" as x${i} <<型>>`)));
  await expect(page.locator('.component-node')).toHaveCount(kinds.length);
  const problems = await page.locator('.component-node').evaluateAll((all) =>
    all.flatMap((box) => {
      const outer = box.getBoundingClientRect();
      const range = document.createRange();
      const isWide = [...box.querySelectorAll('strong > div')].some((line) => {
        range.selectNodeContents(line);
        const inner = range.getBoundingClientRect();
        return (
          inner.left < outer.left ||
          inner.right > outer.right ||
          inner.top < outer.top - 1 ||
          inner.bottom > outer.bottom + 1
        );
      });
      return isWide ? [box.className] : [];
    }),
  );
  expect(problems).toEqual([]);
});

const part = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
/** 部品の下の丸から、別の部品へ線を引く */
async function linkParts(page: Page, from: string, to: string) {
  await part(page, from).hover();
  const [handle, box] = [
    await part(page, from).locator('.react-flow__handle-bottom').boundingBox(),
    await part(page, to).boundingBox(),
  ];
  if (!handle || !box) throw new Error('つなぐ部品が見えない');
  await drag(
    page,
    { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 },
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );
}

// @verifies SPEC-COMP-009 SPEC-COMP-010 SPEC-COMP-013
test('ST-COMP-03 部品と囲みを足し、名前を変え、消せる', async ({ page }) => {
  await code(page).fill(uml('[A] --> B'));
  await expect(part(page, 'B')).toBeVisible();
  const field = page.getByRole('textbox', { name: '部品の名前' });
  const kind = tools(page).getByRole('combobox', { name: '足す部品の種類' });
  await kind.selectOption('ノード');
  await tools(page).getByRole('button', { name: '＋ 部品' }).click();
  await expect(field).toBeFocused();
  await field.fill('サーバー');
  await field.press('Enter');
  await expectCode(page).toBe(uml('[A] --> B', 'node サーバー'));

  await kind.selectOption('コンポーネント');
  // 中が空の間は、中身のことを言わない
  await expect(actions(page).getByRole('button', { name: '消す', exact: true })).toBeVisible();
  await actions(page).getByRole('button', { name: '中に足す' }).click();
  await field.fill('注文 API');
  await field.press('Enter');
  const added = ['node サーバー {', '  [注文 API]', '}'];
  await expectCode(page).toBe(uml('[A] --> B', ...added));

  await part(page, 'A').dblclick();
  await field.fill('画面');
  await field.press('Enter');
  await expectCode(page).toBe(uml('[画面] --> B', ...added));

  // 選んだ部品の操作の欄が囲みに重なるので、先に選択を外す
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 300 } });
  // 囲みを消すと、中の部品も消える
  await part(page, 'サーバー').click({ position: { x: 30, y: 25 } });
  await actions(page).getByRole('button', { name: '中身ごと消す' }).click();
  await expectCode(page).toBe(uml('[画面] --> B'));
  // 線にだけ現れる部品は残る
  await part(page, '画面').click();
  await actions(page).getByRole('button', { name: '消す' }).click();
  await expect(page.getByRole('status')).toContainText('コンポーネント図とみなさなくなる');
  await code(page).fill(uml('[画面] --> B', 'component C'));
  await expect(part(page, 'C')).toBeVisible();
  await part(page, '画面').click();
  await page.keyboard.press('Delete');
  await expectCode(page).toBe(uml('interface B', 'component C'));
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(uml('[画面] --> B', 'component C'));

  await code(page).fill(uml('component D [', '何行も', ']'));
  await part(page, 'D').dblclick();
  await expect(page.getByRole('status')).toContainText('コードで直してください');
});

// @verifies SPEC-COMP-011 SPEC-COMP-012 SPEC-COMP-013
test('ST-COMP-04 線をつなぎ、文と種類を変え、消せる', async ({ page }) => {
  const lines = ['node N {', '  [注文 API] as O', '}', 'database "注文 DB"', '() 決済'];
  await code(page).fill(uml(...lines));
  await expect(part(page, 'O')).toBeVisible();
  await linkParts(page, 'O', '注文 DB');
  await expectCode(page).toBe(uml(...lines, 'O --> "注文 DB"'));
  const kind = actions(page).getByRole('combobox', { name: '線の種類' });
  await kind.selectOption('受け口 --(');
  await expectCode(page).toBe(uml(...lines, 'O --( "注文 DB"'));
  await kind.selectOption('提供と要求 -(0-');
  await expectCode(page).toBe(uml(...lines, 'O -(0- "注文 DB"'));
  await actions(page).getByRole('button', { name: '向きを逆にする' }).click();
  await expectCode(page).toBe(uml(...lines, 'O -0)- "注文 DB"'));
  await expect(kind).toHaveValue('assembly');
  await actions(page).getByRole('button', { name: '向きを逆にする' }).click();
  await kind.selectOption('依存 ..>');
  await actions(page).getByRole('button', { name: '向きを逆にする' }).click();
  await expectCode(page).toBe(uml(...lines, 'O <.. "注文 DB"'));
  await expect(kind).toHaveValue('dependency');

  await actions(page).getByRole('button', { name: '文を変える' }).click();
  const field = page.getByRole('textbox', { name: '線の文' });
  await field.fill('読み書き');
  await field.press('Enter');
  await expectCode(page).toBe(uml(...lines, 'O <.. "注文 DB" : 読み書き'));
  await page.locator('.transition-label').dblclick();
  await field.fill('');
  await field.press('Enter');
  await expectCode(page).toBe(uml(...lines, 'O <.. "注文 DB"'));
  await page.keyboard.press('Delete');
  await expectCode(page).toBe(uml(...lines));

  // 囲みとは、選んだ部品の欄からつなげる
  await part(page, '決済').click();
  await actions(page).getByRole('combobox', { name: '線の先' }).selectOption('N へ');
  await expectCode(page).toBe(uml(...lines, '決済 --> N'));
});

// @verifies SPEC-COMP-016
test('ST-COMP-06 線を選んで向きを逆にしても、操作の欄が、線の印に重ならない', async ({ page }) => {
  await code(page).fill(
    uml(
      ...['package 左 {', '[Main]', '[Sub1]', '[Sub2]', 'Main -[hidden]down- Sub1', '}'],
      ...['package 上 {', '[App]', '}', 'package 中 {', '[MW]', '}', 'package 下 {', '[HAL]', '}'],
      ...['package 底 {', '[HW]', '}', 'package 右 {', '[Lib]', '}'],
      ...['App -0)- Main', 'Main -(0- MW', 'Main -(0- HAL', 'App -(0- MW', 'MW -(0- HAL'],
      ...['HAL -(0- HW', 'HAL -(0- HW', 'App -(0- Lib', 'MW -(0- Lib', 'Lib -0)- HAL'],
      ...['Sub1 --( Sub2', 'Sub2 --(0 HW : 読む'],
    ),
  );
  const links = page.locator('.react-flow__edge').filter({ has: page.locator('.component-link') });
  await expect(links).toHaveCount(12);
  const covered = () =>
    actions(page).evaluate((bar) => {
      const b = bar.getBoundingClientRect();
      return [
        ...document.querySelectorAll('.component-link.selected .head, .transition-label.selected'),
      ].filter((mark) => {
        const m = mark.getBoundingClientRect();
        return m.right > b.left && m.left < b.right && m.bottom > b.top && m.top < b.bottom;
      }).length;
    });
  const found: string[] = [];
  for (let i = 0; i < 12; i++) {
    const name = await links.nth(i).getAttribute('aria-label');
    await links.nth(i).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.component-link.selected .head').first()).toBeVisible();
    if (await covered()) found.push(`${name}`);
    await actions(page).getByRole('button', { name: '向きを逆にする' }).click();
    await expect(actions(page)).toBeVisible();
    if (await covered()) found.push(`${name}（逆）`);
  }
  expect(found).toEqual([]);
});

// @verifies SPEC-COMP-014 SPEC-HIST-001
test('ST-COMP-05 部品をドラッグした位置が本文に残り、開き直しても同じ所に出る', async ({
  page,
}) => {
  const source = uml('package X {', '[A] --> [B]', 'note right of A : メモ', '}', 'X --> [C]');
  await code(page).fill(source);
  await expect(part(page, 'C')).toBeVisible();
  await fitView(page);
  const at = async (id: string) => {
    const box = await part(page, id).boundingBox();
    if (!box) throw new Error(`${id} が見えない`);
    return { x: Math.round(box.x), y: Math.round(box.y) };
  };
  const by = (a: { x: number; y: number }, b: { x: number; y: number }) => [b.x - a.x, b.y - a.y];
  const grab = async (id: string, dx: number, dy: number) => {
    const { x, y } = await at(id);
    await drag(page, { x: x + 20, y: y + 20 }, { x: x + 20 + dx, y: y + 20 + dy });
  };
  const [x, a, b, c] = [await at('X'), await at('A'), await at('B'), await at('C')];

  // 囲みは、中ごと動く
  await grab('X', 60, 30);
  await expectCode(page).toMatch(/@enduml\n' @canvas-pos X -?\d+ -?\d+\n$/);
  await nextFrame(page);
  expect(by(x, await at('X'))).toEqual([60, 30]);
  expect(by(b, await at('B'))).toEqual([60, 30]);
  expect(await at('C')).toEqual(c);

  await grab('A', 40, 20);
  await expectCode(page).toMatch(/' @canvas-pos X .*\n' @canvas-pos A \d+ \d+\n$/);
  await nextFrame(page);
  expect(by(a, await at('A'))).toEqual([100, 50]);
  expect(by(b, await at('B'))).toEqual([60, 30]);

  // 図を作り直しても、同じ所に出る
  const [saved, moved] = [await readCode(page), await at('A')];
  await code(page).fill(uml('class Z'));
  await expect(node(page, 'Z')).toBeVisible();
  await code(page).fill(saved);
  await expect(part(page, 'A')).toBeVisible();
  await fitView(page);
  await nextFrame(page);
  expect(by(await at('X'), await at('A'))).toEqual(by({ x: x.x + 60, y: x.y + 30 }, moved));

  await tools(page).getByRole('button', { name: '自動配置に戻す' }).click();
  await expectCode(page).toBe(source);
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(saved);
});

/** 線の途中を押す。囲む四角の中央は、線の上とは限らない */
async function clickFlow(page: Page, id: string, count = 1) {
  await fitted(page);
  const at = await page
    .locator(`[data-flow="${id}"] .line`)
    .first()
    .evaluate((path: SVGPathElement) => {
      const { x, y } = path.getPointAtLength(path.getTotalLength() / 2);
      const p = new DOMPoint(x, y).matrixTransform(path.getScreenCTM() ?? new DOMMatrix());
      return { x: p.x, y: p.y };
    });
  await page.mouse.click(at.x, at.y, { clickCount: count });
}

// @verifies SPEC-ACT-010 SPEC-ACT-013 SPEC-HIST-001
test('ST-ACT-03 処理を線の上と選んだ所の次に足し、文を変え、消し、元に戻せる', async ({ page }) => {
  const before = uml("' 残す", 'start', ':A;', 'note right : x', ':B;', 'stop');
  await code(page).fill(before);
  const step = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(step('処理 A')).toBeVisible();
  const field = page.getByRole('textbox', { name: '処理の文' });

  await clickFlow(page, 'a1');
  await actions(page).getByRole('button', { name: 'ここに処理を足す' }).click();
  await expect(field).toBeFocused();
  await field.fill('確かめる');
  await field.press('Enter');
  const added = before.replace(':B;', ':確かめる;\n:B;');
  await expectCode(page).toBe(added);

  await step('処理 B').click();
  await tools(page).getByRole('combobox', { name: '足すもの' }).selectOption('繰り返し');
  await actions(page).getByRole('button', { name: '次に繰り返しを足す' }).click();
  await page.getByRole('textbox', { name: '条件' }).press('Escape');
  const looped = added.replace(':B;', ':B;\nwhile (条件1) is (yes)\nendwhile (no)');
  await expectCode(page).toBe(looped);

  await step('処理 A').dblclick();
  await field.fill('受け付ける');
  await field.press('Enter');
  const renamed = looped.replace(':A;', ':受け付ける;');
  await expectCode(page).toBe(renamed);
  await step('処理 受け付ける').click();
  await page.keyboard.press('Delete');
  const removed = renamed.replace(':受け付ける;\nnote right : x\n', '');
  await expectCode(page).toBe(removed);
  await page.keyboard.press('Control+z');
  await expectCode(page).toBe(renamed);
  await page.keyboard.press('Control+y');
  await expectCode(page).toBe(removed);
});

// @verifies SPEC-ACT-011 SPEC-ACT-012 SPEC-ACT-013
test('ST-ACT-04 分岐を足し、条件と枝の文を変え、枝を増やし、消せる', async ({ page }) => {
  await code(page).fill(uml('start', ':A;'));
  await expect(page.getByRole('button', { name: '処理 A' })).toBeVisible();
  const field = page.getByRole('textbox', { name: '条件' });
  await tools(page).getByRole('combobox', { name: '足すもの' }).selectOption('分岐');
  await tools(page).getByRole('button', { name: '＋ 最後に足す' }).click();
  await field.fill('在庫は？');
  await field.press('Enter');
  const [head, other, end] = ['if (在庫は？) then (yes)', 'else (no)', 'endif'];
  await expectCode(page).toBe(uml('start', ':A;', head, other, end));

  await clickFlow(page, '2.label1', 2);
  const label = page.getByRole('textbox', { name: '線の文' });
  await label.fill('ない');
  await label.press('Enter');
  await expectCode(page).toBe(uml('start', ':A;', head, 'else (ない)', end));

  await page.getByRole('button', { name: '条件 在庫は？' }).click();
  await actions(page).getByRole('button', { name: '枝を足す' }).click();
  await field.fill('取り寄せ');
  await field.press('Enter');
  const middle = 'elseif (取り寄せ) then (yes)';
  await expectCode(page).toBe(uml('start', ':A;', head, middle, 'else (ない)', end));
  await actions(page).getByRole('button', { name: 'この枝を消す' }).click();
  await expectCode(page).toBe(uml('start', ':A;', head, 'else (ない)', end));

  // キーボードでも選べる
  await page.getByRole('button', { name: '条件 在庫は？' }).focus();
  await page.keyboard.press('Enter');
  await actions(page).getByRole('button', { name: '分岐ごと消す' }).click();
  await expectCode(page).toBe(uml('start', ':A;'));
});

// @verifies SPEC-SYNC-005 SPEC-SYNC-006
test('ST-SYNC-01 図で選んだものの行と、コードのカーソルの所にあるものを強調する', async ({
  page,
}) => {
  await open(page, uml('package P {', '  class A', '}', 'class B', 'A --> B : 使う'), 'A');
  const lit = (...lines: number[]) => expect.poll(() => litLines(page)).toEqual(lines);
  const selected = page.locator('.react-flow .selected');
  await node(page, 'A').click();
  await lit(3);
  await expect(actions(page)).toBeVisible();

  const before = await readCode(page);
  await putCursor(page, 'class B');
  await expect(node(page, 'B').locator('.class-box')).toHaveClass(/selected/);
  await expect(selected).toHaveCount(1);
  // 指しているだけなので、操作の欄は出さず、コードの強調も消す
  await expect(actions(page)).toHaveCount(0);
  await lit();
  await putCursor(page, 'A --> B');
  await expect(page.locator('.relation.selected')).toHaveCount(1);
  await putCursor(page, 'package P');
  await expect(page.locator('.package-box.selected')).toHaveCount(1);
  await putCursor(page, '@enduml');
  await expect(selected).toHaveCount(0);

  await page.getByText('使う', { exact: true }).click();
  await lit(6);
  await page.keyboard.press('Escape');
  await lit();
  await expectCode(page).toBe(before);
});

// @verifies SPEC-SYNC-006
test('ST-SYNC-02 カーソルの所にあるものが図の外なら、見える所まで図を動かす', async ({ page }) => {
  const names = Array.from({ length: 12 }, (_, i) => `C${i}`);
  const lines = names.slice(1).map((name, i) => `C${i} --> ${name}`);
  await open(page, uml(...names.map((n) => `class ${n}`), ...lines), 'C0');
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: '拡大' }).click();
  for (const name of ['C0', 'C11', 'C5']) {
    await putCursor(page, `class ${name}\n`);
    await putCursor(page, `class ${name}`);
    await expect(node(page, name).locator('.class-box')).toHaveClass(/selected/);
    await expect(node(page, name)).toBeInViewport({ ratio: 0.9 });
  }
  // もう見えているなら、動かさない
  const at = await node(page, 'C5').boundingBox();
  await putCursor(page, 'C5 --> C6');
  await expect(page.locator('.relation.selected')).toHaveCount(1);
  await nextFrame(page);
  expect(await node(page, 'C5').boundingBox()).toEqual(at);
});

// @verifies SPEC-SYNC-005 SPEC-SYNC-006
test('ST-SYNC-03 ほかの種類の図でも、選んだ行とカーソルの所を強調する', async ({ page }) => {
  const samples = [
    { lines: ['A -> B : 頼む', 'B --> A : 返す'], put: 'B --> A', text: '頼む', line: 3 },
    {
      lines: ['[*] --> 待機', '待機 --> 実行 : 始める'],
      put: '待機 --> 実行',
      text: '始める',
      line: 3,
    },
    { lines: ['[画面] --> [処理] : 呼ぶ', 'database DB'], put: 'database DB', text: 'DB', line: 3 },
    { lines: ['start', ':読む;', ':書く;', 'stop'], put: ':書く', text: '読む', line: 4 },
  ];
  for (const { lines, put, text, line } of samples) {
    await code(page).fill(uml(...lines));
    await expect(page.locator('.react-flow')).toContainText(text);
    await putCursor(page, put);
    const selected = page.locator('.react-flow .selected');
    await expect(selected.first()).toBeVisible();
    await fitView(page);
    await nextFrame(page);
    await expect.poll(() => litLines(page)).toEqual([]);
    // 指しているものを押すと、選んだことになる
    await selected.last().click();
    await expect.poll(() => litLines(page)).toEqual([line]);
  }
});

// @verifies SPEC-SYNC-005
test('ST-SYNC-04 図で選んだものの行がコード欄の外なら、カーソルを動かさずに見える所まで動かす', async ({
  page,
}) => {
  const names = Array.from({ length: 44 }, (_, i) => `C${i}`);
  await open(page, uml(...names.map((n) => `class ${n}`), 'C0 --> C43'), 'C0');
  await code(page).press('ControlOrMeta+Home');
  const before = await readCode(page);
  const line = (text: string) => page.locator('.code .cm-line').getByText(text, { exact: true });
  const cursor = () =>
    page.evaluate(() => getSelection()?.focusNode?.parentElement?.closest('.cm-line')?.textContent);
  await expect(line('class C43')).not.toBeInViewport();
  for (const [name, other] of [
    ['C43', 'C0'],
    ['C0', 'C43'],
  ] as const) {
    await node(page, name).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => litLines(page)).toEqual([names.indexOf(name) + 2]);
    await expect(line(`class ${name}`)).toBeInViewport({ ratio: 1 });
    await expect(line(`class ${other}`)).not.toBeInViewport();
  }
  // カーソルは、はじめの行のまま。続けて打つと、そこに入る
  await focusCode(page);
  expect(await cursor()).toBe('@startuml');
  expect(await readCode(page)).toBe(before);
});

// @verifies SPEC-SYNC-001 SPEC-SYNC-006
test('ST-SYNC-05 図から変えてもコード欄のカーソルは動かず、コード欄のキーは図に効かない', async ({
  page,
}) => {
  await open(page, uml('class A', '  class B'), 'B');
  await putCursor(page, 'class B');
  await expect(node(page, 'B').locator('.class-box')).toHaveClass(/selected/);
  // 図で A の前の行が増えても、B の後ろのまま
  await node(page, 'A').click();
  await page.keyboard.press('Delete');
  await expectCode(page).toBe(uml('  class B'));
  await focusCode(page);
  await page.keyboard.type('2');
  await expectCode(page).toBe(uml('  class B2'));
  await expect(node(page, 'B2').locator('.class-box')).toHaveClass(/selected/);
  // 指しているものがあっても、消えるのは文字だけ
  await page.keyboard.press('Backspace');
  await expectCode(page).toBe(uml('  class B'));
  // 改行しても、字下げを足さない
  await page.keyboard.press('Enter');
  await page.keyboard.type('class C');
  await expectCode(page).toBe(uml('  class B', 'class C'));
  await expect(node(page, 'C')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expectCode(page).not.toMatch(/class C/);
});
