import type { Logic4 } from "./logic4";
import type { Circuit, SeqStates } from "./netlist";
import { getComponentDef } from "./registry";
import { evaluate, validate } from "./sim";

/**
 * A finite state machine extracted from a circuit's flip-flops. State and input values are
 * integers whose bits follow `flops` / `inputs` (first entry = most significant bit).
 */
export interface Fsm {
  /** State bits, most significant first. */
  flops: string[];
  /** Free inputs (INPUT components, not the clock), most significant first. */
  inputs: string[];
  /** table[state][inputMask] = next state, or null when it is unknown (an X reached a data pin). */
  table: (number | null)[][];
}

export interface FsmOptions {
  /** Flip-flop ids from most to least significant bit. Default: sorted by id. */
  order?: string[];
  /** Largest allowed (flops + inputs). The table has 2^that many entries. Default 12. */
  maxVars?: number;
}

export type FsmResult = { fsm: Fsm } | { error: string };

/** "10" for state 2 of a 2-flop machine. */
export const stateLabel = (fsm: Fsm, s: number): string => s.toString(2).padStart(fsm.flops.length, "0");

/** Inverse of stateLabel. Returns null if `text` is not a valid state of this machine. */
export function parseState(fsm: Fsm, text: string): number | null {
  return new RegExp(`^[01]{${fsm.flops.length}}$`).test(text) ? parseInt(text, 2) : null;
}

/**
 * Build the state-transition table: for every combination of stored bits and input values,
 * settle the combinational logic and read what each flip-flop would capture (asynchronous
 * reset wins and captures 0). The clock is not modelled; each table entry is one clock edge.
 */
export function extractFsm(circuit: Circuit, opts: FsmOptions = {}): FsmResult {
  const error = validate(circuit).find((i) => i.level === "error");
  if (error) return { error: error.message };

  const seqs = circuit.components.filter((c) => getComponentDef(c.type)?.kind === "seq");
  if (seqs.length === 0) return { error: "No flip-flops: there is no state to analyze." };
  const bad = seqs.find((c) => c.type !== "DFF");
  if (bad) return { error: `State analysis supports D flip-flops, not ${bad.type} (${bad.id}).` };

  const ids = seqs.map((c) => c.id).sort();
  const flops = opts.order ?? ids;
  if (flops.length !== ids.length || !flops.every((f) => ids.includes(f)) || new Set(flops).size !== flops.length) {
    return { error: `State order must list every flip-flop exactly once: ${ids.join(", ")}` };
  }
  const inputs = circuit.components.filter((c) => c.type === "INPUT").map((c) => c.id).sort();
  const maxVars = opts.maxVars ?? 12;
  if (flops.length + inputs.length > maxVars) {
    return { error: `Too many state bits and inputs to enumerate (${flops.length} + ${inputs.length} > ${maxVars}).` };
  }

  const n = flops.length;
  const k = inputs.length;
  const params = new Map(circuit.components.map((c) => [c.id, c.params ?? {}]));
  const table: (number | null)[][] = [];

  for (let s = 0; s < 1 << n; s++) {
    const states: SeqStates = {};
    flops.forEach((f, i) => {
      const comp = circuit.components.find((c) => c.id === f)!;
      const def = getComponentDef(comp.type);
      if (def?.kind === "seq") {
        states[f] = { ...def.initialState(params.get(f) ?? {}), q: ((s >> (n - 1 - i)) & 1) as 0 | 1 };
      }
    });
    const row: (number | null)[] = [];
    for (let m = 0; m < 1 << k; m++) {
      const overrides: Record<string, Logic4> = {};
      inputs.forEach((id, i) => (overrides[id] = ((m >> (k - 1 - i)) & 1) as 0 | 1));
      const r = evaluate(circuit, overrides, states);
      if (r.loopComponents.length) {
        return { error: `Combinational loop through ${r.loopComponents.join(", ")}: cannot extract a state machine.` };
      }
      let next: number | null = 0;
      for (let i = 0; i < n; i++) {
        const f = flops[i]!;
        const rst = r.values[`${f}.rst`];
        const d = rst === 1 ? 0 : r.values[`${f}.d`];
        if (d !== 0 && d !== 1) {
          next = null;
          break;
        }
        next = (next << 1) | d;
      }
      row.push(next);
    }
    table.push(row);
  }
  return { fsm: { flops, inputs, table } };
}

export interface FsmEdge {
  from: number;
  /** null: unknown next state. */
  to: number | null;
  /** Input masks that cause this transition. */
  inputs: number[];
}

