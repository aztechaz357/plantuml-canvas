import type { StateNode } from '@plantuml-canvas/core';

export const KIND_NAMES: Readonly<Record<StateNode['kind'], string>> = {
  ...{ state: '状態', start: '開始', end: '終了', choice: '分岐', fork: '並行の始まり' },
  ...{ join: '並行の終わり', history: '履歴', deepHistory: '深い履歴' },
  ...{ entry: '入口', exit: '出口' },
};

export const nameOf = (state: StateNode | undefined) =>
  state && state.label.length > 0 ? state.label.join(' ') : KIND_NAMES[state?.kind ?? 'state'];
