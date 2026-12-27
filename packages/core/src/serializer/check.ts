import type { GraphEdge, GraphIR, Target } from '../ir/graph.ts';
import { normalizeLabel } from './edge-edits.ts';
import type { GraphOperation, RelationKind } from './operation.ts';
import { idAfterRename } from './package-edits.ts';
import { roundPoint } from './position-edits.ts';

/** 本文での位置や番号を除いた、図の内容。 */
type Facts = {
  direction: string;
  nodes: {
    id: string;
    label: string;
    kind: string;
    modifiers: string;
    packageId: string | null;
    members: string[];
  }[];
  edges: (Pick<
    GraphEdge,
    | 'from'
    | 'to'
    | 'kind'
    | 'fromHead'
    | 'toHead'
    | 'dotted'
    | 'fromText'
    | 'toText'
    | 'label'
    | 'direction'
    | 'isHidden'
  > & { readonly id: string })[];
  packages: { id: string; label: string; parent: string | null }[];
  /** `target` は、その行を含むメモや hide が指すクラス */
  rawLines: { text: string; nodeId: string | null; target: string | null }[];
  positions: Map<string, string>;
};

function rawFactsOf({ rawLines }: GraphIR): Facts['rawLines'] {
  let block: Target | null = null;
  return rawLines.map(({ text, nodeId, range, target }) => {
    if (target) block = target;
    else if (block && block.block.end <= range.start) block = null;
    const name = target?.name;
    // 指す名前は `target` で比べる
    const shown = name
      ? `${text.slice(0, name.start - range.start)}\n${text.slice(name.end - range.start)}`
      : text;
    return { text: shown.trim(), nodeId, target: block?.nodeId ?? null };
  });
}

function factsOf(graph: GraphIR): Facts {
  return {
    direction: graph.direction,
    nodes: graph.nodes.map(({ id, label, kind, modifiers, packageId, members }) => ({
      ...{ id, label, kind, modifiers, packageId, members: members.map((m) => m.text) },
    })),
    edges: graph.edges.map(({ place, parent, isReversed, ...edge }) => edge),
    packages: graph.packages.map(({ id, label, parent }) => ({ id, label, parent })),
    rawLines: rawFactsOf(graph),
    positions: new Map(graph.positions.map((p) => [p.nodeId, `${p.at.x} ${p.at.y}`])),
  };
}

const HEADS = {
  association: ['none', 'arrow'],
  dependency: ['none', 'arrow'],
  inheritance: ['none', 'triangle'],
  realization: ['none', 'triangle'],
  aggregation: ['hollowDiamond', 'none'],
  composition: ['diamond', 'none'],
} as const;

function relationFacts(relation: RelationKind) {
  const [fromHead, toHead] = HEADS[relation];
  const dotted = relation === 'realization' || relation === 'dependency';
  return { kind: relation, fromHead, toHead, dotted };
}

