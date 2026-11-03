import { describe, expect, it } from "vitest";
import { arrivalOf, clockStimulus, delayOf, simulateTimed, staticTiming, type Circuit } from "../src";

/** Build a circuit from [id, type, params?] and "src>dst.pin" wires (src uses its first output pin). */
function build(comps: [string, string, Record<string, number>?][], wires: string[]): Circuit {
  const outPin = (t: string) => (t === "DFF" || t === "DLATCH" ? "q" : "y");
  const typeOf = new Map(comps.map(([id, t]) => [id, t]));
  return {
    components: comps.map(([id, type, params]) => ({ id, type, ...(params ? { params } : {}) })),
    wires: wires.map((w) => {
      const [src, dst] = w.split(">") as [string, string];
      const [dc, dp] = dst.split(".") as [string, string];
      return { from: { comp: src, pin: outPin(typeOf.get(src)!) }, to: { comp: dc, pin: dp } };
    }),
  };
}

describe("delayOf / arrivalOf", () => {
  it("defaults gates to 1, sources and outputs to 0, and honors overrides", () => {
    expect(delayOf({ id: "g", type: "AND" })).toBe(1);
    expect(delayOf({ id: "A", type: "INPUT" })).toBe(0);
    expect(delayOf({ id: "Y", type: "OUTPUT" })).toBe(0);
    expect(delayOf({ id: "g", type: "AND", params: { delay: 4 } })).toBe(4);
    expect(delayOf({ id: "g", type: "AND", params: { delay: -3 } })).toBe(1); // invalid -> default
    expect(arrivalOf({ id: "A", type: "INPUT", params: { arrival: 6 } })).toBe(6);
  });
});

