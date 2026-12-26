import { parse } from '@plantuml-canvas/core';

type Opened = {
  readonly path: string;
  readonly text: string;
  /** 過去の版などは書き換えられない */
  readonly isWritable: boolean;
  /** 設定 `plantumlCanvas.openAutomatically` */
  readonly isEnabled: boolean;
};

/** クラス図か、これから書く空のファイル。`skinparam` だけのファイルなどは、図を出しても空になる */
function isClassDiagram(text: string): boolean {
  const { nodes, packages, rawLines, problems } = parse(text);
  return nodes.length + packages.length > 0 || rawLines.length + problems.length === 0;
}

// @trace SPEC-VSC-006 SPEC-VSC-007
/** コードを開いたときに、図も自動で開くか。 */
export const opensAutomatically = ({ path, text, isWritable, isEnabled }: Opened): boolean =>
  isEnabled && isWritable && /\.(puml|plantuml|pu|iuml|wsd)$/i.test(path) && isClassDiagram(text);
