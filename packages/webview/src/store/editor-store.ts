import {
  type ExtensionToWebviewMessage,
  type GraphIR,
  type GraphOperation,
  type Layout,
  layoutGraph,
  layoutSequence,
  type Package,
  parse,
  planEdit,
  type RelationKind,
  readDiagram,
  type SequenceIR,
  type SequenceLayout,
  type WebviewToExtensionMessage,
} from '@plantuml-canvas/core';
import { createStore } from 'zustand/vanilla';
import { type Measure, nodeSize } from '../diagram/node-size.ts';
import { createLink } from './link.ts';

export type Selection =
  | { readonly kind: 'nodes'; readonly ids: readonly string[] }
  | { readonly kind: 'edge' | 'package'; readonly id: string }
  | null;

/** 文字を書き換えている所。`newMember` は、その `id` のクラスに足すメンバー */
export type Editing =
  | { readonly kind: 'node' | 'edge' | 'package' | 'newMember'; readonly id: string }
  | { readonly kind: 'member'; readonly id: string; readonly memberId: string }
  | null;

export interface EditorState {
  /** はじめの本文が届いた */
  readonly isReady: boolean;
  /** 図にしている本文。書きかけの間も、読めた最後の本文のまま */
  readonly graph: GraphIR;
  readonly layout: Layout;
  /** シーケンス図なら、その中身。`graph` は空になる */
  readonly sequence: (Pick<SequenceIR, 'undrawn'> & { readonly layout: SequenceLayout }) | null;
  /** 本文が書きかけで、図から変えられない理由 */
  readonly problem: string | null;
  /** 操作を断った理由など */
  readonly notice: string | null;
  readonly selection: Selection;
  readonly editing: Editing;
  /** 次につなぐ線の種類 */
  readonly relation: RelationKind;

  readonly start: () => void;
  readonly receive: (message: ExtensionToWebviewMessage) => void;
  readonly history: (action: 'undo' | 'redo') => void;
  readonly save: () => void;
  readonly select: (selection: Selection) => void;
  /** 図から変えられないものなら、理由を出して始めない */
  readonly edit: (editing: Editing) => void;
  readonly setRelation: (relation: RelationKind) => void;
  /** 操作を本文に反映する。断ったら理由を出し、`false` を返す */
  readonly run: (operation: GraphOperation) => boolean;
  readonly addNode: (nodeKind: 'class' | 'interface', packageId?: string) => void;
  readonly addPackage: (nodeIds: readonly string[]) => void;
  readonly renameNode: (nodeId: string, name: string) => boolean;
  readonly renamePackage: (packageId: string, name: string) => boolean;
  readonly connect: (from: string, to: string) => void;
  readonly removeSelection: () => void;
}

type Options = {
  readonly post: (message: WebviewToExtensionMessage) => void;
  readonly measure: Measure;
  /** 本文の入力が止まってから、図を作り直すまでの長さ。0 ならすぐ */
  readonly delay?: number;
};

const EMPTY = parse('');

/** 本文の入力が止まってから、図を作り直すまでのミリ秒 */
export const REDRAW_DELAY = 150;
const CONFLICT = '操作の間に本文が変わりました。もう一度操作してください';

/** 図に残っているものだけを、選んだままにする。 */
function pruneSelection(selection: Selection, { nodes, edges, packages }: GraphIR): Selection {
  if (selection?.kind !== 'nodes') {
    const all: readonly { id: string }[] = selection?.kind === 'edge' ? edges : packages;
    return all.some((x) => x.id === selection?.id) ? selection : null;
  }
  const ids = selection.ids.filter((id) => nodes.some((n) => n.id === id));
  if (ids.length === selection.ids.length) return selection;
  return ids.length > 0 ? { kind: 'nodes', ids } : null;
}

function pruneEditing(editing: Editing, { nodes, edges, packages }: GraphIR): Editing {
  if (!editing) return null;
  if (editing.kind === 'edge') return edges.some((e) => e.id === editing.id) ? editing : null;
  if (editing.kind === 'package') return packages.some((p) => p.id === editing.id) ? editing : null;
  const node = nodes.find((n) => n.id === editing.id);
  if (editing.kind !== 'member') return node ? editing : null;
  return node?.members.some((m) => m.id === editing.memberId) ? editing : null;
}

