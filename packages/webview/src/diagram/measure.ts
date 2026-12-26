import type { Measure } from './node-size.ts';

let context: CanvasRenderingContext2D | null = null;

export const measureText: Measure = (text, isBold = false) => {
  context ??= document.createElement('canvas').getContext('2d');
  if (!context) return text.length * 14;
  const { fontFamily } = getComputedStyle(document.body);
  context.font = `${isBold ? '600 ' : ''}14px ${fontFamily}`;
  return context.measureText(text).width;
};
