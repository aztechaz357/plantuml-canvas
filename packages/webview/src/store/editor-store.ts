import {
  type ActivityIR,
  type ActivityLayout,
  type ActivityOperation,
  activityText,
  type ComponentIR,
  type ComponentKind,
  type ComponentLayout,
  type ComponentOperation,
  type Diagram,
  type DiagramItem,
  type EditableKind,
  type ExtensionToWebviewMessage,
  type GraphIR,
  type GraphOperation,
  isNamedKind,
  itemAt,
  type Language,
  type Layout,
  layoutActivity,
  layoutGraph,
  layoutSequence,
  layoutState,
  type NewStep,
  onLine,
  type Package,
  type Place,
  type Point,
  parse,
  placesOf,
  planActivityEdit,
  planComponentEdit,
  planEdit,
  planSequenceEdit,
  planStateEdit,
  prepareComponentLayout,
  type RelationKind,
  readDiagram,
  type SequenceIR,
  type SequenceLayout,
  type SequenceOperation,
  type StateIR,
  type StateLayout,
  type StateOperation,
  say,
  stepsOf,
  type Text,
  type TextEdit,
  text,
  type WebviewToExtensionMessage,
} from '@canvext-for-plantuml/core';
import { createStore } from 'zustand/vanilla';
import { KIND_NAMES } from '../component/names.ts';
import { NEW_NAMES } from '../diagram/class-kinds.ts';
import { labelSize, type Measure, nodeSize } from '../diagram/node-size.ts';
import { createLink } from './link.ts';

/** シーケンス図の中の 1 つ */
export type SequencePart = { readonly kind: 'participant' | 'message'; readonly id: string };

/** 状態遷移図の中の 1 つ */
export type StatePart = { readonly kind: 'state' | 'transition'; readonly id: string };

/** コンポーネント図の中の 1 つ */
export type ComponentPart = { readonly kind: 'element' | 'link'; readonly id: string };

/**
 * アクティビティ図の中の 1 つ。`step` の `id` は `3` か `3.test`（文の名前まで）、
 * `flow` の `id` は線の文の名前。どちらも `activityText` に渡せる
 */
export type ActivityItem = { readonly kind: 'step' | 'flow'; readonly id: string };

export type Selection =
  | { readonly kind: 'nodes'; readonly ids: readonly string[] }
  | { readonly kind: 'edge' | 'package'; readonly id: string }
  | SequencePart
  | StatePart
  | ComponentPart
  | ActivityItem
  | null;

/** 文字を書き換えている所。`newField` と `newMethod` は、その `id` のクラスに足す属性（enum では値）とメソッド */
export type Editing =
  | {
      readonly kind: 'node' | 'edge' | 'package' | 'newField' | 'newMethod';
      readonly id: string;
    }
  | { readonly kind: 'member'; readonly id: string; readonly memberId: string }
  | SequencePart
  | StatePart
  | ComponentPart
  | ActivityItem
  | null;

export interface EditorState {
  /** はじめの本文が届いた */
  readonly isReady: boolean;
  /** 図にしている本文。書きかけの間も、読めた最後の本文のまま */
  readonly graph: GraphIR;
  readonly layout: Layout;
  /** シーケンス図なら、その中身。`graph` は空になる */
  readonly sequence: (SequenceIR & { readonly layout: SequenceLayout }) | null;
  /** 状態遷移図なら、その中身。`graph` は空になる */
  readonly state: (StateIR & { readonly layout: StateLayout }) | null;
  /** アクティビティ図なら、その中身。`graph` は空になる */
  readonly activity: (ActivityIR & { readonly layout: ActivityLayout }) | null;
  /** コンポーネント図なら、その中身。`graph` は空になる */
  readonly component: (ComponentIR & { readonly layout: ComponentLayout }) | null;
  /** 本文が書きかけで、図から変えられない理由 */
  readonly problem: Text | null;
  /** 操作を断った理由など */
  readonly notice: Text | null;
  readonly selection: Selection;
  /** `selection` は、図で選んだものではなく、コードのカーソルの所にあるもの */
  readonly isPointed: boolean;
  readonly editing: Editing;
  /** 次につなぐ線の種類 */
  readonly relation: RelationKind;
  /** コンポーネント図で、次に足す部品の種類 */
  readonly elementKind: ComponentKind;
  /** アクティビティ図で、次に足すもの */
  readonly stepKind: NewStep;
  /** 本物の PlantUML で描いて見せている本文。見せていなければ `null` */
  readonly previewed: string | null;

