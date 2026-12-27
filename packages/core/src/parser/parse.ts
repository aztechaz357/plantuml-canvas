import type {
  Declaration,
  GraphEdge,
  GraphIR,
  GraphNode,
  Member,
  Mention,
  NodeKind,
  Package,
  Problem,
  Range,
  RawLine,
  SavedPosition,
  Statement,
} from '../ir/graph.ts';
import { type Line, splitLines } from '../lines.ts';
import { unquote } from '../names.ts';
import { readSequence } from '../sequence/read.ts';
import { readArrow, readDirection } from './arrow.ts';
import {
  CLASS,
  CONTAINER,
  MEMBER,
  NOTE_NAME,
  OTHER_DIAGRAM,
  OTHER_ELEMENT,
  PARENT,
  PARENT_LIST,
  POSITION,
  RELATION,
  TRANSPARENT,
} from './patterns.ts';
import { knownRawBlock, type RawBlock, unknownRawBlock } from './raw-blocks.ts';
import { findSequence, SEQUENCE } from './sequence.ts';
import { withTargets } from './targets.ts';

const NAMESPACE = 'namespace の中は、図からは変えられません';
const NESTED = '2 階層目以降の package は、図からは変えられません';

const MAX_LINE = 5000;
const OTHER_KIND =
  '表示できるのは、クラス図・シーケンス図・アクティビティ図・状態遷移図・コンポーネント図だけです';

type Container = {
  readonly kind: 'package' | 'namespace' | 'transparent';
  readonly id: string;
  readonly open: Line;
};

/** 関係線と `Foo : +x`。ほかの行をすべて読むまで、図にできるか決まらない */
type Pending = {
  readonly line: Line;
  readonly match: RegExpExecArray;
  readonly kind: 'relation' | 'member';
  readonly packageId: string | null;
  readonly isInNamespace: boolean;
};

type Draft = {
  id: string;
  label: string;
  kind: NodeKind;
  keyword: string;
  modifiers: string;
  members: Omit<Member, 'id'>[];
  packageId: string | null;
  declarations: Declaration[];
  isInNamespace: boolean;
};

type DraftPackage = Omit<Package, 'nodeIds' | 'close' | 'locked'> & {
  close: Range | null;
  locked: string | null;
};

/** `match` の名前付きの部分が、本文のどこにあるか。 */
function rangeOf(match: RegExpExecArray, name: string, offset: number): Range | null {
  const found = match.indices?.groups?.[name];
  return found ? { start: offset + found[0], end: offset + found[1] } : null;
}

/** 行の途中の `/' … '/` を、同じ長さの空白にする。 */
const withoutComments = (text: string) =>
  /^\s*\/'/.test(text) ? text : text.replace(/\/'.*?'\//g, (c) => ' '.repeat(c.length));

const kindOf = (keyword: string): NodeKind =>
  keyword === 'class' || keyword === 'interface' || keyword === 'enum'
    ? keyword
    : /^abstract/.test(keyword)
      ? 'abstract'
      : 'other';

function memberKind(text: string): Member['kind'] {
  if (/^(?:--|==|\.\.|__)(?:.*(?:--|==|\.\.|__))?$/.test(text)) return 'separator';
  if (/\{method\}/.test(text)) return 'method';
  if (/\{field\}/.test(text)) return 'field';
  return text.includes('(') ? 'method' : 'field';
}

// @trace SPEC-VIEW-009
/** はじめの図の範囲と、ほかの図の中にある行。 */
export function findDiagram(source: string, lines: readonly Line[]) {
  const others = new Set<Line>();
  let first: { start: number; end: number } | null = null;
  let open: { isFirst: boolean } | null = null;
  let hasOther = false;
  for (const line of lines) {
    const started = /^\s*@start(\w+)/.exec(line.text);
    if (started) {
      const isFirst: boolean = !first && started[1] === 'uml';
      if (open?.isFirst && first) first.end = line.start;
      if (isFirst) first = { start: line.next, end: source.length };
      else hasOther = true;
      open = { isFirst };
      if (!isFirst) others.add(line);
    } else if (/^\s*@end\w+/.test(line.text)) {
      if (open?.isFirst && first) first.end = line.start;
      if (open && !open.isFirst) others.add(line);
      open = null;
    } else if (open && !open.isFirst) others.add(line);
  }
  return { diagram: first ?? { start: 0, end: hasOther ? 0 : source.length }, others };
}