/** 操作をしたら、そうなるはずの内容。 */
function expectedAfter(before: GraphIR, op: GraphOperation): Facts {
  const facts = factsOf(before);
  const save = (nodeId: string, at: { x: number; y: number }) => {
    const { x, y } = roundPoint(at);
    facts.positions.set(nodeId, `${x} ${y}`);
  };
  const inNode = 'nodeId' in op ? facts.nodes.find((n) => n.id === op.nodeId) : undefined;
  switch (op.kind) {
    case 'addNode': {
      const id = op.name.trim();
      const packageId = op.packageId ?? null;
      facts.nodes.push({
        ...{ id, label: id, kind: op.nodeKind, modifiers: '', packageId, members: [] },
      });
      if (op.at) save(id, op.at);
      break;
    }
    case 'renameNode': {
      const name = op.name.trim();
      if (!inNode) break;
      const source = before.nodes.find((n) => n.id === op.nodeId);
      inNode.label = name;
      if (source?.declarations.some((d) => d.labelRange)) break;
      inNode.id = name;
      const renamed = (id: string) => (id === op.nodeId ? name : id);
      facts.edges = facts.edges.map((e) => ({ ...e, from: renamed(e.from), to: renamed(e.to) }));
      facts.positions = new Map([...facts.positions].map(([id, at]) => [renamed(id), at]));
      for (const r of facts.rawLines) {
        r.nodeId = r.nodeId && renamed(r.nodeId);
        r.target = r.target && renamed(r.target);
      }
      break;
    }
    case 'setNodeKind':
      if (inNode) inNode.kind = op.nodeKind;
      facts.edges = facts.edges.map((e, i) => {
        const word = before.edges[i]?.parent?.word;
        if (!word || e.from !== op.nodeId) return e;
        const isPlain = word === 'extends' || op.nodeKind === 'interface';
        return { ...e, ...relationFacts(isPlain ? 'inheritance' : 'realization') };
      });
      break;
    case 'addMember':
      inNode?.members.push(op.text.trim());
      break;
    case 'editMember':
    case 'removeMember': {
      const members = before.nodes.find((n) => n.id === op.nodeId)?.members ?? [];
      const at = members.findIndex((m) => m.id === op.memberId);
      inNode?.members.splice(at, 1, ...(op.kind === 'editMember' ? [op.text.trim()] : []));
      break;
    }
    case 'connect':
      facts.edges.push({
        ...{ id: '', from: op.from, to: op.to, ...relationFacts(op.relation) },
        ...{ fromText: '', toText: '', label: normalizeLabel(op.label ?? '') },
        ...{ direction: null, isHidden: false },
      });
      break;
    case 'setRelation':
      facts.edges = facts.edges.map((e) =>
        e.id === op.edgeId ? { ...e, ...relationFacts(op.relation) } : e,
      );
      break;
    case 'relabelEdge':
      facts.edges = facts.edges.map((e) =>
        e.id === op.edgeId ? { ...e, label: normalizeLabel(op.label) } : e,
      );
      break;
    case 'addPackage': {
      const id = op.name.trim();
      facts.packages.push({ id, label: id, parent: null });
      for (const n of facts.nodes) if (op.nodeIds.includes(n.id)) n.packageId = id;
      break;
    }
    case 'renamePackage': {
      const name = op.name.trim();
      const hasAlias = before.packages.find((p) => p.id === op.packageId)?.hasAlias;
      const renamed = (id: string | null) => (!hasAlias && id === op.packageId ? name : id);
      for (const p of facts.packages) {
        if (p.id === op.packageId) p.label = name;
        p.id = renamed(p.id) ?? '';
        p.parent = renamed(p.parent);
      }
      for (const n of facts.nodes) n.packageId = renamed(n.packageId);
      if (hasAlias) break;
      const moved = (id: string) => idAfterRename(before.nodes, id, op.packageId, name);
      for (const n of facts.nodes) n.id = moved(n.id);
      facts.edges = facts.edges.map((e) => ({ ...e, from: moved(e.from), to: moved(e.to) }));
      facts.positions = new Map([...facts.positions].map(([id, at]) => [moved(id), at]));
      for (const r of facts.rawLines) {
        r.nodeId = r.nodeId && moved(r.nodeId);
        r.target = r.target && moved(r.target);
      }
      break;
    }
    case 'removePackage':
      facts.packages = facts.packages.filter((p) => p.id !== op.packageId);
      for (const p of facts.packages) if (p.parent === op.packageId) p.parent = null;
      for (const n of facts.nodes) if (n.packageId === op.packageId) n.packageId = null;
      break;
    case 'placeInPackage':
      for (const n of facts.nodes) if (op.nodeIds.includes(n.id)) n.packageId = op.packageId;
      break;
    case 'moveNodes':
      for (const { nodeId, to } of op.moves) save(nodeId, to);
      break;
    case 'resetPositions':
      facts.positions.clear();
      break;
    case 'remove': {
      const gone = new Set(op.nodeIds);
      facts.nodes = facts.nodes.filter((n) => !gone.has(n.id));
      facts.edges = facts.edges.filter(
        (e) => !op.edgeIds.includes(e.id) && !gone.has(e.from) && !gone.has(e.to),
      );
      facts.rawLines = facts.rawLines.filter(
        (r) => !gone.has(r.nodeId ?? '') && !gone.has(r.target ?? ''),
      );
      for (const id of gone) facts.positions.delete(id);
      break;
    }
  }
  return facts;
}

/** 書いた順は、宣言を動かすと変わるので、並べ替えてから比べる。 */
function comparable({ direction, nodes, edges, packages, rawLines, positions }: Facts): string {
  const sorted = (items: readonly unknown[]) => items.map((i) => JSON.stringify(i)).sort();
  return JSON.stringify([
    direction,
    sorted(
      nodes.map((n) => [
        ...[n.id, n.label, n.kind, n.modifiers, n.packageId],
        n.members.toSorted(),
      ]),
    ),
    sorted(
      edges.map((e) => [
        ...[e.from, e.to, e.kind, e.fromHead, e.toHead, e.dotted],
        ...[e.fromText, e.toText, e.label, e.direction, e.isHidden],
      ]),
    ),
    sorted(packages.map((p) => [p.id, p.label, p.parent])),
    sorted(rawLines.map((r) => [r.text, r.nodeId, r.target])),
    sorted([...positions]),
  ]);
}

/** 宣言がなく、`extends` や `implements` を変えると種類も変わる親。 */
function impliedBy({ edges, nodes }: GraphIR, op: GraphOperation): string[] {
  const isChanged = (e: GraphEdge) =>
    (op.kind === 'setRelation' && e.id === op.edgeId) ||
    (op.kind === 'setNodeKind' && e.from === op.nodeId);
  const parents = edges.filter((e) => e.parent && isChanged(e)).map((e) => e.to);
  return parents.filter((id) => nodes.find((n) => n.id === id)?.declarations.length === 0);
}

// @trace SPEC-SAFE-002
/** 書き換えた本文の図が、操作で決まるとおりになり、ほかは変わっていないか。 */
export function isExpectedEdit(before: GraphIR, after: GraphIR, op: GraphOperation): boolean {
  const facts = expectedAfter(before, op);
  for (const id of impliedBy(before, op)) {
    const node = facts.nodes.find((n) => n.id === id);
    if (node) node.kind = after.nodes.find((n) => n.id === id)?.kind ?? '';
  }
  return after.problems.length === 0 && comparable(facts) === comparable(factsOf(after));
}
