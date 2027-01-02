import type { ComponentElement, ComponentKind } from '@canvext-for-plantuml/core';
import { type Text, text } from '@canvext-for-plantuml/core';
import type { Say } from '../language.ts';

/** 読み上げる、種類の名前 */
export const KIND_NAMES: Readonly<Record<ComponentKind, Text>> = {
  ...{
    component: text('Component', 'コンポーネント'),
    interface: text('Interface', 'インターフェース'),
    actor: text('Actor', 'アクター'),
  },
  ...{
    usecase: text('Use case', 'ユースケース'),
    agent: text('Agent', 'エージェント'),
    artifact: text('Artifact', '成果物'),
    boundary: text('Boundary', 'バウンダリ'),
  },
  ...{
    card: text('Card', 'カード'),
    cloud: text('Cloud', 'クラウド'),
    collections: text('Collections', 'コレクション'),
    control: text('Control', 'コントロール'),
  },
  ...{
    database: text('Database', 'データベース'),
    entity: text('Entity', 'エンティティ'),
    file: text('File', 'ファイル'),
    folder: text('Folder', 'フォルダー'),
  },
  ...{
    frame: text('Frame', 'フレーム'),
    hexagon: text('Hexagon', '六角形'),
    label: text('Label', 'ラベル'),
    node: text('Node', 'ノード'),
    package: text('Package', 'パッケージ'),
  },
  ...{
    person: text('Person', '人'),
    queue: text('Queue', 'キュー'),
    process: text('Process', 'プロセス'),
    action: text('Action', 'アクション'),
  },
  ...{
    rectangle: text('Rectangle', '四角'),
    stack: text('Stack', 'スタック'),
    storage: text('Storage', 'ストレージ'),
    port: text('Port', 'ポート'),
  },
  portout: text('Output port', '出口のポート'),
};

export const nameOf = (element: ComponentElement | undefined, say: Say) =>
  element ? element.label.join(' ') || say(KIND_NAMES[element.kind]) : '';
