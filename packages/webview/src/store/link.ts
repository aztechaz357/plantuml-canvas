import {
  applyEdits,
  composeEdits,
  type ExtensionToWebviewMessage,
  type TextEdit,
  type WebviewToExtensionMessage,
} from '@canvext-for-plantuml/core';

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
  /** まだ送っていない書き換えと、その前の本文 */
  let held: { readonly base: string; readonly edits: readonly TextEdit[] } | null = null;
  const send = (base: string, edits: readonly TextEdit[]) => {
    waiting++;
    post({ type: 'edit', base, edits });
  };
  return {
    getSource: () => text ?? '',
    start: () => post({ type: 'ready' }),
    apply(edits: readonly TextEdit[]) {
      const base = text ?? '';
      text = applyEdits(base, edits);
      if (held) held = { ...held, edits: composeEdits(held.base, held.edits, edits) };
      else send(base, edits);
    },
    // @trace SPEC-HIST-003
    /** `release` までの書き換えを、1 回にまとめる。本文の写しだけは、すぐに変わる */
    hold() {
      held ??= { base: text ?? '', edits: [] };
    },
    release() {
      const last = held;
      held = null;
      if (last && last.edits.length > 0) send(last.base, last.edits);
    },
    isHeld: () => held !== null,
    receive(message: Exclude<ExtensionToWebviewMessage, { type: 'cursor' }>) {
      if (message.type === 'answer') {
        waiting--;
        isRefused ||= !message.accepted;
      }
      // 返事を待つ間に届く本文は、こちらの書き換えより古い。最後の返事に、最新の本文が付いてくる
      if (waiting > 0) return;
      if (held) {
        if (message.text === held.base && !isRefused) return;
        // まとめている間に、コードが変わった。位置がずれているので、書き換えずに断る
        isRefused ||= held.edits.length > 0;
        held = null;
      }
      if (message.text !== text) {
        text = message.text;
        onText(text);
      }
      if (isRefused) onRefused();
      isRefused = false;
    },
  };
}
