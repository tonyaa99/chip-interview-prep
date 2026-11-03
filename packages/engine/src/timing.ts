import type { Logic4 } from "./logic4";
import { pinKey, type Circuit, type Component, type PinValues } from "./netlist";
import { getComponentDef } from "./registry";
import { simulate } from "./sim";

/** Default propagation delay of every gate, in abstract time units (read them as ns). */
export const DEFAULT_GATE_DELAY = 1;
/** Default flip-flop setup time. */
export const DEFAULT_SETUP = 1;

const SOURCE_TYPES = new Set(["INPUT", "CLOCK"]);

const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;

/**
 * Propagation delay of a component. For a flip-flop this is clock-to-Q.
 * Sources and OUTPUT markers are instantaneous. Override with `params.delay`.
 */
export function delayOf(comp: Component): number {
  const d = num(comp.params?.delay);
  if (d !== undefined) return d;
  if (SOURCE_TYPES.has(comp.type) || comp.type === "OUTPUT") return 0;
  return DEFAULT_GATE_DELAY;
}

/** When an INPUT/CLOCK becomes valid, for static timing (`params.arrival`, default 0). */
export const arrivalOf = (comp: Component): number => num(comp.params?.arrival) ?? 0;

export const setupOf = (comp: Component): number => num(comp.params?.setup) ?? DEFAULT_SETUP;

// ---------------------------------------------------------------------------
// Static timing analysis
// ---------------------------------------------------------------------------

export interface PathReport {
  /** OUTPUT component id, or "flop.pin" for a flip-flop data input. */
  endpoint: string;
  /** Time at which the signal is valid at the endpoint. */
  arrival: number;
  /** Latest allowed arrival (only when a clock period is given). */
  required?: number;
  slack?: number;
  /** Component ids from the path start (input or flop) to the endpoint. */
  path: string[];
}

export interface TimingReport {
  paths: PathReport[];
  /** The slowest path, or null if the circuit has no endpoints. */
  critical: PathReport | null;
  worstSlack?: number;
  /** True when every endpoint meets timing (only when a period is given). */
  met?: boolean;
}

/**
 * Longest-path static timing: arrival times propagate from inputs and flip-flop outputs
 * (which start at clock-to-Q) through gate delays to every OUTPUT and flip-flop data input.
 * Returns null if a combinational loop makes arrival times undefined.
 */
export function staticTiming(circuit: Circuit, opts: { period?: number } = {}): TimingReport | null {
  const byId = new Map(circuit.components.map((c) => [c.id, c]));
  const driver = new Map<string, string>(); // input pin -> driving component id
  for (const w of circuit.wires) driver.set(pinKey(w.to), w.from.comp);

  const arrival = new Map<string, number>();
  const prev = new Map<string, string | undefined>();
  const visiting = new Set<string>();
  let loop = false;

  const arr = (id: string): number => {
    const known = arrival.get(id);
    if (known !== undefined) return known;
    const comp = byId.get(id);
    const def = comp && getComponentDef(comp.type);
    if (!comp || !def) return 0;
    let value: number;
    if (SOURCE_TYPES.has(comp.type)) {
      value = arrivalOf(comp);
    } else if (def.kind === "seq") {
      value = delayOf(comp); // a new path starts at the clock edge
    } else {
      if (visiting.has(id)) {
        loop = true;
        return 0;
      }
      visiting.add(id);
      let best = 0;
      let from: string | undefined;
      for (const p of def.inputs) {
        const src = driver.get(`${id}.${p}`);
        if (src === undefined) continue;
        const a = arr(src);
        if (from === undefined || a > best) {
          best = a;
          from = src;
        }
      }
      visiting.delete(id);
      prev.set(id, from);
      value = best + delayOf(comp);
    }
    arrival.set(id, value);
    return value;
  };

  const pathTo = (id: string): string[] => {
    const out: string[] = [];
    const seen = new Set<string>(); // in a loop the predecessor chain is cyclic: stop instead of spinning
    for (let cur: string | undefined = id; cur !== undefined && !seen.has(cur); cur = prev.get(cur)) {
      seen.add(cur);
      out.push(cur);
    }
    return out.reverse();
  };

  const paths: PathReport[] = [];
  const finish = (endpoint: string, a: number, path: string[], required: number | undefined) => {
    paths.push({
      endpoint,
      arrival: a,
      path,
      ...(required !== undefined ? { required, slack: required - a } : {}),
    });
  };

  for (const comp of circuit.components) {
    const def = getComponentDef(comp.type);
    if (!def) continue;
    if (comp.type === "OUTPUT") {
      const src = driver.get(`${comp.id}.a`);
      if (src === undefined) continue;
      finish(comp.id, arr(src), [...pathTo(src), comp.id], opts.period);
    } else if (def.kind === "seq") {
      for (const p of def.inputs) {
        if (p === "clk" || p === "en") continue; // timing endpoints are the data-like pins
        const src = driver.get(`${comp.id}.${p}`);
        if (src === undefined) continue;
        finish(
          `${comp.id}.${p}`,
          arr(src),
          [...pathTo(src), comp.id],
          opts.period !== undefined ? opts.period - setupOf(comp) : undefined,
        );
      }
    }
  }
  if (loop) return null;

  let critical: PathReport | null = null;
  for (const p of paths) if (!critical || p.arrival > critical.arrival) critical = p;
  const slacks = paths.flatMap((p) => (p.slack === undefined ? [] : [p.slack]));
  const worstSlack = slacks.length ? Math.min(...slacks) : undefined;
  return {
    paths,
    critical,
    ...(worstSlack !== undefined ? { worstSlack, met: worstSlack >= 0 } : {}),
  };
}

