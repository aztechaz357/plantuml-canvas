/** 使い方: `just images`。README に使う画像と GIF を、本物の VS Code を動かして作り直す。ffmpeg が要る。 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FrameLocator, Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

type Point = { readonly x: number; readonly y: number };

const IMAGES = '../../docs/images';
const LOOK = {
  'workbench.colorTheme': 'Default Light Modern',
  'workbench.activityBar.location': 'hidden',
  'workbench.sideBar.location': 'right',
  'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'chat.disableAIFeatures': true,
  'window.commandCenter': false,
  'editor.minimap.enabled': false,
  'editor.fontSize': 15,
};

/** 図の全体を、等倍より大きくせずに出す。 */
async function showWhole(diagram: FrameLocator) {
  await diagram.locator('.react-flow__controls-fitview').click();
  const viewport = diagram.locator('.react-flow__viewport');
  await expect(async () => {
    await viewport.page().waitForTimeout(400);
    const zoom = await viewport.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
    if (zoom <= 1) return;
    await diagram.locator('.react-flow__controls-zoomout').click();
    throw new Error('まだ拡大されている');
  }).toPass({ timeout: 15_000 });
}

/** 図の種類と、選んで見せるもの */
const SHOTS = [
  ['class', 'order', null],
  ['sequence', 'sequence', '[data-message="m1"] text'],
  ['state', 'state', null],
  ['activity', 'activity', '.mark.test'],
  ['component', 'component', null],
] as const;

/** 言語ごとの、見本のフォルダと、画像の名前の終わり */
const LANGUAGES = [
  { language: 'en', title: '英語', examples: '../../examples/en', suffix: '.en' },
  { language: 'ja', title: '日本語', examples: '../../examples', suffix: '' },
] as const;

for (const { language, title, examples, suffix } of LANGUAGES)
  for (const [name, example, target] of SHOTS) {
    test.describe(`${title} ${name}`, () => {
      const content = readFileSync(`${examples}/${example}.puml`, 'utf8');
      test.use({ content, fileName: `${example}.puml`, settings: LOOK, language });
      test(`画面 ${name}${suffix}.png`, async ({ vscode: { page, diagram, waitForDiagram } }) => {
        await waitForDiagram();
        await page.keyboard.press('Control+B');
        await page.waitForTimeout(500);
        await showWhole(diagram);
        if (target) await diagram.locator(target).first().click();
        await page.waitForTimeout(800);
        await page.locator('.part.editor').screenshot({ path: `${IMAGES}/${name}${suffix}.png` });
      });
    });
  }

/** 録画には入らない、説明の文とマウスの矢印を、画面に重ねて出す。 */
async function addOverlay(page: Page) {
  await page.evaluate(() => {
    const caption = document.createElement('div');
    caption.id = 'guide-caption';
    Object.assign(caption.style, {
      ...{ position: 'fixed', left: '25%', bottom: '44px', transform: 'translateX(-50%)' },
      ...{ padding: '10px 24px', borderRadius: '8px', background: '#3d1530', color: '#fff' },
      font: '600 20px "Segoe UI", "Yu Gothic UI", sans-serif',
      ...{ zIndex: '100000', pointerEvents: 'none', whiteSpace: 'nowrap' },
    });
    const ns = 'http://www.w3.org/2000/svg';
    const cursor = document.createElementNS(ns, 'svg');
    cursor.id = 'guide-cursor';
    cursor.setAttribute('width', '24');
    cursor.setAttribute('height', '24');
    Object.assign(cursor.style, {
      ...{ position: 'fixed', left: '0', top: '0', zIndex: '100001', pointerEvents: 'none' },
    });
    const arrow = document.createElementNS(ns, 'path');
    arrow.setAttribute('d', 'M2 2 L2 19 L6.5 15 L9.5 21.5 L12.5 20 L9.5 14 L15.5 14 Z');
    arrow.setAttribute('fill', '#111');
    arrow.setAttribute('stroke', '#fff');
    arrow.setAttribute('stroke-width', '1.5');
    cursor.append(arrow);
    document.body.append(caption, cursor);
  });
}

const say = (page: Page, text: string) =>
  page.evaluate((value) => {
    const caption = document.getElementById('guide-caption');
    if (caption) caption.textContent = value;
  }, text);

/** 見る人が追える速さで、マウスと矢印を動かす。 */
function pointer(page: Page, start: Point) {
  let now = start;
  return async (to: Point) => {
    const from = now;
    const steps = 14;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const ease = t * t * (3 - 2 * t);
      now = { x: from.x + (to.x - from.x) * ease, y: from.y + (to.y - from.y) * ease };
      await page.mouse.move(now.x, now.y);
      await page.evaluate(({ x, y }) => {
        const cursor = document.getElementById('guide-cursor');
        if (cursor) cursor.style.transform = `translate(${x - 2}px, ${y - 2}px)`;
      }, now);
      await page.waitForTimeout(30);
    }
  };
}

