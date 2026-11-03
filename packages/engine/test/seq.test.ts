import { describe, expect, it } from "vitest";
import { step, type Circuit, type Logic4, type SeqStates } from "../src";

const wire = (src: string, srcPin: string, dst: string, dstPin: string) => ({
  from: { comp: src, pin: srcPin },
  to: { comp: dst, pin: dstPin },
});

/** Drive a circuit through a list of input snapshots, returning every result. */
function run(circuit: Circuit, seq: Record<string, Logic4>[]) {
  let states: SeqStates = {};
  return seq.map((ov) => {
    const r = step(circuit, ov, states);
    states = r.states;
    return r.result;
  });
}

describe("D flip-flop", () => {
  const c: Circuit = {
    components: [
      { id: "D", type: "INPUT" },
      { id: "CLK", type: "CLOCK" },
      { id: "FF", type: "DFF" },
      { id: "Q", type: "OUTPUT" },
    ],
    wires: [wire("D", "y", "FF", "d"), wire("CLK", "y", "FF", "clk"), wire("FF", "q", "Q", "a")],
  };

  it("is X (uninitialized) until the first rising edge", () => {
    const [r] = run(c, [{ D: 1, CLK: 0 }]);
    expect(r!.outputs.Q).toBe("X");
  });

  it("captures D only on the rising edge, then holds", () => {
    const q = run(c, [
      { D: 1, CLK: 0 },
      { D: 1, CLK: 1 }, // rising edge: capture 1
      { D: 0, CLK: 1 }, // D changes while clk high: no effect
      { D: 0, CLK: 0 }, // falling edge: no effect
      { D: 0, CLK: 1 }, // rising edge: capture 0
    ]).map((r) => r.outputs.Q);
    expect(q).toEqual(["X", 1, 1, 1, 0]);
  });

  it("async reset clears immediately, without a clock", () => {
    const withReset: Circuit = {
      components: [...c.components, { id: "R", type: "INPUT" }],
      wires: [...c.wires, wire("R", "y", "FF", "rst")],
    };
    const q = run(withReset, [
      { D: 1, CLK: 0, R: 0 },
      { D: 1, CLK: 1, R: 0 },
      { D: 1, CLK: 1, R: 1 }, // reset asserted: q -> 0 with no clock edge
    ]).map((r) => r.outputs.Q);
    expect(q).toEqual(["X", 1, 0]);
  });

  it("an X data input on a clock edge gives X", () => {
    const q = run(c, [{ D: "X", CLK: 0 }, { D: "X", CLK: 1 }]).map((r) => r.outputs.Q);
    expect(q[1]).toBe("X");
  });
});

