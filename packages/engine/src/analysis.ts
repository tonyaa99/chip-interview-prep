import type { Logic4 } from "./logic4";
import { pinKey, type Circuit, type SeqStates } from "./netlist";
import { getComponentDef } from "./registry";
import { evaluate, simulate } from "./sim";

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

/**
 * Equivalence for circuits with flip-flops: compares the next-state logic, not the power-up
 * behavior. Every flip-flop output is treated as a free input, and for each combination of
 * inputs and stored bits the OUTPUT values and every flip-flop data/reset pin must match the
 * reference. The flip-flops themselves (ids and types), INPUTs and OUTPUTs are the interface.
 * Mismatch keys: INPUT ids, plus "flop.q" for the stored bit.
 */
export function equivalentNextState(circuit: Circuit, reference: Circuit, maxVars = 16): EquivalenceResult {
  const flops = (c: Circuit) => c.components.filter((x) => getComponentDef(x.type)?.kind === "seq");
  const refFlops = flops(reference);
  const refIn = idsOf(reference, "INPUT");
  const refOut = idsOf(reference, "OUTPUT");

  const problems: [string, string[]][] = [
    ["Missing INPUT", refIn.filter((i) => !idsOf(circuit, "INPUT").includes(i))],
    ["Unexpected INPUT", idsOf(circuit, "INPUT").filter((i) => !refIn.includes(i))],
    ["Missing OUTPUT", refOut.filter((o) => !idsOf(circuit, "OUTPUT").includes(o))],
    ["Unexpected OUTPUT", idsOf(circuit, "OUTPUT").filter((o) => !refOut.includes(o))],
    [
      "Missing",
      refFlops.filter((f) => !flops(circuit).some((g) => g.id === f.id && g.type === f.type)).map((f) => `${f.type} ${f.id}`),
    ],
    [
      "Unexpected",
      flops(circuit).filter((g) => !refFlops.some((f) => f.id === g.id && f.type === g.type)).map((g) => `${g.type} ${g.id}`),
    ],
  ];
  for (const [label, items] of problems) {
    if (items.length) return { equal: false, reason: `${label} ${items.join(", ")}` };
  }
  if (refIn.length + refFlops.length > maxVars) {
    return { equal: false, reason: `Too many variables to check (max ${maxVars})` };
  }

  // Pins to compare: every OUTPUT, plus each flop input except the clock.
  const watch = refFlops.flatMap((f) =>
    getComponentDef(f.type)!.inputs.filter((p) => p !== "clk").map((p) => `${f.id}.${p}`),
  );
  const statesFor = (c: Circuit, q: Record<string, 0 | 1>): SeqStates => {
    const out: SeqStates = {};
    for (const f of flops(c)) {
      const def = getComponentDef(f.type);
      if (def?.kind === "seq") out[f.id] = { ...def.initialState(f.params ?? {}), q: q[f.id] ?? "X" };
    }
    return out;
  };

  const vars = refIn.length + refFlops.length;
  for (let n = 0; n < 1 << vars; n++) {
    const bit = (i: number) => ((n >> (vars - 1 - i)) & 1) as 0 | 1;
    const inputs: Record<string, 0 | 1> = {};
    const q: Record<string, 0 | 1> = {};
    refIn.forEach((id, i) => (inputs[id] = bit(i)));
    refFlops.forEach((f, i) => (q[f.id] = bit(refIn.length + i)));

    const want = evaluate(reference, inputs, statesFor(reference, q));
    const got = evaluate(circuit, inputs, statesFor(circuit, q));
    const keys = [...refOut, ...watch];
    const pick = (r: typeof want, k: string): Logic4 => (refOut.includes(k) ? r.outputs[k] : r.values[k]) ?? "X";
    if (keys.some((k) => pick(want, k) !== pick(got, k))) {
      const expected: Record<string, Logic4> = {};
      const actual: Record<string, Logic4> = {};
      for (const k of keys) {
        expected[k] = pick(want, k);
        actual[k] = pick(got, k);
      }
      const shown: Record<string, 0 | 1> = { ...inputs };
      for (const f of refFlops) shown[`${f.id}.q`] = q[f.id]!;
      return { equal: false, mismatch: { inputs: shown, expected, actual } };
    }
  }
  return { equal: true };
}