class Reader {
  readonly drafts = new Map<string, Draft>();
  readonly packages = new Map<string, DraftPackage>();
  readonly edges: GraphEdge[] = [];
  readonly rawLines: RawLine[] = [];
  readonly statements: Statement[] = [];
  readonly problems: Problem[] = [];
  readonly pending: Pending[] = [];
  /** 何行にもわたる部分の、始まりから終わり */
  readonly blockEnds = new Map<number, number>();
  /** メモなど、クラスではないものの名前 */
  readonly otherNames = new Set<string>();
  readonly containers: Container[] = [];
  readonly edgeCounts = new Map<string, number>();
  /** 宣言がなければ interface になる、`implements B` などの名前の始まり */
  readonly interfaceNames = new Set<number>();
  direction: GraphIR['direction'] = 'TB';

  addRaw({ number, start, end, text }: Line, kind: RawLine['kind'], nodeId: string | null = null) {
    if (text.trim() === '') return;
    this.rawLines.push({ line: number, range: { start, end }, text, kind, nodeId, target: null });
  }

  /** `at` の行から図にしない部分を読み、次に読む行の番号を返す。 */
  readRaw(lines: readonly Line[], at: number, block: RawBlock, nodeId: string | null = null) {
    const first = lines[at] as Line;
    this.addRaw(first, block.kind, nodeId);
    // `/' … '/` だけは、始まりの行で終わることがある
    if (!block.isEnd || (/^\s*\/'/.test(first.text) && /'\//.test(first.text))) return at + 1;
    for (let i = at + 1; i < lines.length; i++) {
      const line = lines[i] as Line;
      this.addRaw(line, block.bodyKind, nodeId);
      if (block.isEnd(line.text)) {
        this.blockEnds.set(first.start, line.end);
        return i + 1;
      }
    }
    this.problems.push({ line: first.number, message: 'この行で始まる部分が、閉じていません' });
    return lines.length;
  }

  get packageId(): string | null {
    return this.containers.findLast((c) => c.kind !== 'transparent')?.id ?? null;
  }

  get isInNamespace(): boolean {
    return this.containers.some((c) => c.kind === 'namespace');
  }

  draft(id: string, packageId: string | null, isInNamespace: boolean): Draft {
    const known = this.drafts.get(id);
    if (known) return known;
    const created: Draft = {
      ...{ id, label: id, kind: 'class', keyword: 'class', modifiers: '', members: [] },
      ...{ packageId, declarations: [], isInNamespace },
    };
    this.drafts.set(id, created);
    return created;
  }

  /** 同じ 2 つを同じ向きに結ぶ線には、順に番号を付ける。 */
  edgeId(left: string, right: string): string {
    const base = `${left}->${right}`;
    const same = this.edgeCounts.get(base) ?? 0;
    this.edgeCounts.set(base, same + 1);
    return `${base}#${same}`;
  }

  readContainer(line: Line, match: RegExpExecArray) {
    const { first = '', second, closed, keyword } = match.groups ?? {};
    // 図に出すのは、引用符で囲んだほうの名前
    const swapped = second?.startsWith('"') && !first.startsWith('"');
    const id = unquote(swapped ? first : (second ?? first));
    const labelRange = rangeOf(match, swapped ? 'second' : 'first', line.start) as Range;
    const parent = this.packageId;
    const isNamespace = keyword === 'namespace';
    const known = this.packages.get(id);
    if (known) known.locked = 'この package は、本文に何か所も書いてあるので変えられません';
    else {
      let locked: string | null = null;
      if (isNamespace || this.isInNamespace) locked = NAMESPACE;
      else if (parent !== null) locked = NESTED;
      else if (closed) locked = '1 行で書いた package は、図からは変えられません';
      this.packages.set(id, {
        ...{ id, label: unquote((swapped ? second : first) ?? ''), parent, labelRange, locked },
        ...{ hasAlias: second !== undefined, open: line, close: closed ? line : null },
      });
    }
    this.statements.push({ kind: 'container', range: line, mentions: [] });
    if (!closed)
      this.containers.push({ kind: isNamespace ? 'namespace' : 'package', id, open: line });
  }

  readClass(lines: readonly Line[], at: number, match: RegExpExecArray): number {
    const line = lines[at] as Line;
    const {
      first = '',
      second,
      rest = '',
      generic = '',
      body,
      keyword = 'class',
    } = match.groups ?? {};
    const swapped = second?.startsWith('"') && !first.startsWith('"');
    const idGroup = second !== undefined && !swapped ? 'second' : 'first';
    const id = unquote(match.groups?.[idGroup] ?? '');
    const labelGroup = idGroup === 'first' ? 'second' : 'first';
    const mentions: Mention[] = [
      { nodeId: id, range: rangeOf(match, idGroup, line.start) as Range },
    ];

    const members: Draft['members'] = [];
    let next = at + 1;
    let end: number = line.end;
    let place: Declaration['body'] = { kind: 'none' };
    if (body === '{') {
      let close: Line | null = null;
      while (next < lines.length && !close) {
        const inside = lines[next] as Line;
        const text = inside.text.trim();
        if (/^\}\s*$/.test(withoutComments(inside.text).trim())) {
          close = inside;
          next++;
        } else if (/^(?:'|\/')/.test(text)) {
          const block = knownRawBlock(inside.text) as RawBlock;
          next = this.readRaw(lines, next, block, id);
        } else {
          if (text !== '') {
            const start = inside.start + inside.text.indexOf(text);
            const range = { start, end: start + text.length };
            members.push({ kind: memberKind(text), text, range, line: inside });
          }
          next++;
        }
      }
      if (close) {
        place = { kind: 'block', closeLine: close.start };
        end = close.end;
      } else {
        this.problems.push({ line: line.number, message: `${id} の { が、閉じていません` });
        end = (lines.at(-1) as Line).end;
      }
    } else if (body) {
      place = { kind: 'inline', range: rangeOf(match, 'body', line.start) as Range };
    }

    const { packageId, isInNamespace } = this;
    const range = { start: line.start, end };
    const known = this.drafts.get(id);
    const draft = known ?? this.draft(id, packageId, isInNamespace);
    if (draft.declarations.length === 0) {
      Object.assign(draft, { packageId, kind: kindOf(keyword), keyword });
      if (second !== undefined) draft.label = unquote(match.groups?.[labelGroup] ?? '');
    }
    draft.isInNamespace ||= isInNamespace;
    draft.members.push(...members);
    draft.declarations.push({
      keyword: rangeOf(match, 'keyword', line.start) as Range,
      labelRange: second === undefined ? null : rangeOf(match, labelGroup, line.start),
      ...{ range, headEnd: line.end, body: place, packageId },
    });
    draft.modifiers = [draft.modifiers, (generic + rest.replace(PARENT_LIST, '')).trim()]
      .filter(Boolean)
      .join(' ');

    const restStart = line.start + (match.indices?.groups?.rest?.[0] ?? 0);
    for (const list of rest.matchAll(PARENT_LIST)) {
      const listStart = restStart + (list.indices?.groups?.list?.[0] ?? 0);
      const isImplements = list.groups?.keyword === 'implements';
      // PlantUML は、interface からの線を、どちらの語でも継承にする
      const kind = isImplements && keyword !== 'interface' ? 'realization' : 'inheritance';
      const clause = rangeOf(list, 'clause', restStart) as Range;
      for (const parent of (list.groups?.list ?? '').matchAll(PARENT)) {
        const name = rangeOf(parent, 'name', listStart) as Range;
        const parentId = unquote(parent.groups?.name ?? '');
        mentions.push({ nodeId: parentId, range: name });
        this.draft(parentId, packageId, isInNamespace);
        if (isImplements || keyword === 'interface') this.interfaceNames.add(name.start);
        this.edges.push({
          ...{ id: this.edgeId(id, parentId), from: id, to: parentId, kind },
          ...{ fromHead: 'none', toHead: 'triangle', dotted: kind === 'realization' },
          ...{ fromText: '', toText: '', label: '', isReversed: false },
          ...{ direction: null, isHidden: false, place: null },
          parent: {
            word: isImplements ? 'implements' : 'extends',
            keyword: rangeOf(list, 'keyword', restStart) as Range,
            ...{ clause, item: rangeOf(parent, 'item', listStart) as Range },
          },
        });
      }
    }
    this.statements.push({ kind: 'class', range, mentions });
    return next;
  }

  /** ほかの行をすべて読んだ後で、関係線と `Foo : +x` を図にする。 */
  readPending({ line, match, kind, packageId, isInNamespace }: Pending) {
    const groups = kind === 'relation' ? ['left', 'right'] : ['name'];
    const mentions = groups.map((g) => ({
      nodeId: unquote(match.groups?.[g] ?? ''),
      range: rangeOf(match, g, line.start) as Range,
    }));
    const isUnknown = mentions.some(({ nodeId }) => {
      if (this.drafts.get(nodeId)?.declarations.length) return false;
      if (this.otherNames.has(nodeId) || this.packages.has(nodeId)) return true;
      // `A::field` や `パッケージ.A` は、ほかの場所に書いたクラスを指す
      const last = nodeId.split('.').at(-1) ?? '';
      return nodeId.includes('::') || (last !== nodeId && this.drafts.has(last));
    });
    if (isUnknown) {
      this.addRaw(line, 'statement');
      return;
    }
    for (const { nodeId } of mentions) this.draft(nodeId, packageId, isInNamespace);
    const range = { start: line.start, end: line.end };
    if (kind === 'member') {
      const text = match.groups?.text ?? '';
      const at = rangeOf(match, 'text', line.start) as Range;
      const draft = this.drafts.get(mentions[0]?.nodeId ?? '');
      draft?.members.push({ kind: memberKind(text), text, range: at, line: range });
      this.statements.push({ kind: 'member', range, mentions });
      return;
    }
    const g = match.groups ?? {};
    const arrow = readArrow(g.leftHead, g.rightHead, (g.stroke1 ?? '') + (g.stroke2 ?? ''));
    const ends = mentions.map((m) => m.nodeId) as [string, string];
    const texts = [unquote(g.leftText ?? ''), unquote(g.rightText ?? '')] as [string, string];
    const [from, to] = arrow.isReversed ? ends.toReversed() : ends;
    const [fromText, toText] = arrow.isReversed ? texts.toReversed() : texts;
    const strokes = ['stroke1', 'stroke2'].flatMap((s) => rangeOf(match, s, line.start) ?? []);
    this.edges.push({
      ...arrow,
      id: this.edgeId(...ends),
      ...{ from: from ?? '', to: to ?? '', fromText: fromText ?? '', toText: toText ?? '' },
      label: (g.text ?? '').trim(),
      direction: readDirection(g.dir),
      isHidden: /\bhidden\b/.test((g.style1 ?? '') + (g.style2 ?? '')),
      place: {
        arrow: rangeOf(match, 'arrow', line.start) as Range,
        ...{ strokes, label: rangeOf(match, 'label', line.start), statement: range },
      },
      parent: null,
    });
    this.statements.push({ kind: 'relation', range, mentions });
  }

  read(lines: readonly Line[]) {
    for (let i = 0; i < lines.length; ) {
      const line = lines[i] as Line;
      const text = withoutComments(line.text);
      const known = knownRawBlock(text);
      if (known) {
        const note = NOTE_NAME.exec(text)?.[1];
        if (note) this.otherNames.add(unquote(note));
        if (/^\s*left\s+to\s+right\s+direction/.test(text)) this.direction = 'LR';
        if (/^\s*top\s+to\s+bottom\s+direction/.test(text)) this.direction = 'TB';
        i = this.readRaw(lines, i, known);
        continue;
      }
      i = this.readStatement(lines, i, text);
    }
    for (const { open } of this.containers)
      this.problems.push({ line: open.number, message: 'この行の { が、閉じていません' });
    for (const p of this.pending) this.readPending(p);
    this.readImplied();
  }

  /** 宣言のないクラスの種類は、はじめに書いた所で決まる。 */
  readImplied() {
    const firsts = new Map<string, number>();
    for (const { nodeId, range } of this.statements.flatMap((s) => s.mentions))
      firsts.set(nodeId, Math.min(range.start, firsts.get(nodeId) ?? range.start));
    for (const draft of this.drafts.values())
      if (draft.declarations.length === 0 && this.interfaceNames.has(firsts.get(draft.id) ?? -1))
        Object.assign(draft, { kind: 'interface', keyword: 'interface' });
  }

  readStatement(lines: readonly Line[], at: number, text: string): number {
    const line = lines[at] as Line;
    if (text.trim() === '') return at + 1;
    if (TRANSPARENT.test(text)) {
      this.containers.push({ kind: 'transparent', id: '', open: line });
      this.statements.push({ kind: 'container', range: line, mentions: [] });
      this.addRaw(line, 'setting');
      return at + 1;
    }
    if (/^\s*\}\s*$/.test(text)) {
      const closed = this.containers.pop();
      if (closed?.kind === 'transparent') this.addRaw(line, 'setting');
      const draft = closed && this.packages.get(closed.id);
      if (draft) draft.close ??= line;
      if (!closed) {
        this.addRaw(line, 'statement');
        this.problems.push({ line: line.number, message: '対応する { がありません' });
      }
      return at + 1;
    }
    // 途方もなく長い行は、読むのに時間がかかるので図にしない
    if (text.length > MAX_LINE) return this.readRaw(lines, at, unknownRawBlock(text));
    const container = CONTAINER.exec(text);
    if (container) {
      this.readContainer(line, container);
      return at + 1;
    }
    const declared = CLASS.exec(text);
    if (declared) return this.readClass(lines, at, declared);
    const other = OTHER_ELEMENT.exec(text)?.groups;
    if (other) {
      this.otherNames.add(unquote(other.second ?? other.first ?? ''));
      return this.readRaw(lines, at, unknownRawBlock(text));
    }
    const relation = RELATION.exec(text);
    const match = relation ?? MEMBER.exec(text);
    if (!match) return this.readRaw(lines, at, unknownRawBlock(text));
    const { packageId, isInNamespace } = this;
    this.pending.push({
      ...{ line, match, kind: relation ? 'relation' : 'member', packageId, isInNamespace },
    });
    return at + 1;
  }
}

