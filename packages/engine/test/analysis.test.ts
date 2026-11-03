import { describe, expect, it } from "vitest";
import { equivalent, metrics, type Circuit } from "../src";

const wire = (src: string, dst: string, dstPin = "a", srcPin = "y") => ({
  from: { comp: src, pin: srcPin },
  to: { comp: dst, pin: dstPin },
});

const and2: Circuit = {
  components: [{ id: "A", type: "INPUT" }, { id: "B", type: "INPUT" }, { id: "g", type: "AND" }, { id: "Y", type: "OUTPUT" }],
  wires: [wire("A", "g"), wire("B", "g", "b"), wire("g", "Y")],
};

// A AND B built the long way: NAND followed by three inverters.
const and2Long: Circuit = {
  components: [
    { id: "A", type: "INPUT" }, { id: "B", type: "INPUT" },
    { id: "n", type: "NAND" }, { id: "i1", type: "NOT" }, { id: "i2", type: "NOT" }, { id: "i3", type: "NOT" },
    { id: "Y", type: "OUTPUT" },
  ],
  wires: [wire("A", "n"), wire("B", "n", "b"), wire("n", "i1"), wire("i1", "i2"), wire("i2", "i3"), wire("i3", "Y")],
};

describe("metrics", () => {
  it("counts gates and depth", () => {
    const m = metrics(and2);
    expect(m.gateCount).toBe(1);
    expect(m.depth).toBe(1);
    expect(m.perType).toEqual({ AND: 1 });
    const l = metrics(and2Long);
    expect(l.gateCount).toBe(4);
    expect(l.depth).toBe(4);
  });

  it("measures depth across state elements separately", () => {
    const c: Circuit = {
      components: [
        { id: "CLK", type: "CLOCK" }, { id: "F", type: "DFF" }, { id: "N", type: "NOT" }, { id: "Q", type: "OUTPUT" },
      ],
      wires: [wire("CLK", "F", "clk"), wire("F", "N", "a", "q"), wire("N", "F", "d"), wire("F", "Q", "a", "q")],
    };
    const m = metrics(c);
    expect(m.gateCount).toBe(1);
    expect(m.seqCount).toBe(1);
    expect(m.depth).toBe(1); // feedback through the flop is not a loop
  });

  it("reports null depth for a combinational loop", () => {
    const c: Circuit = {
      components: [{ id: "a", type: "NOT" }, { id: "b", type: "NOT" }, { id: "Y", type: "OUTPUT" }],
      wires: [wire("a", "b"), wire("b", "a"), wire("b", "Y")],
    };
    expect(metrics(c).depth).toBeNull();
  });
});

describe("equivalent", () => {
  it("accepts a functionally identical but larger circuit", () => {
    expect(equivalent(and2Long, and2).equal).toBe(true);
  });

  it("returns the first counterexample", () => {
    const orGate: Circuit = {
      ...and2,
      components: and2.components.map((c) => (c.id === "g" ? { ...c, type: "OR" } : c)),
    };
    const r = equivalent(orGate, and2);
    expect(r.equal).toBe(false);
    expect(r.mismatch?.inputs).toEqual({ A: 0, B: 1 });
    expect(r.mismatch?.expected.Y).toBe(0);
    expect(r.mismatch?.actual.Y).toBe(1);
  });

  it("treats X as a mismatch (floating input)", () => {
    const floating: Circuit = { ...and2, wires: [wire("A", "g"), wire("g", "Y")] };
    expect(equivalent(floating, and2).equal).toBe(false);
  });

  it("reports interface problems readably", () => {
    const noB: Circuit = { components: and2.components.filter((c) => c.id !== "B"), wires: [wire("A", "g"), wire("g", "Y")] };
    expect(equivalent(noB, and2).reason).toBe("Missing INPUT B");
    const extra: Circuit = { ...and2, components: [...and2.components, { id: "C", type: "INPUT" }] };
    expect(equivalent(extra, and2).reason).toBe("Unexpected INPUT C");
  });
});
