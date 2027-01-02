import type { ExtensionToWebviewMessage } from '@canvext-for-plantuml/core';
import { describe, expect, it } from 'vitest';
import { createMockHost } from './mock-host.ts';

const edit = (base: string, text: string) =>
  ({ type: 'edit', base, edits: [{ range: { start: 0, end: 0 }, insert: text }] }) as const;

function opened(text: string) {
  const sent: ExtensionToWebviewMessage[] = [];
  const host = createMockHost(text, (m) => sent.push(m));
  return { host, sent };
}

// @verifies SPEC-SYNC-002 SPEC-HIST-001
describe('UT-MOCK 文書の側の代わり', () => {
  it('ready に本文を返し、書き換えたら本文と返事を送る', () => {
    const { host, sent } = opened('a');
    host.receive({ type: 'ready' });
    host.receive(edit('a', 'b'));
    expect(sent).toEqual([
      { type: 'text', text: 'a' },
      { type: 'text', text: 'ba' },
      { type: 'answer', accepted: true, text: 'ba' },
    ]);
  });

  it('書き換える前の本文が違えば断る', () => {
    const { host, sent } = opened('a');
    host.receive(edit('x', 'b'));
    expect(sent).toEqual([{ type: 'answer', accepted: false, text: 'a' }]);
  });

  it('元に戻し、やり直す', () => {
    const { host } = opened('a');
    host.receive(edit('a', 'b'));
    host.setText('c');
    host.receive({ type: 'undo' });
    expect(host.getText()).toBe('ba');
    host.receive({ type: 'undo' });
    host.receive({ type: 'undo' });
    expect(host.getText()).toBe('a');
    host.receive({ type: 'redo' });
    expect(host.getText()).toBe('ba');
  });
});
