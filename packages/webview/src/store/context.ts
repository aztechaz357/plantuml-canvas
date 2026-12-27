import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { EditorState, EditorStore } from './editor-store.ts';

export const EditorContext = createContext<EditorStore | null>(null);

export function useEditorStore(): EditorStore {
  const store = useContext(EditorContext);
  if (!store) throw new Error('EditorContext is missing');
  return store;
}

// @trace SPEC-SYNC-006
/** 図で選んだもの。コードのカーソルが指しているだけのものには、操作の欄を出さない */
export const useChosen = () => useEditor((s) => (s.isPointed ? null : s.selection));

export const useEditor = <T>(selector: (state: EditorState) => T): T =>
  useStore(useEditorStore(), selector);
