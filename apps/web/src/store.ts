import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from "@xyflow/react";
import { simulate, type Circuit, type SimResult } from "@chip/engine";
import { create } from "zustand";

export type GateData = { type: string; value?: 0 | 1 } & Record<string, unknown>;
export type GateNode = Node<GateData, "gate">;

/** Compile the editor graph into an engine netlist (the editor graph is only a view). */
export function toCircuit(nodes: GateNode[], edges: Edge[]): Circuit {
  return {
    components: nodes.map((n) => ({
      id: n.id,
      type: n.data.type,
      ...(n.data.type === "INPUT" ? { params: { value: n.data.value ?? 0 } } : {}),
    })),
    wires: edges.map((e) => ({
      from: { comp: e.source, pin: e.sourceHandle ?? "y" },
      to: { comp: e.target, pin: e.targetHandle ?? "a" },
    })),
  };
}

function nextId(type: string, nodes: GateNode[]): string {
  const ids = new Set(nodes.map((n) => n.id));
  if (type === "INPUT") {
    for (let c = 65; c <= 90; c++) if (!ids.has(String.fromCharCode(c))) return String.fromCharCode(c);
  }
  const prefix = type === "OUTPUT" ? "Y" : type;
  let i = 1;
  while (ids.has(`${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

interface State {
  nodes: GateNode[];
  edges: Edge[];
  sim: SimResult;
  onNodesChange: (c: NodeChange<GateNode>[]) => void;
  onEdgesChange: (c: EdgeChange[]) => void;
  onConnect: (c: Connection) => void;
  isValidConnection: (c: Connection | Edge) => boolean;
  addNode: (type: string) => void;
  toggleInput: (id: string) => void;
  load: (nodes: GateNode[], edges: Edge[]) => void;
  clear: () => void;
}

const run = (nodes: GateNode[], edges: Edge[]): SimResult => simulate(toCircuit(nodes, edges));

export const useStore = create<State>((set, get) => ({
  nodes: [],
  edges: [],
  sim: run([], []),

  onNodesChange: (changes) => {
    const nodes = applyNodeChanges(changes, get().nodes);
    const structural = changes.some((c) => c.type === "remove" || c.type === "add" || c.type === "replace");
    set(structural ? { nodes, sim: run(nodes, get().edges) } : { nodes });
  },

  onEdgesChange: (changes) => {
    const edges = applyEdgeChanges(changes, get().edges);
    set({ edges, sim: run(get().nodes, edges) });
  },

  onConnect: (conn) => {
    const edges = addEdge({ ...conn, type: "default" }, get().edges);
    set({ edges, sim: run(get().nodes, edges) });
  },

  // One driver per input pin, and no wiring a component to itself.
  isValidConnection: (c) =>
    c.source !== c.target &&
    !get().edges.some((e) => e.target === c.target && e.targetHandle === c.targetHandle),

  addNode: (type) => {
    const { nodes, edges } = get();
    const n = nodes.length;
    const node: GateNode = {
      id: nextId(type, nodes),
      type: "gate",
      position: { x: 120 + (n % 5) * 40, y: 80 + (n % 7) * 50 },
      data: type === "INPUT" ? { type, value: 0 } : { type },
    };
    const next = [...nodes, node];
    set({ nodes: next, sim: run(next, edges) });
  },

  toggleInput: (id) => {
    const nodes = get().nodes.map((n) =>
      n.id === id && n.data.type === "INPUT" ? { ...n, data: { ...n.data, value: n.data.value === 1 ? 0 : 1 } as GateData } : n,
    );
    set({ nodes, sim: run(nodes, get().edges) });
  },

  load: (nodes, edges) => set({ nodes, edges, sim: run(nodes, edges) }),
  clear: () => set({ nodes: [], edges: [], sim: run([], []) }),
}));
