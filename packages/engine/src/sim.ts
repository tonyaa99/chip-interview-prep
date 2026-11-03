import type { Logic4 } from "./logic4";
import {
  pinKey,
  type Circuit,
  type ComponentDef,
  type Params,
  type PinValues,
  type SeqDef,
  type SeqState,
  type SeqStates,
} from "./netlist";
import { getComponentDef } from "./registry";

export interface Issue {
  level: "error" | "warning";
  message: string;
  comp?: string;
}

export interface SimResult {
  /** Value of every pin, keyed "compId.pin" (inputs and outputs). */
  values: Record<string, Logic4>;
  /** Value seen at each OUTPUT component, keyed by component id. */
  outputs: Record<string, Logic4>;
  /** Components that are part of, or downstream of, a combinational loop. Their outputs are X. */
  loopComponents: string[];
  issues: Issue[];
}

const isSeq = (d: ComponentDef | undefined): d is SeqDef => d?.kind === "seq";
const isDriven = (type: string) => type === "INPUT" || type === "CLOCK";

/** Structural checks: unknown types/pins, multiple drivers, dangling wires. */
export function validate(circuit: Circuit): Issue[] {
  const issues: Issue[] = [];
  const byId = new Map(circuit.components.map((c) => [c.id, c]));
  if (byId.size !== circuit.components.length) {
    issues.push({ level: "error", message: "Duplicate component ids" });
  }
  for (const c of circuit.components) {
    if (!getComponentDef(c.type)) {
      issues.push({ level: "error", message: `Unknown component type "${c.type}"`, comp: c.id });
    }
  }
  const driven = new Set<string>();
  for (const w of circuit.wires) {
    const from = byId.get(w.from.comp);
    const to = byId.get(w.to.comp);
    const fd = from && getComponentDef(from.type);
    const td = to && getComponentDef(to.type);
    if (!fd || !td) {
      issues.push({ level: "error", message: `Wire references a missing component` });
      continue;
    }
    if (!fd.outputs.includes(w.from.pin)) {
      issues.push({ level: "error", message: `${pinKey(w.from)} is not an output pin`, comp: w.from.comp });
    }
    if (!td.inputs.includes(w.to.pin)) {
      issues.push({ level: "error", message: `${pinKey(w.to)} is not an input pin`, comp: w.to.comp });
    }
    const k = pinKey(w.to);
    if (driven.has(k)) {
      issues.push({ level: "error", message: `Input ${k} has multiple drivers`, comp: w.to.comp });
    }
    driven.add(k);
  }
  for (const c of circuit.components) {
    const def = getComponentDef(c.type);
    if (!def) continue;
    for (const p of def.inputs) {
      if (!driven.has(`${c.id}.${p}`) && def.defaults?.[p] === undefined) {
        issues.push({ level: "warning", message: `Input ${c.id}.${p} is unconnected (reads X)`, comp: c.id });
      }
    }
  }
  return issues;
}

const paramsOf = (comp: { params?: Params }): Params => ({ ...(comp.params ?? {}) });

function initialStates(circuit: Circuit, prev: SeqStates): SeqStates {
  const out: SeqStates = {};
  for (const c of circuit.components) {
    const def = getComponentDef(c.type);
    if (isSeq(def)) out[c.id] = prev[c.id] ?? def.initialState(paramsOf(c));
  }
  return out;
}

/**
 * Settle the combinational logic for the given stored state. Sequential components act
 * as sources (their outputs come from state), so loops through flip-flops are legal.
 * `inputOverrides` maps INPUT/CLOCK component id -> value without mutating the circuit.
 */
