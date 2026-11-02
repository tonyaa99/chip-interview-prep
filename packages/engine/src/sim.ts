import type { Logic4 } from "./logic4";
import { pinKey, type Circuit, type PinValues } from "./netlist";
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
      if (!driven.has(`${c.id}.${p}`)) {
        issues.push({ level: "warning", message: `Input ${c.id}.${p} is unconnected (reads X)`, comp: c.id });
      }
    }
  }
  return issues;
}

/**
 * Evaluate a combinational circuit. Components are evaluated in topological order
 * (Kahn). Anything left over sits in or downstream of a loop and resolves to X.
 * `inputOverrides` maps INPUT component id -> value without mutating the circuit.
 */
export function simulate(circuit: Circuit, inputOverrides: Record<string, Logic4> = {}): SimResult {
  const issues = validate(circuit);
  const values: Record<string, Logic4> = {};
  const hasError = issues.some((i) => i.level === "error");
  if (hasError) return { values, outputs: {}, loopComponents: [], issues };

  const byId = new Map(circuit.components.map((c) => [c.id, c]));
  // Map each driven input pin -> source pin key.
  const source = new Map<string, string>();
  const succ = new Map<string, Set<string>>();
  const indeg = new Map<string, number>();
  for (const c of circuit.components) {
    succ.set(c.id, new Set());
    indeg.set(c.id, 0);
  }
  for (const w of circuit.wires) {
    source.set(pinKey(w.to), pinKey(w.from));
    const s = succ.get(w.from.comp)!;
    if (!s.has(w.to.comp)) {
      s.add(w.to.comp);
      indeg.set(w.to.comp, indeg.get(w.to.comp)! + 1);
    }
  }

  const queue: string[] = [];
  for (const [id, d] of indeg) if (d === 0) queue.push(id);
  const done = new Set<string>();

  while (queue.length) {
    const id = queue.shift()!;
    done.add(id);
    const comp = byId.get(id)!;
    const def = getComponentDef(comp.type)!;
    const ins: PinValues = {};
    for (const p of def.inputs) {
      const src = source.get(`${id}.${p}`);
      const v = src === undefined ? "Z" : values[src];
      ins[p] = v ?? "X";
      values[`${id}.${p}`] = ins[p]!;
    }
    const params = { ...(comp.params ?? {}) };
    if (comp.type === "INPUT" && id in inputOverrides) params.value = String(inputOverrides[id]);
    const outs = def.evaluate(ins, params);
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

  const outputs: Record<string, Logic4> = {};
  for (const c of circuit.components) {
    if (c.type === "OUTPUT") outputs[c.id] = values[`${c.id}.a`] ?? "X";
  }
  return { values, outputs, loopComponents, issues };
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
