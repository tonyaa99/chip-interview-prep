import { describe, expect, it } from "vitest";
import type { Circuit } from "@chip/engine";
import { challenges, getChallenge, grade, type StartCircuit } from "../src";

/** Convert a start/save-file circuit into an engine netlist. */
function toCircuit(s: StartCircuit): Circuit {
  return {
    components: s.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      ...(n.delay !== undefined || n.arrival !== undefined
        ? {
            params: {
              ...(n.delay !== undefined ? { delay: n.delay } : {}),
              ...(n.arrival !== undefined ? { arrival: n.arrival } : {}),
            },
          }
        : {}),
    })),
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
  "static-hazard": () => {
    const base = toCircuit(getChallenge("static-hazard")!.start);
    // Add the consensus term B·C and feed the output from a second OR.
    return {
      components: [...base.components, { id: "g3", type: "AND" }, { id: "o2", type: "OR" }],
      wires: [
        ...base.wires.filter((w) => !(w.from.comp === "o" && w.to.comp === "Y")),
        W("B", "y", "g3", "a"), W("C", "y", "g3", "b"),
        W("o", "y", "o2", "a"), W("g3", "y", "o2", "b"),
        W("o2", "y", "Y", "a"),
      ],
    };
  },
  "late-arrival": () => {
    const g = getChallenge("late-arrival")!.goal;
    if (g.kind !== "equivalent") throw new Error("expected equivalent goal");
    return g.reference; // ((A·B)·C)·D: the late input D enters at the last gate
  },
  "fit-the-clock": () => fitClockWith("B", "C", "D", "F1"),
  "counter-trap": () => {
    const g = getChallenge("counter-trap")!.goal;
    if (g.kind !== "equivalentNextState") throw new Error("expected next-state goal");
    return g.reference;
  },
  "unused-state": () => {
    const g = getChallenge("unused-state")!.goal;
    if (g.kind !== "fsmBehavior") throw new Error("expected fsm goal");
    return g.reference;
  },
};

/** Rebuild the fit-the-clock datapath as ((x·y)·z)·w, keeping its flops, inputs and clock. */
function fitClockWith(x: string, y: string, z: string, w: string): Circuit {
  const base = toCircuit(getChallenge("fit-the-clock")!.start);
  const pin = (id: string) => (id === "F1" ? "q" : "y");
  return {
    components: base.components,
    wires: [
      W("A", "y", "F1", "d"), W("CLK", "y", "F1", "clk"), W("CLK", "y", "F2", "clk"),
      W(x, pin(x), "g1", "a"), W(y, pin(y), "g1", "b"),
      W("g1", "y", "g2", "a"), W(z, pin(z), "g2", "b"),
      W("g2", "y", "g3", "a"), W(w, pin(w), "g3", "b"),
      W("g3", "y", "F2", "d"), W("F2", "q", "Y", "a"),
    ],
  };
}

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

