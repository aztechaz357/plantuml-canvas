import {
  COMPONENT_LINE,
  type ComponentElement,
  type ComponentLink,
  componentFigure,
  componentInsets,
  componentLines,
  componentShape,
  isDivider,
} from '@plantuml-canvas/core';
import {
  Background,
  BaseEdge,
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
  Position,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useMemo } from 'react';
import { edgePath } from '../diagram/edge-path.ts';
import {
  Lines,
  NoteBox,
  NoteEdge,
  type NoteFlowEdge,
  type NoteFlowNode,
} from '../state/NoteBox.tsx';
import { useEditor } from '../store/context.ts';
import type { EditorState } from '../store/editor-store.ts';
import '../diagram/diagram.css';
import '../state/state.css';
import './component.css';
import { type LinkPath, linkPath } from './link-path.ts';
import { KIND_NAMES } from './names.ts';
import { ComponentShapeView, Head, MiddleMark } from './shapes.tsx';

type Component = NonNullable<EditorState['component']>;
type ElementNode = Node<
  {
    element: ComponentElement;
    isGroup: boolean;
    isRaised: boolean;
    isLR: boolean;
    width: number;
    height: number;
  },
  'element'
>;
type LinkEdge = Edge<{ link: ComponentLink; path: LinkPath }, 'link'>;

const isPort = ({ kind }: ComponentElement) => kind === 'port' || kind === 'portout';

const Text = ({ element }: { element: ComponentElement }) =>
  componentLines(element).map((line, i) =>
    // 同じ文の行があり、順番も変わらないので、番号を鍵にする
    isDivider(line) ? <div key={i} className="divider" /> : <div key={i}>{line}</div>,
  );

// @trace SPEC-COMP-002 SPEC-COMP-003
function ElementBox({
  data: { element, isGroup, isRaised, isLR, width, height },
}: NodeProps<ElementNode>) {
  const { kind } = element;
  const figure = isGroup ? null : componentFigure(kind);
  const { left, right, top, bottom } = componentInsets(kind);
  const lineHeight = `${COMPONENT_LINE}px`;
  return (
    <div className={`component-node component-${kind}${isGroup ? ' group' : ''}`}>
      {isPort(element) && !isGroup ? (
        <>
          <i className="port" />
          <span
            className={`port-name${kind === 'port' ? '' : ' exit'}${isLR ? ' sideways' : ''}`}
            style={{ lineHeight }}
          >
            <Text element={element} />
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
            <Text element={element} />
          </span>
        </>
      ) : (
        <>
          <ComponentShapeView kind={kind} width={width} height={height} isFigure={false} />
          <strong
            style={{
              lineHeight,
              padding: isGroup ? `${top}px 14px 0` : `${top}px ${right}px ${bottom}px ${left}px`,
            }}
          >
            <Text element={element} />
          </strong>
        </>
      )}
      <Handle type="source" position={Position.Top} isConnectable={false} />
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
function LinkLine({ data }: EdgeProps<LinkEdge>) {
  if (!data) return null;
  const { link, path } = data;
  const at = ({ x, y, angle }: LinkPath['left']) => `translate(${x} ${y}) rotate(${angle})`;
  return (
    <>
      <g className={`component-link ${link.stroke}`}>
        <BaseEdge path={path.path} interactionWidth={0} />
        <Head head={link.leftHead} transform={at(path.left)} />
        <Head head={link.rightHead} transform={at(path.right)} />
        {link.middle && <MiddleMark {...link.middle} transform={at(path.middle)} />}
        {link.leftText && <text {...endText(path.left)}>{link.leftText}</text>}
        {link.rightText && <text {...endText(path.right)}>{link.rightText}</text>}
      </g>
      {link.label.length > 0 && (
        <EdgeLabelRenderer>
          <div
            className="transition-label"
            style={{
              ...{ lineHeight: `${COMPONENT_LINE}px`, cursor: 'inherit' },
              transform: `translate(-50%, -50%) translate(${path.label.x}px, ${path.label.y}px)`,
            }}
          >
            <Lines lines={link.label} />
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes: NodeTypes = { element: ElementBox, note: NoteBox };
const edgeTypes: EdgeTypes = { link: LinkLine, note: NoteEdge };
const FIT = { padding: '40px', maxZoom: 1 } as const;

/** コンポーネント図と配置を、React Flow に渡す形にする。 */
function flowItems({ elements, links, notes, direction, layout }: Component) {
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
    return [
      {
        ...{ id, type: 'element', position: { x, y }, width, height },
        ...{ measured: { width, height } },
        data: {
          element,
          isGroup,
          isRaised: layout.raised.has(id),
          isLR: direction === 'LR',
          width,
          height,
        },
        // 囲みは線より後ろに、内側ほど手前に描く
        zIndex: isGroup ? depth - 1000 : 0,
        ariaLabel: [KIND_NAMES[kind], ...label].join(' '),
      },
    ];
  });
  const nameOf = (id: string) => byId.get(id)?.label.join(' ') ?? id;
  const linkEdges = links.flatMap((link): LinkEdge[] => {
    const path = linkPath(link, layout.routes.get(link.id), (id) => layout.elements.get(id));
    if (!path || link.isHidden) return [];
    return [
      {
        ...{ id: link.id, type: 'link', source: link.left, target: link.right },
        data: { link, path },
        ariaLabel: `${nameOf(link.left)} と ${nameOf(link.right)} をつなぐ線`,
      },
    ];
  });
  const noteEdges: NoteFlowEdge[] = [];
  const noteNodes = notes.flatMap((note): NoteFlowNode[] => {
    const box = layout.notes.get(note.line);
    if (!box) return [];
    const { x, y, width, height } = box;
    const id = `#note${note.line}`;
    for (const end of new Set(note.target?.kind === 'element' ? [note.target.id] : note.links)) {
      const [to, element] = [layout.elements.get(end), byId.get(end)];
      if (!to || !element) continue;
      const shape = componentShape(element.kind, to, layout.groups.has(end));
      const { path } = edgePath(box, shape, 0);
      noteEdges.push({
        ...{ id: `${id} ${end}`, type: 'note', source: id, target: end, data: { path } },
        focusable: false,
      });
    }
    return [
      {
        ...{ id, type: 'note', position: { x, y }, width, height, measured: { width, height } },
        ...{ data: { note }, focusable: false },
      },
    ];
  });
  return { nodes: [...elementNodes, ...noteNodes], edges: [...noteEdges, ...linkEdges] };
}

// @trace SPEC-COMP-002
export function ComponentDiagram() {
  const component = useEditor((s) => s.component);
  const items = useMemo(() => component && flowItems(component), [component]);
  if (!items) return null;
  return (
    <ReactFlowProvider>
      <ReactFlow
        {...items}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        connectionMode={ConnectionMode.Loose}
        elementsSelectable={false}
        deleteKeyCode={null}
        zoomOnDoubleClick={false}
        fitView
        fitViewOptions={FIT}
        minZoom={0.1}
      >
        <Background />
        <Controls showInteractive={false} fitViewOptions={FIT} />
      </ReactFlow>
    </ReactFlowProvider>
  );
}
