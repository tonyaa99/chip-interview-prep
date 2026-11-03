import { describe, expect, it } from "vitest";
import {
  analyzeFsm,
  compareFsm,
  describeInputs,
  extractFsm,
  fsmEdges,
  parseState,
  stateLabel,
  type Circuit,
  type Fsm,
} from "../src";

/** Build a circuit from [id, type] and "src>dst.pin" wires; src uses its first output pin. */
function build(comps: [string, string][], wires: string[]): Circuit {
  const pin = (t: string) => (t === "DFF" || t === "DLATCH" ? "q" : "y");
  const typeOf = new Map(comps);
  return {
    components: comps.map(([id, type]) => ({ id, type })),
    wires: wires.map((w) => {
      const [src, dst] = w.split(">") as [string, string];
      const [dc, dp] = dst.split(".") as [string, string];
      return { from: { comp: src, pin: pin(typeOf.get(src)!) }, to: { comp: dc, pin: dp } };
    }),
  };
}

/** 2-bit counter with enable E. `carryGate` is the gate on F1's input: XOR counts correctly, OR is the bug. */
const counter = (carryGate: "XOR" | "OR"): Circuit =>
  build(
    [["E", "INPUT"], ["CLK", "CLOCK"], ["F0", "DFF"], ["F1", "DFF"], ["x0", "XOR"], ["a0", "AND"], ["x1", carryGate]],
    ["E>x0.b", "F0>x0.a", "x0>F0.d", "F0>a0.a", "E>a0.b", "F1>x1.a", "a0>x1.b", "x1>F1.d", "CLK>F0.clk", "CLK>F1.clk"],
  );

/** Sequencer 00 -> 01 -> 10 -> 00 when RUN=1. `f0` is the F0 next-state gate: XNOR leaves state 11 locked, NOR recovers it. */
const sequencer = (f0: "XNOR" | "NOR" | "XOR"): Circuit =>
  build(
    [["RUN", "INPUT"], ["CLK", "CLOCK"], ["F0", "DFF"], ["F1", "DFF"], ["m1", "MUX2"], ["x", f0], ["m0", "MUX2"]],
    [
      "RUN>m1.s", "F1>m1.d0", "F0>m1.d1", "m1>F1.d",
      "F1>x.a", "F0>x.b", "x>m0.d1", "RUN>m0.s", "F0>m0.d0", "m0>F0.d",
      "CLK>F0.clk", "CLK>F1.clk",
    ],
  );

const fsmOf = (c: Circuit): Fsm => {
  const r = extractFsm(c, { order: ["F1", "F0"] });
  if ("error" in r) throw new Error(r.error);
  return r.fsm;
};

describe("extractFsm", () => {
  it("builds the transition table of a counter (state = F1F0, input = E)", () => {
    const f = fsmOf(counter("XOR"));
    expect(f.flops).toEqual(["F1", "F0"]);
    expect(f.inputs).toEqual(["E"]);
    expect(f.table).toEqual([[0, 1], [1, 2], [2, 3], [3, 0]]); // E=0 holds, E=1 counts and wraps
  });

  it("labels and parses states", () => {
    const f = fsmOf(counter("XOR"));
    expect(stateLabel(f, 2)).toBe("10");
    expect(parseState(f, "11")).toBe(3);
    expect(parseState(f, "1")).toBeNull();
    expect(parseState(f, "ab")).toBeNull();
  });

  it("an asynchronous reset wire captures 0", () => {
    const c = build(
      [["R", "INPUT"], ["CLK", "CLOCK"], ["F", "DFF"], ["n", "NOT"]],
      ["F>n.a", "n>F.d", "R>F.rst", "CLK>F.clk"],
    );
    const r = extractFsm(c);
    if ("error" in r) throw new Error(r.error);
    // inputs [R]; state F. R=0 toggles; R=1 forces 0.
    expect(r.fsm.table).toEqual([[1, 0], [0, 0]]);
  });

  it("reports problems instead of guessing", () => {
    expect(extractFsm(build([["A", "INPUT"]], []))).toEqual({ error: "No flip-flops: there is no state to analyze." });
    const latch = build([["E", "INPUT"], ["L", "DLATCH"]], ["E>L.en", "E>L.d"]);
    expect((extractFsm(latch) as { error: string }).error).toMatch(/not DLATCH/);
    expect((extractFsm(counter("XOR"), { maxVars: 2 }) as { error: string }).error).toMatch(/Too many/);
    expect((extractFsm(counter("XOR"), { order: ["F0"] }) as { error: string }).error).toMatch(/exactly once/);
  });

  it("an unconnected data pin gives unknown (null) next states", () => {
    const c = build([["CLK", "CLOCK"], ["F", "DFF"]], ["CLK>F.clk"]);
    const r = extractFsm(c);
    if ("error" in r) throw new Error(r.error);
    expect(r.fsm.table).toEqual([[null], [null]]);
    expect(analyzeFsm(r.fsm, 0).unknown).toEqual([0, 1]);
  });
});

