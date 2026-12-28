import type { Point, Range, SavedPosition } from '../ir/graph.ts';
import { encodeName, mentionsName, nameProblem } from '../names.ts';
import { readDiagram } from '../read-diagram.ts';
import { refuseIfAttached, shiftPositions, unwrapLines } from '../serializer/container-edits.ts';
import { Refusal, refuse } from '../serializer/context.ts';
import { LineContext } from '../serializer/line-context.ts';
import { planMoves, planResetPositions, roundPoint } from '../serializer/position-edits.ts';
import {
  applyEdits,
  deleteLines,
  indentAt,
  insertAt,
  type TextEdit,
} from '../serializer/text-edit.ts';
import { type Text, text } from '../text.ts';
import type {
  ComponentElement,
  ComponentIR,
  ComponentKind,
  ComponentLink,
  ComponentNote,
  LinkHead,
} from './ir.ts';
import { canHold, isKeyword, linesOf, linkTextOf } from './read.ts';

/** 図から選べる、線の種類 */
export type LinkKind =
  | 'arrow'
  | 'dependency'
  | 'line'
  | 'dashed'
  | 'required'
  | 'assembly'
  | 'inheritance'
  | 'realization'
  | 'aggregation'
  | 'composition';

/** コンポーネント図での 1 回の操作。 */
export type ComponentOperation =
  /** `parent` の中に足す。`null` なら、いちばん外側 */
  | {
      readonly kind: 'addElement';
      readonly name: string;
      readonly elementKind: ComponentKind;
      readonly parent: string | null;
    }
  /** 表示名があればそれだけを、ほかは本文にある名前をすべて変える */
  | { readonly kind: 'renameElement'; readonly id: string; readonly name: string }
  /** 中の部品と、つながる線と、付いたメモも消す */
  | { readonly kind: 'removeElement'; readonly id: string }
  /** 囲みだけを消し、中の部品を 1 つ外側へ出す。`by` は、外側から見た囲みの左上 */
  | { readonly kind: 'unwrapElement'; readonly id: string; readonly by: Point }
  | { readonly kind: 'addLink'; readonly from: string; readonly to: string }
  /** 空なら、文を消す */
  | { readonly kind: 'setLinkText'; readonly linkId: string; readonly text: string }
  | { readonly kind: 'setLinkKind'; readonly linkId: string; readonly linkKind: LinkKind }
  /** 両端の印を入れ替える */
  | { readonly kind: 'reverseLink'; readonly linkId: string }
  | { readonly kind: 'removeLink'; readonly linkId: string }
  /** `to` は、囲みの左上から数える */
  | { readonly kind: 'moveElement'; readonly id: string; readonly to: Point }
  /** 動かした位置をすべて消し、自動の配置に戻す */
  | { readonly kind: 'resetElementPositions' };

export type ComponentPlan =
  | {
      readonly ok: true;
      readonly edits: readonly TextEdit[];
      /** 書き換えた後の本文と図 */
      readonly source: string;
      readonly component: ComponentIR;
      /** 足したか、名前を変えたものの、書き換えた後の ID */
      readonly target?: string | undefined;
    }
  | { readonly ok: false; readonly reason: Text };

type Operation<K extends ComponentOperation['kind']> = Extract<ComponentOperation, { kind: K }>;

/** 書き換えると、操作したところ以外も変わるとき。 */
export const COMPONENT_UNEXPECTED = text(
  'This would also change the meaning of other elements or lines. Edit the code instead',
  'この操作では、ほかの部品や線の意味まで変わってしまうので、コードで直してください',
);
const NOT_COMPONENT = text(
  'PlantUML would no longer treat what is left as a component diagram. Edit the code instead',
  '残った本文を PlantUML がコンポーネント図とみなさなくなるので、コードで直してください',
);
const NOTE_MOVED = (line: number) =>
  text(
    `The note on line ${line + 1} does not say what it belongs to, so it would move to another element. Add "of" to it in the code first`,
    `${line + 1} 行目のメモは付ける相手を書いていないので、別の部品に付いてしまいます。先にコードで of を足してください`,
  );
const UNCLOSED = (line: number) =>
  text(
    `The container on line ${line + 1} is not closed. Fix it in the code`,
    `${line + 1} 行目の囲みが閉じていないので、コードで直してください`,
  );
const UNNAMED = text(
  'This container has no name. Name it first',
  '名前のない囲みです。先に名前を付けてください',
);
const STYLED = text(
  'The line style is written inside [ ]. Edit the code instead',
  '線の太さや破線を [ ] の中に書いているので、コードで直してください',
);

