import type { ComponentElement, ComponentKind } from '@plantuml-canvas/core';

/** 読み上げる、種類の名前 */
export const KIND_NAMES: Readonly<Record<ComponentKind, string>> = {
  ...{ component: 'コンポーネント', interface: 'インターフェース', actor: 'アクター' },
  ...{ usecase: 'ユースケース', agent: 'エージェント', artifact: '成果物', boundary: 'バウンダリ' },
  ...{ card: 'カード', cloud: 'クラウド', collections: 'コレクション', control: 'コントロール' },
  ...{ database: 'データベース', entity: 'エンティティ', file: 'ファイル', folder: 'フォルダー' },
  ...{
    frame: 'フレーム',
    hexagon: '六角形',
    label: 'ラベル',
    node: 'ノード',
    package: 'パッケージ',
  },
  ...{ person: '人', queue: 'キュー', process: 'プロセス', action: 'アクション' },
  ...{ rectangle: '四角', stack: 'スタック', storage: 'ストレージ', port: 'ポート' },
  portout: '出口のポート',
};

export const nameOf = (element: ComponentElement | undefined) =>
  element ? element.label.join(' ') || KIND_NAMES[element.kind] : '';
