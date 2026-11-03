import type { Circuit } from "@chip/engine";

export type Role = "logic-design" | "verification" | "post-silicon" | "physical";
export type ChallengeKind = "implement" | "optimize" | "debug";

/**
 * Starting circuit including editor layout. Same JSON shape as the web app's save file
 * (`version: 1`), so the editor can load it directly.
 */
export interface StartCircuit {
  version: 1;
  nodes: { id: string; type: string; x: number; y: number; value?: 0 | 1 }[];
  edges: { source: string; sourceHandle: string; target: string; targetHandle: string }[];
}

export type Goal =
  /** Output(s) must match this table for every listed input row (rows should cover all inputs). */
  | { kind: "truthTable"; rows: { in: Record<string, 0 | 1>; out: Record<string, 0 | 1> }[] }
  /** Must be functionally identical to a reference circuit (same INPUT/OUTPUT ids). */
  | { kind: "equivalent"; reference: Circuit };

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