async function centerOf(target: Locator): Promise<Point> {
  const box = await target.boundingBox();
  if (!box) throw new Error('見えない場所は指せない');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** 操作の間の画面を、かかった時間のとおりに再生する GIF にする。 */
async function record(page: Page, dir: string, file: string, act: () => Promise<void>) {
  const clip = await page.locator('.part.editor').boundingBox();
  if (!clip) throw new Error('エディタが見えない');
  mkdirSync(dir, { recursive: true });
  // 1 枚ずつ `screenshot` で撮ると、その間のクリックが図に届かない。画面の更新を受け取る形にする
  const session = await page.context().newCDPSession(page);
  const frames: { path: string; at: number }[] = [];
  session.on('Page.screencastFrame', ({ data, sessionId }) => {
    const path = join(dir, `${String(frames.length).padStart(4, '0')}.png`);
    writeFileSync(path, Buffer.from(data, 'base64'));
    frames.push({ path, at: performance.now() });
    session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await session.send('Page.startScreencast', { format: 'png' });
  await act();
  await session.send('Page.stopScreencast');
  const end = performance.now();
  const entry = (path: string) => `file '${path.replaceAll('\\', '/')}'`;
  const list = frames.flatMap(({ path, at }, i) => [
    entry(path),
    `duration ${(((frames[i + 1]?.at ?? end) - at) / 1000).toFixed(3)}`,
  ]);
  // concat は最後の 1 枚の長さを無視するので、もう一度並べ、全体の長さで切る
  const last = frames.at(-1);
  if (last) list.push(entry(last.path));
  const length = ((end - (frames[0]?.at ?? end)) / 1000).toFixed(3);
  writeFileSync(join(dir, 'list.txt'), list.join('\n'));
  // 録画の大きさは、画面の拡大率によって変わるので、割合で切り抜く
  const full = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const [w, h] = [clip.width / full.width, clip.height / full.height];
  const [x, y] = [clip.x / full.width, clip.y / full.height];
  const filter = [
    `crop=iw*${w}:ih*${h}:iw*${x}:ih*${y}`,
    'fps=10',
    'scale=960:-1:flags=lanczos',
    'split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
  ].join(',');
  const input = ['-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt')];
  const output = ['-vf', filter, '-t', length, `${IMAGES}/${file}`];
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...input, ...output]);
}

/** 使い方の録画に出す文 */
const GUIDES = [
  {
    ...{ title: '英語', language: 'en', file: 'guide.en.gif' },
    ...{ ui: 'Screens', web: 'Web app', server: 'Server', api: 'Order API', db: 'Order DB' },
    ...{ pay: 'Payment', renamed: 'Order page', field: 'Element name' },
    codeFirst: 'Change the code, and the diagram follows',
    diagramFirst: 'Change the diagram, and the code follows',
  },
  {
    ...{ title: '日本語', language: 'ja', file: 'guide.gif' },
    ...{ ui: '画面', web: 'Web アプリ', server: 'サーバー', api: '注文 API', db: '注文 DB' },
    ...{ pay: '決済', renamed: '注文の画面', field: '部品の名前' },
    codeFirst: 'コードを変えると、図が変わる',
    diagramFirst: '図を変えると、コードが変わる',
  },
] as const;

for (const guide of GUIDES)
  test.describe(`${guide.title} 使い方`, () => {
    const content = [
      '@startuml',
      `package "${guide.ui}" {`,
      `  [${guide.web}] as Web`,
      '}',
      `node "${guide.server}" {`,
      `  [${guide.api}] as Api`,
      `  database "${guide.db}" as Db`,
      '}',
      'Web --> Api : HTTPS',
      '@enduml',
      '',
    ].join('\n');
    test.use({ content, fileName: 'order.puml', settings: LOOK, language: guide.language });
    test(`使い方 ${guide.file}`, async ({ vscode }, { outputDir }) => {
      const { page, diagram } = vscode;
      const node = (id: string) => diagram.locator(`.react-flow__node[data-id="${id}"]`);
      const code = page.locator('.editor-group-container').first().locator('.view-lines');
      const line = (text: string) => code.locator('.view-line').filter({ hasText: text });
      await vscode.waitForDiagram();
      await page.keyboard.press('Control+B');
      await page.waitForTimeout(500);
      await showWhole(diagram);
      await line('HTTPS').click();
      await page.keyboard.press('End');
      await addOverlay(page);
      const start = await centerOf(code);
      const move = pointer(page, start);
      await move({ x: start.x, y: start.y + 60 });

      await record(page, outputDir, guide.file, async () => {
        await say(page, guide.codeFirst);
        await page.waitForTimeout(1200);
        await page.keyboard.type(`\ncloud "${guide.pay}" as Pay`, { delay: 90 });
        await expect(node('Pay')).toBeVisible();
        await page.waitForTimeout(1500);

        await say(page, guide.diagramFirst);
        await move(await centerOf(node('Web')));
        await page.waitForTimeout(300);
        await node('Web').dblclick();
        const field = diagram.getByRole('textbox', { name: guide.field });
        await expect(field).toBeFocused();
        await page.waitForTimeout(500);
        await page.keyboard.press('Control+A');
        await page.keyboard.type(guide.renamed, { delay: 120 });
        await page.keyboard.press('Enter');
        await expect(line(guide.renamed)).toBeVisible();
        await page.waitForTimeout(1500);

        for (const to of ['Db', 'Pay']) {
          await move(await centerOf(node('Api')));
          const handle = node('Api').locator('.react-flow__handle-bottom');
          await move(await centerOf(handle));
          await handle.hover();
          await page.waitForTimeout(300);
          await page.mouse.down();
          await move(await centerOf(node(to)));
          await page.waitForTimeout(300);
          await page.mouse.up();
          await expect(code).toContainText(new RegExp(`Api\\s-->\\s${to}`));
          await page.waitForTimeout(1200);
          // 操作の欄が次の丸を隠すので、余白を押して選択を外す
          const pane = await diagram.locator('.react-flow__pane').boundingBox();
          if (!pane) throw new Error('図が見えない');
          await move({ x: pane.x + pane.width * 0.12, y: pane.y + pane.height / 2 });
          await page.mouse.down();
          await page.mouse.up();
          await page.waitForTimeout(500);
        }
        // つながった図を、じっくり見せる
        await page.waitForTimeout(3000);
      });
    });
  });
