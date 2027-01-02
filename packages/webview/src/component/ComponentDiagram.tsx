import {
  COMPONENT_LINE,
  type ComponentElement,
  type ComponentLink,
  componentFigure,
  componentInsets,
  componentLines,
  componentShape,
  isDivider,
  type Point,
  tabHeight,
  text,
} from '@canvext-for-plantuml/core';
import {
  Background,
  BaseEdge,
  ConnectionLineType,
  ConnectionMode,
  Controls,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  type EdgeTypes,
  Handle,
  type Node,
  type NodeProps,
  type NodeTypes,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import { useAriaLabels } from '../diagram/aria-labels.ts';
import { PointedView } from '../diagram/PointedView.tsx';
import { type Say, useSay } from '../language.ts';
import '@xyflow/react/dist/style.css';
import { type KeyboardEvent, useMemo, useState } from 'react';
import { nodeUnder } from '../diagram/connect.ts';
import { edgePath } from '../diagram/edge-path.ts';
import { LabelField } from '../diagram/LabelField.tsx';
import { measureText } from '../diagram/measure.ts';
import {
  Lines,
  NoteBox,
  NoteEdge,
  type NoteFlowEdge,
  type NoteFlowNode,
} from '../state/NoteBox.tsx';
import { useEditor, useEditorStore } from '../store/context.ts';
import type { EditorState, Selection } from '../store/editor-store.ts';
import '../diagram/diagram.css';
import '../state/state.css';
import './component.css';
import { ComponentBar, ComponentTools } from './ComponentBar.tsx';
import { type LinkPath, linkPath } from './link-path.ts';
import { KIND_NAMES, nameOf } from './names.ts';
import { ComponentShapeView, Head, MiddleMark } from './shapes.tsx';

type Component = NonNullable<EditorState['component']>;
type ElementNode = Node<
  {
    element: ComponentElement;
    isGroup: boolean;
    isRaised: boolean;
    isLR: boolean;
    /** ポートの名前を、囲みのタブを避けて下に書く */
    isUnderTab: boolean;
    width: number;
    height: number;
    isSelected: boolean;
  },
  'element'
>;
type LinkEdge = Edge<{ link: ComponentLink; path: LinkPath; isSelected: boolean }, 'link'>;

const isPort = ({ kind }: ComponentElement) => kind === 'port' || kind === 'portout';

// @trace SPEC-COMP-010
function NameField({ element }: { element: ComponentElement }) {
  const say = useSay();
  const edit = useEditor((s) => s.edit);
  const renameElement = useEditor((s) => s.renameElement);
  return (
    <LabelField
      label={say(text('Element name', '部品の名前'))}
      initial={element.label.join('\\n')}
      onCommit={(name) => renameElement(element.id, name)}
      onClose={() => edit(null)}
    />
  );
}

function Words({ element }: { element: ComponentElement }) {
  const isEditing = useEditor((s) => s.editing?.kind === 'element' && s.editing.id === element.id);
  if (isEditing) return <NameField element={element} />;
  return componentLines(element).map((line, i) =>
    // 同じ文の行があり、順番も変わらないので、番号を鍵にする
    isDivider(line) ? <div key={i} className="divider" /> : <div key={i}>{line}</div>,
  );
}

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];

