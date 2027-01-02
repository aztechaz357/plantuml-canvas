import type { EditableKind } from '@canvext-for-plantuml/core';
import { type Text, text } from '@canvext-for-plantuml/core';

/** 図から足し、選べるクラスの種類 */
export const CLASS_KINDS: readonly (readonly [EditableKind, Text])[] = [
  ['class', text('Class', 'クラス')],
  ['interface', text('Interface', 'インターフェース')],
  ['abstract', text('Abstract', '抽象クラス')],
  ['enum', text('Enum', 'enum')],
];

/** 足したときの名前。後ろに番号を付ける */
export const NEW_NAMES: Record<EditableKind, string> = {
  class: 'Class',
  interface: 'Interface',
  abstract: 'Abstract',
  enum: 'Enum',
};
