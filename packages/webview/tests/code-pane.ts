import { expect, type Page } from '@playwright/test';

/** ブラウザ版のコード欄。読み上げ用の名前で探す */
export const code = (page: Page, name = 'コード') => page.getByRole('textbox', { name });

/** コード欄に見えている本文 */
export const readCode = (page: Page) =>
  page.locator('.code .cm-content').evaluate((content) => {
    // 長い本文では、画面の外の行を描かないので、全部は読めない
    if (content.querySelector('.cm-gap')) throw new Error('本文が長く、全部の行が画面にない');
    return [...content.querySelectorAll('.cm-line')].map((line) => line.textContent).join('\n');
  });

/** 本文が、期待どおりになるまで待つ */
export const expectCode = (page: Page, message = '本文') =>
  expect.poll(() => readCode(page), { message, intervals: [20, 50, 100, 250] });

/** コード欄に戻る。元のカーソルの所に戻るまで待つ */
export async function focusCode(page: Page) {
  await code(page).focus();
  await expect(page.locator('.code .cm-focused')).toBeVisible();
}

/** コード欄で、`text` の終わりにカーソルを置く */
export async function putCursor(page: Page, text: string) {
  await page.locator('.code .cm-content').evaluate((content, wanted) => {
    const lines = [...content.querySelectorAll('.cm-line')];
    const source = lines.map((line) => line.textContent).join('\n');
    const at = source.indexOf(wanted);
    if (at < 0) throw new Error(`本文に「${wanted}」がない`);
    const before = source.slice(0, at + wanted.length).split('\n');
    const line = lines[before.length - 1] as Element;
    let rest = before.at(-1)?.length ?? 0;
    (content as HTMLElement).focus();
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const length = walker.currentNode.nodeValue?.length ?? 0;
      if (rest <= length) {
        getSelection()?.collapse(walker.currentNode, rest);
        return;
      }
      rest -= length;
    }
    getSelection()?.collapse(line, 0);
  }, text);
}

/** 図で選んだものとして強調している行の番号（1 から） */
export const litLines = (page: Page) =>
  page
    .locator('.code .cm-line')
    .evaluateAll((lines) =>
      lines.flatMap((line, i) => (line.classList.contains('lit') ? [i + 1] : [])),
    );
