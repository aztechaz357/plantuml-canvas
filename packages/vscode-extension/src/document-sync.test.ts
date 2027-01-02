import {
  applyEdits,
  type ExtensionToWebviewMessage,
  type TextEdit,
  type WebviewToExtensionMessage,
} from '@canvext-for-plantuml/core';
import { createLink } from '@canvext-for-plantuml/webview/link';
import * as fc from 'fast-check';
import { describe, expect, test, vi } from 'vitest';
import { createDocumentSync, positionOf } from './document-sync.ts';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const insert = (at: number, text: string): TextEdit => ({
  range: { start: at, end: at },
  insert: text,
});

/** VS Code の文書の代わり。書き換えると、終わりの返事より先に、変わった知らせが届く */
function fakeDocument(initial: string) {
  let text = initial;
  let onChange = () => {};
  const setText = (next: string) => {
    text = next;
    onChange();
  };
  return {
    setText,
    listen: (listener: () => void) => {
      onChange = listener;
    },
    getText: () => text,
    replace: vi.fn(async (edits: readonly TextEdit[]) => {
      const base = text;
      await Promise.resolve();
      // VS Code も、待つ間に文書が変わっていれば書き換えない
      if (text !== base) return false;
      setText(applyEdits(text, edits));
      return true;
    }),
    undo: vi.fn(async () => {}),
    redo: vi.fn(async () => {}),
    save: vi.fn(async () => {}),
    highlight: vi.fn(),
  };
}

function open(initial: string) {
  const document = fakeDocument(initial);
  const sent: ExtensionToWebviewMessage[] = [];
  const sync = createDocumentSync(document, (m) => sent.push(m));
  document.listen(sync.changed);
  return { document, sent, sync };
}

// @verifies SPEC-SYNC-001 SPEC-SYNC-002 SPEC-SYNC-003 SPEC-SYNC-004 SPEC-SYNC-005 SPEC-SYNC-006
describe('UT-DOCSYNC 文書の側のやり取り', () => {
  test('行の強調は、書き換えの後に行い、本文が違えば何もしない', async () => {
    const { document, sync } = open('A');
    const lines = [{ from: 0, to: 0 }];
    sync.receive({ type: 'edit', base: 'A', edits: [insert(0, 'B')] });
    sync.receive({ type: 'highlight', base: 'BA', lines, reveals: true });
    sync.receive({ type: 'highlight', base: 'A', lines: [], reveals: false });
    await tick();
    expect(document.highlight.mock.calls).toEqual([[lines, true]]);
  });

  test('カーソルの行を送る', () => {
    const { sent, sync } = open('A');
    sync.moved(3);
    expect(sent).toEqual([{ type: 'cursor', line: 3 }]);
  });

  test('準備ができたと言われたら、今の本文を送る', async () => {
    const { sent, sync } = open('A');
    sync.receive({ type: 'ready' });
    await tick();
    expect(sent).toEqual([{ type: 'text', text: 'A' }]);
  });

  test('書き換えて、最後に最新の本文を付けて返事をする', async () => {
    const { document, sent, sync } = open('A');
    sync.receive({ type: 'edit', base: 'A', edits: [insert(1, 'B')] });
    await tick();
    expect(document.getText()).toBe('AB');
    expect(sent.at(-1)).toEqual({ type: 'answer', accepted: true, text: 'AB' });
  });

  test('書き換える前の本文が今と違えば、書き換えずに断る', async () => {
    const { document, sent, sync } = open('新しい');
    sync.receive({ type: 'edit', base: '古い', edits: [insert(0, 'X')] });
    await tick();
    expect(document.replace).not.toHaveBeenCalled();
    expect(sent).toEqual([{ type: 'answer', accepted: false, text: '新しい' }]);
  });

  test('書き換えに失敗しても必ず返事をし、次の操作も行う', async () => {
    const { document, sent, sync } = open('A');
    document.replace.mockRejectedValueOnce(new Error('失敗'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    sync.receive({ type: 'edit', base: 'A', edits: [insert(0, 'X')] });
    sync.receive({ type: 'edit', base: 'A', edits: [insert(0, 'Y')] });
    await tick();
    expect(sent[0]).toEqual({ type: 'answer', accepted: false, text: 'A' });
    expect(document.getText()).toBe('YA');
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  test('続けて届いた操作は、前のものが終わってから順に行う', async () => {
    const { document, sync } = open('');
    sync.receive({ type: 'edit', base: '', edits: [insert(0, 'a')] });
    sync.receive({ type: 'edit', base: 'a', edits: [insert(1, 'b')] });
    document.save.mockImplementation(async () => expect(document.getText()).toBe('ab'));
    sync.receive({ type: 'save' });
    sync.receive({ type: 'undo' });
    sync.receive({ type: 'redo' });
    await tick();
    expect(document.save).toHaveBeenCalledOnce();
    expect(document.undo).toHaveBeenCalledOnce();
    expect(document.redo).toHaveBeenCalledOnce();
  });

  test('図の画面とつなぐと、どう行き違っても同じ本文に落ち着き、ループしない', async () => {
    const action = fc.record({
      by: fc.constantFrom('diagram' as const, 'code' as const),
      text: fc.string({ minLength: 1, maxLength: 3 }),
      /** 次の操作までに届くメッセージの数 */
      delivered: fc.nat({ max: 4 }),
    });
    await fc.assert(
      fc.asyncProperty(fc.array(action, { maxLength: 12 }), async (actions) => {
        const document = fakeDocument('始');
        const toHost: WebviewToExtensionMessage[] = [];
        const toView: ExtensionToWebviewMessage[] = [];
        const sync = createDocumentSync(document, (m) => toView.push(m));
        document.listen(sync.changed);
        let shown = '';
        const link = createLink((m) => toHost.push(m), {
          onText: (text) => {
            shown = text;
          },
          onRefused: () => {},
        });
        let total = 0;
        const deliver = async () => {
          const request = toHost.shift();
          if (request) sync.receive(request);
          for (let i = 0; i < 6; i++) await Promise.resolve();
          const answer = toView.shift();
          if (answer && answer.type !== 'cursor') link.receive(answer);
          if (request || answer) total++;
          return Boolean(request || answer);
        };
        link.start();
        while (await deliver());
        expect(shown).toBe('始');

        for (const { by, text, delivered } of actions) {
          if (by === 'code') document.setText(text + document.getText());
          else link.apply([insert(link.getSource().length, text)]);
          for (let i = 0; i < delivered; i++) await deliver();
        }
        while (await deliver()) expect(total).toBeLessThan(100);
        expect(link.getSource()).toBe(document.getText());
      }),
      { numRuns: 300 },
    );
  });

  test('文字の位置を、行と桁にする', () => {
    expect(positionOf('ab\nあい\n', 0)).toEqual({ line: 0, character: 0 });
    expect(positionOf('ab\nあい\n', 2)).toEqual({ line: 0, character: 2 });
    expect(positionOf('ab\nあい\n', 4)).toEqual({ line: 1, character: 1 });
    expect(positionOf('ab\nあい\n', 6)).toEqual({ line: 2, character: 0 });
  });
});