  readonly start: () => void;
  readonly receive: (message: ExtensionToWebviewMessage) => void;
  readonly history: (action: 'undo' | 'redo') => void;
  readonly save: () => void;
  readonly openPreview: () => void;
  readonly closePreview: () => void;
  readonly select: (selection: Selection) => void;
  /** 図から変えられないものなら、理由を出して始めない */
  readonly edit: (editing: Editing) => void;
  readonly setRelation: (relation: RelationKind) => void;
  /** 操作を本文に反映する。断ったら理由を出し、`false` を返す */
  readonly run: (operation: GraphOperation) => boolean;
  readonly addNode: (nodeKind: EditableKind, packageId?: string) => void;
  readonly addPackage: (nodeIds: readonly string[]) => void;
  readonly renameNode: (nodeId: string, name: string) => boolean;
  readonly renamePackage: (packageId: string, name: string) => boolean;
  readonly connect: (from: string, to: string) => void;
  /** 囲みなら、中身も消す */
  readonly removeSelection: () => void;
  /** 選んだ囲みだけを消し、中身を 1 つ外側へ出す */
  readonly unwrapSelection: () => void;
  readonly runSequence: (operation: SequenceOperation) => boolean;
  readonly addParticipant: () => void;
  readonly renameParticipant: (id: string, name: string) => boolean;
  /** `before` の行の前に足す。`null` なら最後 */
  readonly addMessage: (from: string, to: string, before: number | null) => void;
  /** `before` の左か上へ動かす。`null` なら右端か最後 */
  readonly movePart: (part: SequencePart, before: string | number | null) => void;
  /** 1 つ前か後ろへ動かす。そこへ動かせなければ、その先で動かせる所まで */
  readonly stepPart: (part: SequencePart, step: -1 | 1) => void;
  readonly runState: (operation: StateOperation) => boolean;
  /** `parent` の中に足す。`null` なら、いちばん外側 */
  readonly addState: (parent: string | null) => void;
  readonly renameState: (id: string, name: string) => boolean;
  /** 動かしている途中の図を見せる。本文は変えない。`to` が `null` なら、もとに戻す */
  readonly dragState: (id: string, to: Point | null) => void;
  /** `from` が `null` なら開始から、`to` が `null` なら終了へ */
  readonly addTransition: (from: string | null, to: string | null) => void;
  readonly setElementKind: (kind: ComponentKind) => void;
  readonly runComponent: (operation: ComponentOperation) => boolean;
  /** `elementKind` の部品を、`parent` の中に足す。`null` なら、いちばん外側 */
  readonly addElement: (parent: string | null) => void;
  readonly renameElement: (id: string, name: string) => boolean;
  /** `dragState` と同じく、動かしている途中の図を見せる */
  readonly dragElement: (id: string, to: Point | null) => void;
  readonly addLink: (from: string, to: string) => void;
  readonly setStepKind: (kind: NewStep) => void;
  readonly runActivity: (operation: ActivityOperation) => boolean;
  /** `stepKind` のものを `at` に足す。`null` なら、流れの最後 */
  readonly addStep: (at: string | null) => void;
  readonly addBranch: (step: number) => void;
}

type Options = {
  readonly post: (message: WebviewToExtensionMessage) => void;
  readonly measure: Measure;
  /** 足したものに付ける、仮の名前の言語 */
  readonly language?: Language;
  /** 本文の入力が止まってから、図を作り直すまでの長さ。0 ならすぐ */
  readonly delay?: number;
};

const EMPTY = parse('');
const EMPTY_BODY = { steps: [], tail: null };

/** 本文の入力が止まってから、図を作り直すまでのミリ秒 */
export const REDRAW_DELAY = 150;
const CONFLICT = text(
  'The code changed in the meantime. Try again',
  '操作の間に本文が変わりました。もう一度操作してください',
);

const NEW_CONDITION = text('Condition', '条件');

/** 図に残っているものだけを、選んだままにする。 */
function pruneSelection(selection: Selection, { nodes, edges, packages }: GraphIR): Selection {
  if (isOther(selection)) return null;
  if (selection?.kind !== 'nodes') {
    const all: readonly { id: string }[] = selection?.kind === 'edge' ? edges : packages;
    return all.some((x) => x.id === selection?.id) ? selection : null;
  }
  const ids = selection.ids.filter((id) => nodes.some((n) => n.id === id));
  if (ids.length === selection.ids.length) return selection;
  return ids.length > 0 ? { kind: 'nodes', ids } : null;
}

function pruneEditing(editing: Editing, { nodes, edges, packages }: GraphIR): Editing {
  if (!editing || isOther(editing)) return null;
  if (editing.kind === 'edge') return edges.some((e) => e.id === editing.id) ? editing : null;
  if (editing.kind === 'package') return packages.some((p) => p.id === editing.id) ? editing : null;
  const node = nodes.find((n) => n.id === editing.id);
  if (editing.kind !== 'member') return node ? editing : null;
  return node?.members.some((m) => m.id === editing.memberId) ? editing : null;
}

