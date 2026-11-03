import {
  analyzeFsm,
  compareFsm,
  describeInputs,
  equivalent,
  equivalentNextState,
  extractFsm,
  metrics,
  parseState,
  stateLabel,
  simulate,
  simulateTimed,
  staticTiming,
  validate,
  type Circuit,
  type Logic4,
} from "@chip/engine";
import type { Challenge, Check, GradeResult } from "./types";

const IO = new Set(["INPUT", "OUTPUT"]);

/**
 * Timing checks use the challenge's own numbers: every gate gets the default delay and each
 * input gets the arrival time written in the start circuit, no matter what the player typed
 * into the editor's delay/arrival fields.
 */
function canonicalTiming(ch: Challenge, circuit: Circuit): Circuit {
  const arrivals = new Map(ch.start.nodes.map((n) => [n.id, n.arrival ?? 0]));
  const startDelay = new Map(ch.start.nodes.map((n) => [n.id, n.delay]));
  return {
    ...circuit,
    components: circuit.components.map((c) => {
      const { delay: _delay, arrival: _arrival, ...rest } = c.params ?? {};
      const arrival = c.type === "INPUT" || c.type === "CLOCK" ? (arrivals.get(c.id) ?? 0) : 0;
      // A player may keep a delay the level itself gave that component, but never invent one.
      const delay = startDelay.get(c.id);
      return {
        ...c,
        params: { ...rest, ...(arrival ? { arrival } : {}), ...(delay !== undefined ? { delay } : {}) },
      };
    }),
  };
}

const fmt = (r: Record<string, Logic4>): string =>
  Object.keys(r).sort().map((k) => `${k}=${String(r[k])}`).join(" ");

const ids = (c: Circuit, type: string): string[] =>
  c.components.filter((x) => x.type === type).map((x) => x.id).sort();

