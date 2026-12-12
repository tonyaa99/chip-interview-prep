import type { StartCircuit } from "@chip/challenges";
import type { CircuitChange } from "./types";

/** The whiteboard circuit (same JSON shape as a save file) and the clock period used for slack. */
export interface BoardState {
  circuit: StartCircuit | null;
  /** undefined = nothing has set it; null = explicitly cleared. */
  period: number | null | undefined;
}

const clone = (c: StartCircuit): StartCircuit => ({
  version: 1,
  nodes: c.nodes.map((n) => ({ ...n })),
  edges: c.edges.map((e) => ({ ...e })),
});

/**
 * Apply the interviewer's changes in order. Pure: returns a new state. Changes name parts by id, so
 * they keep working on whatever circuit the player built; a `setParam` for an id that is not on the
 * board is skipped rather than failing the interview.
 */
export function applyBoardChanges(state: BoardState, changes: CircuitChange[]): BoardState {
  let circuit = state.circuit ? clone(state.circuit) : null;
  let period = state.period;
  for (const ch of changes) {
    if (ch.op === "replace") {
      circuit = clone(ch.start);
    } else if (ch.op === "setPeriod") {
      period = ch.value;
    } else if (ch.op === "add") {
      const base = circuit ?? { version: 1 as const, nodes: [], edges: [] };
      const have = new Set(base.nodes.map((n) => n.id));
      const haveEdge = new Set(base.edges.map((e) => `${e.source}.${e.sourceHandle}>${e.target}.${e.targetHandle}`));
      circuit = {
        version: 1,
        nodes: [...base.nodes, ...ch.nodes.filter((n) => !have.has(n.id)).map((n) => ({ ...n }))],
        edges: [
          ...base.edges,
          ...ch.edges.filter((e) => !haveEdge.has(`${e.source}.${e.sourceHandle}>${e.target}.${e.targetHandle}`)).map((e) => ({ ...e })),
        ],
      };
    } else if (circuit) {
      const node = circuit.nodes.find((n) => n.id === ch.id);
      if (node) node[ch.key] = ch.value;
    }
  }
  return { circuit, period };
}