/** 図から変えられない理由。 */
function lockOf({ nodes, edges, packages }: GraphIR, editing: NonNullable<Editing>) {
  if (editing.kind === 'edge') {
    const isWritten = edges.find((e) => e.id === editing.id)?.place != null;
    return isWritten ? null : 'extends や implements で書いた線は、コードで直してください';
  }
  const all: readonly Pick<Package, 'id' | 'locked'>[] =
    editing.kind === 'package' ? packages : nodes;
  return all.find((x) => x.id === editing.id)?.locked ?? null;
}

// @trace SPEC-EDIT-001 SPEC-VIEW-007
export function createEditorStore({ post, measure, delay = REDRAW_DELAY }: Options) {
  return createStore<EditorState>()((set, get) => {
    let shown = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const layoutOf = (graph: GraphIR) => {
      const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
      return layoutGraph(graph, (id) => {
        const node = nodes.get(id);
        return node ? nodeSize(node, measure) : { width: 0, height: 0 };
      });
    };
    const show = (source: string, edited?: GraphIR) => {
      clearTimeout(timer);
      timer = undefined;
      shown = source;
      const diagram = edited ? ({ kind: 'class', graph: edited } as const) : readDiagram(source);
      if (diagram.kind === 'sequence') {
        const { undrawn } = diagram.sequence;
        const sequence = { undrawn, layout: layoutSequence(diagram.sequence, measure) };
        set({
          ...{ isReady: true, graph: EMPTY, layout: layoutOf(EMPTY), sequence, problem: null },
          ...{ selection: null, editing: null },
        });
        return;
      }
      const { graph } = diagram;
      const [first] = graph.problems;
      const problem = first ? `${first.line + 1} 行目: ${first.message}` : null;
      // 書きかけの間は、直前の図を残す
      if (problem && (get().graph.nodes.length > 0 || get().sequence))
        set({ isReady: true, problem });
      else
        set(({ selection, editing }) => ({
          ...{ isReady: true, graph, problem, layout: layoutOf(graph), sequence: null },
          selection: pruneSelection(selection, graph),
          editing: pruneEditing(editing, graph),
        }));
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
    const run = (operation: GraphOperation): boolean => {
      const source = link.getSource();
      if (source !== shown) {
        // 図がまだ古い。見えていないものを変えないように、先に図を合わせる
        show(source);
        set({ notice: CONFLICT });
        return false;
      }
      const plan = planEdit(source, operation);
      if (!plan.ok) {
        set({ notice: plan.reason });
        return false;
      }
      set({ notice: null });
      if (plan.edits.length === 0) return true;
      show(plan.source, plan.graph);
      link.apply(plan.edits);
      return true;
    };
    /** `Class1` `Class2` … のうち、本文のどこにも現れない名前 */
    const newName = (base: string) => {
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
      problem: null,
      notice: null,
      selection: null,
      editing: null,
      relation: 'association',

      start: link.start,
      receive: link.receive,
      history: (action) => post({ type: action }),
      save: () => post({ type: 'save' }),
      select: (selection) => set({ selection, notice: null }),
      edit(editing) {
        const reason = editing && (get().problem ?? lockOf(get().graph, editing));
        set(reason ? { notice: reason } : { editing, notice: null });
      },
      setRelation: (relation) => set({ relation }),
      run,
      addNode(nodeKind, packageId) {
        const name = newName(nodeKind === 'class' ? 'Class' : 'Interface');
        if (!run({ kind: 'addNode', name, nodeKind, packageId: packageId ?? null })) return;
        set({ selection: { kind: 'nodes', ids: [name] }, editing: { kind: 'node', id: name } });
      },
      addPackage(nodeIds) {
        const name = newName('Package');
        if (!run({ kind: 'addPackage', name, nodeIds })) return;
        set({ selection: { kind: 'package', id: name }, editing: { kind: 'package', id: name } });
      },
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
      },
    };
  });
}

export type EditorStore = ReturnType<typeof createEditorStore>;