describe("sequential circuits", () => {
  it("toggle flip-flop (D fed by NOT Q) divides the clock by 2", () => {
    const c: Circuit = {
      components: [
        { id: "CLK", type: "CLOCK" },
        { id: "FF", type: "DFF", params: { init: 0 } },
        { id: "N", type: "NOT" },
        { id: "Q", type: "OUTPUT" },
      ],
      wires: [wire("FF", "q", "N", "a"), wire("N", "y", "FF", "d"), wire("CLK", "y", "FF", "clk"), wire("FF", "q", "Q", "a")],
    };
    // No combinational-loop warning: the feedback goes through a flip-flop.
    const clk = [0, 1, 0, 1, 0, 1, 0, 1].map((v) => ({ CLK: v as Logic4 }));
    const rs = run(c, clk);
    expect(rs.every((r) => r.loopComponents.length === 0)).toBe(true);
    expect(rs.map((r) => r.outputs.Q)).toEqual([0, 1, 1, 0, 0, 1, 1, 0]);
  });

  it("3-stage shift register moves a bit one stage per edge", () => {
    const c: Circuit = {
      components: [
        { id: "IN", type: "INPUT" },
        { id: "CLK", type: "CLOCK" },
        { id: "F1", type: "DFF", params: { init: 0 } },
        { id: "F2", type: "DFF", params: { init: 0 } },
        { id: "F3", type: "DFF", params: { init: 0 } },
        { id: "O", type: "OUTPUT" },
      ],
      wires: [
        wire("IN", "y", "F1", "d"), wire("F1", "q", "F2", "d"), wire("F2", "q", "F3", "d"),
        wire("CLK", "y", "F1", "clk"), wire("CLK", "y", "F2", "clk"), wire("CLK", "y", "F3", "clk"),
        wire("F3", "q", "O", "a"),
      ],
    };
    const pulse = (v: number, clk: number) => ({ IN: v as Logic4, CLK: clk as Logic4 });
    const rs = run(c, [
      pulse(1, 0), pulse(1, 1), // edge 1: F1=1
      pulse(0, 0), pulse(0, 1), // edge 2: F2=1
      pulse(0, 0), pulse(0, 1), // edge 3: F3=1  (a single bit, not smeared through)
      pulse(0, 0), pulse(0, 1), // edge 4: F3=0
    ]);
    const f = (i: number, id: string) => rs[i]!.values[`${id}.q`];
    expect([f(1, "F1"), f(1, "F2"), f(1, "F3")]).toEqual([1, 0, 0]);
    expect([f(3, "F1"), f(3, "F2"), f(3, "F3")]).toEqual([0, 1, 0]);
    expect([f(5, "F1"), f(5, "F2"), f(5, "F3")]).toEqual([0, 0, 1]);
    expect([f(7, "F1"), f(7, "F2"), f(7, "F3")]).toEqual([0, 0, 0]);
  });

  it("two flops swap values on one edge (no race)", () => {
    const c: Circuit = {
      components: [
        { id: "CLK", type: "CLOCK" },
        { id: "F1", type: "DFF", params: { init: 1 } },
        { id: "F2", type: "DFF", params: { init: 0 } },
      ],
      wires: [
        wire("F1", "q", "F2", "d"), wire("F2", "q", "F1", "d"),
        wire("CLK", "y", "F1", "clk"), wire("CLK", "y", "F2", "clk"),
      ],
    };
    const rs = run(c, [{ CLK: 0 }, { CLK: 1 }, { CLK: 0 }, { CLK: 1 }]);
    const pair = (i: number) => [rs[i]!.values["F1.q"], rs[i]!.values["F2.q"]];
    expect(pair(0)).toEqual([1, 0]);
    expect(pair(1)).toEqual([0, 1]); // swapped, not both 0 or both 1
    expect(pair(3)).toEqual([1, 0]);
  });

  it("ripple counter: a flop clocked by another flop's output", () => {
    const c: Circuit = {
      components: [
        { id: "CLK", type: "CLOCK" },
        { id: "F1", type: "DFF", params: { init: 0 } },
        { id: "F2", type: "DFF", params: { init: 0 } },
        { id: "N1", type: "NOT" },
        { id: "N2", type: "NOT" },
      ],
      wires: [
        wire("F1", "q", "N1", "a"), wire("N1", "y", "F1", "d"), wire("CLK", "y", "F1", "clk"),
        // F2 toggles on the falling edge of F1.q (rising edge of N1.y)
        wire("F2", "q", "N2", "a"), wire("N2", "y", "F2", "d"), wire("N1", "y", "F2", "clk"),
      ],
    };
    const rs = run(c, [0, 1, 0, 1, 0, 1, 0, 1, 0].map((v) => ({ CLK: v as Logic4 })));
    const count = (i: number) => (rs[i]!.values["F2.q"] === 1 ? 2 : 0) + (rs[i]!.values["F1.q"] === 1 ? 1 : 0);
    // Counts 0,1,2,3,0 on successive rising edges (indices 0,1,3,5,7).
    expect([0, 1, 3, 5, 7].map(count)).toEqual([0, 1, 2, 3, 0]);
  });
});

describe("D latch", () => {
  const c: Circuit = {
    components: [
      { id: "D", type: "INPUT" },
      { id: "E", type: "INPUT" },
      { id: "L", type: "DLATCH", params: { init: 0 } },
    ],
    wires: [wire("D", "y", "L", "d"), wire("E", "y", "L", "en")],
  };

  it("is transparent while enabled and holds when disabled", () => {
    const q = run(c, [
      { D: 1, E: 1 }, // transparent: follows D
      { D: 0, E: 1 },
      { D: 1, E: 0 }, // latched: ignores D
      { D: 0, E: 0 },
    ]).map((r) => r.values["L.q"]);
    expect(q).toEqual([1, 0, 0, 0]);
  });

  it("master-slave pair behaves like an edge-triggered flop", () => {
    const ms: Circuit = {
      components: [
        { id: "D", type: "INPUT" },
        { id: "CLK", type: "CLOCK" },
        { id: "N", type: "NOT" },
        { id: "M", type: "DLATCH", params: { init: 0 } },
        { id: "S", type: "DLATCH", params: { init: 0 } },
      ],
      wires: [
        wire("CLK", "y", "N", "a"),
        wire("D", "y", "M", "d"), wire("N", "y", "M", "en"), // master transparent when clk=0
        wire("M", "q", "S", "d"), wire("CLK", "y", "S", "en"), // slave transparent when clk=1
      ],
    };
    const q = run(ms, [
      { D: 1, CLK: 0 }, // master follows D=1, slave holds 0
      { D: 1, CLK: 1 }, // master closes with 1, slave opens -> Q=1
      { D: 0, CLK: 1 }, // D changes while clk high: master is closed, Q stays 1
      { D: 0, CLK: 0 }, // master opens (0), slave closed: Q stays 1
    ]).map((r) => r.values["S.q"]);
    expect(q).toEqual([0, 1, 1, 1]);
  });
});
