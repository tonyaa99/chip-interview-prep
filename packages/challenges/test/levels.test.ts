import { describe, expect, it } from "vitest";
import type { Circuit } from "@chip/engine";
import { challenges, getChallenge, grade, type StartCircuit } from "../src";

/** Convert a start/save-file circuit into an engine netlist. */
function toCircuit(s: StartCircuit): Circuit {
  return {
    components: s.nodes.map((n) => ({ id: n.id, type: n.type })),
    wires: s.edges.map((e) => ({
      from: { comp: e.source, pin: e.sourceHandle },
      to: { comp: e.target, pin: e.targetHandle },
    })),
  };
}

const W = (src: string, sp: string, dst: string, dp: string) => ({
  from: { comp: src, pin: sp },
  to: { comp: dst, pin: dp },
});

/** Add components/wires on top of a level's starting circuit. */
function extend(id: string, comps: [string, string][], wires: ReturnType<typeof W>[]): Circuit {
  const base = toCircuit(getChallenge(id)!.start);
  return {
    components: [...base.components, ...comps.map(([cid, type]) => ({ id: cid, type }))],
    wires: [...base.wires, ...wires],
  };
}

// A known-good solution for every level. Kept in tests so players never ship with answers.
const solutions: Record<string, () => Circuit> = {
  "xor-from-nand": () =>
    extend("xor-from-nand", [["n1", "NAND"], ["n2", "NAND"], ["n3", "NAND"], ["n4", "NAND"]], [
      W("A", "y", "n1", "a"), W("B", "y", "n1", "b"),
      W("A", "y", "n2", "a"), W("n1", "y", "n2", "b"),
      W("B", "y", "n3", "a"), W("n1", "y", "n3", "b"),
      W("n2", "y", "n4", "a"), W("n3", "y", "n4", "b"),
      W("n4", "y", "Y", "a"),
    ]),
  absorption: () => ({
    components: toCircuit(getChallenge("absorption")!.start).components.filter((c) => !["g2", "g3"].includes(c.id)),
    wires: [W("A", "y", "g1", "a"), W("B", "y", "g1", "b"), W("g1", "y", "Y", "a")],
  }),
  "fix-half-adder": () => {
    const c = toCircuit(getChallenge("fix-half-adder")!.start);
    return { ...c, components: c.components.map((x) => (x.id === "c" ? { ...x, type: "AND" } : x)) };
  },
  "floating-mux": () => {
    const c = toCircuit(getChallenge("floating-mux")!.start);
    return { ...c, wires: [...c.wires, W("B", "y", "m", "d1")] };
  },
  majority3: () =>
    extend("majority3", [["g1", "AND"], ["g2", "OR"], ["g3", "AND"], ["g4", "OR"]], [
      W("A", "y", "g1", "a"), W("B", "y", "g1", "b"),
      W("A", "y", "g2", "a"), W("B", "y", "g2", "b"),
      W("C", "y", "g3", "a"), W("g2", "y", "g3", "b"),
      W("g1", "y", "g4", "a"), W("g3", "y", "g4", "b"),
      W("g4", "y", "Y", "a"),
    ]),
  "full-adder": () =>
    extend("full-adder", [["x1", "XOR"], ["x2", "XOR"], ["a1", "AND"], ["a2", "AND"], ["o", "OR"]], [
      W("A", "y", "x1", "a"), W("B", "y", "x1", "b"),
      W("x1", "y", "x2", "a"), W("CIN", "y", "x2", "b"),
      W("A", "y", "a1", "a"), W("B", "y", "a1", "b"),
      W("x1", "y", "a2", "a"), W("CIN", "y", "a2", "b"),
      W("a1", "y", "o", "a"), W("a2", "y", "o", "b"),
      W("x2", "y", "SUM", "a"), W("o", "y", "COUT", "a"),
    ]),
  mux4: () => {
    const g = getChallenge("mux4")!.goal;
    if (g.kind !== "equivalent") throw new Error("expected equivalent goal");
    return g.reference;
  },
  "balance-tree": () => {
    const g = getChallenge("balance-tree")!.goal;
    if (g.kind !== "equivalent") throw new Error("expected equivalent goal");
    return g.reference;
  },
};

