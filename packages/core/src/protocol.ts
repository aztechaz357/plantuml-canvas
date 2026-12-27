import type { LineSpan } from './places.ts';
import type { TextEdit } from './serializer/text-edit.ts';

/** Webview から Extension へ送るもの。 */
export type WebviewToExtensionMessage =
  | { readonly type: 'ready' }
  /** `base` は書き換える前の本文。今の本文と違えば、位置がずれているので書き換えずに断る */
  | { readonly type: 'edit'; readonly base: string; readonly edits: readonly TextEdit[] }
  /**
   * 図で選んだものの行。選んでいなければ空。`base` は行を数えた本文で、今の本文と違えば何もしない。
   * `reveals` なら、見える所まで動かす
   */
  | {
      readonly type: 'highlight';
      readonly base: string;
      readonly lines: readonly LineSpan[];
      readonly reveals: boolean;
    }
  | { readonly type: 'undo' | 'redo' | 'save' };

/** 図の配色。`auto` は、VS Code のテーマに合わせる */
export type DiagramTheme = 'auto' | 'light' | 'dark';

/** Extension から Webview へ送る、図の配色。本文に関わらないので、本文のやり取りとは分ける */
export type ThemeMessage = { readonly type: 'theme'; readonly theme: DiagramTheme };

/** Webview から Extension へ送る。図の明暗を、今と逆にする。どちらになるかは、設定を持つ Extension が決める */
export type ToggleThemeMessage = { readonly type: 'toggleTheme' };

/** Extension から Webview へ送るもの。 */
export type ExtensionToWebviewMessage =
  /**
   * 今の本文。文書が変わるたびに送る。図からの書き換えの後にも届くが、
   * Webview は本文が自分の写しと同じなら何もしないので、ループしない
   */
  | { readonly type: 'text'; readonly text: string }
  /** `edit` への返事。1 つの `edit` に必ず 1 つ返し、最新の本文を付ける */
  | { readonly type: 'answer'; readonly accepted: boolean; readonly text: string }
  /** 利用者がコードで動かしたカーソルの行。0 から数え、直前に送った本文の中の行 */
  | { readonly type: 'cursor'; readonly line: number };