export function evaluate(
  circuit: Circuit,
  inputOverrides: Record<string, Logic4> = {},
  states: SeqStates = {},
): SimResult {
  const issues = validate(circuit);
  const values: Record<string, Logic4> = {};
  if (issues.some((i) => i.level === "error")) return { values, outputs: {}, loopComponents: [], issues };

  const byId = new Map(circuit.components.map((c) => [c.id, c]));
  const source = new Map<string, string>(); // driven input pin -> source pin
  const succ = new Map<string, Set<string>>();
  const indeg = new Map<string, number>();
  for (const c of circuit.components) {
    succ.set(c.id, new Set());
    indeg.set(c.id, 0);
  }
  for (const w of circuit.wires) {
    source.set(pinKey(w.to), pinKey(w.from));
    // A wire into a sequential component is not a combinational dependency.
    if (isSeq(getComponentDef(byId.get(w.to.comp)!.type))) continue;
    const s = succ.get(w.from.comp)!;
    if (!s.has(w.to.comp)) {
      s.add(w.to.comp);
      indeg.set(w.to.comp, indeg.get(w.to.comp)! + 1);
    }
  }

  const readInputs = (id: string, def: ComponentDef): PinValues => {
    const ins: PinValues = {};
    for (const p of def.inputs) {
      const src = source.get(`${id}.${p}`);
      ins[p] = src === undefined ? (def.defaults?.[p] ?? "Z") : (values[src] ?? "X");
      values[`${id}.${p}`] = ins[p]!;
    }
    return ins;
  };

  const queue: string[] = [];
  for (const [id, d] of indeg) if (d === 0) queue.push(id);
  const done = new Set<string>();

  while (queue.length) {
    const id = queue.shift()!;
    done.add(id);
    const comp = byId.get(id)!;
    const def = getComponentDef(comp.type)!;
    let outs: PinValues;
    if (isSeq(def)) {
      const st = states[id] ?? def.initialState(paramsOf(comp));
      outs = def.outputsOf(st);
    } else {
      const ins = readInputs(id, def);
      const params = paramsOf(comp);
      if (isDriven(comp.type) && id in inputOverrides) params.value = String(inputOverrides[id]);
      outs = def.evaluate(ins, params);
    }
    for (const p of def.outputs) values[`${id}.${p}`] = outs[p] ?? "X";
    for (const n of succ.get(id)!) {
      const d = indeg.get(n)! - 1;
      indeg.set(n, d);
      if (d === 0) queue.push(n);
    }
  }

  const loopComponents = circuit.components.map((c) => c.id).filter((id) => !done.has(id));
  for (const id of loopComponents) {
    const def = getComponentDef(byId.get(id)!.type)!;
    for (const p of def.outputs) values[`${id}.${p}`] = "X";
    for (const p of def.inputs) values[`${id}.${p}`] = "X";
    issues.push({ level: "warning", message: `${id} is in or downstream of a combinational loop (X)`, comp: id });
  }

  // Sequential inputs are read last, once everything feeding them has settled.
  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type)!;
    if (isSeq(def)) readInputs(comp.id, def);
  }

  const outputs: Record<string, Logic4> = {};
  for (const c of circuit.components) {
    if (c.type === "OUTPUT") outputs[c.id] = values[`${c.id}.a`] ?? "X";
  }
  return { values, outputs, loopComponents, issues };
}

const MAX_SETTLE_ROUNDS = 32;

const sameState = (a: SeqState, b: SeqState): boolean => {
  for (const k of Object.keys(a)) if (a[k] !== b[k]) return false;
  return true;
};

export interface StepResult {
  result: SimResult;
  states: SeqStates;
}

/**
 * Advance the circuit after any input/clock change. Settles combinational logic, lets every
 * sequential element update from the same pre-update snapshot (so flip-flops never race each
 * other), and repeats until nothing changes (handles ripple clocks driven by other flops).
 * Pure: pass the previous `states` in, get the new ones back.
 */
export function step(
  circuit: Circuit,
  inputOverrides: Record<string, Logic4> = {},
  prevStates: SeqStates = {},
): StepResult {
  let states = initialStates(circuit, prevStates);
  let result = evaluate(circuit, inputOverrides, states);
  if (result.issues.some((i) => i.level === "error")) return { result, states };

  for (let round = 0; round < MAX_SETTLE_ROUNDS; round++) {
    const next: SeqStates = {};
    let changed = false;
    for (const comp of circuit.components) {
      const def = getComponentDef(comp.type);
      if (!isSeq(def)) continue;
      const ins: PinValues = {};
      for (const p of def.inputs) ins[p] = result.values[`${comp.id}.${p}`] ?? "X";
      const ns = def.update(states[comp.id]!, ins);
      next[comp.id] = ns;
      if (!sameState(states[comp.id]!, ns)) changed = true;
    }
    if (!changed) return { result, states };
    states = next;
    result = evaluate(circuit, inputOverrides, states);
  }
  result.issues.push({
    level: "warning",
    message: `Circuit did not settle after ${MAX_SETTLE_ROUNDS} rounds (oscillation through sequential logic)`,
  });
  return { result, states };
}

/** One-shot evaluation from a fresh power-up state (sequential outputs start at their init, default X). */
export function simulate(circuit: Circuit, inputOverrides: Record<string, Logic4> = {}): SimResult {
  return step(circuit, inputOverrides, {}).result;
}

export interface TruthTableRow {
  inputs: Record<string, 0 | 1>;
  outputs: Record<string, Logic4>;
}

/** Exhaustive truth table over all INPUT components (sorted by id). Limited to 16 inputs. */
export function truthTable(circuit: Circuit): TruthTableRow[] {
  const ids = circuit.components.filter((c) => c.type === "INPUT").map((c) => c.id).sort();
  if (ids.length > 16) throw new Error("Too many inputs for exhaustive truth table (max 16)");
  const rows: TruthTableRow[] = [];
  for (let n = 0; n < 1 << ids.length; n++) {
    const inputs: Record<string, 0 | 1> = {};
    // First id is the most significant bit, so rows read in conventional order.
    ids.forEach((id, idx) => {
      inputs[id] = ((n >> (ids.length - 1 - idx)) & 1) as 0 | 1;
    });
    rows.push({ inputs, outputs: simulate(circuit, inputs).outputs });
  }
  return rows;
}