// @trace SPEC-VIEW-004
function lockOf({ kind, declarations, isInNamespace }: Draft, packages: Reader['packages']) {
  if (isInNamespace) return NAMESPACE;
  if (new Set(declarations.map((d) => d.packageId)).size > 1)
    return '同じ名前のクラスが、いくつもの場所に書いてあるので変えられません';
  const packageId = declarations[0]?.packageId;
  if (packageId && packages.get(packageId)?.parent != null) return NESTED;
  if (kind === 'other')
    return '図から変えられるのは、class・interface・abstract class・enum だけです';
  return null;
}

// @trace SPEC-MOVE-002
function readPositions(lines: readonly Line[]): SavedPosition[] {
  return lines.flatMap((line) => {
    const match = POSITION.exec(line.text);
    if (!match) return [];
    const { name = '', x, y } = match.groups ?? {};
    return {
      nodeId: unquote(name),
      range: rangeOf(match, 'name', line.start) as Range,
      at: { x: Number(x), y: Number(y) },
      pointRange: rangeOf(match, 'point', line.start) as Range,
      line: { start: line.start, end: line.end },
    };
  });
}

// @trace SPEC-VIEW-001 SPEC-VIEW-002 SPEC-VIEW-003 SPEC-VIEW-007
/** PlantUML のクラス図を読む。読めない行があっても止まらず、`rawLines` に入れる。 */
export function parse(source: string): GraphIR {
  const lines = splitLines(source);
  const { diagram, others } = findDiagram(source, lines);
  const own = lines.filter((l) => !others.has(l));
  const positions = readPositions(own);
  const positionStarts = new Set(positions.map((p) => p.line.start));
  const inside = own.filter(
    (l) => l.start >= diagram.start && l.start < diagram.end && !positionStarts.has(l.start),
  );
  const reader = new Reader();
  reader.read(inside);

  const hasClass = [...reader.drafts.values()].some((d) => d.declarations.length > 0);
  const alien = hasClass
    ? undefined
    : reader.rawLines.find((r) => r.kind === 'statement' && OTHER_DIAGRAM.test(r.text));
  const relations = reader.pending.filter((p) => p.kind === 'relation');
  const members = reader.pending.filter((p) => p.kind === 'member');
  // `entity A` は、シーケンス図の参加者の宣言でもある
  const isClass = [...reader.drafts.values()].some((d) =>
    d.declarations.some((x) => d.keyword !== 'entity' || x.body.kind !== 'none'),
  );
  // PlantUML は、すべての行がシーケンス図として読めれば、シーケンス図とみなす
  const read = isClass ? null : readSequence(inside);
  const whole = read?.unknown.length === 0 ? read.firstLine : null;
  const sequence =
    whole ??
    findSequence({
      hasClassPart:
        isClass ||
        reader.otherNames.size > 0 ||
        reader.statements.some((s) => s.kind === 'container'),
      relations: relations.map(({ line, match }) => ({ line: line.number, match })),
      memberNames: members.map(({ match }) => match.groups?.name ?? ''),
      rawLines: reader.rawLines,
    });
  if (alien || sequence !== null || (diagram.end === 0 && source.trim() !== '')) {
    reader.drafts.clear();
    reader.packages.clear();
    reader.edges.length = 0;
    reader.statements.length = 0;
    reader.problems.push(
      sequence === null || (alien && whole === null)
        ? { line: alien?.line ?? 0, message: OTHER_KIND, diagram: 'other' }
        : { line: sequence, message: SEQUENCE, diagram: 'sequence' },
    );
  }

  const nodes = [...reader.drafts.values()].map((d): GraphNode => {
    const { isInNamespace, members, ...rest } = d;
    const isAmbiguous = isInNamespace || new Set(d.declarations.map((x) => x.packageId)).size > 1;
    return {
      ...rest,
      members: members.map((m, i) => ({ ...m, id: `${d.id}#${i}` })),
      ...{ locked: lockOf(d, reader.packages), isAmbiguous },
    };
  });
  const byStart = (a: { range: Range }, b: { range: Range }) => a.range.start - b.range.start;
  const statements = reader.statements.sort(byStart);
  return {
    direction: reader.direction,
    nodes,
    edges: reader.edges,
    packages: [...reader.packages.values()].map((p) => ({
      ...p,
      close: p.close ?? p.open,
      nodeIds: nodes.filter((n) => n.packageId === p.id).map((n) => n.id),
    })),
    rawLines: withTargets({
      rawLines: reader.rawLines.sort(byStart),
      statements,
      noteEnds: reader.blockEnds,
      isNode: (id) =>
        reader.drafts.has(id) && !reader.otherNames.has(id) && !reader.packages.has(id),
    }),
    positions,
    statements,
    diagram,
    problems: reader.problems,
  };
}
