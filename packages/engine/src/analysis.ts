import type { Logic4 } from "./logic4";
import { pinKey, type Circuit } from "./netlist";
import { getComponentDef } from "./registry";
import { simulate } from "./sim";

/** Components that are circuit boundary / sources, not logic. */
const NON_LOGIC = new Set(["INPUT", "OUTPUT", "CLOCK"]);

export interface Metrics {
  /** Combinational logic components (gates, muxes), excluding I/O and state elements. */
  gateCount: number;
  /** Flip-flops and latches. */
  seqCount: number;
  perType: Record<string, number>;
  /**
   * Longest path, in gates, from a source or state element to any OUTPUT or state input.
   * null if a combinational loop makes it undefined.
   */
  depth: number | null;
}

export function metrics(circuit: Circuit): Metrics {
  const perType: Record<string, number> = {};
  let gateCount = 0;
  let seqCount = 0;
  const byId = new Map(circuit.components.map((c) => [c.id, c]));
  for (const c of circuit.components) {
    if (NON_LOGIC.has(c.type)) continue;
    perType[c.type] = (perType[c.type] ?? 0) + 1;
    if (getComponentDef(c.type)?.kind === "seq") seqCount++;
    else gateCount++;
  }

  // driver of each input pin
  const driver = new Map<string, string>();
  for (const w of circuit.wires) driver.set(pinKey(w.to), w.from.comp);

  const memo = new Map<string, number | null>();
  const visiting = new Set<string>();
  const depthOf = (id: string): number | null => {
    if (memo.has(id)) return memo.get(id)!;
    const comp = byId.get(id);
    const def = comp && getComponentDef(comp.type);
    if (!comp || !def) return 0;
    // Sources and state elements start a new combinational path.
    if (NON_LOGIC.has(comp.type) && comp.type !== "OUTPUT") return 0;
    if (def.kind === "seq") return 0;
    if (visiting.has(id)) return null;
    visiting.add(id);
    let best = 0;
    for (const p of def.inputs) {
      const src = driver.get(`${id}.${p}`);
      if (src === undefined) continue;
      const d = depthOf(src);
      if (d === null) {
        visiting.delete(id);
        memo.set(id, null);
        return null;
      }
      best = Math.max(best, d);
    }
    visiting.delete(id);
    const result = best + (comp.type === "OUTPUT" ? 0 : 1);
    memo.set(id, result);
    return result;
  };

  let depth: number | null = 0;
  for (const c of circuit.components) {
    // Measure at the ends of paths: outputs and the inputs of state elements.
    const ends =
      c.type === "OUTPUT" ? [c.id] : getComponentDef(c.type)?.kind === "seq" ? seqInputDrivers(c.id) : [];
    for (const e of ends) {
      const d = depthOf(e);
      if (d === null) return { gateCount, seqCount, perType, depth: null };
      depth = Math.max(depth, d);
    }
  }
  return { gateCount, seqCount, perType, depth };

  function seqInputDrivers(id: string): string[] {
    const def = getComponentDef(byId.get(id)!.type)!;
    return def.inputs.flatMap((p) => {
      const s = driver.get(`${id}.${p}`);
      return s === undefined ? [] : [s];
    });
  }
}

const idsOf = (c: Circuit, type: string): string[] =>
  c.components.filter((x) => x.type === type).map((x) => x.id).sort();

export interface Mismatch {
  inputs: Record<string, 0 | 1>;
  expected: Record<string, Logic4>;
  actual: Record<string, Logic4>;
}

export interface EquivalenceResult {
  equal: boolean;
  /** Human-readable reason when not equal (missing pins, too many inputs, ...). */
  reason?: string;
  /** First input assignment where the outputs differ. */
  mismatch?: Mismatch;
}

/**
 * Exhaustive combinational equivalence of `circuit` against `reference`.
 * INPUT and OUTPUT component ids are the interface and must match exactly.
 * Outputs are compared strictly, so an X where the reference has 0/1 is a mismatch.
 */
export function equivalent(circuit: Circuit, reference: Circuit, maxInputs = 16): EquivalenceResult {
  const refIn = idsOf(reference, "INPUT");
  const refOut = idsOf(reference, "OUTPUT");
  const gotIn = idsOf(circuit, "INPUT");
  const gotOut = idsOf(circuit, "OUTPUT");

  const missingIn = refIn.filter((i) => !gotIn.includes(i));
  if (missingIn.length) return { equal: false, reason: `Missing INPUT ${missingIn.join(", ")}` };
  const extraIn = gotIn.filter((i) => !refIn.includes(i));
  if (extraIn.length) return { equal: false, reason: `Unexpected INPUT ${extraIn.join(", ")}` };
  const missingOut = refOut.filter((o) => !gotOut.includes(o));
  if (missingOut.length) return { equal: false, reason: `Missing OUTPUT ${missingOut.join(", ")}` };
  const extraOut = gotOut.filter((o) => !refOut.includes(o));
  if (extraOut.length) return { equal: false, reason: `Unexpected OUTPUT ${extraOut.join(", ")}` };
  if (refIn.length > maxInputs) return { equal: false, reason: `Too many inputs to check (max ${maxInputs})` };

  for (let n = 0; n < 1 << refIn.length; n++) {
    const inputs: Record<string, 0 | 1> = {};
    refIn.forEach((id, idx) => {
      inputs[id] = ((n >> (refIn.length - 1 - idx)) & 1) as 0 | 1;
    });
    const expected = simulate(reference, inputs).outputs;
    const actual = simulate(circuit, inputs).outputs;
    if (refOut.some((o) => expected[o] !== actual[o])) {
      return { equal: false, mismatch: { inputs, expected, actual } };
    }
  }
  return { equal: true };
}