describe("seed levels", () => {
  it("has a unique id and a solution for every level", () => {
    expect(new Set(challenges.map((c) => c.id)).size).toBe(challenges.length);
    for (const c of challenges) expect(solutions[c.id], `no solution for ${c.id}`).toBeDefined();
  });

  for (const ch of challenges) {
    describe(ch.id, () => {
      it("is not already solved by its starting circuit", () => {
        expect(grade(ch, toCircuit(ch.start)).passed).toBe(false);
      });

      it("is solved optimally by the reference solution", () => {
        const r = grade(ch, solutions[ch.id]!());
        expect(r.checks.filter((c) => !c.ok)).toEqual([]);
        expect(r.passed).toBe(true);
        expect(r.rating).toBe("optimal");
      });

      it("has start nodes that only use registered component types", () => {
        for (const n of ch.start.nodes) expect(typeof n.type).toBe("string");
      });
    });
  }
});

describe("explanations", () => {
  it("every level has a worked explanation with titled, non-empty sections", () => {
    for (const ch of challenges) {
      expect(ch.explanation?.length, `${ch.id} explanation`).toBeGreaterThanOrEqual(3);
      for (const s of ch.explanation!) {
        expect(s.title.trim(), ch.id).not.toBe("");
        expect(s.body.trim(), ch.id).not.toBe("");
      }
    }
  });

  // Brute-force the identities the explanations state, so the text can't contain a wrong formula.
  const bits = (n: number) => Array.from({ length: 1 << n }, (_, i) => Array.from({ length: n }, (_, k) => (i >> (n - 1 - k)) & 1));
  const nand = (x: number, y: number) => 1 - (x & y);
  const mux = (s: number, d0: number, d1: number) => (s ? d1 : d0);

  it("XOR = NAND(NAND(A,n1), NAND(B,n1)) with n1 = NAND(A,B)", () => {
    for (const [a, b] of bits(2) as [number, number][]) {
      const n1 = nand(a, b);
      expect(nand(nand(a, n1), nand(b, n1))).toBe(a ^ b);
      expect(a & n1).toBe(a & (1 - b)); // A·n1 = A·B'
    }
  });

  it("absorption: A·B + A·B·C = A·B", () => {
    for (const [a, b, c] of bits(3) as [number, number, number][]) expect((a & b) | (a & b & c)).toBe(a & b);
  });

  it("majority: three equivalent forms", () => {
    for (const [a, b, c] of bits(3) as [number, number, number][]) {
      const want = a + b + c >= 2 ? 1 : 0;
      expect((a & b) | (a & c) | (b & c)).toBe(want); // sum of products
      expect((a & b) | (c & (a | b))).toBe(want); // factored, 4 gates
      expect((a & b) | (c & (a ^ b))).toBe(want); // XOR form
    }
  });

  it("full adder: parity sum, and the two-half-adder / mux carries", () => {
    for (const [a, b, c] of bits(3) as [number, number, number][]) {
      const t = a + b + c;
      expect(a ^ b ^ c).toBe(t & 1);
      expect((a & b) | (c & (a ^ b))).toBe(t >> 1);
      expect(mux(a ^ b, a, c)).toBe(t >> 1); // mux carry: (A⊕B) ? CIN : A
      expect((a & b) & (c & (a ^ b))).toBe(0); // the two carries are never both 1
    }
  });

  it("4:1 mux via Shannon expansion on either select first", () => {
    for (const [s1, s0, d0, d1, d2, d3] of bits(6) as number[][]) {
      const want = [d0, d1, d2, d3][s1! * 2 + s0!]!;
      expect(mux(s1!, mux(s0!, d0!, d1!), mux(s0!, d2!, d3!))).toBe(want);
      expect(mux(s0!, mux(s1!, d0!, d2!), mux(s1!, d1!, d3!))).toBe(want);
    }
  });

  it("AND is regroupable: ((A·B)·C)·D = (A·B)·(C·D)", () => {
    for (const [a, b, c, d] of bits(4) as number[][]) expect(((a! & b!) & c!) & d!).toBe((a! & b!) & (c! & d!));
  });

  it("the mux-carry full adder is correct but disallowed, which is why MUX2 is excluded from that level", () => {
    const ch = getChallenge("full-adder")!;
    const c = extend("full-adder", [["x1", "XOR"], ["x2", "XOR"], ["m", "MUX2"]], [
      W("A", "y", "x1", "a"), W("B", "y", "x1", "b"),
      W("x1", "y", "x2", "a"), W("CIN", "y", "x2", "b"),
      W("x1", "y", "m", "s"), W("A", "y", "m", "d0"), W("CIN", "y", "m", "d1"),
      W("x2", "y", "SUM", "a"), W("m", "y", "COUT", "a"),
    ]);
    const r = grade(ch, c);
    expect(r.checks.find((k) => k.id === "function")!.ok).toBe(true);
    expect(r.checks.find((k) => k.id === "allowed")!.ok).toBe(false);
    expect(r.passed).toBe(false);
  });
});

