/** 本文が使うときだけ、PlantUML が名前で頼んでくる部品 */
const PARTS: Readonly<Record<string, () => Promise<unknown>>> = {
  'themes.js': () => import('@plantuml/core/themes.js'),
  'openiconic.js': () => import('@plantuml/core/openiconic.js'),
  'emoji.js': () => import('@plantuml/core/emoji.js'),
};

/** PlantUML は、部品が要るとこれを呼ぶ。同梱していないものは断り、外へ取りに行かせない。 */
function loadPart(url: string, ok: () => void, fail: (message: string) => void): void {
  const load = PARTS[url.split('/').at(-1) ?? ''];
  if (load) load().then(ok, (error: unknown) => fail(String(error)));
  else fail(`${url} is not bundled`);
}

async function load() {
  const [viz, { renderToString }, { version }] = await Promise.all([
    import('@plantuml/core/viz-global.js'),
    import('@plantuml/core/plantuml.js'),
    import('@plantuml/core/package.json'),
  ]);
  // まとめたファイルの中では、配置の部品が、PlantUML の探す所に置かれない
  Object.assign(globalThis, {
    PLANTUML_VIZ: 'default' in viz ? viz.default : viz,
    PLANTUML_STDLIB_LOADER: loadPart,
  });
  return { renderToString, version };
}

let loading: ReturnType<typeof load> | null = null;

export type Drawn = { readonly svg: string; readonly version: string };

// @trace SPEC-CHECK-001 SPEC-CHECK-005 SPEC-CHECK-006
/**
 * 本物の PlantUML で描く。本文に誤りがあれば、PlantUML が誤りを示す図になる。
 * 部品は大きいので、はじめて使うときに読み込む。受け口の弧は `patches/` のパッチで描く。
 */
export async function drawWithPlantUml(source: string): Promise<Drawn> {
  // 読み込みに失敗したら、次はやり直す
  loading ??= load().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  const { renderToString, version } = await loading;
  const svg = await new Promise<string>((done, fail) => {
    // 大きな図も、断らずに描く
    renderToString(source.split('\n'), done, (message) => fail(new Error(message)), {
      maxSvgSize: 0,
    });
  });
  return { svg, version };
}
