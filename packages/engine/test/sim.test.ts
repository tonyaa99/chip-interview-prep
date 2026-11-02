import { describe, expect, it } from "vitest";
import { simulate, truthTable, validate, type Circuit } from "../src";

const w = (a: string, b: string, p = "a") => {
  const [fc, fp = "y"] = a.split(".");
  return { from: { comp: fc!, pin: fp }, to: { comp: b, pin: p } };
};

const halfAdder: Circuit = {
  components: [
    { id: "A", type: "INPUT" },
    { id: "B", type: "INPUT" },
    { id: "x", type: "XOR" },
    { id: "n", type: "AND" },
    { id: "SUM", type: "OUTPUT" },
    { id: "CARRY", type: "OUTPUT" },
  ],
  wires: [
    w("A", "x", "a"), w("B", "x", "b"),
    w("A", "n", "a"), w("B", "n", "b"),
    w("x", "SUM"), w("n", "CARRY"),
  ],
};

const fullAdder: Circuit = {
  components: [
    { id: "A", type: "INPUT" },
    { id: "B", type: "INPUT" },
    { id: "CIN", type: "INPUT" },
    { id: "x1", type: "XOR" },
    { id: "x2", type: "XOR" },
    { id: "a1", type: "AND" },
    { id: "a2", type: "AND" },
    { id: "o", type: "OR" },
    { id: "SUM", type: "OUTPUT" },
    { id: "COUT", type: "OUTPUT" },
  ],
  wires: [
    w("A", "x1", "a"), w("B", "x1", "b"),
    w("x1", "x2", "a"), w("CIN", "x2", "b"),
    w("A", "a1", "a"), w("B", "a1", "b"),
    w("x1", "a2", "a"), w("CIN", "a2", "b"),
    w("a1", "o", "a"), w("a2", "o", "b"),
    w("x2", "SUM"), w("o", "COUT"),
  ],
};

describe("combinational simulation", () => {
  it("half adder truth table", () => {
    const rows = truthTable(halfAdder);
    expect(rows.map((r) => [r.inputs.A, r.inputs.B, r.outputs.SUM, r.outputs.CARRY])).toEqual([
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [1, 0, 1, 0],
      [1, 1, 0, 1],
    ]);
  });

  it("full adder matches arithmetic for all 8 inputs", () => {
    for (const r of truthTable(fullAdder)) {
      const total = r.inputs.A! + r.inputs.B! + r.inputs.CIN!;
      expect(r.outputs.SUM).toBe(total & 1);
      expect(r.outputs.COUT).toBe(total >> 1);
    }
  });

  it("uses INPUT params when no override is given", () => {
    const c: Circuit = {
      components: [
        { id: "A", type: "INPUT", params: { value: 1 } },
        { id: "n", type: "NOT" },
        { id: "Q", type: "OUTPUT" },
      ],
      wires: [w("A", "n"), w("n", "Q")],
    };
    expect(simulate(c).outputs.Q).toBe(0);
    expect(simulate(c, { A: 0 }).outputs.Q).toBe(1);
  });

  it("unconnected input reads X and warns", () => {
    const c: Circuit = {
      components: [{ id: "g", type: "AND" }, { id: "Q", type: "OUTPUT" }],
      wires: [w("g", "Q")],
    };
    const r = simulate(c);
    expect(r.outputs.Q).toBe("X");
    expect(r.issues.some((i) => i.level === "warning")).toBe(true);
  });

  it("MUX2 selects", () => {
    const c: Circuit = {
      components: [
        { id: "S", type: "INPUT" }, { id: "D0", type: "INPUT", params: { value: 0 } },
        { id: "D1", type: "INPUT", params: { value: 1 } },
        { id: "m", type: "MUX2" }, { id: "Q", type: "OUTPUT" },
      ],
      wires: [w("S", "m", "s"), w("D0", "m", "d0"), w("D1", "m", "d1"), w("m", "Q")],
    };
    expect(simulate(c, { S: 0 }).outputs.Q).toBe(0);
    expect(simulate(c, { S: 1 }).outputs.Q).toBe(1);
  });
});

describe("combinational loops", () => {
  it("cross-coupled NORs without state are flagged and resolve to X", () => {
    const c: Circuit = {
      components: [
        { id: "S", type: "INPUT" }, { id: "R", type: "INPUT" },
        { id: "n1", type: "NOR" }, { id: "n2", type: "NOR" },
        { id: "Q", type: "OUTPUT" },
      ],
      wires: [
        w("R", "n1", "a"), w("n2", "n1", "b"),
        w("S", "n2", "a"), w("n1", "n2", "b"),
        w("n1", "Q"),
      ],
    };
    const r = simulate(c, { S: 0, R: 0 });
    expect(r.loopComponents.sort()).toEqual(["Q", "n1", "n2"]);
    expect(r.outputs.Q).toBe("X");
  });
});

describe("validate", () => {
  it("rejects multiple drivers, bad pins and unknown types", () => {
    const c: Circuit = {
      components: [
        { id: "A", type: "INPUT" }, { id: "B", type: "INPUT" },
        { id: "n", type: "NOT" }, { id: "z", type: "FLUX" },
      ],
      wires: [w("A", "n"), w("B", "n"), w("A", "n", "nope")],
    };
    const msgs = validate(c).filter((i) => i.level === "error").map((i) => i.message);
    expect(msgs.some((m) => m.includes("multiple drivers"))).toBe(true);
    expect(msgs.some((m) => m.includes("not an input pin"))).toBe(true);
    expect(msgs.some((m) => m.includes("Unknown component type"))).toBe(true);
  });
});
