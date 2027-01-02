import type { TextEdit, WebviewToExtensionMessage } from '@canvext-for-plantuml/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLink } from './link.ts';

const insert = (text: string): TextEdit[] => [{ range: { start: 0, end: 0 }, insert: text }];
const post = vi.fn<(message: WebviewToExtensionMessage) => void>();
const onText = vi.fn();
const onRefused = vi.fn();
beforeEach(() => vi.resetAllMocks());

function opened(text: string) {
  const link = createLink(post, { onText, onRefused });
  link.receive({ type: 'text', text });
  onText.mockClear();
  return link;
}

// @verifies SPEC-SYNC-001 SPEC-SYNC-002 SPEC-SYNC-003 SPEC-HIST-003
describe('UT-LINK 図の側のやり取り', () => {
  it('届いた本文を伝え、同じ本文なら何もしない', () => {
    const link = createLink(post, { onText, onRefused });
    link.receive({ type: 'text', text: '' });
    link.receive({ type: 'text', text: 'a' });
    link.receive({ type: 'text', text: 'a' });
    expect(onText.mock.calls).toEqual([[''], ['a']]);
  });

  it('書き換えを、書き換える前の本文と一緒に送り、返事を待たずに写しを変える', () => {
    const link = opened('a');
    link.apply(insert('b'));
    expect(post).toHaveBeenCalledWith({ type: 'edit', base: 'a', edits: insert('b') });
    expect(link.getSource()).toBe('ba');
  });

  it('自分の書き換えの通知では、本文が変わったと伝えない', () => {
    const link = opened('a');
    link.apply(insert('b'));
    link.receive({ type: 'text', text: 'ba' });
    link.receive({ type: 'answer', accepted: true, text: 'ba' });
    expect(onText).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('続けて書き換えている間に届く古い本文は使わず、最後の返事に合わせる', () => {
    const link = opened('');
    link.apply(insert('a'));
    link.apply(insert('b'));
    link.receive({ type: 'text', text: 'a' });
    link.receive({ type: 'answer', accepted: true, text: 'a' });
    expect(link.getSource()).toBe('ba');
    link.receive({ type: 'answer', accepted: true, text: 'ba' });
    expect(onText).not.toHaveBeenCalled();
  });

  it('まとめている間は送らず、終わったら 1 回で送る', () => {
    const link = opened('a');
    link.hold();
    link.apply(insert('b'));
    link.apply([{ range: { start: 0, end: 1 }, insert: 'c' }]);
    expect(link.getSource()).toBe('ca');
    // 前の書き換えの通知が、後から届くことがある
    link.receive({ type: 'text', text: 'a' });
    expect(post).not.toHaveBeenCalled();
    link.release();
    link.release();
    expect(post.mock.calls).toEqual([[{ type: 'edit', base: 'a', edits: insert('c') }]]);
    expect(onText).not.toHaveBeenCalled();
  });

  it('断られたら、今の本文に戻してから知らせる', () => {
    const link = opened('a');
    link.apply(insert('b'));
    link.receive({ type: 'answer', accepted: false, text: 'xa' });
    expect(onText).toHaveBeenCalledWith('xa');
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(link.getSource()).toBe('xa');
  });
});
