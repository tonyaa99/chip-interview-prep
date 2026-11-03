import { describe, expect, it } from "vitest";
import { equivalent, equivalentNextState, metrics, type Circuit } from "../src";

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

describe("equivalentNextState", () => {
  // F2.d = F1.q · B · C   (chain), clocked by CLK; OUTPUT Y reads F2.
  const make = (gates: [string, string][], wires: ReturnType<typeof wire>[]): Circuit => ({
    components: [
      { id: "B", type: "INPUT" }, { id: "C", type: "INPUT" }, { id: "CLK", type: "CLOCK" },
      { id: "F1", type: "DFF" }, { id: "F2", type: "DFF" }, { id: "Y", type: "OUTPUT" },
      ...gates.map(([id, type]) => ({ id, type })),
    ],
    wires: [wire("CLK", "F1", "clk"), wire("CLK", "F2", "clk"), wire("F2", "Y", "a", "q"), ...wires],
  });
  const chain = make([["g1", "AND"], ["g2", "AND"]], [
    wire("F1", "g1", "a", "q"), wire("B", "g1", "b"), wire("g1", "g2", "a"), wire("C", "g2", "b"), wire("g2", "F2", "d"),
  ]);
  const regrouped = make([["h1", "AND"], ["h2", "AND"]], [
    wire("B", "h1", "a"), wire("C", "h1", "b"), wire("F1", "h2", "a", "q"), wire("h1", "h2", "b"), wire("h2", "F2", "d"),
  ]);

  it("accepts a regrouped but equivalent next-state function", () => {
    expect(equivalentNextState(regrouped, chain).equal).toBe(true);
  });

  it("is not vacuous: plain equivalent() cannot tell these apart when all flops power up X, this can", () => {
    const wrong = make([["h1", "OR"], ["h2", "AND"]], [
      wire("B", "h1", "a"), wire("C", "h1", "b"), wire("F1", "h2", "a", "q"), wire("h1", "h2", "b"), wire("h2", "F2", "d"),
    ]);
    expect(equivalent(wrong, chain).equal).toBe(true); // both outputs are X from power-up: a false pass
    const r = equivalentNextState(wrong, chain);
    expect(r.equal).toBe(false);
    expect(Object.keys(r.mismatch!.inputs).sort()).toEqual(["B", "C", "F1.q", "F2.q"]);
    expect(Object.keys(r.mismatch!.expected)).toContain("F2.d");
  });

  it("requires the same flip-flops", () => {
    const noF1: Circuit = { ...chain, components: chain.components.filter((c) => c.id !== "F1"), wires: chain.wires.filter((w) => w.to.comp !== "F1" && w.from.comp !== "F1") };
    expect(equivalentNextState(noF1, chain).reason).toBe("Missing DFF F1");
  });
});