/** 種類ごとの、右に書く端の印 */
const LINK_KINDS: Readonly<
  Record<
    Exclude<LinkKind, 'assembly'>,
    { readonly head: LinkHead; readonly sign: string; readonly isDashed: boolean }
  >
> = {
  arrow: { head: 'arrow', sign: '>', isDashed: false },
  dependency: { head: 'arrow', sign: '>', isDashed: true },
  line: { head: 'none', sign: '', isDashed: false },
  dashed: { head: 'none', sign: '', isDashed: true },
  required: { head: 'socket', sign: '(', isDashed: false },
  inheritance: { head: 'triangle', sign: '|>', isDashed: false },
  realization: { head: 'triangle', sign: '|>', isDashed: true },
  aggregation: { head: 'diamond', sign: 'o', isDashed: false },
  composition: { head: 'filledDiamond', sign: '*', isDashed: false },
};

/** 選べる種類のうち、その線に当たるもの。向きは区別しない */
export function linkKindOf({ leftHead, rightHead, middle, stroke }: ComponentLink) {
  if (middle) {
    const isPlainLine = leftHead === 'none' && rightHead === 'none' && stroke === 'solid';
    return isPlainLine && middle.left !== middle.right ? 'assembly' : null;
  }
  if (stroke === 'thick' || (leftHead !== 'none' && rightHead !== 'none')) return null;
  const head = rightHead === 'none' ? leftHead : rightHead;
  const kinds = Object.entries(LINK_KINDS) as [
    keyof typeof LINK_KINDS,
    (typeof LINK_KINDS)[keyof typeof LINK_KINDS],
  ][];
  return (
    kinds.find(([, k]) => k.head === head && k.isDashed === (stroke === 'dashed'))?.[0] ?? null
  );
}

