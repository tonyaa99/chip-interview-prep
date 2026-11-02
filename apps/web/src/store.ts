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
import { getComponentDef, simulate, type Circuit, type SimResult } from "@chip/engine";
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
  past: Snapshot[];
  future: Snapshot[];
  /** Call before a drag starts so moving a node is one undo step. */
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
}

interface Snapshot {
  nodes: GateNode[];
  edges: Edge[];
}

const MAX_HISTORY = 100;

// ---- Save / load (JSON file + localStorage autosave) ----

const FORMAT_VERSION = 1;

export interface SavedCircuit {
  version: number;
  nodes: { id: string; type: string; x: number; y: number; value?: 0 | 1 }[];
  edges: { source: string; sourceHandle: string; target: string; targetHandle: string }[];
}

export function serialize(nodes: GateNode[], edges: Edge[]): SavedCircuit {
  return {
    version: FORMAT_VERSION,
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.data.type,
      x: Math.round(n.position.x),
      y: Math.round(n.position.y),
      ...(n.data.type === "INPUT" ? { value: n.data.value ?? 0 } : {}),
    })),
    edges: edges.map((e) => ({
      source: e.source,
      sourceHandle: e.sourceHandle ?? "y",
      target: e.target,
      targetHandle: e.targetHandle ?? "a",
    })),
  };
}

/** Parse untrusted JSON into editor state. Throws an Error with a readable message. */
export function deserialize(json: unknown): Snapshot {
  const j = json as Partial<SavedCircuit> | null;
  if (!j || !Array.isArray(j.nodes) || !Array.isArray(j.edges)) throw new Error("Not a circuit file");
  if (j.version !== FORMAT_VERSION) throw new Error(`Unsupported file version: ${String(j.version)}`);
  const ids = new Set<string>();
  const nodes: GateNode[] = j.nodes.map((n) => {
    if (typeof n?.id !== "string" || typeof n.type !== "string" || !getComponentDef(n.type)) {
      throw new Error(`Bad or unknown component: ${JSON.stringify(n?.type)}`);
    }
    if (ids.has(n.id)) throw new Error(`Duplicate component id: ${n.id}`);
    ids.add(n.id);
    return {
      id: n.id,
      type: "gate",
      position: { x: Number(n.x) || 0, y: Number(n.y) || 0 },
      data: n.type === "INPUT" ? { type: n.type, value: n.value === 1 ? 1 : 0 } : { type: n.type },
    };
  });
  const edges: Edge[] = j.edges.map((e) => {
    if (!ids.has(e?.source) || !ids.has(e?.target)) throw new Error("Wire references a missing component");
    return {
      id: `${e.source}.${e.sourceHandle}-${e.target}.${e.targetHandle}`,
      source: e.source,
      sourceHandle: e.sourceHandle,
      target: e.target,
      targetHandle: e.targetHandle,
    };
  });
  return { nodes, edges };
}

const STORAGE_KEY = "chip-sandbox-v1";

function restore(): Snapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return deserialize(JSON.parse(raw));
  } catch {
    /* storage unavailable or corrupt: start empty */
  }
  return { nodes: [], edges: [] };
}

const run = (nodes: GateNode[], edges: Edge[]): SimResult => simulate(toCircuit(nodes, edges));

const initial = restore();

export const useStore = create<State>((set, get) => {
  /** Record the current state so the next change can be undone. */
  const push = () => {
    const { nodes, edges, past } = get();
    set({ past: [...past, { nodes, edges }].slice(-MAX_HISTORY), future: [] });
  };

  return {
  nodes: initial.nodes,
  edges: initial.edges,
  sim: run(initial.nodes, initial.edges),
  past: [],
  future: [],

  checkpoint: push,

  onNodesChange: (changes) => {
    const removed = new Set(changes.flatMap((c) => (c.type === "remove" ? [c.id] : [])));
    if (removed.size) {
      // Delete attached wires in the same step so undo restores everything at once.
      push();
      const nodes = applyNodeChanges(changes, get().nodes);
      const edges = get().edges.filter((e) => !removed.has(e.source) && !removed.has(e.target));
      set({ nodes, edges, sim: run(nodes, edges) });
      return;
    }
    set({ nodes: applyNodeChanges(changes, get().nodes) });
  },

  onEdgesChange: (changes) => {
    const existing = new Set(get().edges.map((e) => e.id));
    if (changes.some((c) => c.type === "remove" && existing.has(c.id))) push();
    const edges = applyEdgeChanges(changes, get().edges);
    set({ edges, sim: run(get().nodes, edges) });
  },

  onConnect: (conn) => {
    push();
    const edges = addEdge({ ...conn, type: "default" }, get().edges);
    set({ edges, sim: run(get().nodes, edges) });
  },

  // One driver per input pin, and no wiring a component to itself.
  isValidConnection: (c) =>
    c.source !== c.target &&
    !get().edges.some((e) => e.target === c.target && e.targetHandle === c.targetHandle),

  addNode: (type) => {
    push();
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

  load: (nodes, edges) => {
    push();
    set({ nodes, edges, sim: run(nodes, edges) });
  },
  clear: () => {
    push();
    set({ nodes: [], edges: [], sim: run([], []) });
  },

  undo: () => {
    const { past, future, nodes, edges } = get();
    const prev = past[past.length - 1];
    if (!prev) return;
    set({
      nodes: prev.nodes,
      edges: prev.edges,
      sim: run(prev.nodes, prev.edges),
      past: past.slice(0, -1),
      future: [...future, { nodes, edges }],
    });
  },

  redo: () => {
    const { past, future, nodes, edges } = get();
    const next = future[future.length - 1];
    if (!next) return;
    set({
      nodes: next.nodes,
      edges: next.edges,
      sim: run(next.nodes, next.edges),
      past: [...past, { nodes, edges }],
      future: future.slice(0, -1),
    });
  },
  };
});

// Autosave the circuit (not the undo history) whenever the graph changes.
let lastSaved = { nodes: initial.nodes, edges: initial.edges };
useStore.subscribe((s) => {
  if (s.nodes === lastSaved.nodes && s.edges === lastSaved.edges) return;
  lastSaved = { nodes: s.nodes, edges: s.edges };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize(s.nodes, s.edges)));
  } catch {
    /* storage unavailable: ignore */
  }
});
