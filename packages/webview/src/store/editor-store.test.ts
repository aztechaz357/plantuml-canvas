import type { WebviewToExtensionMessage } from '@canvext-for-plantuml/core';
import { describe, expect, it } from 'vitest';
import { createMockHost } from '../mock/mock-host.ts';
import { createEditorStore } from './editor-store.ts';

const uml = (...lines: string[]) => ['@startuml', ...lines, '@enduml', ''].join('\n');

/** 本文を持つ側のモックにつないだ、画面の状態 */
function open(source: string) {
  const queue: WebviewToExtensionMessage[] = [];
  let isHeld = false;
  const store = createEditorStore({
    post: (m) => (isHeld ? queue.push(m) : host.receive(m)),
    measure: (text) => text.length * 8,
    language: 'ja',
    delay: 0,
  });
  const host = createMockHost(source, (m) => store.getState().receive(m));
  store.getState().start();
  return {
    host,
    state: () => store.getState(),
    hold: () => {
      isHeld = true;
    },
    release: () => {
      isHeld = false;
      for (const m of queue.splice(0)) host.receive(m);
    },
  };
}

// @verifies SPEC-EDIT-001 SPEC-EDIT-002 SPEC-EDIT-004 SPEC-EDIT-006 SPEC-EDIT-007 SPEC-VIEW-007 SPEC-SAFE-002 SPEC-SYNC-002 SPEC-MOVE-002 SPEC-HIST-001
describe('UT-STORE 図の画面の状態', () => {
  it('本文を読んで、配置まで求める', () => {
    const { state } = open(uml('class A', 'A --> B'));
    expect(state().graph.nodes.map((n) => n.id)).toEqual(['A', 'B']);
    expect(state().layout.nodes.size).toBe(2);
  });

  it('クラスを足すと、名前の編集が始まり、閉じると本文に入る', () => {
    const { host, state } = open(uml('class Class1'));
    state().addNode('interface');
    expect(state().graph.nodes).toHaveLength(2);
    expect(host.getText()).toBe(uml('class Class1'));
    expect(state().selection).toEqual({ kind: 'nodes', ids: ['Interface1'] });
    expect(state().editing).toEqual({ kind: 'node', id: 'Interface1' });
    state().edit(null);
    expect(host.getText()).toBe(uml('class Class1', 'interface Interface1'));
    state().addNode('class');
    state().edit(null);
    expect(host.getText()).toContain('class Class2');
  });

  it('名前を変えても、選んだままにする', () => {
    const { host, state } = open(uml('class A', 'A --> B'));
    state().select({ kind: 'nodes', ids: ['A'] });
    expect(state().renameNode('A', 'X')).toBe(true);
    expect(host.getText()).toBe(uml('class X', 'X --> B'));
    expect(state().selection).toEqual({ kind: 'nodes', ids: ['X'] });
  });

  it('選んだクラスを package で囲み、名前の編集を始める', () => {
    const { host, state } = open(uml('class A', 'class B'));
    state().select({ kind: 'nodes', ids: ['A'] });
    state().addPackage(['A']);
    expect(state().editing).toEqual({ kind: 'package', id: 'Package1' });
    state().edit(null);
    expect(host.getText()).toBe(uml('package Package1 {', '  class A', '}', 'class B'));
  });

  it('つなぐと、その線を選ぶ。種類は、選んでおいたものになる', () => {
    const { host, state } = open(uml('class A', 'class B', 'A --> B'));
    state().setRelation('inheritance');
    state().connect('A', 'B');
    expect(host.getText()).toBe(uml('class A', 'class B', 'A --> B', 'A --|> B'));
    expect(state().selection).toEqual({ kind: 'edge', id: 'A->B#1' });
  });

  it('選んだものを消し、選択も外す', () => {
    const { host, state } = open(uml('class A', 'class B', 'A --> B'));
    state().select({ kind: 'edge', id: 'A->B#0' });
    state().removeSelection();
    expect(host.getText()).toBe(uml('class A', 'class B'));
    state().select({ kind: 'nodes', ids: ['A', 'B'] });
    state().removeSelection();
    expect(host.getText()).toBe(uml());
    expect(state().selection).toBeNull();
  });

  it('囲みは、中身ごとでも、囲みだけでも消せる', () => {
    const cases = [
      [['package P {', '  class A', '}', 'class B'], { kind: 'package', id: 'P' }],
      [['node P {', '  [A]', '}', '[B]'], { kind: 'element', id: 'P' }],
      [['state P {', '  state A', '}', 'state B'], { kind: 'state', id: 'P' }],
      [['partition P {', '  :A;', '}', ':B;'], { kind: 'step', id: '0' }],
    ] as const;
    for (const [lines, selection] of cases) {
      const [, inside, , after] = lines;
      const whole = open(uml(...lines));
      whole.state().select(selection);
      whole.state().removeSelection();
      expect(whole.host.getText()).toBe(uml(after));
      const only = open(uml(...lines));
      only.state().select(selection);
      only.state().unwrapSelection();
      expect(only.host.getText()).toBe(uml(inside.trim(), after));
      expect(only.state().selection).toBeNull();
    }
  });

  it('囲みだけを消しても、動かした部品は見た目の所に残る', () => {
    for (const [lines, kind] of [
      [['node P {', '  [A]', '}', '[B]'], 'element'],
      [['state P {', '  state A', '}', 'state B'], 'state'],
    ] as const) {
      const { state } = open(`${uml(...lines)}' @canvas-pos P 100 80\n' @canvas-pos A 60 70\n`);
      const boxOf = (id: string) =>
        (state().component?.layout.elements ?? state().state?.layout.states)?.get(id);
      const before = boxOf('A');
      state().select({ kind, id: 'P' });
      state().unwrapSelection();
      expect(boxOf('A')?.x).toBeCloseTo(before?.x ?? 0, -1);
      expect(boxOf('A')?.y).toBeCloseTo(before?.y ?? 0, -1);
    }
  });

  it('断られた操作は、本文を変えずに理由を出す', () => {
    const source = uml('class A', 'hide A*');
    const { host, state } = open(source);
    expect(state().renameNode('A', 'X')).toBe(false);
    expect(host.getText()).toBe(source);
    expect(state().notice?.ja).toMatch(/3 行目/);
    state().addNode('class');
    expect(state().notice).toBeNull();
  });

  it('シーケンス図に替わると切り替え、書きかけでも図を残し、クラス図にも戻る', () => {
    const { host, state } = open(uml('class A'));
    host.setText(uml('A -> B : x'));
    expect(state().sequence?.layout.participants).toHaveLength(2);
    expect(state().graph.nodes).toEqual([]);
    host.setText(uml('A -> B : x', 'B -'));
    expect(state().sequence?.undrawn).toEqual([{ line: 2, what: 'unreadable' }]);
    host.setText(uml('class B'));
    expect(state().sequence).toBeNull();
    expect(state().graph.nodes.map((n) => n.id)).toEqual(['B']);
  });

  // @verifies SPEC-STATE-008 SPEC-STATE-010 SPEC-STATE-011
  it('状態遷移図で、足したものと名前を変えたものを選び、本文が変わったら選び直す', () => {
    const { host, state } = open(uml('state A', 'state c <<choice>>', 'A --> c'));
    state().addState(null);
    expect(state().editing).toEqual({ kind: 'state', id: '状態1' });
    expect(state().renameState('状態1', 'B')).toBe(true);
    expect(state().selection).toEqual({ kind: 'state', id: 'B' });
    state().addTransition('A', 'B');
    expect(state().editing).toEqual({ kind: 'transition', id: 't1' });
    state().addTransition(null, 'A');
    expect(state()).toMatchObject({ selection: { kind: 'transition', id: 't2' }, editing: null });
    state().edit({ kind: 'state', id: 'c' });
    expect(state().editing).toBeNull();
    expect(state().notice?.ja).toContain('名前を図に出さない');
    // 番号がずれるので、ほかの遷移を選んだままにしない
    host.setText(uml('state A', 'A --> B', 'B --> A'));
    expect(state().selection).toBeNull();
  });

  // @verifies SPEC-COMP-009 SPEC-COMP-010 SPEC-COMP-011 SPEC-COMP-013 SPEC-COMP-014
  it('コンポーネント図で、足したものと名前を変えたものを選び、本文が変わったら選び直す', () => {
    const { host, state } = open(uml('[A] --> [B]', 'component C [', 'x', ']'));
    state().setElementKind('database');
    state().addElement(null);
    expect(state().editing).toEqual({ kind: 'element', id: 'データベース1' });
    expect(state().renameElement('データベース1', 'DB')).toBe(true);
    expect(state().selection).toEqual({ kind: 'element', id: 'DB' });
    state().addLink('A', 'DB');
    expect(state()).toMatchObject({ selection: { kind: 'link', id: 'l1' }, editing: null });
    state().removeSelection();
    expect(state().component?.links).toHaveLength(1);
    state().edit({ kind: 'element', id: 'C' });
    expect(state().editing).toBeNull();
    expect(state().notice?.ja).toContain('何行にも書いた文');

    // 動かしている途中は、図だけを変える
    const before = host.getText();
    const at = () => state().component?.layout.elements.get('A');
    const auto = at();
    state().dragElement('A', { x: 300, y: 200 });
    expect(at()).toMatchObject({ x: 300, y: 200 });
    expect(host.getText()).toBe(before);
    state().dragElement('A', null);
    expect(at()).toEqual(auto);

    state().select({ kind: 'link', id: 'l0' });
    host.setText(uml('[A] --> [B]', 'B --> A'));
    expect(state().selection).toBeNull();
  });

  // @verifies SPEC-ACT-010 SPEC-ACT-011 SPEC-ACT-012 SPEC-ACT-013
  it('アクティビティ図で、足したものを選んで文を変え、本文が変わったら選び直す', () => {
    const { host, state } = open(uml('start', ':A;', 'stop'));
    state().addStep(null);
    expect(state().editing).toEqual({ kind: 'step', id: '2.text' });
    state().setStepKind('if');
    state().addStep('a1');
    expect(state().editing).toEqual({ kind: 'step', id: '2.test0' });
    state().addBranch(2);
    expect(state().editing).toEqual({ kind: 'step', id: '2.test1' });
    expect(state().runActivity({ kind: 'setText', id: '2.test1', text: '' })).toBe(false);
    state().select({ kind: 'step', id: '2.test0' });
    state().removeSelection();
    expect(host.getText()).toBe(uml('start', ':A;', ':処理1;', 'stop'));

    // 線は消せないが、書いてある文は消せる
    state().select({ kind: 'flow', id: 'a1' });
    state().removeSelection();
    expect(state().notice?.ja).toContain('線は');
    state().runActivity({ kind: 'setText', id: 'a1', text: 'x' });
    expect(state().selection).toEqual({ kind: 'flow', id: 'a1' });
    state().removeSelection();
    expect(host.getText()).toBe(uml('start', ':A;', ':処理1;', 'stop'));

    host.setText(uml('start', ':A;', 'stop'));
    expect(state().selection).toBeNull();
    host.setText(uml('if (a', 'b) then', ':A;', 'endif'));
    state().edit({ kind: 'step', id: '0.test0' });
    expect(state().editing).toBeNull();
    expect(state().notice?.ja).toContain('何行にも書いた文');
  });

  it('書きかけの間は、直前の図を残して操作を止める', () => {
    const { host, state } = open(uml('class A'));
    const broken = '@startuml\nclass A {\n';
    host.setText(broken);
    expect(state().problem?.ja).toMatch(/2 行目/);
    expect(state().graph.nodes.map((n) => n.id)).toEqual(['A']);
    state().addNode('class');
    expect(host.getText()).toBe(broken);
    host.setText(uml('class A', 'class B'));
    expect(state().problem).toBeNull();
    expect(state().graph.nodes).toHaveLength(2);
  });

  it('本文で消えたものは、選択と編集からも外す', () => {
    const { host, state } = open(uml('class A', 'class B'));
    state().select({ kind: 'nodes', ids: ['A', 'B'] });
    state().edit({ kind: 'node', id: 'A' });
    host.setText(uml('class B'));
    expect(state().selection).toEqual({ kind: 'nodes', ids: ['B'] });
    expect(state().editing).toBeNull();
  });

  it('操作と本文の変更が行き違ったら、本文を優先して知らせる', () => {
    const { host, state, hold, release } = open(uml('class A'));
    hold();
    state().addNode('class');
    host.setText(uml('class Z'));
    release();
    expect(host.getText()).toBe(uml('class Z'));
    expect(state().graph.nodes.map((n) => n.id)).toEqual(['Z']);
    expect(state().notice?.ja).toMatch(/もう一度/);
  });

  it('動かした位置が本文に入り、元に戻せる', () => {
    const source = uml('class A');
    const { host, state } = open(source);
    state().run({ kind: 'moveNodes', moves: [{ nodeId: 'A', to: { x: 300, y: 200 } }] });
    expect(host.getText()).toBe(`${source}' @canvas-pos A 300 200\n`);
    expect(state().layout.nodes.get('A')).toMatchObject({ x: 300, y: 200 });
    state().history('undo');
    expect(host.getText()).toBe(source);
    expect(state().layout.nodes.get('A')).not.toMatchObject({ x: 300, y: 200 });
  });
});

