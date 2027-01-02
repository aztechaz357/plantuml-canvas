import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { releaseNotes } from '../tools/release.ts';
import { read, root } from '../tools/sources.ts';

const changelog = '# 変更履歴\n\n## 0.2.0\n\n- 新しい\n\n## 0.1.1\n\n## 0.1.0\n\n- はじめ\n';

// @verifies SPEC-ARCH-006 SPEC-ARCH-007
describe('SA-NOTES 公開する前の確認', () => {
  it('その版の変更点だけを取り出す', () => {
    expect(releaseNotes('v0.2.0', '0.2.0', changelog)).toBe('- 新しい\n');
    expect(releaseNotes('v0.1.0', '0.1.0', changelog)).toBe('- はじめ\n');
  });

  it.each(['v0.1.0', '0.2.0', 'v0.2.0-beta', ''])('版の番号と違うタグ「%s」では止まる', (tag) => {
    expect(() => releaseNotes(tag, '0.2.0', changelog)).toThrow('v0.2.0');
  });

  it.each(['0.1.1', '0.2', '0.2.00', '10.2.0'])('%s の変更点がなければ止まる', (version) => {
    expect(() => releaseNotes(`v${version}`, version, changelog)).toThrow('変更点がない');
  });

  it('今の版の変更点が書いてあり、配布ファイルに入る', () => {
    const { version, files } = JSON.parse(read('packages/vscode-extension/package.json'));
    const current = read('packages/vscode-extension/CHANGELOG.md');
    expect(releaseNotes(`v${version}`, version, current)).not.toBe('');
    expect(files).toContain('CHANGELOG.md');
  });
});

type Job = {
  needs?: string;
  permissions?: Record<string, string>;
  steps: { run?: string; uses?: string }[];
};

// @verifies SPEC-ARCH-007
describe('SA-RELEASE 公開の仕組み', () => {
  const workflow = parse(read('.github/workflows/release.yml'));
  const jobs = workflow.jobs as Record<string, Job>;
  const commands = (name: string) => (jobs[name]?.steps ?? []).map(({ run }) => run ?? '');

  it('版のタグを付けたときだけ動く', () => {
    expect(workflow.on).toEqual({ push: { tags: ['v*.*.*'] } });
  });

  it('公開できる権限は、公開する処理だけに渡す', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
    const trusted = Object.keys(jobs).filter((name) => jobs[name]?.permissions?.['id-token']);
    expect(trusted).toEqual(['publish']);
  });

  it('main にあるコミットで、版がそろい、テストに通ったものだけを公開する', () => {
    const build = commands('build').join('\n');
    for (const part of ['--is-ancestor', 'release.ts', 'just all', 'just e2e-vscode'])
      expect(build).toContain(part);
    expect(jobs.publish?.needs).toBe('build');
    expect(jobs.release?.needs).toBe('publish');
  });

  it('作り直さず、テストした配布ファイルそのものを、鍵を使わずに公開する', () => {
    const publish = commands('publish').join('\n');
    expect(publish).toContain('--oidc');
    expect(publish).toMatch(/--packagePath \S*canvext-for-plantuml\.vsix/);
    expect(publish).not.toMatch(/just package|run package|--pat/);
    expect(read('.github/workflows/release.yml')).not.toContain('secrets.');
  });

  it('公開の命令を起動できる', () => {
    const publish = commands('publish').find((run) => run.includes('vsce publish')) ?? '';
    const vsce = publish.slice(0, publish.indexOf(' publish '));
    expect(execSync(`${vsce} --version`, { cwd: root, encoding: 'utf8' })).toMatch(/^\d+\.\d+/);
    // ふだんは数秒。ほかの検査と同時に動いて、PC が混むと延びる
  }, 120_000);
});

// @verifies SPEC-ARCH-006
describe('SA-IMAGES 説明の画像', () => {
  it.each([
    'README.md',
    'packages/vscode-extension/README.md',
    'packages/vscode-extension/README.ja.md',
  ])('%s の画像がある', (file) => {
    const images = [...read(file).matchAll(/docs\/images\/[\w.-]+/g)].map(([path]) => path);
    expect(images.length).toBeGreaterThan(0);
    expect(images.filter((path) => !existsSync(resolve(root, path)))).toEqual([]);
  });
});
