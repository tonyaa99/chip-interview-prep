import { equivalent, metrics, simulate, validate, type Circuit, type Logic4 } from "@chip/engine";
import type { Challenge, Check, GradeResult } from "./types";

const IO = new Set(["INPUT", "OUTPUT"]);

const fmt = (r: Record<string, Logic4>): string =>
  Object.keys(r).sort().map((k) => `${k}=${String(r[k])}`).join(" ");

const ids = (c: Circuit, type: string): string[] =>
  c.components.filter((x) => x.type === type).map((x) => x.id).sort();

function checkFunction(ch: Challenge, circuit: Circuit): Check {
  const label = "Behaves correctly";
  const goal = ch.goal;
  if (goal.kind === "equivalent") {
    const r = equivalent(circuit, goal.reference);
    if (r.equal) return { id: "function", label, ok: true };
    if (r.reason) return { id: "function", label, ok: false, detail: r.reason };
    const m = r.mismatch!;
    return {
      id: "function",
      label,
      ok: false,
      detail: `With ${fmt(m.inputs)}: expected ${fmt(m.expected)}, got ${fmt(m.actual)}`,
    };
  }

  const first = goal.rows[0];
  if (!first) return { id: "function", label, ok: false, detail: "Challenge has no test rows" };
  const wantIn = Object.keys(first.in).sort();
  const wantOut = Object.keys(first.out).sort();
  const gotIn = ids(circuit, "INPUT");
  const gotOut = ids(circuit, "OUTPUT");
  const missing = [...wantIn.filter((i) => !gotIn.includes(i)).map((i) => `INPUT ${i}`),
    ...wantOut.filter((o) => !gotOut.includes(o)).map((o) => `OUTPUT ${o}`)];
  if (missing.length) return { id: "function", label, ok: false, detail: `Missing ${missing.join(", ")}` };
  const extra = [...gotIn.filter((i) => !wantIn.includes(i)).map((i) => `INPUT ${i}`),
    ...gotOut.filter((o) => !wantOut.includes(o)).map((o) => `OUTPUT ${o}`)];
  if (extra.length) return { id: "function", label, ok: false, detail: `Unexpected ${extra.join(", ")}` };

  for (const row of goal.rows) {
    const actual = simulate(circuit, row.in).outputs;
    if (wantOut.some((o) => actual[o] !== row.out[o])) {
      const got: Record<string, Logic4> = {};
      for (const o of wantOut) got[o] = actual[o] ?? "X";
      return {
        id: "function",
        label,
        ok: false,
        detail: `With ${fmt(row.in)}: expected ${fmt(row.out)}, got ${fmt(got)}`,
      };
    }
  }
  return { id: "function", label, ok: true };
}

/** Grade a player's circuit against a challenge. Pure: no UI, no storage. */
export function grade(ch: Challenge, circuit: Circuit): GradeResult {
  const checks: Check[] = [];
  const issues = validate(circuit);
  const errors = issues.filter((i) => i.level === "error");
  checks.push({
    id: "wiring",
    label: "Valid wiring",
    ok: errors.length === 0,
    ...(errors[0] ? { detail: errors[0].message } : {}),
  });

  const loops = errors.length ? [] : simulate(circuit).loopComponents;
  checks.push({
    id: "loops",
    label: "No combinational loops",
    ok: loops.length === 0,
    ...(loops.length ? { detail: `Loop involves ${loops.join(", ")}` } : {}),
  });

  const disallowed = [...new Set(
    circuit.components.filter((c) => !IO.has(c.type) && !ch.allowedTypes.includes(c.type)).map((c) => c.type),
  )];
  checks.push({
    id: "allowed",
    label: "Only allowed components",
    ok: disallowed.length === 0,
    ...(disallowed.length ? { detail: `Not allowed here: ${disallowed.join(", ")}` } : {}),
  });

  checks.push(
    errors.length
      ? { id: "function", label: "Behaves correctly", ok: false, detail: "Fix the wiring errors first" }
      : checkFunction(ch, circuit),
  );

  const m = metrics(circuit);
  if (ch.maxGates !== undefined) {
    checks.push({
      id: "gates",
      label: `At most ${ch.maxGates} gate${ch.maxGates === 1 ? "" : "s"}`,
      ok: m.gateCount <= ch.maxGates,
      detail: `You used ${m.gateCount}`,
    });
  }
  if (ch.maxDepth !== undefined) {
    checks.push({
      id: "depth",
      label: `Logic depth at most ${ch.maxDepth}`,
      ok: m.depth !== null && m.depth <= ch.maxDepth,
      detail: m.depth === null ? "Depth undefined (loop)" : `Your longest path is ${m.depth} gate${m.depth === 1 ? "" : "s"}`,
    });
  }

  const passed = checks.every((c) => c.ok);
  const optimal = passed && ch.par !== undefined && m.gateCount <= ch.par;
  return {
    passed,
    checks,
    gateCount: m.gateCount,
    depth: m.depth,
    ...(passed ? { rating: optimal ? ("optimal" as const) : ("solved" as const) } : {}),
  };
}
