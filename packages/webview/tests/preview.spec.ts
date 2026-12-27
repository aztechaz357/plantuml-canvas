import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

const code = (page: Page) => page.getByRole('textbox', { name: 'コード' });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'PlantUML での見え方' });
const picture = (page: Page) => dialog(page).getByRole('img', { name: 'PlantUML で描いた図' });
const openPreview = (page: Page) => page.getByRole('button', { name: 'PlantUML で確認' }).click();
/** 描いた SVG の中の文字 */
const drawn = (page: Page) =>
  picture(page).evaluate((img: HTMLImageElement) => {
    const svg = decodeURIComponent(img.src.slice(img.src.indexOf(',') + 1));
    return new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement.textContent;
  });
/** はじめの 1 回は、大きな部品を読み込む */
const FIRST = { timeout: 20_000 };

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

// @verifies SPEC-CHECK-001 SPEC-CHECK-005
test('ST-CHECK-01 5 種類の図を本物の PlantUML で描き、閉じられる。外部とは通信しない', async ({
  page,
  baseURL,
}) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(baseURL ?? '-'))
      outside.push(r.url());
  });
  for (const [example, shown] of [
    ['order', 'SqlOrderRepository'],
    ['sequence', '集計'],
    ['activity', '受け取る'],
    ['state', '記録する'],
    ['component', '決済サービス'],
  ] as const) {
    await code(page).fill(readFileSync(`../../examples/${example}.puml`, 'utf8'));
    await expect(page.locator('.editor').getByText(shown, { exact: true }).first()).toBeVisible();
    await openPreview(page);
    await expect(picture(page)).toBeVisible(FIRST);
    expect(await drawn(page)).toContain(shown);
    // 画像として、本当に表示できている
    const width = () => picture(page).evaluate((img: HTMLImageElement) => img.naturalWidth);
    await expect.poll(width).toBeGreaterThan(100);
    await dialog(page).getByRole('button', { name: '閉じる' }).click();
    await expect(dialog(page)).toHaveCount(0);
  }
  expect(outside).toEqual([]);
});

// @verifies SPEC-CHECK-001
test('ST-CHECK-02 誤りのある本文と、図にできない本文でも開ける', async ({ page }) => {
  await code(page).fill('@startuml\nclass A {\n@enduml\n');
  await expect(page.getByRole('alert')).toBeVisible();
  await openPreview(page);
  await expect(picture(page)).toBeVisible(FIRST);
  expect(await drawn(page)).toContain('Syntax Error');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  await code(page).fill('@startgantt\n[設計] lasts 3 days\n@endgantt\n');
  await openPreview(page);
  await expect(picture(page)).toBeVisible();
  expect(await drawn(page)).toContain('設計');
});

// @verifies SPEC-CHECK-002
test('ST-CHECK-03 開いている間に本文が変わると、描き直す', async ({ page }) => {
  await openPreview(page);
  await expect(picture(page)).toBeVisible(FIRST);
  // 後ろの欄には触れないので、VS Code のコードの側で変えたのと同じことを、直接起こす
  await code(page).evaluate((area: HTMLTextAreaElement) => {
    const { set } = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value') ?? {};
    set?.call(area, '@startuml\nclass 追加した\n@enduml\n');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => drawn(page)).toContain('追加した');
});

// @verifies SPEC-CHECK-003
test('ST-CHECK-04 動かした位置と !include が反映されないことを知らせる', async ({ page }) => {
  await code(page).fill(
    "@startuml\n!include <C4/C4_Context>\nclass A\n@enduml\n' @canvas-pos A 300 200\n",
  );
  await openPreview(page);
  await expect(picture(page)).toBeVisible(FIRST);
  await expect(dialog(page)).toContainText('動かした位置は反映されず');
  await expect(dialog(page)).toContainText('!include');
});

// @verifies SPEC-CHECK-004
test('ST-CHECK-05 開いている間のキーは、後ろの図に効かない', async ({ page }) => {
  await code(page).fill('@startuml\nclass A\n@enduml\n');
  await expect(page.locator('.react-flow__node[data-id="n:User"]')).toHaveCount(0);
  await page.locator('.react-flow__node[data-id="n:A"] header').click();
  const before = await code(page).inputValue();
  await openPreview(page);
  await expect(picture(page)).toBeVisible(FIRST);
  for (const key of ['Delete', 'F2', 'ControlOrMeta+z']) await page.keyboard.press(key);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.label-field')).toHaveCount(0);
  await expect(page.locator('.class-box.selected')).toHaveCount(1);
  await page.waitForTimeout(100);
  expect(await code(page).inputValue()).toBe(before);
});

// @verifies SPEC-CHECK-005
test('ST-CHECK-06 テーマと絵文字も、同梱した部品で描く', async ({ page }) => {
  const plain = '@startuml\nclass "<:smile:> <&star>" as A\n@enduml\n';
  await code(page).fill(plain);
  await openPreview(page);
  await expect(picture(page)).toBeVisible(FIRST);
  const src = () => picture(page).getAttribute('src');
  const before = await src();
  expect(before).toContain('path');
  await page.keyboard.press('Escape');
  await code(page).fill(plain.replace('class', '!theme cerulean\nclass'));
  await openPreview(page);
  await expect(picture(page)).toBeVisible();
  expect(await src()).not.toBe(before);
  expect(await drawn(page)).not.toContain('Cannot');
});
