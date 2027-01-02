import type { GraphNode, Member, Size } from '@canvext-for-plantuml/core';

/** 14px の文字の幅 */
export type Measure = (text: string, isBold?: boolean) => number;

// diagram.css の高さと同じ値にする
export const HEADER_HEIGHT = 32;
export const STEREOTYPE_HEIGHT = 18;
export const ROW_HEIGHT = 22;
const PADDING = 12;
const MIN_WIDTH = 120;
const BODY_PADDING = 8;
/** 属性と操作の区画を分ける線と、その上下の余白 */
const COMPARTMENT_GAP = 7;
/** 斜体は、測った幅より少し広がることがある */
const ITALIC_SLACK = 8;

/** 名前の上に書く、UML の種類の語。抽象クラスは、語でなく名前の斜体で示す */
const keywordsOf = ({ kind, keyword }: GraphNode): readonly string[] => {
  if (kind === 'class' || kind === 'abstract') return [];
  return [kind === 'enum' ? 'enumeration' : keyword.replace(/\s+class$/, '')];
};

// @trace SPEC-VIEW-018
/** 箱の上に出す文字。`stereotypes` は `«interface» «entity»` */
export function captionOf(node: GraphNode) {
  const { label, modifiers } = node;
  const generic = /^<(?!<)[^<>]*(?:<[^<>]*>[^<>]*)*>/.exec(modifiers)?.[0] ?? '';
  const names = [...modifiers.slice(generic.length).matchAll(/<<(.*?)>>/g)].map((m) => m[1]);
  const kinds = [...keywordsOf(node), ...names];
  return { title: label + generic, stereotypes: kinds.map((k) => `«${k}»`).join(' ') };
}

// @trace SPEC-VIEW-018
/** メンバーの、図に出す文字。`{static}` などの指定は、下線と斜体にする */
export function memberView({ kind, text }: Member) {
  if (kind === 'separator') {
    const name = text.replace(/^(?:--|==|\.\.|__)\s*/, '').replace(/\s*(?:--|==|\.\.|__)$/, '');
    return { visibility: '', name, rest: '', isStatic: false, isAbstract: false };
  }
  const isStatic = /\{(?:static|classifier)\}/i.test(text);
  const isAbstract = /\{abstract\}/i.test(text);
  const bare = text
    .replace(/^([-+#~]?)\s*\{(?:static|classifier|abstract|field|method)\}\s*/i, '$1')
    .replace(/\s*\{(?:static|classifier|abstract|field|method)\}/gi, '')
    .trim();
  const [, visibility = '', name = '', rest = ''] =
    /^([-+#~]?\s*)([^(:]*?)(\s*[(:].*)?$/.exec(bare) ?? [];
  return { visibility, name, rest: isAbstract ? `${rest} {abstract}` : rest, isStatic, isAbstract };
}

/** 属性と操作の区画。区切りの線を書いた本文では、書いた順のまま分けない */
export function compartmentsOf({ members }: GraphNode): readonly (readonly Member[])[] {
  if (members.some((m) => m.kind === 'separator')) return [members];
  const [fields, methods] = [
    members.filter((m) => m.kind === 'field'),
    members.filter((m) => m.kind === 'method'),
  ];
  return fields.length > 0 && methods.length > 0 ? [fields, methods] : [members];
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
    measure(title, true) + (node.kind === 'abstract' ? ITALIC_SLACK : 0),
    measure(stereotypes),
    ...node.members.map((m) => {
      const { visibility, name, rest, isAbstract } = memberView(m);
      return measure(visibility + name + rest) + (isAbstract ? ITALIC_SLACK : 0);
    }),
  ];
  return {
    width: Math.max(MIN_WIDTH, Math.ceil(Math.max(...widths)) + PADDING * 2),
    height:
      HEADER_HEIGHT +
      (stereotypes ? STEREOTYPE_HEIGHT : 0) +
      Math.max(1, node.members.length) * ROW_HEIGHT +
      (compartmentsOf(node).length - 1) * COMPARTMENT_GAP +
      BODY_PADDING,
  };
}