describe("analyzeFsm", () => {
  it("a correct counter has no traps or unreachable states", () => {
    const a = analyzeFsm(fsmOf(counter("XOR")), 0);
    expect(a.reachable).toEqual([0, 1, 2, 3]);
    expect(a.unreachable).toEqual([]);
    expect(a.cannotReturn).toEqual([]);
    expect(a.absorbing).toEqual([]);
  });

  it("the OR bug lets the counter leave 00 and never come back", () => {
    const f = fsmOf(counter("OR"));
    expect(f.table).toEqual([[0, 1], [1, 2], [2, 3], [3, 2]]); // 10 and 11 just trade places
    const a = analyzeFsm(f, 0);
    expect(a.reachable).toEqual([0, 1, 2, 3]); // all four are reachable...
    expect(a.traps).toEqual([1, 2, 3]); // ...but only 00 can return to 00
    expect(a.lockups).toEqual([]);
    expect(a.absorbing).toEqual([]); // not a single stuck state: a trap loop
  });

  it("an unused state that maps to itself is a lock-up", () => {
    const f = fsmOf(sequencer("XNOR"));
    expect(f.table).toEqual([[0, 1], [1, 2], [2, 0], [3, 3]]);
    const a = analyzeFsm(f, 0);
    expect(a.reachable).toEqual([0, 1, 2]);
    expect(a.unreachable).toEqual([3]);
    expect(a.traps).toEqual([]); // the legal loop is fine
    expect(a.lockups).toEqual([3]); // but state 11 would never recover
    expect(a.cannotReturn).toEqual([3]);
    expect(a.absorbing).toEqual([3]);
  });

  it("making 11 flow into the legal loop removes the lock-up", () => {
    const f = fsmOf(sequencer("NOR"));
    expect(f.table[3]).toEqual([3, 2]); // holds with RUN=0, moves to 10 with RUN=1
    const a = analyzeFsm(f, 0);
    expect(a.unreachable).toEqual([3]); // still never entered in normal operation
    expect(a.cannotReturn).toEqual([]); // but it can get home: 11 -> 10 -> 00
  });
});

describe("fsmEdges and describeInputs", () => {
  it("groups edges and words the input conditions", () => {
    const f = fsmOf(counter("XOR"));
    const e = fsmEdges(f).find((x) => x.from === 1 && x.to === 2)!;
    expect(describeInputs(f, e.inputs)).toBe("E=1");
    const hold = fsmEdges(f).find((x) => x.from === 1 && x.to === 1)!;
    expect(describeInputs(f, hold.inputs)).toBe("E=0");
    expect(describeInputs(f, [0, 1])).toBe("any");

    const two: Fsm = { flops: ["S"], inputs: ["A", "B"], table: [] };
    expect(describeInputs(two, [3])).toBe("A=1 B=1");
    expect(describeInputs(two, [1, 3])).toBe("B=1");
    expect(describeInputs(two, [0, 3])).toBe("AB=00,11");
    expect(describeInputs({ flops: ["S"], inputs: [], table: [] }, [0])).toBe("");
  });
});

describe("compareFsm", () => {
  it("unused states may differ: only reachable behavior must match the reference", () => {
    const reference = fsmOf(sequencer("NOR"));
    expect(compareFsm(fsmOf(sequencer("XNOR")), reference, 0)).toEqual({ equal: true });
  });

  it("a different legal transition is reported with the state and input", () => {
    const reference = fsmOf(sequencer("NOR"));
    const r = compareFsm(fsmOf(sequencer("XOR")), reference, 0);
    expect(r).toEqual({ equal: false, mismatch: { state: 0, inputMask: 1, expected: 1, actual: 0 } });
  });

  it("requires the same state bits and inputs", () => {
    const a = fsmOf(counter("XOR"));
    const b: Fsm = { ...a, flops: ["F0", "F1"] };
    expect((compareFsm(b, a, 0) as { reason: string }).reason).toMatch(/State bits must be/);
  });
});
