import { Background, ConnectionLineType, MiniMap, ReactFlow, useReactFlow } from "@xyflow/react";
import { useEffect, useMemo, type DragEvent } from "react";
import { GateNode } from "./GateNode";
import { shapeFor } from "./GateShape";
import { PART_MIME } from "./parts";
import { RoutedEdge } from "./RoutedEdge";
import { routeEdges } from "./routing";
import { valueColor } from "./signal";
import { useStore } from "./store";
import { useResolvedTheme } from "./theme";
import { Toolbar } from "./Toolbar";
import { useUi } from "./ui";
import { Welcome } from "./Welcome";

const nodeTypes = { gate: GateNode };
const edgeTypes = { routed: RoutedEdge };
const GRID = 16;

/** The circuit canvas: pan/zoom/drag, drop target for palette parts, toolbar and first-run overlays. */
export function Canvas() {
  const theme = useResolvedTheme();
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const sim = useStore((s) => s.sim);
  const mode = useStore((s) => s.mode);
  const layoutVersion = useStore((s) => s.layoutVersion);
  const onNodesChange = useStore((s) => s.onNodesChange);
  const onEdgesChange = useStore((s) => s.onEdgesChange);
  const onConnect = useStore((s) => s.onConnect);
  const isValidConnection = useStore((s) => s.isValidConnection);
  const checkpoint = useStore((s) => s.checkpoint);
  const addNode = useStore((s) => s.addNode);
  const seenWelcome = useUi((s) => s.seenWelcome);
  const { fitView, screenToFlowPosition } = useReactFlow();

  // Whenever a whole circuit is swapped in (level, example, file, clear), bring it into view.
  useEffect(() => {
    const t = setTimeout(() => fitView({ padding: 0.25, duration: 200, maxZoom: 1.1 }), 80);
    return () => clearTimeout(t);
  }, [layoutVersion, fitView]);

  // Color each wire by the value it carries. A selected wire turns blue and thick, like a selected gate,
  // so it is clear what Delete will remove.
  const routes = useMemo(() => routeEdges(nodes, edges), [nodes, edges]);
  const styledEdges = useMemo(
    () =>
      edges.map((e) => ({
        ...e,
        type: "routed",
        data: routes[e.id],
        style: e.selected
          ? { stroke: "var(--accent)", strokeWidth: 4 }
          : { stroke: valueColor(sim.values[`${e.source}.${e.sourceHandle ?? "y"}`]), strokeWidth: 2 },
      })),
    [edges, sim, routes],
  );

  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(PART_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const onDrop = (e: DragEvent) => {
    const type = e.dataTransfer.getData(PART_MIME);
    if (!type) return;
    e.preventDefault();
    const spec = shapeFor(type);
    const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    addNode(type, { x: p.x - spec.w / 2, y: p.y - spec.h / 2 }); // centre the part on the cursor
  };

  const empty = mode === "sandbox" && nodes.length === 0;

  return (
    <div className="canvas" onDragOver={onDragOver} onDrop={onDrop}>
      <ReactFlow
        proOptions={{ hideAttribution: true }}
        nodes={nodes}
        edges={styledEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStart={checkpoint}
        isValidConnection={isValidConnection}
        defaultEdgeOptions={{ type: "routed" }}
        connectionLineType={ConnectionLineType.SmoothStep}
        snapToGrid
        snapGrid={[GRID, GRID]}
        colorMode={theme}
      >
        <Background gap={GRID} />
        {nodes.length > 0 && <MiniMap pannable zoomable />}
        <Toolbar />
      </ReactFlow>
      {empty && (seenWelcome ? <p className="empty-hint">Drag a part from the left onto the canvas, or click one to place it.</p> : <Welcome />)}
    </div>
  );
}