const isPlain = (name: string) =>
  /^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*(?:\.[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)*$/u.test(name) &&
  encodeName(name) === name &&
  !isKeyword(name);
const quote = (name: string) => `"${name}"`;
const isUnnamed = (id: string) => id.startsWith('\n');

/** 種類を表す囲みの記号と、その中に書けない文字 */
const BRACKETS: Partial<Record<ComponentKind, readonly [string, string, RegExp]>> = {
  component: ['[', ']', /[[\]]/],
  usecase: ['(', ')', /[()]/],
  actor: [':', ':', /:/],
};
/** 囲みの記号で書く。書けない名前なら `null` */
function bracketed(name: string, kind: ComponentKind): string | null {
  const [open, close, bad] = BRACKETS[kind] ?? [];
  return bad && !bad.test(name) ? `${open}${name}${close}` : null;
}
const KIND_OF_BRACKET: Readonly<Record<string, ComponentKind>> = {
  ...{ '[': 'component', '(': 'usecase', ':': 'actor' },
};
const wordOf = (kind: ComponentKind) => (kind === 'port' ? 'portin' : kind);
const declarationOf = (name: string, kind: ComponentKind) =>
  `${wordOf(kind)} ${isPlain(name) ? name : quote(name)}`;

/** 比べるときに使う、本文中の場所を除いた図 */
type Element = Omit<ComponentElement, 'place' | 'line' | 'isKindWritten'>;
type Link = Omit<ComponentLink, 'place' | 'line' | 'arrow' | 'written'>;
type Model = Pick<ComponentIR, 'direction'> & {
  readonly elements: readonly Element[];
  readonly links: readonly Link[];
  readonly undrawn: readonly { readonly what: string }[];
  readonly notes: readonly Omit<ComponentNote, 'line' | 'endLine'>[];
  readonly positions: readonly Pick<SavedPosition, 'nodeId' | 'at'>[];
};

/** 並びによらずに比べるための文字列。`ignores` のものは比べない */
function textOf(model: Model, ignores?: 'notes'): string {
  const unnamed = model.elements.filter((e) => isUnnamed(e.id)).map((e) => e.id);
  // 名前のない囲みの ID は行の番号なので、何番目かで見分ける
  const idOf = (id: string | null) => (id && isUnnamed(id) ? `\n#${unnamed.indexOf(id)}` : id);
  const known = new Set(model.elements.map((e) => e.id));
  // 同じ部品の行がいくつもあれば、最後のものが効く
  const positions = new Map(
    model.positions
      .filter((p) => known.has(p.nodeId))
      .map((p) => [p.nodeId, [p.at.x, p.at.y]] as const),
  );
  const targetOf = (target: ComponentNote['target']) =>
    target?.kind === 'link'
      ? model.links.findIndex((l) => l.id === target.id)
      : idOf(target?.id ?? null);
  return JSON.stringify([
    model.direction,
    model.elements
      .map((e) => JSON.stringify([idOf(e.id), e.kind, e.label, e.stereotypes, idOf(e.parent)]))
      .sort(),
    model.links.map((l) => [
      ...[idOf(l.left), idOf(l.right), l.leftHead, l.rightHead, l.middle, l.label],
      ...[l.leftText, l.rightText, l.stroke, l.isTurned, l.isLevel, l.length, l.isHidden],
    ]),
    model.undrawn.map((u) => u.what),
    [...positions].sort(([a], [b]) => (a < b ? -1 : 1)),
    ignores === 'notes'
      ? null
      : model.notes.map((n) => [
          ...[targetOf(n.target), n.side, n.text, n.name, n.links.map((l) => idOf(l.element))],
          n.target ? null : idOf(n.parent),
        ]),
  ]);
}

/** 1 回の操作の、書き換えの案と、そのとき期待する図 */
type Draft = {
  readonly edits: readonly TextEdit[];
  readonly expected: Model;
  /** 足したか、名前を変えたものの ID */
  readonly target?: string;
  /** 名前を変えたときの、前の ID */
  readonly renamed?: string;
  /** 期待どおりにならなかったときの、断る理由 */
  readonly reason?: Text | undefined;
};

class Planner extends LineContext {
  readonly ir: ComponentIR;

  constructor(source: string, ir: ComponentIR) {
    super(source);
    this.ir = ir;
  }

  element(id: string): ComponentElement {
    return (
      this.ir.elements.find((e) => e.id === id) ??
      refuse(text('That element is not in the code', '部品が本文にありません'))
    );
  }

  link(id: string): ComponentLink {
    return (
      this.ir.links.find((l) => l.id === id) ??
      refuse(text('That line is not in the code', '線が本文にありません'))
    );
  }

  textAt({ start, end }: Range): string {
    return this.source.slice(start, end);
  }

  newName(written: string): string {
    const name = written.trim();
    const problem = nameProblem(name);
    if (problem) refuse(problem);
    if (this.ir.elements.some((e) => e.id === name))
      refuse(text(`${name} already exists`, `${name} は、もうあります`));
    if (this.ir.notes.some((n) => n.name === name))
      refuse(text(`${name} is already the name of a note`, `${name} は、メモの名前に使っています`));
    this.refuseIfMentioned(name);
    return name;
  }

  /** 図に出していない行が、その名前を指しているかもしれなければ断る。 */
  refuseIfMentioned(name: string) {
    for (const { line, what } of this.ir.undrawn) {
      const written = this.lineAt(line).text;
      if (mentionsName(what === 'note' ? written.replace(/:.*/, '') : written, name))
        refuse(
          text(
            `Line ${line + 1} refers to ${name}. Edit the code first`,
            `${line + 1} 行目が ${name} を指しているので、先にコードで直してください`,
          ),
        );
    }
  }

  /** `line` の次に足す。 */
  after(line: number, indent: string, texts: readonly string[]): TextEdit {
    return insertAt(this.lineAt(line).end, texts.map((t) => this.eol + indent + t).join(''));
  }

  get unit() {
    return /^\t/m.test(this.source) ? '\t' : '  ';
  }

  /** `parent` の中の終わりに書く。`null` なら、いちばん外側 */
  write(parent: string | null, text: string): TextEdit | null {
    if (parent === null) {
      const { number, text: last } = this.lastLine();
      return this.after(number, indentAt(last, 0), [text]);
    }
    const { id, kind, line: first, place } = this.element(parent);
    const block = place.blocks.at(-1);
    if (block) {
      if (block.to === null) return null;
      const outer = indentAt(this.lineAt(block.from).text, 0);
      const inside = this.lines.slice(block.from + 1, block.to).filter((l) => l.text.trim() !== '');
      const inner = inside[0] ? indentAt(inside[0].text, 0) : '';
      const indent = inside[0] && inner.length >= outer.length ? inner : outer + this.unit;
      return this.after(inside.at(-1)?.number ?? block.from, indent, [text]);
    }
    // まだ中がないので、`{` と `}` を足す
    const declaration = place.declarations.find((d) => d.isOpenable);
    const line = this.lineAt(declaration?.line ?? first);
    const indent = indentAt(line.text, 0);
    if (declaration) {
      const body = ['{', indent + this.unit + text, `${indent}}`].join(this.eol);
      return insertAt(line.start + line.text.trimEnd().length, ` ${body}`);
    }
    // `[X]` の後ろには `{` を書けないので、もう一度宣言する
    const end = place.declarations.find((d) => d.line === first)?.endLine ?? first;
    return this.after(end, indent, [`${declarationOf(id, kind)} {`, this.unit + text, '}']);
  }

  /** 線に書く、部品の名前 */
  reference({ id, kind }: ComponentElement): string {
    if (isUnnamed(id)) return refuse(UNNAMED);
    if (isPlain(id)) return id;
    return bracketed(id, kind) ?? (/"/.test(id) ? refuse(COMPONENT_UNEXPECTED) : quote(id));
  }

  // @trace SPEC-COMP-013
  /**
   * はじめに現れた文を消すと、残すはずの部品がなくなったり、別の囲みに移ったりする。
   * 種類を書いていない部品は、アクターやユースケースが増えるか減ると、種類も変わる。
   * そうなる部品は、もとの所で宣言する。後の行での宣言は、PlantUML がエラーにする。
   */
  keep({ edits, expected, target, renamed }: Draft): readonly TextEdit[] {
    const oldOf = (id: string) => (renamed !== undefined && id === target ? renamed : id);
    const known = expected.elements.filter(
      (e) => !isUnnamed(e.id) && this.ir.elements.some((old) => old.id === oldOf(e.id)),
    );
    const declare = ({ id, kind }: Element) => {
      const line = this.lineAt(this.element(oldOf(id)).line);
      const text = indentAt(line.text, 0) + declarationOf(id, kind);
      const gap = edits.find(({ range: r }) => r.start <= line.start && line.start < r.end);
      const at = gap?.range.start ?? line.start;
      const isLineStart = at === 0 || /[\r\n]/.test(this.source[at - 1] ?? '');
      return insertAt(at, isLineStart ? text + this.eol : this.eol + text);
    };
    const kept = new Set<Element>();
    // 1 つ宣言すると、ほかの部品の見え方も変わることがある
    for (let i = 0; i < 3; i++) {
      const added = known.filter((e) => kept.has(e)).map(declare);
      const after = readDiagram(applyEdits(this.source, [...added, ...edits]));
      const found = new Map(
        after.kind === 'component' ? after.component.elements.map((e) => [e.id, e]) : [],
      );
      const wrong = known.filter((e) => {
        const now = found.get(e.id);
        return !kept.has(e) && (!now || now.kind !== e.kind || now.parent !== e.parent);
      });
      if (wrong.length === 0) break;
      if (after.kind === 'component') for (const e of wrong) kept.add(e);
      else {
        const [first] = wrong.filter((e) => this.element(oldOf(e.id)).kind !== 'interface');
        if (!first) break;
        kept.add(first);
      }
    }
    return [...known.filter((e) => kept.has(e)).map(declare), ...edits];
  }

  /** 名前が変わるか、部品がなくなるときに、残した位置の行も合わせる。 */
  fixPositions({ edits, expected, target, renamed }: Draft) {
    const isTouched = ({ start, end }: Range) =>
      edits.some(({ range: r }) => r.start < r.end && r.start <= start && end <= r.end);
    const ids = new Set(expected.elements.map((e) => e.id));
    const old = new Set(this.ir.elements.map((e) => e.id));
    const fixes: TextEdit[] = [];
    const positions = expected.positions.flatMap((saved) => {
      const { nodeId } = saved;
      const written = this.ir.positions.find((p) => p === saved);
      const isRenamed = nodeId === renamed && target !== undefined && target !== renamed;
      // 前からない部品の位置は、同じ名前の部品ができたときにだけ消す
      const isGone = isRenamed ? false : old.has(nodeId) !== ids.has(nodeId);
      if (written && !isTouched(written.line)) {
        if (isGone) fixes.push(deleteLines(this.source, written.line));
        else if (isRenamed) fixes.push({ range: written.range, insert: encodeName(target) });
      }
      if (isGone) return [];
      return [isRenamed ? { ...saved, nodeId: target } : saved];
    });
    return { fixes, positions };
  }
}

// @trace SPEC-COMP-009
function planAdd(p: Planner, op: Operation<'addElement'>): Draft[] {
  const { elementKind: kind } = op;
  const name = p.newName(op.name);
  const parent = op.parent === null ? null : p.element(op.parent);
  if (parent && !canHold(parent.kind))
    refuse(text('Elements cannot be added inside this one', 'この部品の中には、部品を足せません'));
  if (parent?.place.hasBody)
    refuse(
      text(
        'Nothing can be added inside an element whose text is written over several lines in [ ]. Edit the code instead',
        '文を [ ] で何行にも書いた部品の中には足せないので、コードで直してください',
      ),
    );
  if (parent && isUnnamed(parent.id) && parent.place.blocks.length === 0) refuse(UNNAMED);
  if (!parent && (kind === 'port' || kind === 'portout'))
    refuse(
      text(
        'Ports can only be added inside a container. Select a container and click "Add inside"',
        'ポートは、囲みの中にだけ足せます。囲みを選んで「中に足す」を押してください',
      ),
    );
  const made = { id: name, kind, label: linesOf(name), stereotypes: [], parent: op.parent };
  const expected = { ...p.ir, elements: [...p.ir.elements, made] };
  const short = kind === 'component' ? bracketed(name, kind) : null;
  return [short, declarationOf(name, kind)].flatMap((text) => {
    const edit = text && p.write(op.parent, text);
    return edit ? [{ edits: [edit], expected, target: name }] : [];
  });
}

/** 図の中の名前を、すべて替える。 */
function renamedModel(model: Model, from: string, to: string): Model {
  const idOf = <T extends string | null>(id: T) => (id === from ? to : id) as T;
  return {
    ...model,
    elements: model.elements.map((e) => ({
      ...{ ...e, id: idOf(e.id), parent: idOf(e.parent) },
      label: e.id === from ? linesOf(to) : e.label,
    })),
    links: model.links.map((l) => ({ ...l, left: idOf(l.left), right: idOf(l.right) })),
    notes: model.notes.map((n) => ({
      ...{ ...n, parent: idOf(n.parent) },
      target: n.target?.kind === 'element' ? { ...n.target, id: idOf(n.target.id) } : n.target,
      links: n.links.map((l) => ({ ...l, element: idOf(l.element) })),
    })),
  };
}

// @trace SPEC-COMP-010
function planRename(p: Planner, op: Operation<'renameElement'>): Draft[] {
  const element = p.element(op.id);
  const { id, place } = element;
  const name = op.name.trim();
  const problem = nameProblem(name);
  if (problem) refuse(problem);
  if (place.hasBody)
    refuse(
      text(
        'Text written over several lines can only be changed in the code',
        '何行にも書いた文は、コードで直してください',
      ),
    );
  /** 今の囲みの記号のまま、名前だけを替える */
  const rewrite = (written: string) => {
    const kind = KIND_OF_BRACKET[written[0] ?? ''];
    if (kind) return bracketed(name, kind);
    return written.startsWith('"') || !isPlain(name) ? quote(name) : name;
  };
  if (place.label) {
    const written = p.textAt(place.label);
    const insert =
      rewrite(written) ??
      refuse(
        text(
          `That character cannot be used in a name enclosed in ${written[0]}`,
          `${written[0]} で囲んだ名前の中では、その記号を使えません`,
        ),
      );
    const elements = p.ir.elements.map((e) => (e.id === id ? { ...e, label: linesOf(name) } : e));
    const edits = [{ range: place.label, insert }];
    return [{ edits, expected: { ...p.ir, elements }, target: id }];
  }
  if (name === id) return [{ edits: [], expected: p.ir, target: id }];
  p.newName(name);
  const expected = renamedModel(p.ir, id, name);
  if (isUnnamed(id)) {
    const line = p.lineAt(place.blocks[0]?.from ?? element.line);
    const at = line.start + line.text.search(/\s*\{/);
    const edits = [insertAt(at, ` ${isPlain(name) ? name : quote(name)}`)];
    return [{ edits, expected, target: name, renamed: id }];
  }
  p.refuseIfMentioned(id);
  const edits = place.names.map((range) => {
    const written = p.textAt(range);
    const line = p.lines.findLast((l) => l.start <= range.start);
    const isBare =
      place.declarations.some((d) => d.line === line?.number) &&
      line?.text.trimStart().startsWith(written);
    const kind = KIND_OF_BRACKET[written[0] ?? ''];
    const insert =
      rewrite(written) ?? (isBare && kind ? `${wordOf(kind)} ${quote(name)}` : quote(name));
    return { range, insert };
  });
  return [{ edits, expected, target: name, renamed: id }];
}

// @trace SPEC-COMP-011
function planAddLink(p: Planner, op: Operation<'addLink'>): Draft[] {
  const [left, right] = [op.from, op.to].map((id) => p.reference(p.element(id)));
  const edit = p.write(null, `${left} --> ${right}`);
  const made: Link = {
    ...{ id: `l${p.ir.links.length}`, left: op.from, right: op.to, label: [] },
    ...{ leftHead: 'none', rightHead: 'arrow', middle: null, leftText: '', rightText: '' },
    ...{ stroke: 'solid', isTurned: false, isLevel: false, length: 1, isHidden: false },
  };
  const expected = { ...p.ir, links: [...p.ir.links, made] };
  return edit ? [{ edits: [edit], expected, target: made.id }] : [];
}

const withLink = (p: Planner, id: string, changed: Partial<Link>): Model => ({
  ...p.ir,
  links: p.ir.links.map((l) => (l.id === id ? { ...l, ...changed } : l)),
});

// @trace SPEC-COMP-012
function planLinkText(p: Planner, op: Operation<'setLinkText'>): Draft[] {
  const { id, place } = p.link(op.linkId);
  const written = op.text.trim().replace(/\r\n|\r|\n/g, '\\n');
  const edit = written
    ? { range: place.text, insert: place.lead + written }
    : { range: place.clear, insert: '' };
  const expected = withLink(p, id, { label: linkTextOf(written) });
  return [{ edits: [edit], expected, target: id }];
}

/** 端の印を、反対の端に書く形にする。 */
const mirrored = (sign: string) => {
  const pairs: Readonly<Record<string, string>> = {
    ...{ '<': '>', '>': '<', '(': ')', ')': '(', '/': '\\', '\\': '/' },
  };
  return [...sign]
    .reverse()
    .map((c) => pairs[c] ?? c)
    .join('');
};

/** 線の記号を書き換える。長さ・色・向きは変えない */
function rewriteArrow(
  p: Planner,
  { place, arrow }: ComponentLink,
  [left, right]: readonly [string, string],
  middle: string,
  strokeOf: (written: string) => string,
): TextEdit {
  const { start, end } = place.arrow;
  // `o` と `(` は、名前と続けて書くと、名前の一部になる
  const isJoined = (sign: string, next: string | undefined) =>
    /^[o()]$/.test(sign) && next !== undefined && !/\s/.test(next);
  const insert = [
    isJoined(left, p.source[start - 1]) ? ' ' : '',
    ...[left, strokeOf(arrow.stroke1), arrow.style, middle, strokeOf(arrow.stroke2), right],
    isJoined(right, p.source[end]) ? ' ' : '',
  ].join('');
  return { range: place.arrow, insert };
}

/** 線の途中に、丸（提供）と受け口（要求）を付ける。`isLeft` なら、左が提供する側 */
function planAssembly(p: Planner, link: ComponentLink, isLeft: boolean): Draft[] {
  const { stroke1, style, stroke2 } = link.arrow;
  // 印の前後に線が要る。1 本だけの線は、本数が増えると縦に並ぶので、横の向きを書く
  const arrow = stroke2
    ? link.arrow
    : {
        ...link.arrow,
        stroke1: stroke1.slice(0, 1),
        style: stroke1.length === 1 ? 'right' : style,
        stroke2: stroke1.slice(1) || '-',
      };
  const mark = isLeft ? '0)' : '(0';
  const edit = rewriteArrow(p, { ...link, arrow }, ['', ''], mark, (s) => '-'.repeat(s.length));
  const expected = withLink(p, link.id, {
    ...{ leftHead: 'none', rightHead: 'none', stroke: 'solid' },
    middle: { left: !isLeft, right: isLeft },
  });
  return [{ edits: [edit], expected, target: link.id, reason: STYLED }];
}

function planLinkKind(p: Planner, op: Operation<'setLinkKind'>): Draft[] {
  const link = p.link(op.linkId);
  if (linkKindOf(link) === op.linkKind) return [{ edits: [], expected: p.ir, target: link.id }];
  // 左にだけ印があれば、左に付けたままにする。`-0)-` は、左が提供する側
  const isLeft = link.middle
    ? link.middle.right && !link.middle.left
    : link.leftHead !== 'none' && link.rightHead === 'none';
  if (op.linkKind === 'assembly') return planAssembly(p, link, isLeft);
  const { head, sign, isDashed } = LINK_KINDS[op.linkKind];
  const signs = isLeft ? ([mirrored(sign), ''] as const) : (['', sign] as const);
  const edit = rewriteArrow(p, link, signs, '', (s) => (isDashed ? '.' : '-').repeat(s.length));
  const expected = withLink(p, link.id, {
    ...{ leftHead: isLeft ? head : 'none', rightHead: isLeft ? 'none' : head },
    ...{ middle: null, stroke: isDashed ? 'dashed' : 'solid' },
  });
  return [{ edits: [edit], expected, target: link.id, reason: STYLED }];
}

function planReverse(p: Planner, op: Operation<'reverseLink'>): Draft[] {
  const link = p.link(op.linkId);
  const { arrow, leftHead, rightHead, middle } = link;
  const turned = middle && { left: middle.right, right: middle.left };
  const signs = [mirrored(arrow.rightHead), mirrored(arrow.leftHead)] as const;
  const mark = turned ? `${turned.left ? '(' : ''}0${turned.right ? ')' : ''}` : '';
  const edit = rewriteArrow(p, link, signs, mark, (s) => s);
  const changed = { leftHead: rightHead, rightHead: leftHead, middle: turned };
  return [{ edits: [edit], expected: withLink(p, link.id, changed), target: link.id }];
}

const linesFrom = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

// @trace SPEC-COMP-013
/** 部品と線を、中身と付いたメモごと消す。 */
function planRemoval(p: Planner, gone: ReadonlySet<string>, isCut: (l: ComponentLink) => boolean) {
  const { elements, links, undrawn, notes, positions } = p.ir;
  const cut = new Set(links.filter(isCut).map((l) => l.id));
  const inside = elements.filter((e) => gone.has(e.id));
  const kept = elements.filter((e) => !gone.has(e.id));
  for (const { from, to } of inside.flatMap((e) => e.place.blocks))
    if (to === null) refuse(UNCLOSED(from));
  for (const { id } of inside) if (!isUnnamed(id)) p.refuseIfMentioned(id);

  const isGoneNote = ({ target, parent }: ComponentNote) =>
    target
      ? (target.kind === 'element' ? gone : cut).has(target.id)
      : parent !== null && gone.has(parent);
  const isGoneLink = (l: { element: string }) => gone.has(l.element);
  const keptNotes = notes.filter((n) => !isGoneNote(n));
  const declared = ({ place }: ComponentElement) =>
    place.declarations.flatMap((d) => linesFrom(d.line, d.endLine));
  const lines = new Set([
    ...links.filter((l) => cut.has(l.id)).map((l) => l.line),
    ...inside.flatMap(declared),
    ...inside.flatMap((e) => e.place.blocks.flatMap((b) => linesFrom(b.from, b.to ?? b.from))),
    ...notes
      .filter(isGoneNote)
      .flatMap((n) => [...linesFrom(n.line, n.endLine), ...n.links.map((l) => l.line)]),
    ...notes.flatMap((n) => n.links.filter(isGoneLink).map((l) => l.line)),
  ]);
  const others = [
    ...links.filter((l) => !cut.has(l.id)).map((l) => l.line),
    ...kept.flatMap((e) => [...declared(e), ...e.place.blocks.map((b) => b.from)]),
    ...undrawn.map((u) => u.line),
    ...keptNotes.flatMap((n) => [
      n.line,
      ...n.links.filter((l) => !isGoneLink(l)).map((l) => l.line),
    ]),
  ].filter((n) => lines.has(n));
  if (others.length > 0)
    refuse(
      text(
        `Line ${Math.min(...others) + 1} has a note or something about another element. Edit the code first`,
        `${Math.min(...others) + 1} 行目に、ほかの部品のことやメモを書いているので、先にコードで直してください`,
      ),
    );
  return [
    {
      edits: p.removeLines([...lines].map((n): Range => p.lineAt(n))),
      expected: {
        ...{ ...p.ir, elements: kept, positions },
        links: links.filter((l) => !cut.has(l.id)),
        notes: keptNotes.map((n) => ({ ...n, links: n.links.filter((l) => !isGoneLink(l)) })),
      },
    },
  ];
}

function planRemoveElement(p: Planner, op: Operation<'removeElement'>): Draft[] {
  const gone = new Set([p.element(op.id).id]);
  // 囲みは、中の部品より先に並ぶ
  for (const e of p.ir.elements) if (e.parent !== null && gone.has(e.parent)) gone.add(e.id);
  if (p.ir.elements.every((e) => gone.has(e.id)))
    refuse(text('The last element cannot be deleted', '最後の部品は消せません'));
  return planRemoval(p, gone, (l) => gone.has(l.left) || gone.has(l.right));
}

// @trace SPEC-COMP-017
function planUnwrap(p: Planner, op: Operation<'unwrapElement'>): Draft[] {
  const { id, parent, place } = p.element(op.id);
  const { elements, links, notes } = p.ir;
  const isInside = (childId: string) => elements.some((e) => e.id === childId && e.parent === id);
  const inside = elements.filter((e) => e.parent === id);
  if (inside.length === 0) return planRemoveElement(p, { kind: 'removeElement', id });
  for (const { from, to } of place.blocks) if (to === null) refuse(UNCLOSED(from));
  if (!isUnnamed(id)) p.refuseIfMentioned(id);
  const line = links.find((l) => l.left === id || l.right === id)?.line;
  const note =
    notes.find((n) => n.target?.kind === 'element' && n.target.id === id)?.line ??
    notes.flatMap((n) => n.links).find((l) => l.element === id)?.line;
  refuseIfAttached({ ...(line !== undefined && { line }), ...(note !== undefined && { note }) });
  if (inside.some((e) => e.kind === 'port' || e.kind === 'portout'))
    refuse(
      text(
        'This container has ports, which cannot be outside it. Delete the ports first',
        'この囲みにはポートがあり、ポートは囲みの外に出せません。先にポートを消してください',
      ),
    );
  const outOf = <T extends { readonly parent: string | null }>(item: T): T =>
    item.parent === id ? { ...item, parent } : item;
  const moved = shiftPositions(p, p.ir.positions, isInside, op.by);
  const opened = new Set(place.blocks.map((b) => b.from));
  const declared = place.declarations.filter((d) => !opened.has(d.line));
  return [
    {
      edits: [
        ...place.blocks.flatMap((b) =>
          unwrapLines(p.source, p.lineAt(b.from), p.lineAt(b.to ?? b.from)),
        ),
        ...p.removeLines(
          declared.flatMap((d) => linesFrom(d.line, d.endLine).map((n): Range => p.lineAt(n))),
        ),
        ...moved.edits,
      ],
      expected: {
        ...p.ir,
        elements: elements.filter((e) => e.id !== id).map(outOf),
        notes: notes.map(outOf),
        positions: moved.positions,
      },
    },
  ];
}

// @trace SPEC-COMP-014
function planMove(p: Planner, { id, to }: Operation<'moveElement'>): Draft[] {
  p.element(id);
  if (isUnnamed(id)) refuse(UNNAMED);
  if (nameProblem(id))
    refuse(
      text(
        'The position of an element with a quotation mark in its name cannot be saved',
        '引用符のある名前の部品は、位置を残せません',
      ),
    );
  const { positions } = p.ir;
  const moves = [{ nodeId: id, to }];
  return [
    {
      edits: planMoves({ source: p.source, eol: p.eol, graph: { positions } }, moves),
      expected: { ...p.ir, positions: [...positions, { nodeId: id, at: roundPoint(to) }] },
      target: id,
    },
  ];
}

function build(p: Planner, op: ComponentOperation): Draft[] {
  switch (op.kind) {
    case 'addElement':
      return planAdd(p, op);
    case 'renameElement':
      return planRename(p, op);
    case 'removeElement':
      return planRemoveElement(p, op);
    case 'unwrapElement':
      return planUnwrap(p, op);
    case 'addLink':
      return planAddLink(p, op);
    case 'setLinkText':
      return planLinkText(p, op);
    case 'setLinkKind':
      return planLinkKind(p, op);
    case 'reverseLink':
      return planReverse(p, op);
    case 'removeLink': {
      const { id } = p.link(op.linkId);
      return planRemoval(p, new Set(), (l) => l.id === id);
    }
    case 'moveElement':
      return planMove(p, op);
    case 'resetElementPositions':
      return [
        {
          edits: planResetPositions({ source: p.source, graph: p.ir }),
          expected: { ...p.ir, positions: [] },
        },
      ];
  }
}

// @trace SPEC-COMP-009 SPEC-COMP-010 SPEC-COMP-011 SPEC-COMP-012 SPEC-COMP-013 SPEC-COMP-014 SPEC-SAFE-002
/**
 * コンポーネント図での操作を、本文の書き換えにする。
 * 書き換えた本文を読み直し、期待する図と同じになる案だけを使う。どれも違えば断る。
 */
export function planComponentEdit(source: string, op: ComponentOperation): ComponentPlan {
  const read = readDiagram(source);
  if (read.kind !== 'component')
    return {
      ok: false,
      reason: text('This is not a component diagram', 'コンポーネント図ではありません'),
    };
  const { component } = read;
  try {
    const planner = new Planner(source, component);
    let found: Text | undefined;
    const drafts = build(planner, op);
    for (const draft of drafts) {
      const { fixes, positions } = planner.fixPositions(draft);
      const expected = { ...draft.expected, positions };
      const own = [...draft.edits, ...fixes];
      for (const edits of [own, planner.keep({ ...draft, expected, edits: own })]) {
        const edited = applyEdits(source, edits);
        const after = readDiagram(edited);
        if (after.kind !== 'component') {
          found = NOT_COMPONENT;
          continue;
        }
        if (textOf(after.component) === textOf(expected))
          return {
            ...{ ok: true, edits, source: edited, component: after.component },
            target: draft.target,
          };
        const isNoteMoved = textOf(after.component, 'notes') === textOf(expected, 'notes');
        const implicit = component.notes.find((n) => n.isImplicit);
        found = isNoteMoved && implicit ? NOTE_MOVED(implicit.line) : undefined;
      }
    }
    const open = component.elements.flatMap((e) => e.place.blocks).find((b) => b.to === null);
    const reason = drafts[0]?.reason ?? found ?? (open && UNCLOSED(open.from));
    return { ok: false, reason: reason ?? COMPONENT_UNEXPECTED };
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, reason: error.reason };
    throw error;
  }
}
