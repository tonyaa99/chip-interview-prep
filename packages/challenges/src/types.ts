import type { Circuit } from "@chip/engine";

export type Role = "logic-design" | "verification" | "post-silicon" | "physical";
export type ChallengeKind = "implement" | "optimize" | "debug";

/**
 * Starting circuit including editor layout. Same JSON shape as the web app's save file
 * (`version: 1`), so the editor can load it directly.
 */
export interface StartCircuit {
  version: 1;
  nodes: {
    id: string;
    type: string;
    x: number;
    y: number;
    value?: 0 | 1;
    /** Propagation delay override (gates) or clock-to-Q (flops). */
    delay?: number;
    /** INPUT/CLOCK arrival time for static timing. The grader takes arrivals from here, not from the player's circuit. */
    arrival?: number;
  }[];
  edges: { source: string; sourceHandle: string; target: string; targetHandle: string }[];
}

export type Goal =
  /** Output(s) must match this table for every listed input row (rows should cover all inputs). */
  | { kind: "truthTable"; rows: { in: Record<string, 0 | 1>; out: Record<string, 0 | 1> }[] }
  /** Must be functionally identical to a reference circuit (same INPUT/OUTPUT ids). */
  | { kind: "equivalent"; reference: Circuit }
  /**
   * Like "equivalent" but for circuits with flip-flops: the next-state logic and outputs must match
   * for every input and stored-bit combination. The flip-flops in the reference are part of the interface.
   */
  | { kind: "equivalentNextState"; reference: Circuit }
  /**
   * For state machines: same moves as the reference from every state the reference can reach from
   * reset. Unused states may differ, so a design can change how it recovers from them.
   * Needs `fsm` on the challenge to know the state-bit order and reset state.
   */
  | { kind: "fsmBehavior"; reference: Circuit };

/** One block of a worked explanation. `mono` renders in a monospace font (tables, K-maps, diagrams). */
export interface ExplanationSection {
  title: string;
  body: string;
  mono?: boolean;
}

export interface Challenge {
  id: string;
  title: string;
  kind: ChallengeKind;
  roles: Role[];
  difficulty: 1 | 2 | 3;
  prompt: string;
  start: StartCircuit;
  goal: Goal;
  /** Logic components the player may use (INPUT/OUTPUT are provided by the start circuit). */
  allowedTypes: string[];
  maxGates?: number;
  maxDepth?: number;
  /**
   * State-machine checks (the circuit's flip-flops are the state). States are written as bits in
   * `order`, e.g. "10" for F1=1, F0=0.
   */
  fsm?: {
    /** Flip-flop ids from most to least significant bit. */
    order: string[];
    /** Reset state as bits. Default: all zeros. */
    reset?: string;
    /** Every state reachable from reset must be able to get back to it (no dead ends or trap loops). */
    noTraps?: boolean;
    /** Every state, including unused ones, must be able to reach the reset state (no lock-ups). */
    allRecover?: boolean;
  };
  /**
   * Clock period the circuit must meet: every path into a flip-flop must arrive at least `setup`
   * before the period ends (static timing, using clock-to-Q and setup defaults).
   */
  period?: number;
  /** Longest input-to-output delay allowed (static timing, using the start circuit's input arrival times). */
  maxDelay?: number;
  /**
   * No OUTPUT may glitch (timed simulation with the default gate delays). Either a list of
   * specific transitions, each run from `initial` with `change` applied at t = 0, or
   * "single-input-changes": every transition of one input with the others held at every
   * combination, which is the standard definition of hazard-free logic.
   */
  glitchFree?: "single-input-changes" | { label: string; initial: Record<string, 0 | 1>; change: { id: string; value: 0 | 1 } }[];
  /** Gate count of a best-known solution; meeting it earns the "optimal" rating. */
  par?: number;
  hints: string[];
  /**
   * Worked solution: the math/theory for getting to the answer, plus alternative methods.
   * Attached in levels.ts from explanations.ts; a test requires one for every level.
   */
  explanation?: ExplanationSection[];
}

export interface Check {
  id: string;
  label: string;
  ok: boolean;
  detail?: string;
}

export interface GradeResult {
  passed: boolean;
  checks: Check[];
  gateCount: number;
  depth: number | null;
  rating?: "solved" | "optimal";
}
