import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { EditorState, EditorStore } from './editor-store.ts';

export const EditorContext = createContext<EditorStore | null>(null);

export function useEditorStore(): EditorStore {
  const store = useContext(EditorContext);
  if (!store) throw new Error('EditorContext がありません');
  return store;
}

export const useEditor = <T>(selector: (state: EditorState) => T): T =>
  useStore(useEditorStore(), selector);