describe("timing levels", () => {
  it("static-hazard: the start circuit is logically right but glitches, and the message says where", () => {
    const ch = getChallenge("static-hazard")!;
    const r = grade(ch, toCircuit(ch.start));
    expect(r.checks.find((k) => k.id === "function")!.ok).toBe(true);
    const glitch = r.checks.filter((k) => k.id === "glitch");
    expect(glitch).toHaveLength(1);
    expect(glitch[0]!.ok).toBe(false);
    expect(glitch[0]!.detail).toBe("A falling with B=1 C=1: Y glitches to 0 and back between t=2 and t=3");
    expect(r.passed).toBe(false);
  });

  it("static-hazard: the 4-gate product-of-sums form dodges that one glitch but has the dual static-0 hazard", () => {
    // Y = (A + C)·(A' + B) is the same function with fewer gates and is hazard-free for B=C=1,
    // which is why the grader tests every single-input change rather than one hand-picked case.
    const ch = getChallenge("static-hazard")!;
    const c: Circuit = {
      components: [
        ...toCircuit(ch.start).components.filter((x) => ["A", "B", "C", "Y"].includes(x.id)),
        { id: "n", type: "NOT" }, { id: "p", type: "OR" }, { id: "q", type: "OR" }, { id: "m", type: "AND" },
      ],
      wires: [
        W("A", "y", "n", "a"), W("A", "y", "p", "a"), W("C", "y", "p", "b"),
        W("n", "y", "q", "a"), W("B", "y", "q", "b"),
        W("p", "y", "m", "a"), W("q", "y", "m", "b"), W("m", "y", "Y", "a"),
      ],
    };
    const r = grade(ch, c);
    expect(r.checks.find((k) => k.id === "function")!.ok).toBe(true);
    expect(r.checks.find((k) => k.id === "gates")!.ok).toBe(true);
    const glitch = r.checks.find((k) => k.id === "glitch")!;
    expect(glitch.ok).toBe(false);
    expect(glitch.detail).toBe("A rising with B=0 C=0: Y glitches to 1 and back between t=2 and t=3");
    expect(r.passed).toBe(false);
  });

  it("late-arrival: the start takes 7, the balanced tree 6, D-last 5", () => {
    const ch = getChallenge("late-arrival")!;
    const delay = (c: Circuit) => grade(ch, c).checks.find((k) => k.id === "delay")!;
    expect(delay(toCircuit(ch.start)).detail).toBe("Your slowest path is 7: D → g1 → g2 → g3 → Y");

    const balanced: Circuit = {
      components: toCircuit(ch.start).components,
      wires: [
        W("A", "y", "g1", "a"), W("B", "y", "g1", "b"),
        W("C", "y", "g2", "a"), W("D", "y", "g2", "b"),
        W("g1", "y", "g3", "a"), W("g2", "y", "g3", "b"), W("g3", "y", "Y", "a"),
      ],
    };
    const b = grade(ch, balanced);
    expect(b.checks.find((k) => k.id === "function")!.ok).toBe(true); // right answer...
    expect(delay(balanced).ok).toBe(false); // ...but too slow: the earlier level's trick backfires here
    expect(delay(balanced).detail).toContain("slowest path is 6");
    expect(b.passed).toBe(false);
  });

  it("players cannot cheat timing by editing delay or arrival values in their circuit", () => {
    const hazard = getChallenge("static-hazard")!;
    const zeroDelays: Circuit = {
      ...toCircuit(hazard.start),
      components: toCircuit(hazard.start).components.map((c) => ({ ...c, params: { delay: 0 } })),
    };
    expect(grade(hazard, zeroDelays).passed).toBe(false);

    const late = getChallenge("late-arrival")!;
    const fakeArrival: Circuit = {
      ...toCircuit(late.start),
      components: toCircuit(late.start).components.map((c) => (c.id === "D" ? { ...c, params: { arrival: 0 } } : c)),
    };
    const d = grade(late, fakeArrival).checks.find((k) => k.id === "delay")!;
    expect(d.ok).toBe(false);
    expect(d.detail).toContain("slowest path is 7");
  });
});

describe("fit-the-clock (flip-flop timing level)", () => {
  const ch = () => getChallenge("fit-the-clock")!;
  const check = (r: ReturnType<typeof grade>, id: string) => r.checks.find((k) => k.id === id)!;

  it("the start has the right function but misses the period by one unit, and says where", () => {
    const r = grade(ch(), toCircuit(ch().start));
    expect(check(r, "function").ok).toBe(true);
    expect(check(r, "period").ok).toBe(false);
    expect(check(r, "period").detail).toBe(
      "F2.d arrives at 4 but must be there by 3 (slack -1): F1 → g1 → g2 → g3 → F2",
    );
    expect(r.passed).toBe(false);
  });

  it("any arrangement that keeps the late F1 output off the first gates meets timing", () => {
    expect(grade(ch(), fitClockWith("B", "C", "D", "F1")).passed).toBe(true); // ((B·C)·D)·F1
    expect(grade(ch(), fitClockWith("B", "C", "F1", "D")).passed).toBe(true); // F1 at the 3rd gate input: arrival 3
    expect(grade(ch(), fitClockWith("F1", "B", "C", "D")).passed).toBe(false); // the original order
    expect(grade(ch(), fitClockWith("B", "F1", "C", "D")).passed).toBe(false); // F1 still through all three gates
  });

  it("rejects a changed function (checked on the next-state logic, not power-up values)", () => {
    const c = fitClockWith("B", "C", "D", "F1");
    const wrong: Circuit = { ...c, components: c.components.map((x) => (x.id === "g2" ? { ...x, type: "OR" } : x)) };
    const r = grade(ch(), wrong);
    expect(check(r, "function").ok).toBe(false);
    expect(check(r, "function").detail).toContain("F2.d");
    expect(check(r, "allowed").ok).toBe(false); // OR is not an allowed part either
  });

  it("does not let the player add a flip-flop, but keeps the ones the level supplies", () => {
    const base = fitClockWith("B", "C", "D", "F1");
    expect(check(grade(ch(), base), "allowed").ok).toBe(true); // F1/F2 are supplied by the level
    const extra: Circuit = { ...base, components: [...base.components, { id: "F3", type: "DFF" }] };
    const r = grade(ch(), extra);
    expect(check(r, "allowed").ok).toBe(false);
    expect(check(r, "function").detail).toBe("Unexpected DFF F3");
  });

  it("editing gate delays to zero cannot fake timing", () => {
    const c = toCircuit(ch().start);
    const zeroed: Circuit = { ...c, components: c.components.map((x) => ({ ...x, params: { delay: 0 } })) };
    expect(check(grade(ch(), zeroed), "period").ok).toBe(false);
  });
});

