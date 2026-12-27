import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const JAPANESE = /[ぁ-んァ-ヶー一-龠々＋（）「」、。]/;

/** 表示言語に関わらず、本文にそのまま書き込む語 */
const WRITTEN = /^const (?:YES|NO) = '(?:はい|いいえ)';$/m;

const withoutComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\/|(?<![:'"`\\])\/\/.*/g, (found) => found.replace(/[^\n]/g, ' '));

/** 引用符の始まりから、閉じる引用符の次の位置まで進む。 */
function skipString(code: string, start: number): number {
  const quote = code[start];
  for (let i = start + 1; i < code.length; i++) {
    if (code[i] === '\\') i++;
    else if (code[i] === quote) return i + 1;
    else if (quote === '`' && code.startsWith('${', i)) i = argumentsOf(code, i + 2).end - 1;
  }
  throw new Error(`閉じていない文字列: ${code.slice(start, start + 40)}`);
}

/** 開く括弧の次の位置から、閉じる括弧までを、コンマで分ける。`end` は閉じる括弧の次 */
function argumentsOf(code: string, start: number): { args: string[]; end: number } {
  const args: string[] = [];
  let depth = 0;
  let from = start;
  for (let i = start; i < code.length; i++) {
    const c = code[i] ?? '';
    if (/['"`]/.test(c)) i = skipString(code, i) - 1;
    else if (/[([{]/.test(c)) depth++;
    else if (/[)\]}]/.test(c) && depth-- === 0)
      return { args: [...args, code.slice(from, i)], end: i + 1 };
    else if (c === ',' && depth === 0) {
      args.push(code.slice(from, i));
      from = i + 1;
    }
  }
  throw new Error(`閉じていない括弧: ${code.slice(start, start + 40)}`);
}

/** 言語を選ばずに出している日本語と、英語と日本語のそろっていない `text(…)`。 */
function problemsIn(source: string): string[] {
  const code = withoutComments(source.replaceAll('\r\n', '\n')).replace(
    new RegExp(WRITTEN, 'gm'),
    '',
  );
  const problems: string[] = [];
  let rest = '';
  let at = 0;
  for (const { index } of code.matchAll(/\btext\((?=\s*['"`])/g)) {
    // `text(…)` の中の `text(…)` は、外側のものと一緒に調べる
    if (index < at) continue;
    const { args, end } = argumentsOf(code, index + 'text('.length);
    const [en = '', ja = ''] = args.map((a) => a.trim());
    // 仮の値の空の文は、どちらの言語でも同じ
    if (JAPANESE.test(en) || ja === '' || (en !== ja && !JAPANESE.test(ja) && !SAME.has(ja)))
      problems.push(code.slice(index, end));
    rest += code.slice(at, index);
    at = end;
  }
  rest += code.slice(at);
  return [...problems, ...rest.split('\n').filter((line) => JAPANESE.test(line))].map((p) =>
    p.trim(),
  );
}
/** 日本語でも、PlantUML の語のまま出すもの */
const SAME = new Set(["'enum'"]);

// @verifies SPEC-LANG-003
describe('UT-WORDS 英語と日本語の文言の抜け', () => {
  it.each([
    ['言語を選ばない文字列', "const a = '保存';"],
    ['言語を選ばない JSX の文字', '<button>\n  保存\n</button>'],
    ['言語を選ばない属性', '<div title="保存" />'],
    ['英語の所の日本語', "text('保存', '保存')"],
    ['日本語の書き忘れ', "text('Save', 'Save it')"],
    ['`text` の外の日本語', "text('Save (', '保存 (') + '保存'"],
  ])('見つける: %s', (_, code) => {
    expect(problemsIn(code)).toHaveLength(1);
  });

  it.each([
    ['コメント', "// 保存\n/** 保存 */\nconst a = 'Save';"],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: 調べるコードの中の文字
    ['値の入る文', '`${n}`;\ntext(`Line ${f({ a: "}" })}: x`, `${n} 行目: x`);'],
    ['閉じない括弧のある文', "text('Required --(', '受け口 --(');\nconst a = 1;"],
  ])('見逃してよい: %s', (_, code) => {
    expect(problemsIn(code)).toEqual([]);
  });

  it.each(['core', 'webview', 'vscode-extension'])('%s の文言が、両方の言語でそろう', (name) => {
    const files = globSync(`packages/${name}/src/**/*.{ts,tsx}`).filter(
      (file) => !/\.test\.ts$|[\\/]testing[\\/]/.test(file),
    );
    expect(files.length).toBeGreaterThan(0);
    const found = files.flatMap((file) =>
      problemsIn(readFileSync(file, 'utf8')).map((problem) => ({ file, problem })),
    );
    expect(found).toEqual([]);
  });
});