// ---------------------------------------------------------------------------
// Timed (event-driven) simulation
// ---------------------------------------------------------------------------

/** Change an INPUT to `value` at time `t`. */
export interface Stimulus {
  t: number;
  id: string;
  value: 0 | 1;
}

export interface TimedChange {
  t: number;
  value: Logic4;
}

export interface Hazard {
  signal: string;
  /** static: starts and ends at the same value but pulses in between. dynamic: changes 3+ times. */
  kind: "static" | "dynamic";
  /** Value the signal should have held (static) or the final value (dynamic). */
  value: Logic4;
  start: number;
  end: number;
  changes: number;
}

export interface TimedResult {
  /**
   * Every signal's value changes over time. Keyed by component id for single-output
   * components (and OUTPUT markers), otherwise "id.pin". Each trace starts with its t = 0 value.
   */
  traces: Record<string, TimedChange[]>;
  /**
   * Glitches visible at an OUTPUT, assuming the stimulus is a single input transition
   * (see detectHazards). These are the ones that matter to whatever the output feeds.
   */
  hazards: Hazard[];
  /** Glitches on internal nets. They may be masked before reaching an output. */
  internalGlitches: Hazard[];
  /** Time of the last value change. */
  end: number;
  /** Problems that stopped or limited the simulation. Empty when it ran fine. */
  issues: string[];
}

const signalName = (comp: Component, pin: string, outputs: string[]): string =>
  outputs.length === 1 ? comp.id : `${comp.id}.${pin}`;

/**
 * Find glitches in traces from a run with ONE input transition: a signal that returns to
 * its starting value after pulsing (static hazard), or changes 3+ times where one change
 * was expected (dynamic hazard). Signals that ever hold X/Z and the driven inputs are skipped.
 */
export function detectHazards(traces: Record<string, TimedChange[]>, ignore: Set<string> = new Set()): Hazard[] {
  const out: Hazard[] = [];
  for (const [signal, tr] of Object.entries(traces)) {
    if (ignore.has(signal) || tr.length < 3) continue;
    if (tr.some((c) => c.value === "X" || c.value === "Z")) continue;
    const first = tr[0]!;
    const last = tr[tr.length - 1]!;
    const changes = tr.length - 1;
    if (first.value === last.value) {
      out.push({ signal, kind: "static", value: first.value, start: tr[1]!.t, end: last.t, changes });
    } else if (changes >= 3) {
      out.push({ signal, kind: "dynamic", value: last.value, start: tr[1]!.t, end: last.t, changes });
    }
  }
  return out;
}

/**
 * Event-driven simulation with per-component propagation delay and inertial filtering:
 * a pulse shorter than a gate's delay is swallowed, one at least as long passes through.
 * Wires are instantaneous. `initial` sets the INPUT values at t = 0 (the circuit is first
 * settled with zero delay); `stimulus` then changes inputs over time.
 * Combinational circuits only: flip-flops and combinational loops are reported in `issues`.
 */
