import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { code, expectCode, litLines } from './code-pane.ts';

/** 見本と、描き終わると図に出る文字 */
const EXAMPLES = [
  ['order', 'SqlOrderRepository'],
  ['sequence', '集計'],
  ['activity', '受け取る'],
  ['state', '記録する'],
  ['component', '決済サービス'],
] as const;
const paperOf = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const [WHITE, DARK] = ['rgb(255, 255, 255)', 'rgb(31, 31, 31)'];

/** 見えている文字ごとに、画面の画素から、背景とのコントラスト比を測る。 */
async function contrasts(page: Page, area = '.editor') {
  const HIDDEN = 'data-measured';
  // 文字だけを消した画面を撮り、文字のあった所で、いちばん多い色を背景とみなす
  const texts = await page.evaluate(
    ([mark, area]) => {
      const editor = document.querySelector(area) as HTMLElement;
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      const found: { text: string; color: string; rect: number[] }[] = [];
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const parent = node.parentElement as Element;
        if (!node.nodeValue?.trim() || parent.closest('option, title, :disabled')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const { x, y, width, height } = range.getBoundingClientRect();
        const isShown = width > 0 && x >= 0 && y >= 0 && x + width < innerWidth;
        if (!isShown || y + height > innerHeight) continue;
        const style = getComputedStyle(parent);
        const color = parent.closest('svg') ? style.fill : style.color;
        found.push({ text: node.nodeValue, color, rect: [x, y, width, height] });
      }
      const hide = document.createElement('style');
      hide.setAttribute(mark, '');
      hide.textContent =
        '* { color: transparent !important } text { fill: transparent !important }';
      document.head.append(hide);
      return found;
    },
    [HIDDEN, area] as const,
  );
  const image = (await page.screenshot()).toString('base64');
  return page.evaluate(
    async ({ texts, image, mark }) => {
      document.querySelector(`[${mark}]`)?.remove();
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${image}`)).blob(),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('画素を読めない');
      const luminance = (rgb: readonly number[]) => {
        const [r = 0, g = 0, b = 0] = rgb.map((v) =>
          v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return texts.map(({ text, color, rect }) => {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const ink = [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        context.drawImage(bitmap, 0, 0);
        const [x = 0, y = 0, width = 1, height = 1] = rect;
        const { data } = context.getImageData(x, y, Math.ceil(width), Math.ceil(height));
        const counts = new Map<string, number>();
        for (let i = 0; i < data.length; i += 4) {
          const key = data.slice(i, i + 3).join();
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        const [paper = ''] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
        const [a, b] = [luminance(ink), luminance(paper.split(',').map(Number))];
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        return { text, color, paper, ratio };
      });
    },
    { texts, image, mark: HIDDEN },
  );
}

async function expectReadable(page: Page) {
  await page.goto('/');
  for (const [example, shown] of EXAMPLES) {
    const text = readFileSync(`../../examples/${example}.puml`, 'utf8');
    await code(page).fill(text);
    await expect(page.locator('.editor').getByText(shown, { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: '全体を表示' }).click();
    await page.waitForTimeout(300);
    const measured = await contrasts(page);
    expect(measured.length, example).toBeGreaterThan(10);
    expect(
      measured.filter(({ ratio }) => ratio < 4.5),
      example,
    ).toEqual([]);
  }
}

// @verifies SPEC-VIEW-011 SPEC-VIEW-012
test('ST-THEME-01 明るい配色で、5 種類の図の文字が読める', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await expectReadable(page);
  expect(await paperOf(page)).toBe(WHITE);
});

// @verifies SPEC-VIEW-011 SPEC-VIEW-012
test('ST-THEME-02 暗い配色で、5 種類の図の文字が読める', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectReadable(page);
  expect(await paperOf(page)).toBe(DARK);
});

// @verifies SPEC-VIEW-011
test('ST-THEME-03 VS Code のテーマの印を、OS の設定より優先する', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const seen: Record<string, string> = {};
  const button = page.getByRole('button', { name: '全体を表示' });
  for (const kind of ['light', 'dark', 'high-contrast', 'high-contrast-light']) {
    await page.evaluate((k) => {
      document.body.dataset.vscodeThemeKind = `vscode-${k}`;
    }, kind);
    seen[kind] = await paperOf(page);
    // React Flow のボタンも、同じ配色にする
    const isDark = seen[kind] === DARK;
    await expect(button).toHaveCSS(
      'background-color',
      isDark ? 'rgb(43, 43, 43)' : 'rgb(254, 254, 254)',
    );
  }
  const [light, dark] = [WHITE, DARK];
  expect(seen).toEqual({ light, dark, 'high-contrast': dark, 'high-contrast-light': light });
});

// @verifies SPEC-VIEW-016
test('ST-THEME-05 どの種類の図でも、上の欄のボタンで明暗を切り替えられる', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const button = page
    .getByRole('toolbar', { name: '図への操作' })
    .getByRole('button', { name: '明暗を切り替える' });
  for (const [example, shown] of EXAMPLES) {
    const text = readFileSync(`../../examples/${example}.puml`, 'utf8');
    await code(page).fill(text);
    await expect(page.locator('.editor').getByText(shown, { exact: true }).first()).toBeVisible();
    await button.click();
    expect(await paperOf(page), example).toBe(WHITE);
    await button.click();
    expect(await paperOf(page), example).toBe(DARK);
    await expectCode(page).toBe(text.replaceAll('\r\n', '\n'));
  }
});

// @verifies SPEC-VIEW-015
test('ST-THEME-04 設定で選んだ配色を、VS Code のテーマの印より優先する', async ({ page }) => {
  await page.goto('/');
  const paperWith = async (kind: string, theme: string) => {
    await page.evaluate(
      ([k, t]) => {
        document.body.dataset.vscodeThemeKind = `vscode-${k}`;
        document.documentElement.dataset.theme = t;
      },
      [kind, theme] as const,
    );
    return paperOf(page);
  };
  for (const kind of ['light', 'dark', 'high-contrast', 'high-contrast-light']) {
    expect(await paperWith(kind, 'light')).toBe(WHITE);
    expect(await paperWith(kind, 'dark')).toBe(DARK);
  }
  expect(await paperWith('light', 'auto')).toBe(WHITE);
  expect(await paperWith('dark', 'auto')).toBe(DARK);
});

// @verifies SPEC-SYNC-007 SPEC-VIEW-012 SPEC-VIEW-016
test('ST-THEME-06 コード欄を色分けし、どちらの配色でも読め、図と一緒に明暗が変わる', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  // 強調した行にも、3 種類の色が出るようにする
  await code(page).fill(
    `@startuml\n' 図にしない行\nclass "顧客 台帳" as A /' 途中 '/\nclass B\n@enduml\n`,
  );
  await page.locator('.react-flow__node[data-id="n:A"] header').click();
  await expect.poll(() => litLines(page)).toEqual([3]);
  const colors = new Set<string>();
  for (const paper of [WHITE, DARK]) {
    await expect(page.locator('.code')).toHaveCSS('background-color', paper);
    const measured = await contrasts(page, '.code');
    expect(measured.filter(({ ratio }) => ratio < 4.5)).toEqual([]);
    const colorOf = (text: string) => measured.find((m) => m.text.trim() === text)?.color ?? '';
    const seen = ['class', '"顧客 台帳"', "' 図にしない行", 'A'].map(colorOf);
    expect(new Set(seen).size).toBe(4);
    expect(colorOf("/' 途中 '/")).toBe(seen[2]);
    // 強調した行は、ほかの行と背景が違う
    const papers = ['"顧客 台帳"', 'B'].map((text) => measured.find((m) => m.text.trim() === text));
    expect(papers[0]?.paper).not.toBe(papers[1]?.paper);
    for (const color of seen) colors.add(color);
    await page.getByRole('button', { name: '明暗を切り替える' }).click();
  }
  // 明暗で、4 色とも変わる
  expect(colors.size).toBe(8);
});
