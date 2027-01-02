import { expect, type Page, test } from '@playwright/test';
import { code as codeOf, expectCode } from './code-pane.ts';

const JAPANESE = /[ぁ-んァ-ヶー一-龠々＋（）「」、。]/;
const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');

/** 図ごとの、本文・図に出る文字・押すと操作の欄が出るもの・足すボタン・足したものの仮の名前 */
const DIAGRAMS: readonly {
  readonly name: string;
  readonly source: string;
  readonly targets: readonly string[];
  readonly add: readonly [string, string];
  readonly made: readonly [string, string];
}[] = [
  {
    ...{ name: 'class', add: ['+ Class', '＋ クラス'], made: ['Class1', 'Class1'] },
    source: uml('package P {', 'class User {', '+id', '}', '}', 'class Item', 'User --> Item'),
    targets: ['[data-id="n:User"] header', '[data-id="p:P"] header', '.react-flow__edge'],
  },
  {
    ...{ name: 'sequence', add: ['+ Participant', '＋ 参加者'], made: ['Participant1', '参加者1'] },
    source: uml('Alice -> Bob : hello', 'newpage'),
    targets: ['[data-participant="Alice"]', '[data-message="m0"] text'],
  },
  {
    ...{ name: 'state', add: ['+ State', '＋ 状態'], made: ['State1', '状態1'] },
    source: uml('[*] --> Idle', 'Idle --> Busy : start', 'Busy --> [*]'),
    targets: ['[data-id="Idle"]', '.transition-label'],
  },
  {
    ...{ name: 'activity', add: ['+ Add at the end', '＋ 最後に足す'], made: ['Action1', '処理1'] },
    source: uml('start', ':Read;', 'if (Found?) then (yes)', ':Show;', 'endif'),
    targets: ['.mark.action', '.mark.test', '.wire .hit'],
  },
  {
    ...{
      name: 'component',
      add: ['+ Element', '＋ 部品'],
      made: ['Component1', 'コンポーネント1'],
    },
    source: uml('package Shop {', '[Web]', '}', 'database Orders', '[Web] --> Orders : SQL'),
    targets: ['[data-id="Web"]', '[data-id="Shop"] strong', '.transition-label'],
  },
];

/** 図の画面の、見える文字・読み上げの文字・吹き出し。隠れているものも含む。 */
const wordsOf = (page: Page) =>
  page.evaluate(() => {
    const words = [document.title, document.querySelector('.cm-content')?.ariaLabel ?? ''];
    for (const element of document.querySelectorAll('.editor, .editor *')) {
      for (const name of ['aria-label', 'title', 'placeholder'])
        words.push(element.getAttribute(name) ?? '');
      if (element.closest('style')) continue;
      for (const node of element.childNodes)
        if (node.nodeType === Node.TEXT_NODE) words.push(node.nodeValue ?? '');
    }
    return [...new Set(words.map((w) => w.trim()))].filter((w) => w !== '');
  });

/** 5 種類の図で、足し、選び、断られて、出る文字をすべて調べる。 */
async function expectLanguage(page: Page, isJapanese: boolean) {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', isJapanese ? 'ja' : 'en');
  const code = codeOf(page, isJapanese ? 'コード' : 'Code');
  const actions = page.getByRole('toolbar', {
    name: isJapanese ? '選んだものへの操作' : 'Selection tools',
  });
  const english: string[] = [];
  const check = async (place: string) => {
    const words = await wordsOf(page);
    expect(words.length, place).toBeGreaterThan(5);
    if (!isJapanese)
      expect(
        words.filter((w) => JAPANESE.test(w)),
        place,
      ).toEqual([]);
    english.push(...words.filter((w) => !JAPANESE.test(w)));
  };
  for (const { name, source, targets, add, made } of DIAGRAMS) {
    const [addName, newName] = isJapanese ? [add[1], made[1]] : [add[0], made[0]];
    await code.fill(source);
    const button = page.getByRole('button', { name: addName, exact: true });
    await expect(button).toBeVisible();
    for (const target of targets) {
      // 出た直後の図は、画面に合わせて 1 度動く。その間に押すと外れるので、押し直す
      await expect(async () => {
        // 前に選んだものの欄が、次に押す所を隠すことがある
        await page.keyboard.press('Escape');
        await expect(actions).toHaveCount(0, { timeout: 1_000 });
        await page.locator('.editor').locator(target).first().click({ force: true });
        await expect(actions, `${name} ${target}`).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 10_000 });
      await check(`${name} ${target}`);
    }
    await button.click();
    await expect(page.locator('.label-field')).toHaveValue(newName);
    await check(`${name} ${addName}`);
    await page.keyboard.press('Enter');
    await expectCode(page).toMatch(new RegExp(newName));
  }
  // 書きかけの理由と、操作を断る理由
  await code.fill(uml('class A {'));
  await expect(page.getByRole('alert')).toContainText(
    isJapanese ? '直るまで、図からは変えられません' : 'cannot be edited until this is fixed',
  );
  await check('alert');
  await code.fill(uml('Alice -> Alice : hello'));
  await page.locator('[data-participant="Alice"]').click();
  await page.keyboard.press('Delete');
  await expect(page.getByRole('status')).toHaveText(
    isJapanese ? '最後の参加者は消せません' : 'The last participant cannot be deleted',
  );
  await check('status');
  // PlantUML で確かめる画面と、そこに出る説明
  await code.fill("@startuml\n!include a.puml\nclass A\n@enduml\n' @canvas-pos A 1 2\n");
  await page
    .getByRole('button', { name: isJapanese ? 'PlantUML で確認' : 'Check with PlantUML' })
    .click();
  await expect(page.getByRole('dialog').getByRole('img')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('dialog').getByRole('paragraph')).toHaveCount(3);
  await check('preview');
  // 日本語の画面に英語で残ってよいのは、本文の語と、PlantUML の語だけ
  if (isJapanese)
    expect(
      english.filter((w) => / (?:to|the|a|and) |^(?:Add|Delete|Edit|Zoom|Press|Fit|Drag) /.test(w)),
    ).toEqual([]);
}

test.describe('英語のブラウザ', () => {
  test.use({ locale: 'en-US' });
  // @verifies SPEC-LANG-001 SPEC-LANG-002
  test('ST-LANG-01 5 種類の図の文言が、読み上げと吹き出しも含めて英語になる', async ({ page }) => {
    await expectLanguage(page, false);
  });
});

test.describe('フランス語のブラウザ', () => {
  test.use({ locale: 'fr-FR' });
  // @verifies SPEC-LANG-001
  test('ST-LANG-02 日本語でも英語でもない表示言語では、英語になる', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: '+ Class', exact: true })).toBeVisible();
  });
});

test.describe('日本語のブラウザ', () => {
  test.use({ locale: 'ja-JP' });
  // @verifies SPEC-LANG-001 SPEC-LANG-002
  test('ST-LANG-03 5 種類の図の文言が、読み上げと吹き出しも含めて日本語になる', async ({
    page,
  }) => {
    await expectLanguage(page, true);
  });
});
