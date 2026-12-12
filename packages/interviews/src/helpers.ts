import type { StartCircuit } from "@chip/challenges";
import type { Circuit } from "@chip/engine";

type Node = StartCircuit["nodes"][number];
type Edge = StartCircuit["edges"][number];

/** A whiteboard part: id, type, position and optional input value / timing. */
export const part = (
  id: string,
  type: string,
  x: number,
  y: number,
  extra: { value?: 0 | 1; delay?: number; arrival?: number } = {},
): Node => ({ id, type, x, y, ...extra });

/** A wire from an output pin to an input pin. */
export const wire = (source: string, sourceHandle: string, target: string, targetHandle: string): Edge => ({
  source,
  sourceHandle,
  target,
  targetHandle,
});

/** A whiteboard circuit in the same JSON shape as a save file. */
export const board = (nodes: Node[], edges: Edge[]): StartCircuit => ({ version: 1, nodes, edges });

/** The engine netlist for a whiteboard circuit (for grading references). */
export function circuitOf(s: StartCircuit): Circuit {
  return {
    components: s.nodes.map((n) => {
      const params: Record<string, number> = {};
      if (n.type === "INPUT" || n.type === "CLOCK") params.value = n.value ?? 0;
      if (n.delay !== undefined) params.delay = n.delay;
      if (n.arrival !== undefined) params.arrival = n.arrival;
      return { id: n.id, type: n.type, ...(Object.keys(params).length ? { params } : {}) };
    }),
    wires: s.edges.map((e) => ({
      from: { comp: e.source, pin: e.sourceHandle },
      to: { comp: e.target, pin: e.targetHandle },
    })),
  };
}
