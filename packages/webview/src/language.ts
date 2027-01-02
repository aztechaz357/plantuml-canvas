import { type Language, say, type Text } from '@canvext-for-plantuml/core';
import { createContext, useCallback, useContext } from 'react';

/** 画面に出す言語。起動するときに決め、途中では変えない。 */
export const LanguageContext = createContext<Language>('en');

export type Say = (words: Text | string) => string;

// @trace SPEC-LANG-001 SPEC-LANG-002
/** 画面の言語で文を選ぶ関数。 */
export function useSay(): Say {
  const language = useContext(LanguageContext);
  return useCallback((words) => say(words, language), [language]);
}
