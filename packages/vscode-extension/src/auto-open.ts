import { readDiagram } from '@canvext-for-plantuml/core';

type Opened = {
  readonly path: string;
  readonly text: string;
  /** 過去の版などは書き換えられない */
  readonly isWritable: boolean;
  /** 設定 `canvextPlantuml.openAutomatically` */
  readonly isEnabled: boolean;
};

/** 図にできるか、これから書く空のファイル。`skinparam` だけのファイルなどは、図を出しても空になる */
function isDiagram(text: string): boolean {
  const diagram = readDiagram(text);
  if (diagram.kind !== 'class') return true;
  const { nodes, packages, rawLines, problems } = diagram.graph;
  return nodes.length + packages.length > 0 || rawLines.length + problems.length === 0;
}

// @trace SPEC-VSC-006 SPEC-VSC-007
/** コードを開いたときに、図も自動で開くか。 */
export const opensAutomatically = ({ path, text, isWritable, isEnabled }: Opened): boolean =>
  isEnabled && isWritable && /\.(puml|plantuml|pu|iuml|wsd)$/i.test(path) && isDiagram(text);