/** 送った強調も残す */
function openLit(source: string) {
  const lit: { lines: string; reveals: boolean }[] = [];
  const store = createEditorStore({
    post(m) {
      if (m.type === 'highlight') {
        expect(m.base).toBe(host.getText());
        const lines = m.lines.map(({ from, to }) => `${from}-${to}`).join(' ');
        lit.push({ lines, reveals: m.reveals });
      }
      host.receive(m);
    },
    measure: (text) => text.length * 8,
    language: 'ja',
    delay: 0,
  });
  const host = createMockHost(source, (m) => store.getState().receive(m));
  store.getState().start();
  return { host, lit, state: () => store.getState() };
}

// @verifies SPEC-SYNC-005 SPEC-SYNC-006
describe('UT-FOLLOW 図の選択と、コードのカーソルの連動', () => {
  const source = uml('class A', 'class B', 'A --> B');

  it('図で選ぶと、その行を強調し、選ぶのをやめると消す', () => {
    const { lit, state } = openLit(source);
    expect(lit).toEqual([]);
    state().select({ kind: 'nodes', ids: ['B', 'A'] });
    state().select({ kind: 'edge', id: 'A->B#0' });
    state().select(null);
    expect(lit).toEqual([
      { lines: '1-1 2-2', reveals: true },
      { lines: '3-3', reveals: true },
      { lines: '', reveals: false },
    ]);
  });

  it('選んだまま本文が変わると、強調する行もずらす。コードは動かさない', () => {
    const { host, lit, state } = openLit(source);
    state().select({ kind: 'edge', id: 'A->B#0' });
    host.setText(uml("' 足した行", 'class A', 'class B', 'A --> B'));
    expect(lit.at(-1)).toEqual({ lines: '4-4', reveals: false });
    // 書きかけの間は、図が古いので消しておく
    host.setText(uml('class A {', 'class B', 'A --> B'));
    expect(lit.at(-1)?.lines).toBe('');
  });

  it('図から足したものも、書き換えた後の本文の行で強調する', () => {
    const { lit, state } = openLit(source);
    state().connect('B', 'A');
    expect(lit).toEqual([{ lines: '4-4', reveals: true }]);
  });

  it('コードのカーソルの所にあるものを指し、コードは強調しない', () => {
    const { host, lit, state } = openLit(source);
    host.moveCursor(2);
    expect(state()).toMatchObject({ selection: { kind: 'nodes', ids: ['B'] }, isPointed: true });
    host.moveCursor(0);
    expect(state()).toMatchObject({ selection: null, isPointed: false });
    expect(lit).toEqual([]);
  });

  it('後から操作したほうに合わせる', () => {
    const { host, lit, state } = openLit(source);
    state().select({ kind: 'nodes', ids: ['A'] });
    host.moveCursor(3);
    expect(state().selection).toEqual({ kind: 'edge', id: 'A->B#0' });
    expect(lit.at(-1)?.lines).toBe('');
    state().select({ kind: 'edge', id: 'A->B#0' });
    expect(state().isPointed).toBe(false);
    expect(lit.at(-1)?.lines).toBe('3-3');
  });

  it('打っている途中は前のものを指し、読めるようになったら合わせる', () => {
    const { host, state } = openLit(source);
    host.moveCursor(1);
    host.setText(uml('class A', 'class B', 'A --> B', 'class C {'));
    host.moveCursor(4);
    expect(state().selection).toEqual({ kind: 'nodes', ids: ['A'] });
    host.setText(uml('class A', 'class B', 'A --> B', 'class C {', '}'));
    expect(state()).toMatchObject({ selection: { kind: 'nodes', ids: ['C'] }, isPointed: true });
  });

  it('図から書き換えると、コードのカーソルは指さなくなる', () => {
    const { host, lit, state } = openLit(source);
    host.moveCursor(1);
    state().removeSelection();
    expect(state()).toMatchObject({ selection: null, isPointed: false });
    expect(lit).toEqual([]);
  });
});

