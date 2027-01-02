import { text } from '@canvext-for-plantuml/core';
import { createContext, useContext } from 'react';
import { useSay } from '../language.ts';

/** 図の明暗を、今と逆にする */
export const ToggleThemeContext = createContext<() => void>(() => {});

// @trace SPEC-VIEW-016
/** 明暗を切り替えるボタン。図にできない本文でも使える。 */
export function ThemeButton() {
  const say = useSay();
  const toggle = useContext(ToggleThemeContext);
  const name = say(text('Switch between light and dark', '明暗を切り替える'));
  return (
    <button
      type="button"
      className="theme-button"
      aria-label={name}
      title={say(
        text(
          'Switch the diagram between light and dark colors',
          '図を、明るい配色か暗い配色に切り替える',
        ),
      )}
      onClick={toggle}
    >
      ◐<span> {name}</span>
    </button>
  );
}