/** 図から変えられない理由。 */
function lockOf(
  { nodes, edges, packages }: GraphIR,
  editing: Exclude<NonNullable<Editing>, OtherPart>,
) {
  if (editing.kind === 'edge') {
    const isWritten = edges.find((e) => e.id === editing.id)?.place != null;
    return isWritten
      ? null
      : text(
          'Lines written with extends or implements cannot have labels',
          'extends や implements で書いた線には、ラベルを付けられません',
        );
  }
  const all: readonly Pick<Package, 'id' | 'locked'>[] =
    editing.kind === 'package' ? packages : nodes;
  return all.find((x) => x.id === editing.id)?.locked ?? null;
}

/** メッセージが属する、`rows` の番号。`&` で並べたものは、はじめのものと同じ */
export function rowOf({ items, rows }: SequenceLayout, id: string): number {
  const item = items.find((i) => i.kind === 'message' && i.message.id === id);
  return item?.kind === 'message' ? rows.findLastIndex((r) => r.line <= item.message.line) : -1;
}

const isSequencePart = (x: Selection | Editing): x is SequencePart =>
  x?.kind === 'participant' || x?.kind === 'message';

const isStatePart = (x: Selection | Editing): x is StatePart =>
  x?.kind === 'state' || x?.kind === 'transition';

const isComponentPart = (x: Selection | Editing): x is ComponentPart =>
  x?.kind === 'element' || x?.kind === 'link';

const isActivityItem = (x: Selection | Editing): x is ActivityItem =>
  x?.kind === 'step' || x?.kind === 'flow';

/** クラス図のほかの、図の中の 1 つ */
type OtherPart = SequencePart | StatePart | ComponentPart | ActivityItem;
const isOther = (x: Selection | Editing): x is OtherPart =>
  isSequencePart(x) || isStatePart(x) || isComponentPart(x) || isActivityItem(x);

/** 処理の番号は順番なので、数が変わったら、選んだままにしない。 */
function pruneActivityItem(
  item: Selection | Editing,
  before: ActivityIR | null,
  after: ActivityIR & { readonly layout: ActivityLayout },
): ActivityItem | null {
  if (!isActivityItem(item)) return null;
  const count = (ir: ActivityIR | null) => ir && stepsOf(ir.body).length;
  if (count(before) !== count(after)) return null;
  const isShown = item.kind === 'step' || after.layout.wires.some((w) => w.flow?.text === item.id);
  return isShown ? item : null;
}

/** 線の番号も順番なので、数が変わったら、選んだままにしない。 */
function pruneComponentPart(
  part: Selection | Editing,
  before: ComponentIR | null,
  after: ComponentIR,
): ComponentPart | null {
  if (!isComponentPart(part)) return null;
  if (part.kind === 'element') return after.elements.some((e) => e.id === part.id) ? part : null;
  return before?.links.length === after.links.length ? part : null;
}

/** 遷移の番号も順番なので、数が変わったら、選んだままにしない。 */
function pruneStatePart(
  part: Selection | Editing,
  before: StateIR | null,
  after: StateIR,
): StatePart | null {
  if (!isStatePart(part)) return null;
  if (part.kind === 'state') return after.states.some((s) => s.id === part.id) ? part : null;
  return before?.transitions.length === after.transitions.length ? part : null;
}

/** メッセージの番号は順番なので、数が変わったら、選んだままにしない。 */
function prunePart(
  part: Selection | Editing,
  before: SequenceIR | null,
  after: SequenceIR,
): SequencePart | null {
  if (!isSequencePart(part)) return null;
  if (part.kind === 'participant')
    return after.participants.some((p) => p.id === part.id) ? part : null;
  const count = (ir: SequenceIR | null) => ir?.items.filter((i) => i.kind === 'message').length;
  return count(before) === count(after) ? part : null;
}

const selectionOf = (item: DiagramItem | null): Selection =>
  item?.kind === 'node' ? { kind: 'nodes', ids: [item.id] } : (item as Selection);

const isPlaceOf = ({ item }: Place, selection: NonNullable<Selection>) =>
  selection.kind === 'nodes'
    ? item.kind === 'node' && selection.ids.includes(item.id)
    : item.kind === selection.kind && item.id === selection.id;