// @verifies SPEC-HIST-003
describe('UT-UNDOONCE 足して名前を付ける操作を、1 回で元に戻す', () => {
  const source = uml('class A', "' 残す", 'class B');
  const undo = ({ state }: ReturnType<typeof open>) => state().history('undo');

  it('クラスを足して名前を付けると、1 回で足す前に戻り、1 回でやり直せる', () => {
    const editor = open(source);
    editor.state().addNode('class');
    expect(editor.state().renameNode('Class1', '注文 明細')).toBe(true);
    const added = uml('class A', "' 残す", 'class B', 'class "注文 明細"');
    expect(editor.host.getText()).toBe(added);
    undo(editor);
    expect(editor.host.getText()).toBe(source);
    editor.state().history('redo');
    expect(editor.host.getText()).toBe(added);
  });

  it('package も同じ', () => {
    const editor = open(source);
    editor.state().addPackage(['A']);
    expect(editor.state().renamePackage('Package1', 'P')).toBe(true);
    expect(editor.host.getText()).toBe(uml('package P {', '  class A', '}', "' 残す", 'class B'));
    undo(editor);
    expect(editor.host.getText()).toBe(source);
  });

  it('名前を断られても、付け直した名前だけが入る', () => {
    const editor = open(source);
    editor.state().addNode('class');
    expect(editor.state().renameNode('Class1', 'A')).toBe(false);
    expect(editor.host.getText()).toBe(source);
    editor.state().renameNode('Class1', 'C');
    expect(editor.host.getText()).toBe(uml('class A', "' 残す", 'class B', 'class C'));
    undo(editor);
    expect(editor.host.getText()).toBe(source);
  });

  it('名前を付けた後の操作は、分けて戻せる', () => {
    const editor = open(source);
    editor.state().addNode('class');
    editor.state().renameNode('Class1', 'C');
    const added = editor.host.getText();
    editor.state().renameNode('C', 'D');
    undo(editor);
    expect(editor.host.getText()).toBe(added);
  });

  it('保存や、次に足す操作の前には、付ける途中のものを本文に入れる', () => {
    const editor = open(source);
    editor.state().addNode('class');
    editor.state().save();
    expect(editor.host.getText()).toContain('class Class1');
    editor.state().addNode('class');
    editor.state().addNode('class');
    expect(editor.host.getText()).toContain('class Class2');
    expect(editor.host.getText()).not.toContain('class Class3');
  });

  it('付ける途中でコードが変わったら、足すのをやめて知らせる', () => {
    const editor = open(source);
    editor.state().addNode('class');
    editor.host.setText(uml('class X'));
    expect(editor.host.getText()).toBe(uml('class X'));
    expect(editor.state().graph.nodes.map((n) => n.id)).toEqual(['X']);
    expect(editor.state()).toMatchObject({
      editing: null,
      notice: { ja: expect.stringContaining('本文') },
    });
    editor.state().addNode('class');
    editor.state().edit(null);
    expect(editor.host.getText()).toBe(uml('class X', 'class Class1'));
  });

  it('ほかの種類の図でも、足して付けた名前や文を 1 回で戻せる', () => {
    const sequence = open(uml('A -> B : x'));
    sequence.state().addMessage('B', 'A', null);
    sequence.state().runSequence({ kind: 'setMessageText', messageId: 'm1', text: '返す' });
    sequence.state().edit(null);
    expect(sequence.host.getText()).toBe(uml('A -> B : x', 'B -> A : 返す'));
    const state = open(uml('[*] --> 待機'));
    state.state().addState(null);
    state.state().renameState(state.state().state?.states.at(-1)?.id ?? '', '実行');
    expect(state.host.getText()).toContain('実行');
    for (const editor of [sequence, state]) undo(editor);
    expect(sequence.host.getText()).toBe(uml('A -> B : x'));
    expect(state.host.getText()).toBe(uml('[*] --> 待機'));
  });
});
