import { PLAIN_NAME, QUOTED_NAME } from '../names.ts';

/** 関係線の端に書ける名前 */
const END = `(?:${QUOTED_NAME}|${PLAIN_NAME})`;
/** 宣言に書ける名前。`my-class` のような名前も書ける */
const DECLARED = `(?:${QUOTED_NAME}|[^\\s"{}<>#]+)`;
const GENERIC = '<(?!<)[^<>{}]*(?:<[^<>{}]*>[^<>{}]*)*>';
const PARENT_NAME = `(?:${QUOTED_NAME}|[^\\s"{}<>#,]+)`;
const PARENTS = `${PARENT_NAME}(?:${GENERIC})?`;
const DECORATION = `<<.*?>>|\\[\\[.*?\\]\\]|#[^\\s{]+|\\$[^\\s{]+`;

const KEYWORDS =
  'abstract\\s+class|static\\s+class|abstract|class|interface|enum|annotation|entity|exception|' +
  'metaclass|protocol|record|stereotype|struct|dataclass|object';

export const CLASS = new RegExp(
  `^\\s*(?:[-+#~]\\s*)?(?<keyword>${KEYWORDS})\\s+(?<first>${DECLARED})(?:\\s+as\\s+(?<second>${DECLARED}))?` +
    `(?<generic>\\s*(?:${GENERIC})?)(?<rest>(?:\\s*(?:${DECORATION})|\\s+(?:extends|implements)\\s+${PARENTS}(?:\\s*,\\s*${PARENTS})*)*)` +
    `\\s*(?<body>\\{\\s*\\}|\\{)?\\s*$`,
  'du',
);
export const PARENT_LIST = new RegExp(
  `(?<clause>\\s+(?<keyword>extends|implements)\\s+(?<list>${PARENTS}(?:\\s*,\\s*${PARENTS})*))`,
  'dgu',
);
export const PARENT = new RegExp(
  `(?<item>(?<name>${PARENT_NAME})(?:${GENERIC})?)(?:\\s*,\\s*)?`,
  'dgu',
);

export const CONTAINER = new RegExp(
  `^\\s*(?<keyword>package|namespace)\\s+(?<first>${QUOTED_NAME}|[^\\s"{}#<]+)(?:\\s+as\\s+(?<second>${DECLARED}))?` +
    `(?:\\s*(?:${DECORATION}))*\\s*\\{(?<closed>\\s*\\})?\\s*$`,
  'du',
);
/** 枠を作らずに、中のクラスだけを読む */
export const TRANSPARENT = /^\s*(?:together|package)\s*\{\s*$/;

const LEFT_HEAD =
  '<\\|\\||<\\|:|<\\||<<|<|\\^|\\*|\\+|#|\\}o|\\}\\||\\}|\\|\\||\\|o|(?<=[\\s"])o|(?<=[\\s"])x';
const RIGHT_HEAD =
  '\\|\\|>|:\\|>|\\|>|>>|>|\\^|\\*|\\+|#|o\\{|\\|\\{|\\{|\\|\\||o\\||o(?=[\\s"])|x(?=[\\s"])';

export const RELATION = new RegExp(
  `^\\s*(?<left>${END})\\s*(?<leftText>"[^"]*")?\\s*(?<arrow>(?<leftHead>${LEFT_HEAD})?(?<stroke1>[-.=]+)` +
    `(?:(?=[[lrud])(?<style1>\\[[^\\]]*\\])?(?<dir>left|right|up|down|le|ri|do|l|r|u|d)?(?<style2>\\[[^\\]]*\\])?(?<stroke2>[-.=]+))?` +
    `(?<rightHead>${RIGHT_HEAD})?)\\s*(?<rightText>"[^"]*")?\\s*(?<right>${END})(?:\\s+#\\S+)?` +
    `(?<label>\\s*:(?<text>.*))?$`,
  'du',
);
/** 線のように見えるが、図にできない文。`:` で始まる `A : -x` と取り違えないように使う */
export const MEMBER = new RegExp(`^\\s*(?<name>${END})\\s*:(?!:)\\s*(?<text>\\S.*?)\\s*$`, 'du');

export const POSITION = new RegExp(
  `^\\s*'\\s*@canvas-pos\\s+(?<name>${END})\\s+(?<point>(?<x>-?\\d+(?:\\.\\d+)?)\\s+(?<y>-?\\d+(?:\\.\\d+)?))\\s*$`,
  'du',
);

/** クラス以外で、線をつなげるもの */
export const OTHER_ELEMENT = new RegExp(
  `^\\s*(?:map|json|circle|diamond|\\(\\)|<>)\\s+(?<first>${DECLARED})(?:\\s+as\\s+(?<second>${DECLARED}))?`,
  'u',
);
export const NOTE = /^\s*[hr]?note\s+(?:left|right|top|bottom|on\s+link|as\s|")/;
export const NOTE_NAME = /^\s*[hr]?note\s+(?:"[^"]*"\s+)?as\s+(\S+)/;

const TARGET = `(?<name>${QUOTED_NAME}|[\\p{L}\\p{M}\\p{N}_.]+)`;
export const NOTE_OF = new RegExp(
  `^\\s*[hr]?note\\s+(?:left|right|top|bottom)\\s+of\\s+${TARGET}(?<member>::(?:"[^"]*"|[^\\s{}"]+))?` +
    `(?:\\s*(?:${DECORATION}))*\\s*(?::.*|\\{\\s*)?$`,
  'du',
);
/** `of` がなく、すぐ前のものに付くメモ */
export const NOTE_ON_LAST = /^\s*[hr]?note\s+(?:left|right|top|bottom)\b(?!\s+of\b)/;
export const NOTE_ON_LINK = /^\s*[hr]?note\b.*\bon\s+link\b/;
/** クラスの一部を隠す行。`hide A members` */
export const HIDE_PART = new RegExp(
  `^\\s*(?:hide|show)\\s+(?<name>${END})\\s+(?:empty\\s+)?` +
    '(?:members?|attributes?|fields?|methods?|circles?|circled|stereotypes?)\\s*$',
  'diu',
);
/** クラスを丸ごと隠す行。引用符は、名前の一部とみなされる */
export const HIDE_WHOLE = new RegExp(
  `^\\s*(?:hide|show|remove|restore)\\s+(?<name>${PLAIN_NAME})\\s*$`,
  'diu',
);
/** `hide` の後では、クラスの名前にならない語 */
export const HIDE_WORD =
  /^(?:class|interface|enum|abstract|annotation|entity|package|public|private|protected|empty|unlinked|members?|attributes?|fields?|methods?|circles?|circled|stereotypes?)$/i;

export const SETTING =
  /^\s*(?:(?:skinparam|sprite|scale|allow_?mixing)\s|page\s+\d|left\s+to\s+right\s+direction|top\s+to\s+bottom\s+direction|!(?:include\w*|theme|pragma|import)\b)/;
export const TITLE =
  /^\s*(?:(?:title|caption|mainframe|legend)(?=\s|$|:)|(?:(?:left|right|center)\s+)?(?:header|footer)(?=\s|$|:))/;

/** クラス図では使わない語。クラスの宣言が 1 つもなければ、ほかの図とみなす */
export const OTHER_DIAGRAM =
  /^\s*(?:(?:participant|actor|boundary|control|collections|queue|activate|deactivate|autonumber|usecase|state|component|partition|node|cloud|database|concise|robust)\s+["\p{L}\p{N}_(:]|(?:start|stop)\s*$|\[\*\]|\[[^\]]+\]|:.*;\s*$)/u;
