import type { StateNode } from '@canvext-for-plantuml/core';
import { type Text, text } from '@canvext-for-plantuml/core';
import type { Say } from '../language.ts';

export const KIND_NAMES: Readonly<Record<StateNode['kind'], Text>> = {
  ...{
    state: text('State', '状態'),
    start: text('Start', '開始'),
    end: text('End', '終了'),
    choice: text('Decision', '分岐'),
    fork: text('Fork', '並行の始まり'),
  },
  ...{
    join: text('Join', '並行の終わり'),
    history: text('History', '履歴'),
    deepHistory: text('Deep history', '深い履歴'),
  },
  ...{ entry: text('Entry point', '入口'), exit: text('Exit point', '出口') },
};

export const nameOf = (state: StateNode | undefined, say: Say) =>
  state && state.label.length > 0 ? state.label.join(' ') : say(KIND_NAMES[state?.kind ?? 'state']);
