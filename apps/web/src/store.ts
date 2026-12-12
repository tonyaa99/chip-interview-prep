import { track } from "./analytics";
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
import {
  getComponentDef,
  staticTiming,
  step,
  type TimingReport,
  type Circuit,
  type Logic4,
  type SeqStates,
  type SimResult,
} from "@chip/engine";
import { getChallenge, type GradeResult } from "@chip/challenges";
import { create } from "zustand";

export type GateData = {
  type: string;
  value?: 0 | 1;
  /** Propagation delay override (clock-to-Q for flops). Unset = the default. */
  delay?: number;
  /** INPUT/CLOCK arrival time for static timing. Unset = 0. */
  arrival?: number;
} & Record<string, unknown>;
export type GateNode = Node<GateData, "gate">;

/** Components that are driven by the user (a switch or a clock) and carry a 0/1 value. */
export const hasValue = (type: string): boolean => type === "INPUT" || type === "CLOCK";
const isSequential = (type: string): boolean => getComponentDef(type)?.kind === "seq";

/** Compile the editor graph into an engine netlist (the editor graph is only a view). */
export function toCircuit(nodes: GateNode[], edges: Edge[]): Circuit {
  return {
    components: nodes.map((n) => {
      const params: Record<string, number> = {};
      if (hasValue(n.data.type)) params.value = n.data.value ?? 0;
      if (n.data.delay !== undefined) params.delay = n.data.delay;
      if (n.data.arrival !== undefined) params.arrival = n.data.arrival;
      return { id: n.id, type: n.data.type, ...(Object.keys(params).length ? { params } : {}) };
    }),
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

// ---- Waveform trace: one sample per change, keyed by signal name ----

export type Sample = Record<string, Logic4>;
const MAX_SAMPLES = 200;

/** Group order so the waveform reads clock, inputs, state, outputs. */
const signalRank = (type: string): number =>
  type === "CLOCK" ? 0 : type === "INPUT" ? 1 : isSequential(type) ? 2 : type === "OUTPUT" ? 3 : 9;

function sampleOf(nodes: GateNode[], sim: SimResult): Sample {
  const out: Sample = {};
  const ordered = [...nodes].sort(
    (a, b) => signalRank(a.data.type) - signalRank(b.data.type) || a.id.localeCompare(b.id),
  );
  for (const n of ordered) {
    const t = n.data.type;
    if (hasValue(t)) out[n.id] = sim.values[`${n.id}.y`] ?? "X";
    else if (isSequential(t)) out[`${n.id}.q`] = sim.values[`${n.id}.q`] ?? "X";
    else if (t === "OUTPUT") out[n.id] = sim.values[`${n.id}.a`] ?? "X";
  }
  return out;
}

const sameSample = (a: Sample | undefined, b: Sample): boolean => {
  if (!a) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
};

interface Snapshot {
  nodes: GateNode[];
  edges: Edge[];
}

interface State {
  nodes: GateNode[];
  edges: Edge[];
  sim: SimResult;
  /** Stored state of flip-flops and latches. */
  seq: SeqStates;
  trace: Sample[];
  /** Static timing of the current circuit (null if it has a combinational loop). */
  timing: TimingReport | null;
  /** Clock period for slack calculation, or null for none. */
  period: number | null;
  setPeriod: (period: number | null) => void;
  /** Set (or clear with undefined) a component's propagation delay or input arrival time. */
  setNodeParam: (id: string, key: "delay" | "arrival", value: number | undefined) => void;
  onNodesChange: (c: NodeChange<GateNode>[]) => void;
  onEdgesChange: (c: EdgeChange[]) => void;
  onConnect: (c: Connection) => void;
  isValidConnection: (c: Connection | Edge) => boolean;
  /** Add a part. Without a position it lands in a staggered default spot; with one it is snapped to the grid. */
  addNode: (type: string, position?: { x: number; y: number }) => void;
  /** Incremented whenever a whole circuit is swapped in (load, challenge, clear) so the canvas can re-fit the view. */
  layoutVersion: number;
  /** In-memory clipboard for copy/paste (not the system clipboard). */
  clipboard: { nodes: GateNode[]; edges: Edge[] } | null;
  /** How many times the current clipboard was pasted, so repeated pastes cascade instead of stacking. */
  pasteCount: number;
  /** Copy the selected parts and the wires between them. Returns how many parts were copied. */
  copySelection: () => number;
  /** Paste the clipboard as new, selected parts. Returns how many were pasted (0 if nothing was allowed). */
  paste: () => number;
  /** Copy then paste the selection in one step. */
  duplicateSelection: () => number;
  selectAll: () => void;
  /** Flip an INPUT or CLOCK between 0 and 1. */
  toggleInput: (id: string) => void;
  /** Flip every CLOCK (one half-period). */
  tickClock: () => void;
  /** Return flip-flops/latches to power-up state and clear the waveform. */
  resetSim: () => void;
  clearTrace: () => void;
  load: (nodes: GateNode[], edges: Edge[]) => void;
  clear: () => void;
  past: Snapshot[];
  future: Snapshot[];
  /** Call before a drag starts so moving a node is one undo step. */
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  mode: Mode;
  challengeId: string | null;
  /** The interview being taken (interview mode only). */
  interviewId: string | null;
  /** Parts the palette offers and paste allows. null = everything. Set by a challenge level or an interview step. */
  allowedTypes: string[] | null;
  /** Switch to the Interview section with an empty whiteboard (no interview open yet). */
  enterInterview: () => void;
  /** Put a circuit on the interview whiteboard. Clears undo history and re-fits the view. */
  loadForInterview: (
    nodes: GateNode[],
    edges: Edge[],
    opts: { interviewId: string; allowedTypes: string[] | null; period: number | null },
  ) => void;
  /** Reload an interview's last whiteboard from storage. Returns false if nothing was saved. */
  restoreInterviewBoard: (id: string, opts: { allowedTypes: string[] | null; period: number | null }) => boolean;
  progress: Record<string, LevelProgress>;
  enterSandbox: () => void;
  enterChallenge: (id: string) => void;
  /** Discard the player's work on the current challenge and reload its starting circuit. */
  resetChallenge: () => void;
  /** Persist a graded attempt (only passing results change progress). */
  recordResult: (id: string, result: GradeResult) => void;
}

const MAX_HISTORY = 100;
const GRID = 16;
const snap = (v: number): number => Math.round(v / GRID) * GRID;
const PASTE_OFFSET = 24;

// ---- Save / load (JSON file + localStorage autosave) ----

const FORMAT_VERSION = 1;

export interface SavedCircuit {
  version: number;
  nodes: { id: string; type: string; x: number; y: number; value?: 0 | 1; delay?: number; arrival?: number }[];
  edges: { source: string; sourceHandle: string; target: string; targetHandle: string }[];
}

/** A usable timing value from untrusted JSON: a finite number >= 0, otherwise ignored. */
const timingValue = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;

export function serialize(nodes: GateNode[], edges: Edge[]): SavedCircuit {
  return {
    version: FORMAT_VERSION,
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.data.type,
      x: Math.round(n.position.x),
      y: Math.round(n.position.y),
      ...(hasValue(n.data.type) ? { value: n.data.value ?? 0 } : {}),
      ...(n.data.delay !== undefined ? { delay: n.data.delay } : {}),
      ...(n.data.arrival !== undefined ? { arrival: n.data.arrival } : {}),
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
      data: {
        type: n.type,
        ...(hasValue(n.type) ? { value: n.value === 1 ? (1 as const) : (0 as const) } : {}),
        ...(timingValue(n.delay) !== undefined ? { delay: timingValue(n.delay)! } : {}),
        ...(timingValue(n.arrival) !== undefined ? { arrival: timingValue(n.arrival)! } : {}),
      },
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
const PROGRESS_KEY = "chip-progress-v1";

export type Mode = "sandbox" | "challenge" | "interview";
export interface LevelProgress {
  passed: boolean;
  rating: "solved" | "optimal";
  /** Fewest gates used in a passing solution. */
  bestGates: number;
}

/** Each sandbox and each challenge keeps its own autosaved circuit. */
const storageKey = (mode: Mode, id: string | null): string =>
  mode === "challenge" && id
    ? `chip-challenge-${id}-v1`
    : mode === "interview" && id
      ? `chip-interview-board-${id}-v1`
      : STORAGE_KEY;

function restoreFrom(key: string): Snapshot | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return deserialize(JSON.parse(raw));
  } catch {
    /* storage unavailable or corrupt: fall back */
  }
  return null;
}

function loadProgress(): Record<string, LevelProgress> {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) return JSON.parse(raw) as Record<string, LevelProgress>;
  } catch {
    /* ignore */
  }
  return {};
}

