import {
  applyEdits,
  type ExtensionToWebviewMessage,
  type TextEdit,
  type WebviewToExtensionMessage,
} from '@plantuml-canvas/core';

type Events = {
  /** 本文を持つ側で、本文が変わった */
  readonly onText: (text: string) => void;
  /** 図からの書き換えが断られた。本文は、断られた後のものになっている */
  readonly onRefused: () => void;
};

// @trace SPEC-SYNC-002 SPEC-SYNC-003
/** 本文を持つ側とのやり取り。本文の写しを持ち、自分の書き換えの通知では何も伝えない。 */
export function createLink(
  post: (message: WebviewToExtensionMessage) => void,
  { onText, onRefused }: Events,
) {
  let text: string | null = null;
  /** まだ返事が来ていない書き換えの数 */
  let waiting = 0;
  let isRefused = false;
  return {
    getSource: () => text ?? '',
    start: () => post({ type: 'ready' }),
    apply(edits: readonly TextEdit[]) {
      const base = text ?? '';
      text = applyEdits(base, edits);
      waiting++;
      post({ type: 'edit', base, edits });
    },
    receive(message: Exclude<ExtensionToWebviewMessage, { type: 'cursor' }>) {
      if (message.type === 'answer') {
        waiting--;
        isRefused ||= !message.accepted;
      }
      // 返事を待つ間に届く本文は、こちらの書き換えより古い。最後の返事に、最新の本文が付いてくる
      if (waiting > 0) return;
      if (message.text !== text) {
        text = message.text;
        onText(text);
      }
      if (isRefused) onRefused();
      isRefused = false;
    },
  };
}