// @trace SPEC-EDIT-001 SPEC-VIEW-007
export function createEditorStore({
  post,
  measure,
  language = 'en',
  delay = REDRAW_DELAY,
}: Options) {
  /** 名前を付け終えたら書き換えを送り、選んだものが変わったら、その行を伝える */
  let settle = () => {};
  const store = createStore<EditorState>()((set, get) => {
    let shown = '';
    /** ドラッグの間、コンポーネント図を並べ直さずに使い回す */
    let arrange: ReturnType<typeof prepareComponentLayout> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const layoutOf = (graph: GraphIR) => {
      const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
      return layoutGraph(
        graph,
        (id) => {
          const node = nodes.get(id);
          return node ? nodeSize(node, measure) : { width: 0, height: 0 };
        },
        (label) => labelSize(label, measure),
      );
    };
    const draw = (source: string, edited?: Diagram) => {
      clearTimeout(timer);
      timer = undefined;
      shown = source;
      // @trace SPEC-CHECK-002
      if (get().previewed !== null) set({ previewed: source });
      const diagram = edited ?? readDiagram(source);
      if (diagram.kind === 'sequence') {
        const { selection, editing, sequence: before } = get();
        const sequence = {
          ...diagram.sequence,
          layout: layoutSequence(diagram.sequence, measure),
        };
        set({
          ...{ isReady: true, graph: EMPTY, layout: layoutOf(EMPTY), sequence, problem: null },
          ...{ state: null, activity: null, component: null },
          selection: prunePart(selection, before, sequence),
          editing: prunePart(editing, before, sequence),
        });
        return;
      }
      if (diagram.kind === 'state') {
        const { selection, editing, state: before } = get();
        const state = { ...diagram.state, layout: layoutState(diagram.state, measure) };
        set({
          ...{ isReady: true, graph: EMPTY, layout: layoutOf(EMPTY), state, problem: null },
          ...{ sequence: null, activity: null, component: null },
          selection: pruneStatePart(selection, before, state),
          editing: pruneStatePart(editing, before, state),
        });
        return;
      }
      if (diagram.kind === 'activity') {
        const { selection, editing, activity: before } = get();
        const activity = {
          ...diagram.activity,
          layout: layoutActivity(diagram.activity, measure),
        };
        set({
          ...{ isReady: true, graph: EMPTY, layout: layoutOf(EMPTY), activity, problem: null },
          ...{ sequence: null, state: null, component: null },
          selection: pruneActivityItem(selection, before, activity),
          editing: pruneActivityItem(editing, before, activity),
        });
        return;
      }
      if (diagram.kind === 'component') {
        const { selection, editing, component: before } = get();
        arrange = prepareComponentLayout(diagram.component, measure);
        const component = { ...diagram.component, layout: arrange(diagram.component.positions) };
        set({
          ...{ isReady: true, graph: EMPTY, layout: layoutOf(EMPTY), component, problem: null },
          ...{ sequence: null, state: null, activity: null },
          selection: pruneComponentPart(selection, before, component),
          editing: pruneComponentPart(editing, before, component),
        });
        return;
      }
      const { graph } = diagram;
      const [first] = graph.problems;
      const problem = first ? onLine(first.line, first.message) : null;
      // 書きかけの間は、直前の図を残す
      const { graph: before, sequence, state, activity, component } = get();
      if (problem && (before.nodes.length > 0 || sequence || state || activity || component))
        set({ isReady: true, problem });
      else
        set(({ selection, editing }) => ({
          ...{ isReady: true, graph, problem, layout: layoutOf(graph), sequence: null },
          ...{ state: null, activity: null, component: null },
          selection: pruneSelection(selection, graph),
          editing: pruneEditing(editing, graph),
        }));
    };
    const show = (source: string, edited?: Diagram) => {
      places = null;
      draw(source, edited);
      if (cursor !== null) point(cursor);
    };
    /** 図にあるものの行。図を作り直すまで使い回す */
    let places: readonly Place[] | null = null;
    const getPlaces = () => {
      const { graph, sequence, state, activity, component } = get();
      places ??= placesOf(
        sequence
          ? { kind: 'sequence', sequence }
          : state
            ? { kind: 'state', state }
            : activity
              ? { kind: 'activity', activity }
              : component
                ? { kind: 'component', component }
                : { kind: 'class', graph },
        shown ?? '',
      );
      return places;
    };
    /** 図がまだ古いので、作り直してから指すカーソルの行 */
    let cursor: number | null = null;
    // @trace SPEC-SYNC-006
    const point = (line: number) => {
      cursor = line;
      // 打っている途中の行では、前のものを指したままにする
      if (link.getSource() !== shown || link.isHeld() || get().problem !== null) return;
      cursor = null;
      const selection = selectionOf(itemAt(getPlaces(), line));
      set({ selection, isPointed: selection !== null });
    };
    /** 図の側を操作した。コードのカーソルは、もう指さない */
    const leaveCode = () => {
      cursor = null;
      if (get().isPointed) set({ selection: null, isPointed: false });
    };
    /** 最後に送った強調 */
    let sent = { base: '', chosen: 'null', lines: '[]' };
    // @trace SPEC-SYNC-005
    const light = () => {
      const base = link.getSource();
      // 本文と図が合ってから送る
      if (base !== shown || link.isHeld()) return;
      const { selection, isPointed, problem } = get();
      const chosen = isPointed || problem !== null ? null : selection;
      const lines = chosen
        ? getPlaces()
            .filter((p) => isPlaceOf(p, chosen))
            .flatMap((p) => p.lines)
        : [];
      const next = { base, chosen: JSON.stringify(chosen), lines: JSON.stringify(lines) };
      const isSame = next.chosen === sent.chosen && next.lines === sent.lines;
      if (isSame && (lines.length === 0 || base === sent.base)) return;
      const reveals = lines.length > 0 && next.chosen !== sent.chosen;
      sent = next;
      post({ type: 'highlight', base, lines, reveals });
    };
    const link = createLink(post, {
      onText(source) {
        clearTimeout(timer);
        if (delay === 0 || !get().isReady) show(source);
        else timer = setTimeout(() => show(source), delay);
      },
      onRefused() {
        if (link.getSource() !== shown) show(link.getSource());
        set({ notice: CONFLICT });
      },
    });
    type Planned =
      | {
          readonly ok: true;
          readonly edits: readonly TextEdit[];
          readonly source: string;
          readonly diagram: Diagram;
        }
      | { readonly ok: false; readonly reason: Text };
    /** 途中の状態で、書き換えを送らないための印 */
    let depth = 0;
    const whole = <T>(action: () => T): T => {
      depth++;
      try {
        return action();
      } finally {
        depth--;
        settle();
      }
    };
    settle = () => {
      if (depth > 0) return;
      if (get().editing === null) link.release();
      light();
    };
    // @trace SPEC-HIST-003
    /** 足して、名前や文を付け終えるまでを、1 回で元に戻せるようにする */
    const adding = (add: () => void) =>
      whole(() => {
        link.release();
        link.hold();
        add();
      });
    const commit = (planOf: (source: string) => Planned) => whole(() => applyPlan(planOf));
    const applyPlan = (planOf: (source: string) => Planned): boolean => {
      leaveCode();
      const source = link.getSource();
      if (source !== shown) {
        // 図がまだ古い。見えていないものを変えないように、先に図を合わせる
        show(source);
        set({ notice: CONFLICT });
        return false;
      }
      const plan = planOf(source);
      if (!plan.ok) {
        set({ notice: plan.reason });
        return false;
      }
      set({ notice: null });
      if (plan.edits.length === 0) return true;
      show(plan.source, plan.diagram);
      link.apply(plan.edits);
      return true;
    };
    const run = (operation: GraphOperation) =>
      commit((source) => {
        const plan = planEdit(source, operation);
        return plan.ok ? { ...plan, diagram: { kind: 'class', graph: plan.graph } } : plan;
      });
    const moveOf = (
      { kind, id }: SequencePart,
      before: string | number | null,
    ): SequenceOperation =>
      kind === 'participant'
        ? { kind: 'moveParticipant', id, before: before === null ? null : `${before}` }
        : { kind: 'moveMessage', messageId: id, before: before === null ? null : Number(before) };
    const movePart = (part: SequencePart, before: string | number | null) => {
      let id = part.id;
      const isMoved = commit((source) => {
        const plan = planSequenceEdit(source, moveOf(part, before));
        if (!plan.ok) return plan;
        id = plan.movedTo ?? id;
        return { ...plan, diagram: { kind: 'sequence', sequence: plan.sequence } };
      });
      // 断られたときも、動かそうとしたものを選んでおく
      if (get().sequence) set({ selection: { kind: part.kind, id: isMoved ? id : part.id } });
    };
    const runSequence = (operation: SequenceOperation) =>
      commit((source) => {
        const plan = planSequenceEdit(source, operation);
        return plan.ok ? { ...plan, diagram: { kind: 'sequence', sequence: plan.sequence } } : plan;
      });
    /** 足したか、名前を変えたものの ID を返す。断られたら `null` */
    const commitState = (operation: StateOperation): string | null => {
      let target = '';
      const isDone = commit((source) => {
        const plan = planStateEdit(source, operation);
        if (!plan.ok) return plan;
        target = plan.target ?? '';
        return { ...plan, diagram: { kind: 'state', state: plan.state } };
      });
      return isDone ? target : null;
    };
    /** `commitState` と同じ */
    const commitComponent = (operation: ComponentOperation): string | null => {
      let target = '';
      const isDone = commit((source) => {
        const plan = planComponentEdit(source, operation);
        if (!plan.ok) return plan;
        target = plan.target ?? '';
        return { ...plan, diagram: { kind: 'component', component: plan.component } };
      });
      return isDone ? target : null;
    };
    /** 足したものの番号を返す。足していなければ -1、断られたら `null` */
    const commitActivity = (operation: ActivityOperation): number | null => {
      let step = -1;
      const isDone = commit((source) => {
        const plan = planActivityEdit(source, operation);
        if (!plan.ok) return plan;
        step = plan.step ?? -1;
        return { ...plan, diagram: { kind: 'activity', activity: plan.activity } };
      });
      return isDone ? step : null;
    };
    /** `Class1` `Class2` … のうち、本文のどこにも現れない名前 */
    const newName = (words: Text | string) => {
      // 空白があると、引用符の要る名前になる
      const base = say(words, language).replaceAll(' ', '');
      const source = link.getSource();
      let n = 1;
      while (source.includes(`${base}${n}`)) n++;
      return `${base}${n}`;
    };

    return {
      isReady: false,
      graph: EMPTY,
      layout: { nodes: new Map(), packages: new Map() },
      sequence: null,
      state: null,
      activity: null,
      component: null,
      problem: null,
      notice: null,
      selection: null,
      isPointed: false,
      editing: null,
      relation: 'association',
      elementKind: 'component',
      stepKind: 'action',
      previewed: null,

      start: link.start,
      receive(message) {
        if (message.type === 'cursor') point(message.line);
        else link.receive(message);
      },
      history(action) {
        leaveCode();
        link.release();
        post({ type: action });
      },
      save() {
        link.release();
        post({ type: 'save' });
      },
      openPreview: () => set({ previewed: link.getSource() }),
      closePreview: () => set({ previewed: null }),
      select(selection) {
        cursor = null;
        set({ selection, isPointed: false, notice: null });
      },
      edit(editing) {
        const { problem, graph, sequence, state, component, activity } = get();
        const isBlock =
          editing?.kind === 'participant' &&
          sequence?.participants.find((p) => p.id === editing.id)?.isBlock;
        const target =
          editing?.kind === 'state' ? state?.states.find((s) => s.id === editing.id) : null;
        const isLong =
          editing?.kind === 'element' &&
          component?.elements.find((e) => e.id === editing.id)?.place.hasBody;
        const isUnwritable =
          activity && isActivityItem(editing) && activityText(activity, editing.id) === null;
        const lock = isBlock
          ? text(
              'A name written over several lines can only be changed in the code',
              '何行にも書いた名前は、コードで直してください',
            )
          : isLong || isUnwritable
            ? text(
                'Text written over several lines can only be changed in the code',
                '何行にも書いた文は、コードで直してください',
              )
            : target && !isNamedKind(target.kind)
              ? text(
                  'The name of this state is not shown in the diagram. Edit the code instead',
                  '名前を図に出さない状態です。変えるときは、コードで直してください',
                )
              : editing && !isOther(editing) && lockOf(graph, editing);
        const reason = editing && (problem ?? lock);
        set(reason ? { notice: reason } : { editing, notice: null });
      },
      setRelation: (relation) => set({ relation }),
      run,
      addNode: (nodeKind, packageId) =>
        adding(() => {
          const name = newName(NEW_NAMES[nodeKind]);
          if (!run({ kind: 'addNode', name, nodeKind, packageId: packageId ?? null })) return;
          set({ selection: { kind: 'nodes', ids: [name] }, editing: { kind: 'node', id: name } });
        }),
      addPackage: (nodeIds) =>
        adding(() => {
          const name = newName('Package');
          if (!run({ kind: 'addPackage', name, nodeIds })) return;
          set({ selection: { kind: 'package', id: name }, editing: { kind: 'package', id: name } });
        }),
      renameNode(nodeId, name) {
        if (!run({ kind: 'renameNode', nodeId, name })) return false;
        // 別名があれば ID は変わらない
        const id = get().graph.nodes.some((n) => n.id === nodeId) ? nodeId : name.trim();
        set({ selection: { kind: 'nodes', ids: [id] } });
        return true;
      },
      renamePackage(packageId, name) {
        if (!run({ kind: 'renamePackage', packageId, name })) return false;
        const id = get().graph.packages.some((p) => p.id === packageId) ? packageId : name.trim();
        set({ selection: { kind: 'package', id } });
        return true;
      },
      connect(from, to) {
        const known = new Set(get().graph.edges.map((e) => e.id));
        if (!run({ kind: 'connect', from, to, relation: get().relation })) return;
        const added = get().graph.edges.find((e) => !known.has(e.id));
        if (added) set({ selection: { kind: 'edge', id: added.id } });
      },
      removeSelection() {
        const { selection } = get();
        if (selection?.kind === 'package') run({ kind: 'removePackage', packageId: selection.id });
        else if (selection?.kind === 'edge')
          run({ kind: 'remove', nodeIds: [], edgeIds: [selection.id] });
        else if (selection?.kind === 'nodes')
          run({ kind: 'remove', nodeIds: selection.ids, edgeIds: [] });
        else if (selection?.kind === 'participant')
          runSequence({ kind: 'removeParticipant', id: selection.id });
        else if (selection?.kind === 'message')
          runSequence({ kind: 'removeMessage', messageId: selection.id });
        else if (selection?.kind === 'state')
          commitState({ kind: 'removeState', id: selection.id });
        else if (selection?.kind === 'transition')
          commitState({ kind: 'removeTransition', transitionId: selection.id });
        else if (selection?.kind === 'element')
          commitComponent({ kind: 'removeElement', id: selection.id });
        else if (selection?.kind === 'link')
          commitComponent({ kind: 'removeLink', linkId: selection.id });
        else if (selection?.kind === 'step')
          commitActivity({ kind: 'removeStep', step: Number.parseInt(selection.id, 10) });
        else if (selection?.kind === 'flow') {
          // 線そのものは消せないので、書いてある文を消す
          const { activity } = get();
          if (activity && activityText(activity, selection.id)?.written)
            commitActivity({ kind: 'setText', id: selection.id, text: '' });
          else
            set({
              notice: text(
                'Lines follow from the order of the steps, so they cannot be deleted',
                '線は、処理の並びから決まるので消せません',
              ),
            });
        }
      },
      // @trace SPEC-EDIT-006 SPEC-COMP-017 SPEC-STATE-016 SPEC-ACT-015
      unwrapSelection() {
        const { selection, component, state } = get();
        /** 中のものの位置を保つための、囲みとその外側の、左上の差 */
        const between = (inner?: Point, outer: Point = { x: 0, y: 0 }): Point =>
          inner ? { x: inner.x - outer.x, y: inner.y - outer.y } : { x: 0, y: 0 };
        if (selection?.kind === 'package') run({ kind: 'unwrapPackage', packageId: selection.id });
        else if (selection?.kind === 'element' && component) {
          const { id } = selection;
          const { elements } = component.layout;
          const parent = component.elements.find((e) => e.id === id)?.parent ?? '';
          const by = between(elements.get(id), elements.get(parent));
          commitComponent({ kind: 'unwrapElement', id, by });
        } else if (selection?.kind === 'state' && state) {
          const { id } = selection;
          const { origins } = state.layout;
          const child = state.states.find((s) => s.parent === id)?.id ?? '';
          commitState({
            kind: 'unwrapState',
            id,
            by: between(origins.get(child), origins.get(id)),
          });
        } else if (selection?.kind === 'step') {
          const step = Number.parseInt(selection.id, 10);
          // 番号がずれて、中の処理を選んだままに見えないようにする
          if (commitActivity({ kind: 'unwrapStep', step }) !== null) set({ selection: null });
        }
      },
      runSequence,
      // @trace SPEC-SEQ-008
      addParticipant: () =>
        adding(() => {
          const name = newName(text('Participant', '参加者'));
          if (!runSequence({ kind: 'addParticipant', name })) return;
          const part = { kind: 'participant', id: name } as const;
          set({ selection: part, editing: part });
        }),
      renameParticipant(id, name) {
        if (!runSequence({ kind: 'renameParticipant', id, name })) return false;
        // 別名があれば ID は変わらない
        const isSame = get().sequence?.participants.some((p) => p.id === id);
        set({ selection: { kind: 'participant', id: isSame ? id : name.trim() } });
        return true;
      },
      // @trace SPEC-SEQ-009 SPEC-SEQ-018
      movePart,
      stepPart(part, step) {
        const { sequence } = get();
        if (!sequence) return;
        const { layout } = sequence;
        const places: (string | number | null)[] =
          part.kind === 'participant'
            ? [...layout.participants.map((p) => p.participant.id), null]
            : [...layout.rows.map((r) => r.line), null];
        const own = part.kind === 'participant' ? places.indexOf(part.id) : rowOf(layout, part.id);
        if (own < 0) return;
        const ahead = step < 0 ? places.slice(0, own).reverse() : places.slice(own + 2);
        const [nearest] = ahead;
        if (nearest === undefined) return;
        const source = link.getSource();
        const open = ahead.find((before) => {
          const plan = planSequenceEdit(source, moveOf(part, before));
          return plan.ok && plan.edits.length > 0;
        });
        movePart(part, open === undefined ? nearest : open);
      },
      // @trace SPEC-SEQ-014
      addMessage: (from, to, before) =>
        adding(() => {
          const above = get().sequence?.items.filter(
            (i) => i.kind === 'message' && (before === null || i.line < before),
          );
          if (!runSequence({ kind: 'addMessage', from, to, before })) return;
          const part = { kind: 'message', id: `m${above?.length ?? 0}` } as const;
          set({ selection: part, editing: part });
        }),
      // @trace SPEC-STATE-014
      dragState(id, to) {
        const { state } = get();
        if (!state) return;
        const none = { start: 0, end: 0 };
        const dragged = { range: none, pointRange: none, line: none, nodeId: id };
        const positions = to ? [...state.positions, { ...dragged, at: to }] : state.positions;
        set({ state: { ...state, layout: layoutState({ ...state, positions }, measure) } });
      },
      runState: (operation) => commitState(operation) !== null,
      // @trace SPEC-STATE-008
      addState: (parent) =>
        adding(() => {
          const id = commitState({
            kind: 'addState',
            name: newName(text('State', '状態')),
            parent,
          });
          if (id === null) return;
          const part = { kind: 'state', id } as const;
          set({ selection: part, editing: part });
        }),
      // @trace SPEC-STATE-010
      renameState(id, name) {
        const renamed = commitState({ kind: 'renameState', id, name });
        if (renamed !== null) set({ selection: { kind: 'state', id: renamed } });
        return renamed !== null;
      },
      // @trace SPEC-STATE-011
      addTransition: (from, to) =>
        adding(() => {
          const id = commitState({ kind: 'addTransition', from, to });
          if (id === null) return;
          const part = { kind: 'transition', id } as const;
          const states = get().state?.states ?? [];
          const isPlain = [from, to].every((end) => states.find((s) => s.id === end)?.name);
          // 開始や終了とつなぐ線には、文をあまり書かない
          set({ selection: part, editing: isPlain ? part : null });
        }),
      setElementKind: (elementKind) => set({ elementKind }),
      runComponent: (operation) => commitComponent(operation) !== null,
      // @trace SPEC-COMP-009
      addElement: (parent) =>
        adding(() => {
          const { elementKind } = get();
          const name = newName(KIND_NAMES[elementKind]);
          const id = commitComponent({ kind: 'addElement', name, elementKind, parent });
          if (id === null) return;
          const part = { kind: 'element', id } as const;
          set({ selection: part, editing: part });
        }),
      // @trace SPEC-COMP-010
      renameElement(id, name) {
        const renamed = commitComponent({ kind: 'renameElement', id, name });
        if (renamed !== null) set({ selection: { kind: 'element', id: renamed } });
        return renamed !== null;
      },
      // @trace SPEC-COMP-014
      dragElement(id, to) {
        const { component } = get();
        if (!component || !arrange) return;
        const none = { start: 0, end: 0 };
        const dragged = { range: none, pointRange: none, line: none, nodeId: id };
        const { positions } = component;
        const layout = arrange(to ? [...positions, { ...dragged, at: to }] : positions);
        set({ component: { ...component, layout } });
      },
      // @trace SPEC-COMP-011
      addLink(from, to) {
        const id = commitComponent({ kind: 'addLink', from, to });
        if (id !== null) set({ selection: { kind: 'link', id }, editing: null });
      },
      setStepKind: (stepKind) => set({ stepKind }),
      runActivity: (operation) => commitActivity(operation) !== null,
      // @trace SPEC-ACT-010
      addStep: (at) =>
        adding(() => {
          const { stepKind } = get();
          const isTest = stepKind === 'if' || stepKind === 'while';
          const name = newName(isTest ? NEW_CONDITION : text('Action', '処理'));
          const step = commitActivity({ kind: 'addStep', at, stepKind, text: name });
          if (step === null) return;
          const key = { action: '.text', if: '.test0', while: '.test', fork: '', stop: '' }[
            stepKind
          ];
          const item = { kind: 'step', id: `${step}${key}` } as const;
          set({ selection: item, editing: key ? item : null });
        }),
      // @trace SPEC-ACT-012
      addBranch: (step) =>
        adding(() => {
          const owner = () => stepsOf(get().activity?.body ?? EMPTY_BODY)[step]?.step;
          const before = owner();
          if (commitActivity({ kind: 'addBranch', step, text: newName(NEW_CONDITION) }) === null)
            return;
          const after = owner();
          if (after?.kind !== 'if' && after?.kind !== 'switch') return;
          const last = after.branches.length - 1;
          const hasElse = before?.kind === 'if' && before.branches.at(-1)?.test === null;
          const item = hasElse
            ? ({ kind: 'step', id: `${step}.test${last - 1}` } as const)
            : ({ kind: 'flow', id: `${step}.label${last}` } as const);
          set({ selection: item, editing: item });
        }),
    };
  });
  store.subscribe(() => settle());
  return store;
}

export type EditorStore = ReturnType<typeof createEditorStore>;