function checkFunction(ch: Challenge, circuit: Circuit): Check {
  const label = "Behaves correctly";
  const goal = ch.goal;
  if (goal.kind === "fsmBehavior") {
    if (!ch.fsm) return { id: "function", label, ok: false, detail: "Challenge is missing its state-machine settings" };
    const mine = extractFsm(circuit, { order: ch.fsm.order });
    if ("error" in mine) return { id: "function", label, ok: false, detail: mine.error };
    const ref = extractFsm(goal.reference, { order: ch.fsm.order });
    if ("error" in ref) return { id: "function", label, ok: false, detail: `Reference: ${ref.error}` };
    const reset = parseState(ref.fsm, ch.fsm.reset ?? "0".repeat(ch.fsm.order.length)) ?? 0;
    const r = compareFsm(mine.fsm, ref.fsm, reset);
    if (r.equal) return { id: "function", label, ok: true };
    if (r.reason || !r.mismatch) return { id: "function", label, ok: false, detail: r.reason ?? "Different state machine" };
    const m = r.mismatch;
    const name = (s: number | null) => (s === null ? "unknown" : stateLabel(ref.fsm, s));
    const when = describeInputs(ref.fsm, [m.inputMask]);
    return {
      id: "function",
      label,
      ok: false,
      detail: `In state ${name(m.state)}${when ? ` with ${when}` : ""}: expected next state ${name(m.expected)}, got ${name(m.actual)}`,
    };
  }
  if (goal.kind === "equivalent" || goal.kind === "equivalentNextState") {
    const r =
      goal.kind === "equivalent"
        ? equivalent(circuit, goal.reference)
        : equivalentNextState(circuit, goal.reference);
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

type Transition = { label: string; initial: Record<string, 0 | 1>; change: { id: string; value: 0 | 1 } };

/**
 * Every change of one input, for every combination of the other inputs. The inputs come from the
 * challenge's start circuit, so a player cannot dodge the test by deleting or adding inputs.
 */
function singleInputChanges(ch: Challenge): Transition[] {
  const ids = ch.start.nodes.filter((n) => n.type === "INPUT").map((n) => n.id).sort();
  const out: Transition[] = [];
  for (const id of ids) {
    const others = ids.filter((o) => o !== id);
    for (let n = 0; n < 1 << others.length; n++) {
      const rest: Record<string, 0 | 1> = {};
      others.forEach((o, i) => {
        rest[o] = ((n >> (others.length - 1 - i)) & 1) as 0 | 1;
      });
      const held = others.map((o) => `${o}=${rest[o]}`).join(" ");
      for (const to of [1, 0] as const) {
        out.push({
          label: `${id} ${to === 1 ? "rising" : "falling"}${held ? ` with ${held}` : ""}`,
          initial: { ...rest, [id]: (1 - to) as 0 | 1 },
          change: { id, value: to },
        });
      }
    }
  }
  return out;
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

  // Parts the level itself supplies (same id and type, e.g. its flip-flops) are always allowed.
  const supplied = new Map(ch.start.nodes.map((n) => [n.id, n.type]));
  const disallowed = [...new Set(
    circuit.components
      .filter((c) => !IO.has(c.type) && !ch.allowedTypes.includes(c.type) && supplied.get(c.id) !== c.type)
      .map((c) => c.type),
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

  if (ch.fsm && (ch.fsm.noTraps || ch.fsm.allRecover)) {
    const mine = errors.length ? null : extractFsm(circuit, { order: ch.fsm.order });
    const resetText = ch.fsm.reset ?? "0".repeat(ch.fsm.order.length);
    const failAll = (label: string, id: string, detail: string) => checks.push({ id, label, ok: false, detail });
    const labels: [string, string][] = [];
    if (ch.fsm.noTraps) labels.push(["traps", "No state is a dead end"]);
    if (ch.fsm.allRecover) labels.push(["recover", "Every state, even unused ones, can get back to reset"]);

    if (!mine) {
      for (const [id, label] of labels) failAll(label, id, "Fix the wiring errors first");
    } else if ("error" in mine) {
      for (const [id, label] of labels) failAll(label, id, mine.error);
    } else {
      const fsm = mine.fsm;
      const reset = parseState(fsm, resetText) ?? 0;
      const a = analyzeFsm(fsm, reset);
      const list = (xs: number[]) => xs.map((s) => stateLabel(fsm, s)).join(", ");
      const stuckNote = (xs: number[]) => {
        const stuck = xs.filter((s) => a.absorbing.includes(s));
        return stuck.length ? ` (${list(stuck)} stays put for every input)` : "";
      };
      const resetName = stateLabel(fsm, reset);
      const sentence = (xs: number[]) =>
        `${xs.length === 1 ? "State" : "States"} ${list(xs)} can never get back to the reset state ${resetName}${stuckNote(xs)}`;

      if (ch.fsm.noTraps) {
        checks.push({
          id: "traps",
          label: "No state is a dead end",
          ok: a.traps.length === 0,
          ...(a.traps.length ? { detail: sentence(a.traps) } : {}),
        });
      }
      if (ch.fsm.allRecover) {
        checks.push({
          id: "recover",
          label: "Every state, even unused ones, can get back to reset",
          ok: a.cannotReturn.length === 0,
          ...(a.cannotReturn.length ? { detail: sentence(a.cannotReturn) } : {}),
        });
      }
      if (a.unknown.length) {
        failAll("Next state is always known", "fsm-unknown", `State ${list(a.unknown)} has an unknown (X) next state for some input`);
      }
    }
  }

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

  if (ch.maxDelay !== undefined || ch.glitchFree || ch.period !== undefined) {
    const timed = canonicalTiming(ch, circuit);

    if (ch.period !== undefined) {
      const label = `Meets timing at clock period ${ch.period}`;
      const report = errors.length ? null : staticTiming(timed, { period: ch.period });
      if (errors.length) checks.push({ id: "period", label, ok: false, detail: "Fix the wiring errors first" });
      else if (!report) checks.push({ id: "period", label, ok: false, detail: "Timing is undefined (combinational loop)" });
      else {
        const bad = report.paths.filter((p) => p.slack !== undefined && p.slack < 0).sort((a, b) => a.slack! - b.slack!)[0];
        checks.push({
          id: "period",
          label,
          ok: !bad,
          ...(bad
            ? {
                detail: `${bad.endpoint} arrives at ${bad.arrival} but must be there by ${bad.required} (slack ${bad.slack}): ${bad.path.join(" → ")}`,
              }
            : {}),
        });
      }
    }

    if (ch.maxDelay !== undefined) {
      const label = `Slowest path at most ${ch.maxDelay} time units`;
      const report = errors.length ? null : staticTiming(timed);
      if (errors.length) checks.push({ id: "delay", label, ok: false, detail: "Fix the wiring errors first" });
      else if (!report) checks.push({ id: "delay", label, ok: false, detail: "Delay is undefined (combinational loop)" });
      else {
        const crit = report.critical;
        checks.push({
          id: "delay",
          label,
          ok: (crit?.arrival ?? 0) <= ch.maxDelay,
          detail: crit ? `Your slowest path is ${crit.arrival}: ${crit.path.join(" → ")}` : "No output is connected",
        });
      }
    }

    if (ch.glitchFree) {
      const all = ch.glitchFree === "single-input-changes";
      const list = all ? singleInputChanges(ch) : (ch.glitchFree as Transition[]);
      const firstFailure = (tr: Transition): string | null => {
        const r = simulateTimed(timed, tr.initial, [{ t: 0, id: tr.change.id, value: tr.change.value }]);
        if (r.issues.length) return r.issues[0]!;
        const h = r.hazards[0];
        if (!h) return null;
        const what = h.kind === "static" ? `glitches to ${h.value === 1 ? 0 : 1} and back` : "changes more than once";
        return `${h.signal} ${what} between t=${h.start} and t=${h.end}`;
      };

      if (errors.length) {
        const label = all ? "No glitch on any single-input change" : `No glitch: ${list[0]?.label ?? ""}`;
        checks.push({ id: "glitch", label, ok: false, detail: "Fix the wiring errors first" });
      } else if (all) {
        let failure: string | null = null;
        for (const tr of list) {
          const f = firstFailure(tr);
          if (f) {
            failure = `${tr.label}: ${f}`;
            break;
          }
        }
        checks.push({
          id: "glitch",
          label: "No glitch on any single-input change",
          ok: failure === null,
          ...(failure ? { detail: failure } : {}),
        });
      } else {
        for (const tr of list) {
          const f = firstFailure(tr);
          checks.push({ id: "glitch", label: `No glitch: ${tr.label}`, ok: f === null, ...(f ? { detail: f } : {}) });
        }
      }
    }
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