export function simulateTimed(
  circuit: Circuit,
  initial: Record<string, 0 | 1>,
  stimulus: Stimulus[],
  opts: { maxTime?: number } = {},
): TimedResult {
  const empty = (issues: string[]): TimedResult => ({ traces: {}, hazards: [], internalGlitches: [], end: 0, issues });
  const maxTime = opts.maxTime ?? 1000;

  if (circuit.components.some((c) => getComponentDef(c.type)?.kind === "seq")) {
    return empty(["Timed simulation supports combinational circuits only (remove flip-flops and latches)."]);
  }
  const base = simulate(circuit, initial);
  const err = base.issues.find((i) => i.level === "error");
  if (err) return empty([err.message]);
  if (base.loopComponents.length) {
    return empty([`Combinational loop through ${base.loopComponents.join(", ")}: timed simulation needs an acyclic circuit.`]);
  }

  const byId = new Map(circuit.components.map((c) => [c.id, c]));
  const source = new Map<string, string>(); // input pin -> source output pin key
  const fanout = new Map<string, Set<string>>(); // output pin key -> consuming component ids
  for (const w of circuit.wires) {
    const from = pinKey(w.from);
    source.set(pinKey(w.to), from);
    if (!fanout.has(from)) fanout.set(from, new Set());
    fanout.get(from)!.add(w.to.comp);
  }

  const cur: Record<string, Logic4> = {};
  const names = new Map<string, string>(); // output pin key -> trace name
  const traces: Record<string, TimedChange[]> = {};
  for (const c of circuit.components) {
    const def = getComponentDef(c.type)!;
    for (const p of def.outputs) {
      const key = `${c.id}.${p}`;
      cur[key] = base.values[key] ?? "X";
      const name = signalName(c, p, def.outputs);
      names.set(key, name);
      traces[name] = [{ t: 0, value: cur[key]! }];
    }
  }

  const stim = [...stimulus].sort((a, b) => a.t - b.t);
  let si = 0;
  const pending = new Map<string, { t: number; value: Logic4 }>();
  let end = 0;
  const issues: string[] = [];

  const evalComp = (c: Component): PinValues => {
    const def = getComponentDef(c.type)!;
    if (def.kind === "seq") return {}; // rejected up front; narrows the type
    const ins: PinValues = {};
    for (const p of def.inputs) {
      const src = source.get(`${c.id}.${p}`);
      ins[p] = src === undefined ? (def.defaults?.[p] ?? "Z") : (cur[src] ?? "X");
    }
    return def.evaluate(ins as PinValues, { ...(c.params ?? {}) } as Record<string, number | string>) as PinValues;
  };

  for (let guard = 0; ; guard++) {
    if (guard > 100_000) {
      issues.push("Simulation did not settle (too many events).");
      break;
    }
    let tNext = Infinity;
    for (const p of pending.values()) tNext = Math.min(tNext, p.t);
    if (si < stim.length) tNext = Math.min(tNext, stim[si]!.t);
    if (tNext === Infinity) break;
    if (tNext > maxTime) {
      issues.push(`Stopped at maxTime ${maxTime} with changes still pending.`);
      break;
    }

    // Commit everything scheduled for this instant before re-evaluating anything.
    const batch: [string, Logic4][] = [];
    for (const [key, p] of pending) {
      if (p.t === tNext) {
        batch.push([key, p.value]);
        pending.delete(key);
      }
    }
    while (si < stim.length && stim[si]!.t === tNext) {
      const s = stim[si++]!;
      if (byId.get(s.id)?.type !== "INPUT") {
        issues.push(`Stimulus targets "${s.id}", which is not an INPUT.`);
        continue;
      }
      batch.push([`${s.id}.y`, s.value]);
    }

    const dirty = new Set<string>();
    for (const [key, value] of batch) {
      if (cur[key] === value) continue;
      cur[key] = value;
      traces[names.get(key)!]!.push({ t: tNext, value });
      end = tNext;
      for (const id of fanout.get(key) ?? []) dirty.add(id);
    }

    for (const id of [...dirty].sort()) {
      const comp = byId.get(id)!;
      const def = getComponentDef(comp.type)!;
      const outs = evalComp(comp);
      for (const p of def.outputs) {
        const key = `${id}.${p}`;
        const v = outs[p] ?? "X";
        const pend = pending.get(key);
        if (v === cur[key]) {
          pending.delete(key); // inertial: the pulse was shorter than the delay, so it never appears
        } else if (!(pend && pend.value === v)) {
          pending.set(key, { t: tNext + delayOf(comp), value: v });
        }
      }
    }
  }

  // OUTPUT markers mirror the net they listen to. A glitch there is reported once, under the
  // OUTPUT's name, so the net that drives it is left out of the internal list.
  const drivenInputs = new Set(circuit.components.filter((c) => SOURCE_TYPES.has(c.type)).map((c) => c.id));
  const outputIds = new Set<string>();
  const mirrored = new Set<string>();
  for (const c of circuit.components) {
    if (c.type !== "OUTPUT") continue;
    outputIds.add(c.id);
    const src = source.get(`${c.id}.a`);
    traces[c.id] = src ? traces[names.get(src)!]!.map((x) => ({ ...x })) : [{ t: 0, value: "Z" }];
    if (src) mirrored.add(names.get(src)!);
  }

  const found = detectHazards(traces, drivenInputs);
  return {
    traces,
    hazards: found.filter((h) => outputIds.has(h.signal)),
    internalGlitches: found.filter((h) => !outputIds.has(h.signal) && !mirrored.has(h.signal)),
    end,
    issues,
  };
}
