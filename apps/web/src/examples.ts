import type { Edge } from "@xyflow/react";
import type { GateNode } from "./store";

export interface Example {
  id: string;
  label: string;
  build: () => { nodes: GateNode[]; edges: Edge[] };
}

const node = (id: string, type: string, x: number, y: number, extra: Record<string, unknown> = {}): GateNode => ({
  id,
  type: "gate",
  position: { x, y },
  data: { type, ...extra },
});

const wire = (source: string, sourceHandle: string, target: string, targetHandle: string): Edge => ({
  id: `${source}.${sourceHandle}-${target}.${targetHandle}`,
  source,
  sourceHandle,
  target,
  targetHandle,
});

/** SUM = A xor B, CARRY = A and B. */
function halfAdder() {
  return {
    nodes: [
      node("A", "INPUT", 40, 60, { value: 0 }),
      node("B", "INPUT", 40, 200, { value: 0 }),
      node("XOR1", "XOR", 260, 60),
      node("AND1", "AND", 260, 200),
      node("SUM", "OUTPUT", 480, 70),
      node("CARRY", "OUTPUT", 480, 210),
    ],
    edges: [
      wire("A", "y", "XOR1", "a"), wire("B", "y", "XOR1", "b"),
      wire("A", "y", "AND1", "a"), wire("B", "y", "AND1", "b"),
      wire("XOR1", "y", "SUM", "a"), wire("AND1", "y", "CARRY", "a"),
    ],
  };
}

/** Toggle flip-flop: D = NOT Q, so Q flips every rising edge (clock divide-by-2). Pulse RST first. */
function toggleFlop() {
  return {
    nodes: [
      node("CLOCK1", "CLOCK", 40, 60, { value: 0 }),
      node("RST", "INPUT", 40, 220, { value: 0 }),
      node("NOT1", "NOT", 300, 250),
      node("DFF1", "DFF", 300, 60),
      node("Q", "OUTPUT", 520, 80),
    ],
    edges: [
      wire("CLOCK1", "y", "DFF1", "clk"), wire("RST", "y", "DFF1", "rst"),
      wire("DFF1", "q", "NOT1", "a"), wire("NOT1", "y", "DFF1", "d"), wire("DFF1", "q", "Q", "a"),
    ],
  };
}

export const EXAMPLES: Example[] = [
  { id: "half-adder", label: "Half adder", build: halfAdder },
  { id: "toggle-flop", label: "Toggle flop (÷2). Pulse RST first", build: toggleFlop },
];
