import { createContext, useContext } from 'react';

/** 図の明暗を、今と逆にする */
export const ToggleThemeContext = createContext<() => void>(() => {});

// @trace SPEC-VIEW-016
/** 明暗を切り替えるボタン。図にできない本文でも使える。 */
export function ThemeButton() {
  const toggle = useContext(ToggleThemeContext);
  return (
    <button
      type="button"
      className="theme-button"
      aria-label="明暗を切り替える"
      title="図を、明るい配色か暗い配色に切り替える"
      onClick={toggle}
    >
      ◐<span> 明暗を切り替える</span>
    </button>
  );
}