// @trace SPEC-COMP-002 SPEC-COMP-003 SPEC-COMP-015
function ElementBox({
  data: { element, isGroup, isRaised, isLR, isUnderTab, width, height, isSelected },
}: NodeProps<ElementNode>) {
  const say = useSay();
  const { kind } = element;
  const figure = isGroup ? null : componentFigure(kind);
  const { left, right, top, bottom } = componentInsets(kind);
  const lineHeight = `${COMPONENT_LINE}px`;
  const tab = isGroup ? tabHeight(element, true) : 0;
  const nameWidth = () =>
    Math.max(...componentLines(element).map((line) => measureText(line, true))) + left + right;
  return (
    <div
      className={`component-node component-${kind}${isGroup ? ' group' : ''}${isSelected ? ' selected' : ''}`}
    >
      {isPort(element) && !isGroup ? (
        <>
          <i className="port" />
          <span
            className={`port-name${kind === 'port' && !isUnderTab ? '' : ' exit'}${isLR ? ' sideways' : ''}`}
            style={{ lineHeight }}
          >
            <Words element={element} />
          </span>
        </>
      ) : figure ? (
        <>
          <div className="figure" style={{ width: figure.width, height: figure.height }}>
            <ComponentShapeView kind={kind} {...figure} isFigure />
          </div>
          <span
            className="caption"
            style={{
              lineHeight,
              [isRaised ? 'bottom' : 'top']: height / 2 + figure.height / 2 + 2,
            }}
          >
            <Words element={element} />
          </span>
        </>
      ) : (
        <>
          <ComponentShapeView
            {...{ kind, width, height, isFigure: false }}
            {...(tab > 0 && { tab: { width: Math.min(width, nameWidth()), height: tab } })}
          />
          <strong
            style={{
              lineHeight,
              padding: isGroup
                ? `${tab > 0 ? 4 : top}px 14px 0`
                : `${top}px ${right}px ${bottom}px ${left}px`,
            }}
          >
            <Words element={element} />
          </strong>
        </>
      )}
      {/* ポートの箱は、名前の分だけ横に長い */}
      {(isPort(element) && !isGroup ? [Position.Top, Position.Bottom] : SIDES).map((side) => (
        <Handle
          key={side}
          id={side}
          type="source"
          position={side}
          title={say(text('Drag to connect', 'ドラッグして線をつなぐ'))}
        />
      ))}
    </div>
  );
}

/** 線の端の文を置く所。線の横に、少し離す */
function endText({ x, y, angle }: LinkPath['left']) {
  const turn = (angle * Math.PI) / 180;
  const [dx, dy] = [-Math.cos(turn), -Math.sin(turn)];
  const isUpright = Math.abs(dy) > Math.abs(dx);
  return {
    x: x + dx * 18 + (isUpright ? 6 : 0),
    y: y + dy * 18 + (isUpright ? 4 : -6),
    textAnchor: isUpright ? 'start' : 'middle',
  } as const;
}