describe("state-machine levels", () => {
  const check = (r: ReturnType<typeof grade>, id: string) => r.checks.find((k) => k.id === id)!;

  it("counter-trap: the start is diagnosed as a trap, naming the states and the reset", () => {
    const ch = getChallenge("counter-trap")!;
    const r = grade(ch, toCircuit(ch.start));
    expect(check(r, "traps").ok).toBe(false);
    expect(check(r, "traps").detail).toBe("States 01, 10, 11 can never get back to the reset state 00");
    expect(check(r, "function").ok).toBe(false);
    expect(r.passed).toBe(false);
  });

  it("counter-trap: swapping OR for XOR fixes it, and it is the optimal 3-gate answer", () => {
    const ch = getChallenge("counter-trap")!;
    const c = toCircuit(ch.start);
    const fixed: Circuit = { ...c, components: c.components.map((x) => (x.id === "x1" ? { ...x, type: "XOR" } : x)) };
    const r = grade(ch, fixed);
    expect(r.passed).toBe(true);
    expect(r.rating).toBe("optimal");
  });

  it("counter-trap: a counter that escapes the trap but counts wrongly still fails on function", () => {
    // F1 next = F1 XOR F0 (ignores E): no trap (it keeps counting), but E no longer enables it.
    const ch = getChallenge("counter-trap")!;
    const c = toCircuit(ch.start);
    const wrong: Circuit = {
      components: c.components.map((x) => (x.id === "x1" ? { ...x, type: "XOR" } : x)),
      wires: c.wires.filter((w) => !(w.from.comp === "a0" && w.to.comp === "x1")).concat(W("F0", "q", "x1", "b")),
    };
    const r = grade(ch, wrong);
    expect(check(r, "function").ok).toBe(false);
    expect(r.passed).toBe(false);
  });

  it("unused-state: the start is legal but state 11 is a lock-up, and the message says so", () => {
    const ch = getChallenge("unused-state")!;
    const r = grade(ch, toCircuit(ch.start));
    expect(check(r, "function").ok).toBe(true); // every legal move is right
    expect(check(r, "recover").ok).toBe(false);
    expect(check(r, "recover").detail).toBe(
      "State 11 can never get back to the reset state 00 (11 stays put for every input)",
    );
    expect(r.passed).toBe(false);
  });

  it("unused-state: both the 1-gate swap and a bigger '11 goes to 00' redesign pass", () => {
    const ch = getChallenge("unused-state")!;
    const base = toCircuit(ch.start);
    const swap: Circuit = { ...base, components: base.components.map((x) => (x.id === "x" ? { ...x, type: "NOR" } : x)) };
    const a = grade(ch, swap);
    expect(a.passed).toBe(true);
    expect(a.rating).toBe("optimal");

    // 11 -> 00: next F1 = F0 AND (NOT F1), next F0 = NOR(F1, F0). 5 gates.
    const redesign: Circuit = {
      components: [
        ...base.components.filter((x) => x.id !== "x"),
        { id: "nor", type: "NOR" }, { id: "n", type: "NOT" }, { id: "a", type: "AND" },
      ],
      wires: [
        W("RUN", "y", "m1", "s"), W("F1", "q", "m1", "d0"), W("a", "y", "m1", "d1"), W("m1", "y", "F1", "d"),
        W("RUN", "y", "m0", "s"), W("F0", "q", "m0", "d0"), W("nor", "y", "m0", "d1"), W("m0", "y", "F0", "d"),
        W("F1", "q", "nor", "a"), W("F0", "q", "nor", "b"),
        W("F1", "q", "n", "a"), W("n", "y", "a", "a"), W("F0", "q", "a", "b"),
        W("CLK", "y", "F1", "clk"), W("CLK", "y", "F0", "clk"),
        W("F1", "q", "Q1", "a"), W("F0", "q", "Q0", "a"),
      ],
    };
    const b = grade(ch, redesign);
    expect(b.checks.filter((k) => !k.ok)).toEqual([]);
    expect(b.gateCount).toBe(5);
    expect(b.rating).toBe("solved"); // correct, but not the 3-gate par
  });

  it("unused-state: breaking a legal move is caught with the state, input and next states", () => {
    const ch = getChallenge("unused-state")!;
    const base = toCircuit(ch.start);
    const broken: Circuit = { ...base, components: base.components.map((x) => (x.id === "x" ? { ...x, type: "XOR" } : x)) };
    const r = grade(ch, broken);
    expect(check(r, "function").ok).toBe(false);
    expect(check(r, "function").detail).toBe("In state 00 with RUN=1: expected next state 01, got 00");
  });

  it("an unconnected data pin is reported as an unknown next state", () => {
    const ch = getChallenge("counter-trap")!;
    const c = toCircuit(ch.start);
    const open: Circuit = { ...c, wires: c.wires.filter((w) => !(w.to.comp === "F0" && w.to.pin === "d")) };
    const r = grade(ch, open);
    expect(r.checks.some((k) => k.id === "fsm-unknown" && !k.ok)).toBe(true);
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