describe("staticTiming", () => {
  it("sums gate delays along the longest path and names it", () => {
    const c = build(
      [["A", "INPUT"], ["B", "INPUT"], ["g1", "AND"], ["g2", "OR", { delay: 3 }], ["Y", "OUTPUT"]],
      ["A>g1.a", "B>g1.b", "g1>g2.a", "B>g2.b", "g2>Y.a"],
    );
    const r = staticTiming(c)!;
    expect(r.critical?.arrival).toBe(4); // g1 (1) + g2 (3)
    expect(r.critical?.path).toEqual(["A", "g1", "g2", "Y"]);
  });

  it("a late-arriving input shifts which path is critical", () => {
    const chain = (late: string[]) =>
      build(
        [["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["D", "INPUT", { arrival: 4 }],
         ["g1", "AND"], ["g2", "AND"], ["g3", "AND"], ["Y", "OUTPUT"]],
        [`${late[0]}>g1.a`, `${late[1]}>g1.b`, "g1>g2.a", `${late[2]}>g2.b`, "g2>g3.a", `${late[3]}>g3.b`, "g3>Y.a"],
      );
    expect(staticTiming(chain(["A", "B", "C", "D"]))!.critical?.arrival).toBe(5); // D enters last
    expect(staticTiming(chain(["D", "A", "B", "C"]))!.critical?.arrival).toBe(7); // D enters first
  });

  it("computes slack against a clock period, with clock-to-Q and setup", () => {
    // IN -> NOT -> F1.d ; F1.q -> NOT -> NOT -> F2.d
    const c = build(
      [["IN", "INPUT"], ["CLK", "CLOCK"], ["n0", "NOT"], ["F1", "DFF"], ["n1", "NOT"], ["n2", "NOT"], ["F2", "DFF"]],
      ["IN>n0.a", "n0>F1.d", "CLK>F1.clk", "F1>n1.a", "n1>n2.a", "n2>F2.d", "CLK>F2.clk"],
    );
    const r = staticTiming(c, { period: 6 })!;
    const f2 = r.paths.find((p) => p.endpoint === "F2.d")!;
    expect(f2.arrival).toBe(3); // clk->Q 1 + two NOTs
    expect(f2.required).toBe(5); // period 6 - setup 1
    expect(f2.slack).toBe(2);
    expect(f2.path).toEqual(["F1", "n1", "n2", "F2"]);
    expect(r.met).toBe(true);
    expect(staticTiming(c, { period: 3 })!.met).toBe(false); // 3 - 1 = 2 < 3
  });

  it("feedback through a flop is fine, a combinational loop gives null", () => {
    const ok = build([["CLK", "CLOCK"], ["F", "DFF"], ["n", "NOT"], ["Q", "OUTPUT"]], ["F>n.a", "n>F.d", "CLK>F.clk", "F>Q.a"]);
    expect(staticTiming(ok)).not.toBeNull();
    const loop = build([["a", "NOT"], ["b", "NOT"], ["Y", "OUTPUT"]], ["a>b.a", "b>a.a", "b>Y.a"]);
    expect(staticTiming(loop)).toBeNull();
  });
});

describe("simulateTimed", () => {
  it("delays a change by the gate delay", () => {
    const c = build([["A", "INPUT"], ["n", "NOT", { delay: 2 }], ["Y", "OUTPUT"]], ["A>n.a", "n>Y.a"]);
    const r = simulateTimed(c, { A: 0 }, [{ t: 5, id: "A", value: 1 }]);
    expect(r.traces.Y).toEqual([{ t: 0, value: 1 }, { t: 7, value: 0 }]);
    expect(r.hazards).toEqual([]);
  });

  // f = A·B + A'·C with B = C = 1. When A falls, the A' path is one inverter slower than the A path.
  const hazardous = build(
    [["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["n", "NOT"], ["g1", "AND"], ["g2", "AND"], ["o", "OR"], ["Y", "OUTPUT"]],
    ["A>g1.a", "B>g1.b", "A>n.a", "n>g2.a", "C>g2.b", "g1>o.a", "g2>o.b", "o>Y.a"],
  );

  it("shows a static-1 hazard when the inverter path is slower", () => {
    const r = simulateTimed(hazardous, { A: 1, B: 1, C: 1 }, [{ t: 0, id: "A", value: 0 }]);
    expect(r.traces.Y).toEqual([{ t: 0, value: 1 }, { t: 2, value: 0 }, { t: 3, value: 1 }]);
    expect(r.hazards).toEqual([{ signal: "Y", kind: "static", value: 1, start: 2, end: 3, changes: 2 }]);
  });

  it("the consensus term B·C removes the hazard", () => {
    const fixed = build(
      [["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["n", "NOT"], ["g1", "AND"], ["g2", "AND"], ["g3", "AND"],
       ["o1", "OR"], ["o2", "OR"], ["Y", "OUTPUT"]],
      ["A>g1.a", "B>g1.b", "A>n.a", "n>g2.a", "C>g2.b", "B>g3.a", "C>g3.b", "g1>o1.a", "g2>o1.b", "o1>o2.a", "g3>o2.b", "o2>Y.a"],
    );
    const r = simulateTimed(fixed, { A: 1, B: 1, C: 1 }, [{ t: 0, id: "A", value: 0 }]);
    expect(r.traces.Y).toEqual([{ t: 0, value: 1 }]); // never moves
    expect(r.hazards).toEqual([]);
    // The first OR still glitches internally, but g3 holds the final OR at 1, so it is masked.
    expect(r.internalGlitches.map((g) => g.signal)).toEqual(["o1"]);
  });

  it("does not glitch when the transition does not expose the hazard (B = 0)", () => {
    const r = simulateTimed(hazardous, { A: 1, B: 0, C: 1 }, [{ t: 0, id: "A", value: 0 }]);
    expect(r.hazards).toEqual([]);
  });

  it("inertial delay swallows a pulse shorter than the gate delay, but passes one that is long enough", () => {
    // Y = A xor BUF(A): after A flips there is a pulse as wide as the buffer delay (1).
    const make = (xorDelay: number) =>
      build(
        [["A", "INPUT"], ["b", "BUF", { delay: 1 }], ["x", "XOR", { delay: xorDelay }], ["Y", "OUTPUT"]],
        ["A>x.a", "A>b.a", "b>x.b", "x>Y.a"],
      );
    const slow = simulateTimed(make(3), { A: 0 }, [{ t: 0, id: "A", value: 1 }]);
    expect(slow.traces.Y).toEqual([{ t: 0, value: 0 }]); // 1-wide pulse < 3 delay: filtered
    const fast = simulateTimed(make(1), { A: 0 }, [{ t: 0, id: "A", value: 1 }]);
    expect(fast.traces.Y).toEqual([{ t: 0, value: 0 }, { t: 1, value: 1 }, { t: 2, value: 0 }]);
    expect(fast.hazards[0]?.kind).toBe("static");
  });

  it("reports unsupported latches and loops instead of simulating", () => {
    const latch = build([["E", "INPUT"], ["L", "DLATCH"]], ["E>L.en"]);
    expect(simulateTimed(latch, {}, []).issues[0]).toMatch(/not DLATCH/);
    const loop = build([["a", "NOT"], ["b", "NOT"]], ["a>b.a", "b>a.a"]);
    expect(simulateTimed(loop, {}, []).issues[0]).toMatch(/loop/i);
  });

  it("rejects stimulus on a non-input", () => {
    const c = build([["A", "INPUT"], ["n", "NOT"], ["Y", "OUTPUT"]], ["A>n.a", "n>Y.a"]);
    expect(simulateTimed(c, { A: 0 }, [{ t: 1, id: "n", value: 1 }]).issues[0]).toMatch(/not an INPUT/);
  });
});

describe("simulateTimed with flip-flops", () => {
  // IN -> F.d, clocked by CLK. Q (trace "F") starts at init 0 unless overridden.
  const reg = (flop: Record<string, number> = { init: 0 }) =>
    build(
      [["IN", "INPUT"], ["CLK", "CLOCK"], ["F", "DFF", flop], ["Q", "OUTPUT"]],
      ["IN>F.d", "CLK>F.clk", "F>Q.a"],
    );
  const run = (c: Circuit, events: { t: number; id: string; value: 0 | 1 }[]) =>
    simulateTimed(c, { IN: 0, CLK: 0 }, events);

  it("captures D at the rising edge and updates Q after clock-to-Q", () => {
    const r = run(reg(), [{ t: 1, id: "IN", value: 1 }, { t: 5, id: "CLK", value: 1 }]);
    expect(r.traces.F).toEqual([{ t: 0, value: 0 }, { t: 6, value: 1 }]); // edge 5 + clk->Q 1
    expect(r.violations).toEqual([]);
  });

  it("ignores falling edges and data changes between edges", () => {
    const r = run(reg(), [
      { t: 1, id: "IN", value: 1 }, { t: 5, id: "CLK", value: 1 },
      { t: 7, id: "IN", value: 0 }, { t: 8, id: "CLK", value: 0 },
    ]);
    expect(r.traces.F).toEqual([{ t: 0, value: 0 }, { t: 6, value: 1 }]); // still 1: no new rising edge
  });

  it("flags a setup violation and makes Q unknown", () => {
    const r = run(reg(), [{ t: 4.5, id: "IN", value: 1 }, { t: 5, id: "CLK", value: 1 }]);
    expect(r.violations).toEqual([{ kind: "setup", flop: "F", edgeTime: 5, dChangeTime: 4.5, margin: 0.5 }]);
    expect(r.traces.F).toEqual([{ t: 0, value: 0 }, { t: 6, value: "X" }]);
  });

  it("D changing exactly `setup` before the edge is fine (zero slack)", () => {
    const r = run(reg(), [{ t: 4, id: "IN", value: 1 }, { t: 5, id: "CLK", value: 1 }]);
    expect(r.violations).toEqual([]);
    expect(r.traces.F?.at(-1)).toEqual({ t: 6, value: 1 });
  });

  it("with zero setup, D changing at the edge instant is not captured (old value wins)", () => {
    const r = run(reg({ init: 0, setup: 0 }), [{ t: 5, id: "IN", value: 1 }, { t: 5, id: "CLK", value: 1 }]);
    expect(r.violations).toEqual([]);
    expect(r.traces.F).toEqual([{ t: 0, value: 0 }]); // sampled the pre-edge 0
  });

  it("flags a hold violation when D changes too soon after the edge", () => {
    const r = run(reg({ init: 0, hold: 2 }), [{ t: 5, id: "CLK", value: 1 }, { t: 6, id: "IN", value: 1 }]);
    expect(r.violations).toEqual([{ kind: "hold", flop: "F", edgeTime: 5, dChangeTime: 6, margin: 1 }]);
    expect(r.traces.F).toEqual([{ t: 0, value: 0 }, { t: 6, value: "X" }]);
    // Far enough after the edge is fine.
    const ok = run(reg({ init: 0, hold: 2 }), [{ t: 5, id: "CLK", value: 1 }, { t: 7, id: "IN", value: 1 }]);
    expect(ok.violations).toEqual([]);
  });

  it("asynchronous reset forces Q to 0 without a clock", () => {
    const c = build(
      [["R", "INPUT"], ["CLK", "CLOCK"], ["F", "DFF", { init: 1 }], ["Q", "OUTPUT"]],
      ["R>F.rst", "CLK>F.clk", "F>Q.a"],
    );
    const r = simulateTimed(c, { R: 0, CLK: 0 }, [{ t: 2, id: "R", value: 1 }]);
    expect(r.traces.F).toEqual([{ t: 0, value: 1 }, { t: 3, value: 0 }]);
  });

  it("a toggle flop divides a free-running clock, with no violations when the period is long enough", () => {
    const c = build(
      [["CLK", "CLOCK"], ["F", "DFF", { init: 0 }], ["n", "NOT"], ["Q", "OUTPUT"]],
      ["F>n.a", "n>F.d", "CLK>F.clk", "F>Q.a"],
    );
    const r = simulateTimed(c, { CLK: 0 }, clockStimulus("CLK", 10, 3));
    expect(r.traces.F).toEqual([
      { t: 0, value: 0 }, { t: 6, value: 1 }, { t: 16, value: 0 }, { t: 26, value: 1 },
    ]);
    expect(r.violations).toEqual([]);
    expect(r.hazards).toEqual([]); // multi-event runs do not report glitches
  });

  it("the same toggle flop violates setup when the clock is faster than the loop delay", () => {
    // Q->NOT->D takes 1 + 1 = 2 (clk->Q then inverter). A 2-unit period leaves no setup margin.
    const c = build(
      [["CLK", "CLOCK"], ["F", "DFF", { init: 0 }], ["n", "NOT"]],
      ["F>n.a", "n>F.d", "CLK>F.clk"],
    );
    const r = simulateTimed(c, { CLK: 0 }, clockStimulus("CLK", 2, 4));
    expect(r.violations.length).toBeGreaterThan(0);
    expect(r.violations[0]!.kind).toBe("setup");
  });

  it("clockStimulus makes alternating edges starting with a rise", () => {
    expect(clockStimulus("C", 4, 2)).toEqual([
      { t: 2, id: "C", value: 1 }, { t: 4, id: "C", value: 0 },
      { t: 6, id: "C", value: 1 }, { t: 8, id: "C", value: 0 },
    ]);
  });
});
