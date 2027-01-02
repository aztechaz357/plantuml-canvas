import { StreamLanguage, type StringStream } from '@codemirror/language';

type State = {
  /** 行の、はじめの語をまだ読んでいない */
  isStart: boolean;
  /** 行の残りは、自由に書いた文 */
  isText: boolean;
  /** はじめの語の後ろで、キーワードになる語 */
  follow: readonly string[];
  isComment: boolean;
  /** 何行にもわたる文の、終わりの行 */
  textEnd: RegExp | null;
};

const words = (list: string) => list.split(' ');
const entries = (starters: string, follow: string) =>
  words(starters).map((word) => [word, words(follow)] as const);

const ELEMENTS =
  'actor agent artifact boundary card circle cloud collections component control database diamond ' +
  'entity file folder frame hexagon label node object package participant person port portin portout ' +
  'process queue rectangle stack state storage usecase';
const CLASSES =
  'class interface enum annotation protocol struct exception metaclass stereotype record dataclass';

/** 行のはじめにあればキーワードになる語と、その後ろでキーワードになる語 */
const STARTERS: ReadonlyMap<string, readonly string[]> = new Map([
  ...entries(ELEMENTS, 'as order'),
  ...entries(CLASSES, 'as extends implements'),
  ...entries('abstract', 'class as extends implements'),
  ...entries('create', `as order ${ELEMENTS}`),
  ...entries('note hnote rnote floating', 'note as left right top bottom of over on link across'),
  ...entries('ref', 'over'),
  ...entries('if elseif else while endwhile repeat switch case', 'if then is not equals while'),
  ...entries('fork split', 'again'),
  ...entries('end', 'box fork footer header legend merge note hnote rnote ref split title while'),
  ...entries('left top', 'to right bottom direction header footer'),
  ...entries('hide show remove restore', 'empty members methods fields attributes circle footbox'),
  ...entries('legend', 'left right center top bottom'),
  ...entries('autonumber', 'stop resume'),
  ...entries(
    'activate deactivate destroy autoactivate start stop kill detach backward goto partition ' +
      'swimlane together namespace map json box skinparam scale set allowmixing allow_mixing ' +
      'endif endswitch endfork endsplit endmerge endnote endhnote endrnote endlegend endtitle ' +
      'endheader endfooter endref',
    '',
  ),
]);

/** 後ろに、自由な文を書く語 */
const TEXT_STARTERS = new Set(
  words(
    'title caption header footer newpage mainframe alt opt loop par break critical group return',
  ),
);

/** 後ろに括弧が続いても、メソッドの名前ではない語 */
const CONDITIONS = new Set(words('if elseif else while endwhile repeat switch case backward'));

const ACTION_END = /[;|<>/\]}]\s*$/;

/** この行で、何行にもわたる文が始まるなら、終わりの行 */
function textEndOf(line: string): RegExp | null {
  const note = /^\s*(?:floating\s+)?([hr]?note|ref)\b(.*)$/.exec(line);
  if (note) {
    const rest = note[2] ?? '';
    const hasText = /^\s*"[^"]*"\s+as\b/.test(rest) || /:/.test(rest.replace(/"[^"]*"|::/g, ''));
    // 線や宣言のように書いてあれば、同じ名前の別のもの
    return hasText || /^\s*[-.<=(]/.test(rest) ? null : /^\s*end\s*(?:[hr]?note|ref)\b/;
  }
  if (/^\s*legend\b/.test(line)) return /^\s*end\s*legend\b/;
  const title = /^\s*(title|header|footer)\s*$/.exec(line);
  if (title) return new RegExp(`^\\s*end\\s*${title[1]}\\b`);
  if (/\[\s*$/.test(line)) return /\]/;
  return /^\s*:[^:;]*$/.test(line) && !ACTION_END.test(line) ? ACTION_END : null;
}

function startLine(line: string, state: State) {
  state.isStart = true;
  state.isText = false;
  state.follow = [];
  // 閉じ忘れても、図の終わりでやめる
  if (/^\s*@end/.test(line)) state.textEnd = null;
  else if (state.textEnd) {
    const isEnd = state.textEnd.test(line);
    // `end note` はキーワード、`…;` は文の続き
    state.isText = !isEnd || !/^\s*end/.test(line);
    if (isEnd) state.textEnd = null;
  } else state.textEnd = textEndOf(line);
}

function readComment(stream: StringStream, state: State) {
  state.isComment = !stream.match(/^.*?'\//);
  if (state.isComment) stream.skipToEnd();
  return 'comment';
}

function readWord(stream: StringStream, state: State, word: string) {
  if (!state.isStart) return state.follow.includes(word) ? 'keyword' : null;
  state.isStart = false;
  // `start -> B` や `end : int` や `stop()` は、そういう名前のもの
  if (stream.match(/^\s*(?:[-.:=]|<(?!<)|\*[-.])/, false)) return null;
  if (stream.match(/^\s*\(/, false) && !CONDITIONS.has(word)) return null;
  state.isText = TEXT_STARTERS.has(word);
  const follow = STARTERS.get(word);
  state.follow = follow ?? [];
  return follow || state.isText ? 'keyword' : null;
}

function token(stream: StringStream, state: State): string | null {
  if (state.isComment) return readComment(stream, state);
  if (stream.sol()) {
    if (stream.match(/^\s*'.*/)) return 'comment';
    startLine(stream.string, state);
  }
  if (stream.eatSpace()) return null;
  if (stream.match("/'")) return readComment(stream, state);
  if (state.isText) {
    stream.match(/^.+?(?=\/'|$)/);
    return null;
  }
  if (state.isStart && stream.match(/^(?:@(?:start|end)|!)\w+/)) {
    state.isStart = false;
    return 'keyword';
  }
  const word = stream.match(/^[\p{L}\p{N}_][\p{L}\p{N}_.]*/u);
  if (word) return readWord(stream, state, (word as RegExpMatchArray)[0]);
  const isString = stream.match(/^"[^"]*"/);
  if (isString || stream.match(/^(?:\[[^\]]*\]|\([^)]*\))/)) {
    // `[画面] as A` のように、名前から書き始める宣言
    if (state.isStart) state.follow = ['as'];
  } else if (!stream.match('::') && stream.next() === ':') state.isText = true;
  state.isStart = false;
  return isString ? 'string' : null;
}

// @trace SPEC-SYNC-007
/** ブラウザ版のコード欄の、色分けの決まり。図の解析とは別で、書きかけでも止まらない。 */
export const plantuml = StreamLanguage.define<State>({
  name: 'plantuml',
  startState: () => ({
    ...{ isStart: true, isText: false, follow: [], isComment: false, textEnd: null },
  }),
  token,
});
