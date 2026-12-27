import type { GraphNode, Size } from '@plantuml-canvas/core';

/** 14px の文字の幅 */
export type Measure = (text: string, isBold?: boolean) => number;

// diagram.css の高さと同じ値にする
export const HEADER_HEIGHT = 32;
export const STEREOTYPE_HEIGHT = 18;
export const ROW_HEIGHT = 22;
const PADDING = 12;
const MIN_WIDTH = 120;
const BODY_PADDING = 8;

/** 箱の上に出す文字。`stereotypes` は `«interface» «entity»` */
export function captionOf({ label, keyword, modifiers }: GraphNode) {
  const generic = /^<(?!<)[^<>]*(?:<[^<>]*>[^<>]*)*>/.exec(modifiers)?.[0] ?? '';
  const names = [...modifiers.slice(generic.length).matchAll(/<<(.*?)>>/g)].map((m) => m[1]);
  const kinds = keyword === 'class' ? names : [keyword.replace(/\s+class$/, ''), ...names];
  return { title: label + generic, stereotypes: kinds.map((k) => `«${k}»`).join(' ') };
}

/** 線のラベルと多重度の大きさ。diagram.css の余白と行の高さに合わせる */
export const labelSize = (label: string, measure: Measure): Size => {
  if (label === '') return { width: 0, height: 0 };
  const lines = label.split('\\n');
  const width = Math.max(...lines.map((l) => measure(l)));
  return { width: Math.ceil(width) + 10, height: lines.length * 18 + 2 };
};
export const endSize = (text: string, measure: Measure): Size => ({
  width: Math.ceil(measure(text)) + 4,
  height: 18,
});

// @trace SPEC-VIEW-005
/** 表示してから測ると図が 2 回動くので、文字の幅から先に決める。 */
export function nodeSize(node: GraphNode, measure: Measure): Size {
  const { title, stereotypes } = captionOf(node);
  const widths = [
    measure(title, true),
    measure(stereotypes),
    ...node.members.map((m) => measure(m.text)),
  ];
  return {
    width: Math.max(MIN_WIDTH, Math.ceil(Math.max(...widths)) + PADDING * 2),
    height:
      HEADER_HEIGHT +
      (stereotypes ? STEREOTYPE_HEIGHT : 0) +
      Math.max(1, node.members.length) * ROW_HEIGHT +
      BODY_PADDING,
  };
}
