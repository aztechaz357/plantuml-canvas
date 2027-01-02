import {
  applyEdits,
  type ExtensionToWebviewMessage,
  type LineSpan,
  type WebviewToExtensionMessage,
} from '@canvext-for-plantuml/core';

/** VS Code の代わりに本文を持つ。元に戻す履歴も、こちらにある。 */
export function createMockHost(
  initial: string,
  post: (message: ExtensionToWebviewMessage) => void,
  onChange: (text: string) => void = () => {},
  onHighlight: (lines: readonly LineSpan[], reveals: boolean) => void = () => {},
) {
  let text = initial;
  const past: string[] = [];
  let future: string[] = [];
  const show = (next: string) => {
    text = next;
    onChange(text);
    post({ type: 'text', text });
  };
  const setText = (next: string) => {
    if (next === text) return;
    past.push(text);
    future = [];
    show(next);
  };
  const step = (from: string[], to: string[]) => {
    const next = from.pop();
    if (next === undefined) return;
    to.push(text);
    show(next);
  };
  return {
    getText: () => text,
    /** 本文の編集欄で変えた */
    setText,
    /** 本文の編集欄で、カーソルを動かした */
    moveCursor: (line: number) => post({ type: 'cursor', line }),
    receive(message: WebviewToExtensionMessage) {
      if (message.type === 'ready') post({ type: 'text', text });
      else if (message.type === 'edit') {
        const accepted = message.base === text;
        if (accepted) setText(applyEdits(text, message.edits));
        post({ type: 'answer', accepted, text });
      } else if (message.type === 'highlight') {
        if (message.base === text) onHighlight(message.lines, message.reveals);
      } else if (message.type === 'undo') step(past, future);
      else if (message.type === 'redo') step(future, past);
    },
  };
}
