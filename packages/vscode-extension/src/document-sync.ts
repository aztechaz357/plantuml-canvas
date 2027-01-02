import type {
  ExtensionToWebviewMessage,
  LineSpan,
  TextEdit,
  WebviewToExtensionMessage,
} from '@canvext-for-plantuml/core';

/** 本文を持つ文書。改行は `\n` で受け渡す。 */
export interface SyncedDocument {
  getText(): string;
  /** 書き換えられなければ `false` */
  replace(edits: readonly TextEdit[]): Promise<boolean>;
  undo(): Promise<void>;
  redo(): Promise<void>;
  save(): Promise<void>;
  /** 行を強調する。空なら消す。`reveals` なら、見える所まで動かす */
  highlight(lines: readonly LineSpan[], reveals: boolean): void;
}

// @trace SPEC-SYNC-001 SPEC-SYNC-002 SPEC-SYNC-004
/**
 * 図の画面とのやり取りの、文書の側。文書の本文を正とし、書き換える前の本文が今と違う書き換えは断る。
 * 文書が変わるたびに本文を送るが、図の画面は自分の写しと同じ本文では何もしないので、ループしない。
 */
export function createDocumentSync(
  document: SyncedDocument,
  post: (message: ExtensionToWebviewMessage) => void,
) {
  const sendText = () => post({ type: 'text', text: document.getText() });
  const edit = async (base: string, edits: readonly TextEdit[]) => {
    let accepted = false;
    try {
      accepted = document.getText() === base && (await document.replace(edits));
    } finally {
      // 返事がないと、図の画面は待ち続ける
      post({ type: 'answer', accepted, text: document.getText() });
    }
  };
  const handle = async (message: WebviewToExtensionMessage) => {
    if (message.type === 'ready') sendText();
    else if (message.type === 'edit') await edit(message.base, message.edits);
    else if (message.type === 'highlight') {
      // 本文が違えば、行がずれている。図は、新しい本文に合わせてから送り直す
      if (document.getText() === message.base) document.highlight(message.lines, message.reveals);
    } else await document[message.type]();
  };
  // 書き換えは時間がかかるので、前のものが終わってから次を行う
  let last = Promise.resolve();
  return {
    receive(message: WebviewToExtensionMessage): void {
      last = last.then(() => handle(message)).catch((error: unknown) => console.error(error));
    },
    /** 文書が変わったら呼ぶ */
    changed: sendText,
    /** 利用者がコードでカーソルを動かしたら呼ぶ */
    moved: (line: number) => post({ type: 'cursor', line }),
  };
}

/** 本文の先頭からの文字数を、行と桁（どちらも 0 から）にする。 */
export function positionOf(text: string, offset: number) {
  const before = text.slice(0, offset);
  const lineStart = before.lastIndexOf('\n') + 1;
  return { line: before.split('\n').length - 1, character: offset - lineStart };
}
