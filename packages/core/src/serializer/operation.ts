import type { EdgeKind, EditableKind, Point } from '../ir/graph.ts';

/** 図から選べる、関係線の種類 */
export type RelationKind = Exclude<EdgeKind, 'link'>;

/** 図での 1 回の操作。 */
export type GraphOperation =
  | {
      readonly kind: 'addNode';
      readonly name: string;
      readonly nodeKind: EditableKind;
      /** なければ、いちばん外側に足す */
      readonly packageId?: string | null;
      /** 置く場所。なければ自動配置 */
      readonly at?: Point;
    }
  /** `"表示名" as Foo` なら表示名だけを、ほかは本文にある名前をすべて変える */
  | { readonly kind: 'renameNode'; readonly nodeId: string; readonly name: string }
  | { readonly kind: 'setNodeKind'; readonly nodeId: string; readonly nodeKind: EditableKind }
  | { readonly kind: 'addMember'; readonly nodeId: string; readonly text: string }
  | {
      readonly kind: 'editMember';
      readonly nodeId: string;
      readonly memberId: string;
      readonly text: string;
    }
  | { readonly kind: 'removeMember'; readonly nodeId: string; readonly memberId: string }
  | {
      readonly kind: 'connect';
      readonly from: string;
      readonly to: string;
      readonly relation: RelationKind;
      readonly label?: string;
    }
  | { readonly kind: 'setRelation'; readonly edgeId: string; readonly relation: RelationKind }
  /** 空なら、ラベルを消す */
  | { readonly kind: 'relabelEdge'; readonly edgeId: string; readonly label: string }
  /** `nodeIds` があれば、それらを囲む */
  | { readonly kind: 'addPackage'; readonly name: string; readonly nodeIds: readonly string[] }
  | { readonly kind: 'renamePackage'; readonly packageId: string; readonly name: string }
  /** 中身は残して、枠だけを外す */
  | { readonly kind: 'unwrapPackage'; readonly packageId: string }
  /** 中のクラスも、つながる線ごと消す */
  | { readonly kind: 'removePackage'; readonly packageId: string }
  /** `packageId` が `null` なら、いちばん外側に出す */
  | {
      readonly kind: 'placeInPackage';
      readonly nodeIds: readonly string[];
      readonly packageId: string | null;
    }
  | {
      readonly kind: 'moveNodes';
      readonly moves: readonly { readonly nodeId: string; readonly to: Point }[];
    }
  /** 保存した座標をすべて消し、自動配置に戻す */
  | { readonly kind: 'resetPositions' }
  /** ノードにつながる線も消す */
  | {
      readonly kind: 'remove';
      readonly nodeIds: readonly string[];
      readonly edgeIds: readonly string[];
    };