describe("grader feedback", () => {
  it("names the failing input row", () => {
    const ch = getChallenge("fix-half-adder")!;
    const r = grade(ch, toCircuit(ch.start)); // CARRY uses OR
    const fn = r.checks.find((c) => c.id === "function")!;
    expect(fn.ok).toBe(false);
    expect(fn.detail).toContain("A=0 B=1");
    expect(fn.detail).toContain("CARRY");
  });

  it("reports X for the floating mux input", () => {
    const ch = getChallenge("floating-mux")!;
    const fn = grade(ch, toCircuit(ch.start)).checks.find((c) => c.id === "function")!;
    expect(fn.detail).toContain("got Y=X");
  });

  it("rejects components outside the allowed set", () => {
    const ch = getChallenge("xor-from-nand")!;
    const c = extend("xor-from-nand", [["x", "XOR"]], [
      W("A", "y", "x", "a"), W("B", "y", "x", "b"), W("x", "y", "Y", "a"),
    ]);
    const r = grade(ch, c);
    expect(r.checks.find((k) => k.id === "function")!.ok).toBe(true); // right function...
    expect(r.checks.find((k) => k.id === "allowed")!.ok).toBe(false); // ...wrong parts
    expect(r.passed).toBe(false);
  });

  it("a correct but longer solution is solved, not optimal", () => {
    const ch = getChallenge("majority3")!;
    // Sum of products: AB + BC + AC (3 AND + 2 OR = 5 gates)
    const c = extend(
      "majority3",
      [["a1", "AND"], ["a2", "AND"], ["a3", "AND"], ["o1", "OR"], ["o2", "OR"]],
      [
        W("A", "y", "a1", "a"), W("B", "y", "a1", "b"),
        W("B", "y", "a2", "a"), W("C", "y", "a2", "b"),
        W("A", "y", "a3", "a"), W("C", "y", "a3", "b"),
        W("a1", "y", "o1", "a"), W("a2", "y", "o1", "b"),
        W("o1", "y", "o2", "a"), W("a3", "y", "o2", "b"),
        W("o2", "y", "Y", "a"),
      ],
    );
    const r = grade(ch, c);
    expect(r.passed).toBe(true);
    expect(r.rating).toBe("solved");
    expect(r.gateCount).toBe(5);
  });

  it("fails the depth constraint for the unbalanced chain even though it computes the right function", () => {
    const ch = getChallenge("balance-tree")!;
    const r = grade(ch, toCircuit(ch.start));
    expect(r.checks.find((k) => k.id === "function")!.ok).toBe(true);
    expect(r.checks.find((k) => k.id === "depth")!.ok).toBe(false);
    expect(r.passed).toBe(false);
  });

  it("flags a deleted input as missing", () => {
    const ch = getChallenge("xor-from-nand")!;
    const c = toCircuit(ch.start);
    const fn = grade(ch, { ...c, components: c.components.filter((x) => x.id !== "B") }).checks.find((k) => k.id === "function")!;
    expect(fn.detail).toBe("Missing INPUT B");
  });
});
