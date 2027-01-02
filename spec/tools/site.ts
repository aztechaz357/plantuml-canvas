/** 使い方: `just site`。文書とカバレッジを、`dist-site` に 1 つのサイトとしてまとめる。 */
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import mermaid from 'mermaid';
import { COVERAGE, type Facts, layout, type Page, readResults, renderPage } from './pages.ts';
import { read, readImplementations, root } from './sources.ts';

const out = join(root, 'dist-site');

const pages: readonly Page[] = [
  {
    source: 'spec/generated/requirements-spec.md',
    path: 'requirements-spec.html',
    title: '要求仕様書',
    summary: '何のために、何ができるのか。要求 → 理由 → 仕様の順に書く（USDM）。',
  },
  {
    source: 'spec/generated/specification.md',
    path: 'specification.html',
    title: '仕様書',
    summary: '仕様ごとの定数・種別・検証の方法。',
  },
  {
    source: 'docs/design/architecture-design.md',
    path: 'architecture-design.html',
    title: 'アーキテクチャ設計書',
    summary: '構造と、そう決めた理由。',
  },
  {
    source: 'docs/design/test-design.md',
    path: 'test-design.html',
    title: 'テスト設計書',
    summary: 'どこで何をどう確かめるか。自動で確かめられないことも書く。',
  },
  {
    source: 'spec/generated/test-spec.md',
    path: 'test-spec.html',
    title: 'テスト仕様書',
    summary: 'テストの一覧と、それぞれが確かめる仕様。',
  },
  {
    source: 'spec/generated/traceability-matrix.md',
    path: 'traceability-matrix.html',
    title: 'トレーサビリティマトリクス',
    summary: '要求から仕様、実装、テストまでのつながり。コードを変えるときの影響も調べられる。',
  },
  {
    source: 'docs/release.md',
    path: 'release.html',
    title: '公開のしかた',
    summary: '拡張機能の配布ファイルを作り、配る手順。',
  },
  {
    source: 'docs/branch-protection.md',
    path: 'branch-protection.html',
    title: 'main の保護と鍵の管理',
    summary: 'main を守る設定と、鍵の置き場所、困ったときの戻し方。',
  },
  {
    source: 'GLOSSARY.md',
    path: 'glossary.html',
    title: '用語集',
    summary: '文書で使う用語の意味。',
  },
];

const write = (file: string, content: string) => writeFileSync(join(out, file), content);

type Ratio = { readonly pct: number };
const { total }: { total: { lines: Ratio; branches: Ratio } } = JSON.parse(
  read('coverage/coverage-summary.json'),
);

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync(join(root, 'coverage'), join(out, 'coverage'), { recursive: true });
cpSync(join(root, 'packages/webview/node_modules/.cache/mock'), join(out, 'app'), {
  recursive: true,
});
cpSync(join(root, 'site/style.css'), join(out, 'style.css'));
cpSync(join(root, 'docs/images/icon.svg'), join(out, 'icon.svg'));

const facts: Facts = {
  lines: new Map(readImplementations().map((c) => [`${c.file} ${c.symbol}`, c.line])),
  results: readResults(JSON.parse(read('test-results/vitest.json'))),
};

let count = 0;
/** 1 つのページに並べるので、図ごとに ID を変える */
const draw = async (source: string) => (await mermaid.render(`diagram-${++count}`, source)).svg;
for (const page of pages) {
  write(page.path, await renderPage(read(page.source), page, pages, draw, facts));
}

const entry = (href: string, title: string, summary: string) =>
  `<div><dt><a href="${href}">${title}</a></dt><dd>${summary}</dd></div>`;
const REPOSITORY = 'https://github.com/aztechaz357/canvext-for-plantuml';
const body = `<h1><img class="logo" src="icon.svg" alt="" />Canvext for PlantUML</h1>
<p>PlantUML のクラス図を、コードと図の両方から編集する VS Code の拡張機能。ブラウザ版は、入れる前に操作を試すためのもので、ファイルの保存はできない。</p>
<p class="actions"><a class="primary" href="app/index.html">ブラウザ版を開く</a><a href="${REPOSITORY}">GitHub</a><a href="${REPOSITORY}/issues">Issue</a><a href="https://github.com/users/aztechaz357/projects/14">ロードマップ</a></p>
<h2>文書</h2>
<dl>
${pages.map((p) => entry(p.path, p.title, p.summary)).join('\n')}
${entry(
  COVERAGE.path,
  COVERAGE.title,
  `画面を使わないテストが通ったコードの割合。行 ${total.lines.pct}%、分岐 ${total.branches.pct}%。画面の部分は Chrome と VS Code で確かめていて、この数字には入らない。`,
)}
</dl>`;
write('index.html', layout('Canvext for PlantUML', body, pages, 'index.html'));
console.log(`${out} に ${pages.length} 件の文書をまとめた`);
