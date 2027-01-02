import { type Text, text } from '@canvext-for-plantuml/core';

/** 読み取り方は、`core` の位置のコメントと同じ */
const POSITION = /^\s*'\s*@canvas-pos\s+\S/m;
const INCLUDE = /^\s*!include/m;

const MOVED = text(
  'Positions you set by dragging are not used. PlantUML places everything automatically',
  '動かした位置は反映されず、PlantUML の自動配置になります',
);
const NOT_READ = text(
  'Other files and libraries are not read here, so !include lines are shown as errors',
  'ここでは、ほかのファイルやライブラリを読みません。そのため、!include の行は誤りとして表示されます',
);

// @trace SPEC-CHECK-003
/** PlantUML で描いた図が、図の画面や、ほかの環境で描いたものと違う理由。 */
export const notesOf = (source: string): Text[] => [
  ...(POSITION.test(source) ? [MOVED] : []),
  ...(INCLUDE.test(source) ? [NOT_READ] : []),
];
