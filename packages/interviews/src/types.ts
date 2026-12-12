import type { Challenge, Role, StartCircuit } from "@chip/challenges";

// ---------------------------------------------------------------------------
// Answer checking
// ---------------------------------------------------------------------------

/** One idea an answer should contain. */
export interface Concept {
  id: string;
  /** Short name, shown in the scorecard (e.g. "edge-triggered"). */
  label: string;
  /** Regex sources, matched case-insensitively. The concept is covered if ANY of them matches. */
  patterns: string[];
  /** Required concepts must all be covered for the answer to pass. Default true. */
  required?: boolean;
  /** What the interviewer says to nudge you toward this idea when it is missing. */
  hint: string;
}

/** A number the answer must state (digits, "2^3", fractions or number words are all understood). */
export interface NumberCheck {
  label: string;
  value: number;
  /** Allowed absolute difference. Default 0.0001. */
  tolerance?: number;
  hint: string;
}

/** A common wrong belief. If it appears the answer fails, even when the right words are also present. */
export interface Misconception {
  id: string;
  patterns: string[];
  /** The interviewer's pushback. */
  reply: string;
}

export interface Rubric {
  concepts: Concept[];
  numbers?: NumberCheck[];
  misconceptions?: Misconception[];
  /** Answers shorter than this many words never pass. Default 4. */
  minWords?: number;
}

export interface AnswerGrade {
  passed: boolean;
  /** Ids of every concept (required or not) found in the answer. */
  covered: string[];
  /** Required concepts that were not found, in rubric order. */
  missing: Concept[];
  /** Numbers that were required but not stated. */
  missingNumbers: NumberCheck[];
  /** Labels of optional concepts the answer also covered. */
  bonus: string[];
  misconception?: Misconception;
  tooShort: boolean;
  /** Share (0 to 1) of required ideas and numbers that were present. */
  progress: number;
}

// ---------------------------------------------------------------------------
// Interview content
// ---------------------------------------------------------------------------

/** An interviewer line. `{ action }` is something the interviewer DOES (shown in italics), not says. */
export type Line = string | { action: string };

/** A change the interviewer makes to the whiteboard circuit, keyed by stable component ids. */
export type CircuitChange =
  /** Wipe the board and load this circuit. */
  | { op: "replace"; start: StartCircuit }
  /** Set a timing value on an INPUT/CLOCK (`arrival`) or any part (`delay`). */
  | { op: "setParam"; id: string; key: "arrival" | "delay"; value: number }
  /** Set (or clear with null) the clock period used for slack. */
  | { op: "setPeriod"; value: number | null }
  /** Add parts and wires to the player's own circuit ("I'm adding a second flip-flop..."). Ids already on the board are skipped. */
  | { op: "add"; nodes: StartCircuit["nodes"]; edges: StartCircuit["edges"] };

/** What a build step grades the player's circuit against. */
export type BuildSpec =
  /** Reuse an existing challenge level (its start circuit, goal and constraints). */
  | { challengeId: string }
  /** A step-specific challenge. */
  | { spec: Challenge };

interface StepBase {
  id: string;
  /** What the interviewer says when this step begins. */
  say: Line[];
  /**
   * Changes to the whiteboard when the step begins. Applied in order to whatever is on the board
   * (normally the player's own circuit, which is what makes the question feel continuous).
   * A build step with `challengeId` and no `board` loads that level's start circuit.
   */
  board?: CircuitChange[];
  /** Nudges, one per Hint press, in order. */
  hints: string[];
  /** The interviewer's reaction when the step is passed. */
  onPass: Line[];
  /** The full answer, shown if the player gives up or runs out of tries. */
  model: string;
  /** One or two sentences for the scorecard: what this step was testing. */
  teaches: string;
  /** Level to point at in "what to review". */
  reviewChallengeId?: string;
}

/** The player types an answer. */
export interface ExplainStep extends StepBase {
  kind: "explain";
  rubric: Rubric;
}

/** The player builds or changes the circuit. */
export interface BuildStep extends StepBase {
  kind: "build";
  build: BuildSpec;
  /** If present, the player may describe the approach in words instead (partial credit). */
  describe?: Rubric;
  /**
   * A working circuit for this step. If the player misses or skips the step, the interviewer puts it
   * on the whiteboard so later steps that build on the circuit can still carry on.
   */
  solution?: StartCircuit;
}

export type Step = ExplainStep | BuildStep;

export interface Interview {
  id: string;
  title: string;
  role: Role;
  difficulty: 1 | 2 | 3;
  /** One sentence for the picker. */
  blurb: string;
  /** Opening lines before the first question. */
  intro: Line[];
  steps: Step[];
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

export type Outcome = "clean" | "retry" | "described" | "missed" | "skipped";

export interface StepResult {
  stepId: string;
  outcome: Outcome;
  score: number;
  attempts: number;
  hintsUsed: number;
}

/** One line of the conversation. */
export interface Entry {
  who: "interviewer" | "you" | "action";
  text: string;
}
