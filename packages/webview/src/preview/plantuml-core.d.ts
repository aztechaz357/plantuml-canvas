// `@plantuml/core` には型が付いていない。使うものだけを書く
declare module '@plantuml/core/plantuml.js' {
  export function renderToString(
    lines: readonly string[],
    onSuccess: (svg: string) => void,
    onError: (message: string) => void,
    options?: { readonly dark?: boolean; readonly maxSvgSize?: number },
  ): void;
}
declare module '@plantuml/core/viz-global.js';
declare module '@plantuml/core/themes.js';
declare module '@plantuml/core/openiconic.js';
declare module '@plantuml/core/emoji.js';