/** Group the table into one edge per (from, to) pair. */
export function fsmEdges(fsm: Fsm): FsmEdge[] {
  const out = new Map<string, FsmEdge>();
  fsm.table.forEach((row, from) =>
    row.forEach((to, mask) => {
      const key = `${from}>${to}`;
      const e = out.get(key) ?? { from, to, inputs: [] };
      e.inputs.push(mask);
      out.set(key, e);
    }),
  );
  return [...out.values()];
}

/**
 * Short text for a set of input masks: "any" if all of them, a product term like "E=1 G=0" if the
 * set is exactly that, else a list of input patterns. Machines with no inputs give "".
 */
export function describeInputs(fsm: Fsm, masks: number[]): string {
  const k = fsm.inputs.length;
  if (k === 0) return "";
  if (masks.length === 1 << k) return "any";
  const bit = (m: number, i: number) => (m >> (k - 1 - i)) & 1;
  const fixed = fsm.inputs.flatMap((_, i) => (masks.every((m) => bit(m, i) === bit(masks[0]!, i)) ? [i] : []));
  if (masks.length === 1 << (k - fixed.length)) {
    return fixed.map((i) => `${fsm.inputs[i]}=${bit(masks[0]!, i)}`).join(" ");
  }
  return `${fsm.inputs.join("")}=${masks.map((m) => m.toString(2).padStart(k, "0")).join(",")}`;
}

export interface FsmAnalysis {
  reset: number;
  /** States reachable from reset. */
  reachable: number[];
  /** States no input sequence reaches from reset. */
  unreachable: number[];
  /** Reachable states from which the reset state can never be reached again (dead ends and trap loops). */
  traps: number[];
  /** Unreachable states from which the reset state can never be reached (lock-ups if the machine ever lands there). */
  lockups: number[];
  /** Every state that can never get back to reset: traps and lock-ups together. */
  cannotReturn: number[];
  /** States whose every transition leads back to themselves. */
  absorbing: number[];
  /** States whose next state is unknown for some input. */
  unknown: number[];
}

/**
 * Reachability and trap analysis. "Can reach the reset state" is the notion of recovery: a machine
 * that can always get back to its idle/reset state has no dead ends. Which of these findings are
 * bugs depends on the design (a one-shot sequencer is allowed to end), so callers pick.
 */
export function analyzeFsm(fsm: Fsm, reset: number): FsmAnalysis {
  const n = fsm.table.length;
  const succ = fsm.table.map((row) => [...new Set(row.filter((x): x is number => x !== null))]);
  const pred: number[][] = Array.from({ length: n }, () => []);
  succ.forEach((tos, from) => tos.forEach((to) => pred[to]!.push(from)));

  const walk = (start: number, edges: number[][]): Set<number> => {
    const seen = new Set<number>([start]);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      for (const next of edges[queue[i]!]!) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    return seen;
  };

  const reach = walk(reset, succ); // forward from reset
  const canReturn = walk(reset, pred); // states that can get to reset
  const all = Array.from({ length: n }, (_, i) => i);
  const reachable = all.filter((s) => reach.has(s));
  const cannotReturn = all.filter((s) => !canReturn.has(s));
  return {
    reset,
    reachable,
    unreachable: all.filter((s) => !reach.has(s)),
    traps: cannotReturn.filter((s) => reach.has(s)),
    lockups: cannotReturn.filter((s) => !reach.has(s)),
    cannotReturn,
    absorbing: all.filter((s) => fsm.table[s]!.every((to) => to === s)),
    unknown: all.filter((s) => fsm.table[s]!.some((to) => to === null)),
  };
}

export interface FsmMismatch {
  state: number;
  inputMask: number;
  expected: number | null;
  actual: number | null;
}

/**
 * Do two machines make the same moves in every state the reference can reach from reset?
 * Unreachable (unused) states are free to differ, which is what lets a design change how it
 * recovers from illegal states without changing legal behavior.
 */
export function compareFsm(
  actual: Fsm,
  reference: Fsm,
  reset: number,
): { equal: true } | { equal: false; reason?: string; mismatch?: FsmMismatch } {
  if (actual.flops.join() !== reference.flops.join()) {
    return { equal: false, reason: `State bits must be ${reference.flops.join(", ")}` };
  }
  if (actual.inputs.join() !== reference.inputs.join()) {
    return { equal: false, reason: `Inputs must be ${reference.inputs.join(", ") || "none"}` };
  }
  for (const state of analyzeFsm(reference, reset).reachable) {
    for (let inputMask = 0; inputMask < reference.table[state]!.length; inputMask++) {
      const expected = reference.table[state]![inputMask]!;
      const got = actual.table[state]![inputMask]!;
      if (expected !== got) return { equal: false, mismatch: { state, inputMask, expected, actual: got } };
    }
  }
  return { equal: true };
}