const initial = restoreFrom(STORAGE_KEY) ?? { nodes: [], edges: [] };
const initialStep = step(toCircuit(initial.nodes, initial.edges));

export const useStore = create<State>((set, get) => {
  /** Record the current state so the next change can be undone. */
  const push = () => {
    const { nodes, edges, past } = get();
    set({ past: [...past, { nodes, edges }].slice(-MAX_HISTORY), future: [] });
  };

  /** Re-simulate after an edit, carrying flip-flop state forward (or from power-up if `fresh`). */
  const settle = (nodes: GateNode[], edges: Edge[], fresh = false) => {
    const circuit = toCircuit(nodes, edges);
    const { result, states } = step(circuit, {}, fresh ? {} : get().seq);
    const sample = sampleOf(nodes, result);
    const trace = get().trace;
    return {
      nodes,
      edges,
      sim: result,
      seq: states,
      timing: staticTiming(circuit, get().period !== null ? { period: get().period! } : {}),
      trace: sameSample(trace[trace.length - 1], sample) ? trace : [...trace, sample].slice(-MAX_SAMPLES),
    };
  };

  return {
    nodes: initial.nodes,
    edges: initial.edges,
    sim: initialStep.result,
    seq: initialStep.states,
    timing: staticTiming(toCircuit(initial.nodes, initial.edges)),
    period: null,
    trace: [sampleOf(initial.nodes, initialStep.result)],
    past: [],
    future: [],
    setPeriod: (period) => {
      const { nodes, edges } = get();
      set({ period, timing: staticTiming(toCircuit(nodes, edges), period !== null ? { period } : {}) });
    },
    setNodeParam: (id, key, value) => {
      push();
      const nodes = get().nodes.map((n) => {
        if (n.id !== id) return n;
        const { [key]: _old, ...rest } = n.data;
        return { ...n, data: value === undefined ? rest : { ...rest, [key]: value } } as GateNode;
      });
      set(settle(nodes, get().edges));
    },
    mode: "sandbox" as Mode,
    challengeId: null,
    interviewId: null,
    allowedTypes: null,
    progress: loadProgress(),
    layoutVersion: 0,
    clipboard: null,
    pasteCount: 0,

    enterSandbox: () => {
      const snap = restoreFrom(STORAGE_KEY) ?? { nodes: [], edges: [] };
      set({ period: null });
      set({ mode: "sandbox", challengeId: null, interviewId: null, allowedTypes: null, past: [], future: [], layoutVersion: get().layoutVersion + 1, ...settle(snap.nodes, snap.edges, true) });
      set({ trace: [sampleOf(get().nodes, get().sim)] });
    },

    enterChallenge: (id) => {
      const ch = getChallenge(id);
      if (!ch) return;
      track("challenge-start", { level: id });
      const snap = restoreFrom(storageKey("challenge", id)) ?? deserialize(ch.start);
      set({ period: ch.period ?? null }); // so the Timing panel shows the level's real slack
      set({ mode: "challenge", challengeId: id, interviewId: null, allowedTypes: ch.allowedTypes, past: [], future: [], layoutVersion: get().layoutVersion + 1, ...settle(snap.nodes, snap.edges, true) });
      set({ trace: [sampleOf(get().nodes, get().sim)] });
    },

    enterInterview: () => {
      set({ period: null });
      set({
        mode: "interview",
        challengeId: null,
        interviewId: null,
        allowedTypes: null,
        past: [],
        future: [],
        layoutVersion: get().layoutVersion + 1,
        ...settle([], [], true),
      });
      set({ trace: [sampleOf(get().nodes, get().sim)] });
    },

    loadForInterview: (nodes, edges, opts) => {
      set({ period: opts.period }); // before settling, so slack is computed for this period
      set({
        mode: "interview",
        challengeId: null,
        interviewId: opts.interviewId,
        allowedTypes: opts.allowedTypes,
        past: [],
        future: [],
        layoutVersion: get().layoutVersion + 1,
        ...settle(nodes, edges, true),
      });
      set({ trace: [sampleOf(get().nodes, get().sim)] });
    },

    restoreInterviewBoard: (id, opts) => {
      const snap = restoreFrom(storageKey("interview", id));
      if (!snap) return false;
      get().loadForInterview(snap.nodes, snap.edges, { interviewId: id, ...opts });
      return true;
    },

    resetChallenge: () => {
      const ch = get().challengeId ? getChallenge(get().challengeId!) : undefined;
      if (!ch) return;
      const snap = deserialize(ch.start);
      push();
      set({ layoutVersion: get().layoutVersion + 1, ...settle(snap.nodes, snap.edges, true) });
    },

    recordResult: (id, result) => {
      if (!result.passed || !result.rating) return;
      const prev = get().progress[id];
      const better: LevelProgress = {
        passed: true,
        rating: prev?.rating === "optimal" || result.rating === "optimal" ? "optimal" : "solved",
        bestGates: prev ? Math.min(prev.bestGates, result.gateCount) : result.gateCount,
      };
      const progress = { ...get().progress, [id]: better };
      set({ progress });
      try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
      } catch {
        /* storage unavailable: progress lasts for this session only */
      }
    },

    checkpoint: push,

    onNodesChange: (changes) => {
      const removed = new Set(changes.flatMap((c) => (c.type === "remove" ? [c.id] : [])));
      if (removed.size) {
        // Delete attached wires in the same step so undo restores everything at once.
        push();
        const nodes = applyNodeChanges(changes, get().nodes);
        const edges = get().edges.filter((e) => !removed.has(e.source) && !removed.has(e.target));
        set(settle(nodes, edges));
        return;
      }
      set({ nodes: applyNodeChanges(changes, get().nodes) });
    },

    onEdgesChange: (changes) => {
      const existing = new Set(get().edges.map((e) => e.id));
      if (changes.some((c) => c.type === "remove" && existing.has(c.id))) push();
      set(settle(get().nodes, applyEdgeChanges(changes, get().edges)));
    },

    onConnect: (conn) => {
      push();
      set(settle(get().nodes, addEdge({ ...conn, type: "routed" }, get().edges)));
    },

    // One driver per input pin, and no wiring a component to itself.
    isValidConnection: (c) =>
      c.source !== c.target &&
      !get().edges.some((e) => e.target === c.target && e.targetHandle === c.targetHandle),

    addNode: (type, position) => {
      push();
      const { nodes, edges } = get();
      const n = nodes.length;
      const node: GateNode = {
        id: nextId(type, nodes),
        type: "gate",
        position: position
          ? { x: snap(position.x), y: snap(position.y) }
          : { x: 120 + (n % 5) * 40, y: 80 + (n % 7) * 50 },
        data: hasValue(type) ? { type, value: 0 } : { type },
        selected: true,
      };
      // The new part is the selection, so it is easy to see where it landed.
      set(settle([...nodes.map((x) => (x.selected ? { ...x, selected: false } : x)), node], edges));
    },

    copySelection: () => {
      const { nodes, edges } = get();
      const picked = nodes.filter((n) => n.selected);
      if (picked.length === 0) return 0;
      const ids = new Set(picked.map((n) => n.id));
      set({
        clipboard: {
          nodes: picked.map((n) => ({ ...n, selected: false })),
          edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
        },
        pasteCount: 0,
      });
      return picked.length;
    },

    paste: () => {
      const { clipboard, nodes, edges, allowedTypes, pasteCount } = get();
      if (!clipboard) return 0;
      // In a challenge or an interview step only the allowed parts may be added (no extra INPUT/OUTPUT/CLOCK).
      const allowed = allowedTypes ?? undefined;
      const usable = clipboard.nodes.filter((n) => !allowed || allowed.includes(n.data.type));
      if (usable.length === 0) return 0;

      push();
      const k = pasteCount + 1;
      const working: GateNode[] = [...nodes];
      const idMap = new Map<string, string>();
      for (const n of usable) {
        const id = nextId(n.data.type, working);
        idMap.set(n.id, id);
        working.push({
          ...n,
          id,
          position: { x: n.position.x + PASTE_OFFSET * k, y: n.position.y + PASTE_OFFSET * k },
          selected: true,
        });
      }
      const pasted = working.slice(nodes.length);
      const newEdges: Edge[] = clipboard.edges.flatMap((e) => {
        const source = idMap.get(e.source);
        const target = idMap.get(e.target);
        if (!source || !target) return []; // an end of this wire was not pasted
        return [{ ...e, id: `${source}.${e.sourceHandle}-${target}.${e.targetHandle}`, source, target, selected: false }];
      });
      set({
        pasteCount: k,
        ...settle([...nodes.map((x) => (x.selected ? { ...x, selected: false } : x)), ...pasted], [...edges, ...newEdges]),
      });
      return pasted.length;
    },

    duplicateSelection: () => (get().copySelection() === 0 ? 0 : get().paste()),

    selectAll: () => set({ nodes: get().nodes.map((n) => (n.selected ? n : { ...n, selected: true })) }),

    toggleInput: (id) => {
      const nodes = get().nodes.map((n) =>
        n.id === id && hasValue(n.data.type)
          ? ({ ...n, data: { ...n.data, value: n.data.value === 1 ? 0 : 1 } } as GateNode)
          : n,
      );
      set(settle(nodes, get().edges));
    },

    tickClock: () => {
      const nodes = get().nodes.map((n) =>
        n.data.type === "CLOCK"
          ? ({ ...n, data: { ...n.data, value: n.data.value === 1 ? 0 : 1 } } as GateNode)
          : n,
      );
      set(settle(nodes, get().edges));
    },

    resetSim: () => {
      const { nodes, edges } = get();
      set({ ...settle(nodes, edges, true), trace: [] });
      const s = get();
      set({ trace: [sampleOf(s.nodes, s.sim)] });
    },

    clearTrace: () => set({ trace: [sampleOf(get().nodes, get().sim)] }),

    load: (nodes, edges) => {
      push();
      set({ layoutVersion: get().layoutVersion + 1, ...settle(nodes, edges, true), trace: [] });
      const s = get();
      set({ trace: [sampleOf(s.nodes, s.sim)] });
    },

    clear: () => {
      push();
      set({ layoutVersion: get().layoutVersion + 1, ...settle([], [], true), trace: [] });
    },

    undo: () => {
      const { past, future, nodes, edges } = get();
      const prev = past[past.length - 1];
      if (!prev) return;
      set({
        ...settle(prev.nodes, prev.edges),
        past: past.slice(0, -1),
        future: [...future, { nodes, edges }],
      });
    },

    redo: () => {
      const { past, future, nodes, edges } = get();
      const next = future[future.length - 1];
      if (!next) return;
      set({
        ...settle(next.nodes, next.edges),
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
  const id = s.mode === "interview" ? s.interviewId : s.challengeId;
  if (s.mode !== "sandbox" && !id) return; // the interview picker has no board; don't clobber the sandbox save
  try {
    localStorage.setItem(storageKey(s.mode, id), JSON.stringify(serialize(s.nodes, s.edges)));
  } catch {
    /* storage unavailable: ignore */
  }
});
