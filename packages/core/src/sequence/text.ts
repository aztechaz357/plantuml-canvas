/** 飾りの印を除き、`\n` で行に分ける。 */
export const textLines = (written: string): string[] =>
  written
    .trim()
    .replace(/<\/?(?:b|i|u|s|w|strike|plain|color|size|back|font|sub|sup)(?:[:=\s][^<>]*)?>/gi, '')
    .replace(/(\*\*|""|__|~~)(?=\S)(.+?)\1/g, '$2')
    .replace(/(?<![:/])\/\/(?=[^\s/])(.+?)\/\//g, '$1')
    .split(/\\n/)
    .map((line) => line.trim());