// @trace SPEC-COMP-004
function LinkLine({ id, data }: EdgeProps<LinkEdge>) {
  const say = useSay();
  const isEditing = useEditor((s) => s.editing?.kind === 'link' && s.editing.id === id);
  const edit = useEditor((s) => s.edit);
  const select = useEditor((s) => s.select);
  const runComponent = useEditor((s) => s.runComponent);
  if (!data) return null;
  const { link, path, isSelected } = data;
  const at = ({ x, y, angle }: LinkPath['left']) => `translate(${x} ${y}) rotate(${angle})`;
  return (
    <>
      <g className={`component-link ${link.stroke}${isSelected ? ' selected' : ''}`}>
        <BaseEdge path={path.path} interactionWidth={20} />
        <Head head={link.leftHead} transform={at(path.left)} />
        <Head head={link.rightHead} transform={at(path.right)} />
        {link.middle && <MiddleMark {...link.middle} transform={at(path.middle)} />}
        {link.leftText && <text {...endText(path.left)}>{link.leftText}</text>}
        {link.rightText && <text {...endText(path.right)}>{link.rightText}</text>}
      </g>
      {(link.label.length > 0 || isEditing) && (
        <EdgeLabelRenderer>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: キーボードでは、線を選んで操作の欄から変える */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: 同上 */}
          <div
            className={`transition-label nodrag nopan${isSelected ? ' selected' : ''}`}
            onClick={() => select({ kind: 'link', id })}
            onDoubleClick={() => edit({ kind: 'link', id })}
            style={{
              ...{ lineHeight: `${COMPONENT_LINE}px` },
              transform: `translate(-50%, -50%) translate(${path.label.x}px, ${path.label.y}px)`,
            }}
          >
            {isEditing ? (
              <LabelField
                label={say(text('Line text', '線の文'))}
                initial={link.written}
                placeholder={say(text('Text', '文'))}
                onCommit={(written) =>
                  runComponent({ kind: 'setLinkText', linkId: id, text: written })
                }
                onClose={() => edit(null)}
              />
            ) : (
              <Lines lines={link.label} />
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes: NodeTypes = { element: ElementBox, note: NoteBox };
const edgeTypes: EdgeTypes = { link: LinkLine, note: NoteEdge };
/** 画面でこれより短い移動は、クリックとみなす */
const MIN_MOVE = 5;
/** 上の欄に重ならないように、上だけ広く空ける */
const FIT = {
  padding: { top: '80px', right: '40px', bottom: '40px', left: '40px' },
  maxZoom: 1,
} as const;

/** コンポーネント図と配置を、React Flow に渡す形にする。 */
function flowItems(
  { elements, links, notes, direction, layout }: Component,
  selection: Selection,
  say: Say,
) {
  const isSelected = (kind: 'element' | 'link', id: string) =>
    selection?.kind === kind && selection.id === id;
  const depths = new Map<string, number>();
  const byId = new Map(elements.map((e) => [e.id, e]));
  const elementNodes = elements.flatMap((element): ElementNode[] => {
    const { id, kind, label, parent } = element;
    const box = layout.elements.get(id);
    if (!box) return [];
    const depth = parent === null ? 0 : (depths.get(parent) ?? 0) + 1;
    depths.set(id, depth);
    const { x, y, width, height } = box;
    const isGroup = layout.groups.has(id);
    const group = parent === null ? undefined : byId.get(parent);
    return [
      {
        ...{ id, type: 'element', position: { x, y }, width, height },
        ...{ measured: { width, height } },
        data: {
          element,
          isGroup,
          isRaised: layout.raised.has(id),
          isLR: direction === 'LR',
          isUnderTab:
            direction !== 'LR' && kind === 'port' && !!group && tabHeight(group, true) > 0,
          width,
          height,
          isSelected: isSelected('element', id),
        },
        // 囲みは線より後ろに、内側ほど手前に描く
        zIndex: isGroup ? depth - 1000 : 0,
        ariaLabel: [say(KIND_NAMES[kind]), ...label].join(' '),
      },
    ];
  });
  const linkEdges = links.flatMap((link): LinkEdge[] => {
    const path = linkPath(link, layout.routes.get(link.id), (id) => layout.elements.get(id));
    if (!path || link.isHidden) return [];
    const [left, right] = [link.left, link.right].map((id) => nameOf(byId.get(id), say));
    return [
      {
        ...{ id: link.id, type: 'link', source: link.left, target: link.right },
        data: { link, path, isSelected: isSelected('link', link.id) },
        ariaLabel: say(text(`Line between ${left} and ${right}`, `${left} と ${right} をつなぐ線`)),
      },
    ];
  });
  const noteEdges: NoteFlowEdge[] = [];
  const noteNodes = notes.flatMap((note): NoteFlowNode[] => {
    const box = layout.notes.get(note.line);
    if (!box) return [];
    const { x, y, width, height } = box;
    const id = `#note${note.line}`;
    const ends =
      note.target?.kind === 'element' ? [note.target.id] : note.links.map((l) => l.element);
    for (const end of new Set(ends)) {
      const [to, element] = [layout.elements.get(end), byId.get(end)];
      if (!to || !element) continue;
      const shape = componentShape(element, to, layout.groups.has(end));
      const { path } = edgePath(box, shape, 0);
      noteEdges.push({
        ...{ id: `${id} ${end}`, type: 'note', source: id, target: end, data: { path } },
        focusable: false,
      });
    }
    return [
      {
        ...{ id, type: 'note', position: { x, y }, width, height, measured: { width, height } },
        ...{ data: { note }, draggable: false, focusable: false },
      },
    ];
  });
  return {
    nodes: [...elementNodes, ...noteNodes],
    edges: [...noteEdges, ...linkEdges],
    pathOf: (id: string) => linkEdges.find((e) => e.id === id)?.data?.path,
  };
}

// @trace SPEC-COMP-011 SPEC-COMP-014
function Canvas({ component }: { component: Component }) {
  const ariaLabels = useAriaLabels();
  const say = useSay();
  const store = useEditorStore();
  const selection = useEditor((s) => s.selection);
  const isStopped = useEditor((s) => s.problem !== null);
  const flow = useReactFlow();
  const [isDragging, setIsDragging] = useState(false);
  const [start, setStart] = useState<Point | null>(null);
  const { nodes, edges, pathOf } = useMemo(
    () => flowItems(component, selection, say),
    [component, selection, say],
  );
  const { elements, layout } = component;
  const isElement = (id: string) => elements.some((e) => e.id === id);
  /** 囲みの左上から数えた、動かした先。ほとんど動いていなければ `null` */
  const targetOf = ({ id, position }: Node): Point | null => {
    if (!start) return null;
    const length = Math.hypot(position.x - start.x, position.y - start.y) * flow.getZoom();
    if (!isDragging && length < MIN_MOVE) return null;
    const parent = elements.find((e) => e.id === id)?.parent ?? null;
    const origin = (parent !== null && layout.elements.get(parent)) || { x: 0, y: 0 };
    return { x: position.x - origin.x, y: position.y - origin.y };
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.target instanceof HTMLElement || event.target instanceof SVGElement)) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    // Tab で移った部品と線を、キーボードで選ぶ
    const { id } = event.target.dataset;
    if (!id) return;
    event.preventDefault();
    const isNode = event.target.classList.contains('react-flow__node');
    store.getState().select({ kind: isNode ? 'element' : 'link', id });
  };
  return (
    <ReactFlow
      ariaLabelConfig={ariaLabels}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={!isStopped}
      nodeDragThreshold={0}
      onNodeDragStart={(_, { id }) => {
        const box = layout.elements.get(id);
        setStart(box ? { x: box.x, y: box.y } : null);
      }}
      onNodeDrag={(_, node) => {
        const to = targetOf(node);
        if (!to) return;
        setIsDragging(true);
        store.getState().dragElement(node.id, to);
      }}
      onNodeDragStop={(_, node) => {
        const to = targetOf(node);
        setIsDragging(false);
        setStart(null);
        if (!to) return;
        const { dragElement, runComponent } = store.getState();
        const isMoved = runComponent({ kind: 'moveElement', id: node.id, to });
        if (!isMoved) dragElement(node.id, null);
      }}
      nodesConnectable={!isStopped}
      onKeyDown={onKeyDown}
      connectionMode={ConnectionMode.Loose}
      connectionLineType={ConnectionLineType.Straight}
      onConnectEnd={(event, { fromNode, toNode }) => {
        const to = nodeUnder(event) ?? toNode?.id;
        if (fromNode && to && isElement(to)) store.getState().addLink(fromNode.id, to);
      }}
      onNodeClick={(_, { id }) =>
        store.getState().select(isElement(id) ? { kind: 'element', id } : null)
      }
      onNodeDoubleClick={(_, { id }) => {
        if (isElement(id)) store.getState().edit({ kind: 'element', id });
      }}
      onEdgeClick={(_, { id, type }) => {
        if (type === 'link') store.getState().select({ kind: 'link', id });
      }}
      onEdgeDoubleClick={(_, { id, type }) => {
        if (type === 'link') store.getState().edit({ kind: 'link', id });
      }}
      onPaneClick={() => store.getState().select(null)}
      elementsSelectable={false}
      deleteKeyCode={null}
      selectionKeyCode={null}
      multiSelectionKeyCode={null}
      zoomOnDoubleClick={false}
      fitView
      fitViewOptions={FIT}
      minZoom={0.1}
    >
      <Background />
      <Controls showInteractive={false} fitViewOptions={FIT} />
      <Panel position="top-left">
        <ComponentTools />
      </Panel>
      {!isDragging && <ComponentBar pathOf={pathOf} />}
      <PointedView />
    </ReactFlow>
  );
}

// @trace SPEC-COMP-002
export function ComponentDiagram() {
  const component = useEditor((s) => s.component);
  return <ReactFlowProvider>{component && <Canvas component={component} />}</ReactFlowProvider>;
}
