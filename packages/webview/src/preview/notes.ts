/** 読み取り方は、`core` の位置のコメントと同じ */
const POSITION = /^\s*'\s*@canvas-pos\s+\S/m;
const INCLUDE = /^\s*!include/m;

// @trace SPEC-CHECK-003
/** PlantUML で描いた図が、図の画面や、ほかの環境で描いたものと違う理由。 */
export function notesOf(source: string): string[] {
  return [
    ...(POSITION.test(source) ? ['動かした位置は反映されず、PlantUML の自動配置になります'] : []),
    ...(INCLUDE.test(source)
      ? [
          'ここでは、ほかのファイルやライブラリを読みません。そのため、!include の行は誤りとして表示されます',
        ]
      : []),
  ];
}
