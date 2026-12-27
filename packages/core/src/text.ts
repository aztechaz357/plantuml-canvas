/** 利用者に見せる言語。 */
export type Language = 'en' | 'ja';

/** 利用者に見せる文。出す所で言語を選ぶまで、両方を持つ。 */
export type Text = Readonly<Record<Language, string>>;

// @trace SPEC-LANG-003
export const text = (en: string, ja: string): Text => ({ en, ja });

// @trace SPEC-LANG-001
/** `ja-JP` のような表示言語から、使う言語を選ぶ。日本語のほかは、英語にする。 */
export const languageOf = (tag: string): Language => (/^ja(?:-|$)/i.test(tag) ? 'ja' : 'en');

/** 本文にある名前のように、1 つの言語しかなければ、そのまま出す。 */
export const say = (words: Text | string, language: Language): string =>
  typeof words === 'string' ? words : words[language];

/** 行の番号を付けた文。`line` は 0 から数えた行 */
export const onLine = (line: number, { en, ja }: Text): Text =>
  text(`Line ${line + 1}: ${en}`, `${line + 1} 行目: ${ja}`);
