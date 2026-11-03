import { getComponentDef, type Circuit } from "@chip/engine";
import { explanations } from "./explanations";
import type { Challenge, Goal, StartCircuit } from "./types";

// ---- small builders so levels read like schematics ----

/** Wires are "src>dst.pin" (src uses its first output pin), e.g. "A>g1.a". */
function build(comps: [id: string, type: string][], wires: string[]): Circuit {
  const typeOf = new Map(comps);
  return {
    components: comps.map(([id, type]) => ({ id, type })),
    wires: wires.map((w) => {
      const [src, dst] = w.split(">") as [string, string];
      const [dc, dp] = dst.split(".") as [string, string];
      const outPin = getComponentDef(typeOf.get(src)!)!.outputs[0]!;
      return { from: { comp: src, pin: outPin }, to: { comp: dc, pin: dp } };
    }),
  };
}

/** Attach editor positions to a circuit to make it a loadable start state. */
function startFrom(
  circuit: Circuit,
  pos: Record<string, [number, number]>,
  timing: Record<string, { delay?: number; arrival?: number }> = {},
): StartCircuit {
  return {
    version: 1,
    nodes: circuit.components.map((c) => {
      const [x, y] = pos[c.id] ?? [300, 100];
      return {
        id: c.id,
        type: c.type,
        x,
        y,
        ...(c.type === "INPUT" ? { value: 0 as const } : {}),
        ...(timing[c.id] ?? {}),
      };
    }),
    edges: circuit.wires.map((w) => ({
      source: w.from.comp,
      sourceHandle: w.from.pin,
      target: w.to.comp,
      targetHandle: w.to.pin,
    })),
  };
}

/** Full truth table from a function over input bits (first input is the most significant). */
function table(ins: string[], outs: string[], fn: (bits: number[]) => number[]): Goal {
  const rows: { in: Record<string, 0 | 1>; out: Record<string, 0 | 1> }[] = [];
  for (let n = 0; n < 1 << ins.length; n++) {
    const bits = ins.map((_, i) => (n >> (ins.length - 1 - i)) & 1);
    const res = fn(bits);
    rows.push({
      in: Object.fromEntries(ins.map((k, i) => [k, bits[i] as 0 | 1])),
      out: Object.fromEntries(outs.map((k, i) => [k, res[i] as 0 | 1])),
    });
  }
  return { kind: "truthTable", rows };
}

/** Input switches down the left edge, outputs down the right. */
function ioPositions(ins: string[], outs: string[], outX = 640): Record<string, [number, number]> {
  const p: Record<string, [number, number]> = {};
  ins.forEach((id, i) => (p[id] = [40, 40 + i * 100]));
  outs.forEach((id, i) => (p[id] = [outX, 40 + i * 100 + 40]));
  return p;
}

const ALL_GATES = ["BUF", "NOT", "AND", "OR", "NAND", "NOR", "XOR", "XNOR", "MUX2"];

// ---- levels ----

const xorFromNand: Challenge = {
  id: "xor-from-nand",
  title: "XOR from NANDs",
  kind: "implement",
  roles: ["logic-design"],
  difficulty: 1,
  prompt:
    "NAND is a universal gate: any logic function can be built from it. Build Y = A XOR B using only NAND gates. " +
    "Fewer gates is better; the classic solution needs just four.",
  start: startFrom(build([["A", "INPUT"], ["B", "INPUT"], ["Y", "OUTPUT"]], []), ioPositions(["A", "B"], ["Y"])),
  goal: table(["A", "B"], ["Y"], ([a, b]) => [a! ^ b!]),
  allowedTypes: ["NAND"],
  maxGates: 5,
  par: 4,
  hints: [
    "Start with n1 = NAND(A, B).",
    "Feed n1 into two more NANDs: NAND(A, n1) and NAND(B, n1).",
    "Combine those two with a final NAND to get Y.",
  ],
};

const absorption: Challenge = (() => {
  const start = build(
    [["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["g1", "AND"], ["g2", "AND"], ["g3", "OR"], ["Y", "OUTPUT"]],
    ["A>g1.a", "B>g1.b", "g1>g2.a", "C>g2.b", "g1>g3.a", "g2>g3.b", "g3>Y.a"],
  );
  return {
    id: "absorption",
    title: "Redundant logic",
    kind: "optimize",
    roles: ["logic-design", "physical"],
    difficulty: 1,
    prompt:
      "This circuit computes Y = (A·B) + (A·B·C). It works, but it wastes area and power. " +
      "Simplify it to the fewest gates without changing what it does. (Boolean absorption: X + X·Z = X.)",
    start: startFrom(start, {
      ...ioPositions(["A", "B", "C"], ["Y"], 720),
      g1: [240, 40], g2: [420, 130], g3: [570, 70],
    }),
    goal: { kind: "equivalent", reference: build([["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["g", "AND"], ["Y", "OUTPUT"]], ["A>g.a", "B>g.b", "g>Y.a"]) },
    allowedTypes: ALL_GATES,
    maxGates: 1,
    par: 1,
    hints: [
      "Look at what C does: when A·B is 1, the whole OR is already 1.",
      "The result depends only on A and B.",
    ],
  };
})();

const fixHalfAdder: Challenge = (() => {
  const start = build(
    [["A", "INPUT"], ["B", "INPUT"], ["x", "XOR"], ["c", "OR"], ["SUM", "OUTPUT"], ["CARRY", "OUTPUT"]],
    ["A>x.a", "B>x.b", "A>c.a", "B>c.b", "x>SUM.a", "c>CARRY.a"],
  );
  return {
    id: "fix-half-adder",
    title: "Broken half adder",
    kind: "debug",
    roles: ["verification", "post-silicon"],
    difficulty: 1,
    prompt:
      "A half adder should output SUM = A xor B and CARRY = A and B. Someone's version fails in the lab. " +
      "Toggle the inputs, compare with the truth table, find the faulty gate, and fix it.",
    start: startFrom(start, { ...ioPositions(["A", "B"], ["SUM", "CARRY"], 560), x: [260, 40], c: [260, 200] }),
    goal: table(["A", "B"], ["SUM", "CARRY"], ([a, b]) => [a! ^ b!, a! & b!]),
    allowedTypes: ALL_GATES,
    maxGates: 2,
    par: 2,
    hints: ["SUM is right. Which input combination makes CARRY wrong?", "CARRY should be 1 only when both A and B are 1."],
  };
})();

const floatingMux: Challenge = (() => {
  const start = build(
    [["S", "INPUT"], ["A", "INPUT"], ["B", "INPUT"], ["m", "MUX2"], ["Y", "OUTPUT"]],
    ["S>m.s", "A>m.d0", "m>Y.a"],
  );
  return {
    id: "floating-mux",
    title: "Where does the X come from?",
    kind: "debug",
    roles: ["verification", "post-silicon"],
    difficulty: 1,
    prompt:
      "Y should be A when S=0 and B when S=1. In simulation Y shows X (unknown) for some inputs. " +
      "Find out why and fix it. (An unconnected input reads as X, a classic cause of X-propagation bugs.)",
    start: startFrom(start, { ...ioPositions(["S", "A", "B"], ["Y"], 560), m: [300, 100] }),
    goal: table(["S", "A", "B"], ["Y"], ([s, a, b]) => [s ? b! : a!]),
    allowedTypes: ALL_GATES,
    maxGates: 1,
    par: 1,
    hints: ["Hover the pins or look at the MUX's D0/D1 inputs.", "One data input has no wire."],
  };
})();

const majority3: Challenge = {
  id: "majority3",
  title: "Majority vote",
  kind: "implement",
  roles: ["logic-design"],
  difficulty: 2,
  prompt:
    "Build a 3-input majority gate: Y = 1 when at least two of A, B, C are 1. " +
    "The sum-of-products form A·B + B·C + A·C takes 5 gates. There is a 4-gate version. Can you find it?",
  start: startFrom(
    build([["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["Y", "OUTPUT"]], []),
    ioPositions(["A", "B", "C"], ["Y"]),
  ),
  goal: table(["A", "B", "C"], ["Y"], ([a, b, c]) => [a! + b! + c! >= 2 ? 1 : 0]),
  allowedTypes: ["AND", "OR", "NAND", "NOR", "NOT", "XOR", "XNOR"],
  maxGates: 5,
  par: 4,
  hints: [
    "Majority = A·B + C·(A + B).",
    "If A and B are both 1, the answer is 1. Otherwise C breaks the tie when exactly one of A, B is 1.",
  ],
};

const fullAdder: Challenge = {
  id: "full-adder",
  title: "Full adder",
  kind: "implement",
  roles: ["logic-design"],
  difficulty: 2,
  prompt:
    "Build a 1-bit full adder: SUM = A xor B xor CIN, COUT = carry out of A + B + CIN. " +
    "A good solution uses 5 gates (two XOR, two AND, one OR).",
  start: startFrom(
    build([["A", "INPUT"], ["B", "INPUT"], ["CIN", "INPUT"], ["SUM", "OUTPUT"], ["COUT", "OUTPUT"]], []),
    ioPositions(["A", "B", "CIN"], ["SUM", "COUT"]),
  ),
  goal: table(["A", "B", "CIN"], ["SUM", "COUT"], ([a, b, c]) => {
    const t = a! + b! + c!;
    return [t & 1, t >> 1];
  }),
  // No MUX2: a mux-based carry solves it in 3 parts, which would make "5 gates" misleading.
  allowedTypes: ["BUF", "NOT", "AND", "OR", "NAND", "NOR", "XOR", "XNOR"],
  maxGates: 6,
  par: 5,
  hints: [
    "Two half adders plus an OR: first add A and B, then add CIN to that sum.",
    "COUT = (A·B) + (CIN·(A xor B)).",
  ],
};

const mux4: Challenge = (() => {
  const ins = ["S0", "S1", "D0", "D1", "D2", "D3"];
  const reference = build(
    [["S0", "INPUT"], ["S1", "INPUT"], ["D0", "INPUT"], ["D1", "INPUT"], ["D2", "INPUT"], ["D3", "INPUT"],
     ["m0", "MUX2"], ["m1", "MUX2"], ["m2", "MUX2"], ["Y", "OUTPUT"]],
    ["S0>m0.s", "D0>m0.d0", "D1>m0.d1", "S0>m1.s", "D2>m1.d0", "D3>m1.d1", "S1>m2.s", "m0>m2.d0", "m1>m2.d1", "m2>Y.a"],
  );
  return {
    id: "mux4",
    title: "4:1 mux from 2:1 muxes",
    kind: "implement",
    roles: ["logic-design"],
    difficulty: 2,
    prompt:
      "Build a 4-to-1 multiplexer from 2-to-1 muxes only. Y = D0, D1, D2 or D3 depending on {S1, S0} " +
      "(00, 01, 10, 11). Use as few muxes as possible.",
    start: startFrom(build([...ins.map((i): [string, string] => [i, "INPUT"]), ["Y", "OUTPUT"]], []), ioPositions(ins, ["Y"], 700)),
    goal: { kind: "equivalent", reference },
    allowedTypes: ["MUX2"],
    maxGates: 3,
    par: 3,
    hints: [
      "Use two muxes to pick between (D0, D1) and (D2, D3), both selected by S0.",
      "Then a third mux, selected by S1, picks between those two results.",
    ],
  };
})();

const balanceTree: Challenge = (() => {
  const start = build(
    [["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["D", "INPUT"], ["g1", "AND"], ["g2", "AND"], ["g3", "AND"], ["Y", "OUTPUT"]],
    ["A>g1.a", "B>g1.b", "g1>g2.a", "C>g2.b", "g2>g3.a", "D>g3.b", "g3>Y.a"],
  );
  return {
    id: "balance-tree",
    title: "Shorten the critical path",
    kind: "optimize",
    roles: ["physical", "logic-design"],
    difficulty: 2,
    prompt:
      "Y = A·B·C·D is built as a chain of three AND gates, so the signal from A passes through 3 gates. " +
      "Restructure it so no path is longer than 2 gates. Total gate count can stay the same. " +
      "(Timing is limited by the longest path, so balancing a tree is a standard physical-design fix.)",
    start: startFrom(start, { ...ioPositions(["A", "B", "C", "D"], ["Y"], 720), g1: [240, 40], g2: [400, 110], g3: [560, 180] }),
    goal: { kind: "equivalent", reference: build([["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["D", "INPUT"], ["g1", "AND"], ["g2", "AND"], ["g3", "AND"], ["Y", "OUTPUT"]], ["A>g1.a", "B>g1.b", "C>g2.a", "D>g2.b", "g1>g3.a", "g2>g3.b", "g3>Y.a"]) },
    allowedTypes: ["AND"],
    maxGates: 3,
    maxDepth: 2,
    par: 3,
    hints: ["AND is associative: (A·B)·(C·D) equals ((A·B)·C)·D.", "Combine two pairs first, then combine the results."],
  };
})();

const staticHazard: Challenge = (() => {
  const start = build(
    [["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["n", "NOT"], ["g1", "AND"], ["g2", "AND"], ["o", "OR"], ["Y", "OUTPUT"]],
    ["A>g1.a", "B>g1.b", "A>n.a", "n>g2.a", "C>g2.b", "g1>o.a", "g2>o.b", "o>Y.a"],
  );
  return {
    id: "static-hazard",
    title: "Kill the glitch",
    kind: "debug",
    roles: ["post-silicon", "verification", "logic-design"],
    difficulty: 3,
    prompt:
      "Y = A·B + A'·C passes every truth-table test. But every gate takes 1 time unit, and the inverter on A makes the A' path slower. " +
      "With B = C = 1 and Y = 1, watch what happens when A falls from 1 to 0: Y should stay at 1, yet it briefly drops. " +
      "Use the Timing tab to trace it, then change the circuit so Y stays solid while computing the same function. " +
      "Your circuit is tested on every single-input change, so a trick that only fixes this one case will not pass.",
    start: startFrom(start, { ...ioPositions(["A", "B", "C"], ["Y"], 700), n: [200, 160], g1: [330, 20], g2: [330, 150], o: [500, 90] }),
    goal: {
      kind: "equivalent",
      reference: build(
        [["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["n", "NOT"], ["g1", "AND"], ["g2", "AND"], ["o", "OR"], ["Y", "OUTPUT"]],
        ["A>g1.a", "B>g1.b", "A>n.a", "n>g2.a", "C>g2.b", "g1>o.a", "g2>o.b", "o>Y.a"],
      ),
    },
    allowedTypes: ["NOT", "AND", "OR"],
    maxGates: 6,
    par: 6,
    glitchFree: "single-input-changes",
    hints: [
      "Trace A falling in the Timing tab: g1 turns off one step before g2 turns on, and for a moment neither is 1.",
      "On a Karnaugh map, A·B and A'·C are two groups that touch but do not overlap. The glitch happens when you step between them.",
      "Add a third product term that covers the gap: the one that is 1 whenever B=1 and C=1, whatever A is.",
    ],
  };
})();

const lateArrival: Challenge = (() => {
  const start = build(
    [["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["D", "INPUT"], ["g1", "AND"], ["g2", "AND"], ["g3", "AND"], ["Y", "OUTPUT"]],
    ["D>g1.a", "A>g1.b", "g1>g2.a", "B>g2.b", "g2>g3.a", "C>g3.b", "g3>Y.a"],
  );
  return {
    id: "late-arrival",
    title: "The late signal",
    kind: "optimize",
    roles: ["physical", "logic-design"],
    difficulty: 3,
    prompt:
      "Y = A·B·C·D. Inputs A, B and C are ready at time 0, but D comes from a slow block and only arrives at time 4. " +
      "Each AND takes 1 time unit. As wired, D passes through all three gates, so Y is valid at time 7. " +
      "Restructure the same three ANDs so Y is valid by time 5. " +
      "(Hint: the balanced tree from the earlier level is not the answer here.)",
    start: startFrom(
      start,
      { ...ioPositions(["A", "B", "C", "D"], ["Y"], 720), g1: [240, 40], g2: [400, 110], g3: [560, 180] },
      { D: { arrival: 4 } },
    ),
    goal: {
      kind: "equivalent",
      reference: build(
        [["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["D", "INPUT"], ["g1", "AND"], ["g2", "AND"], ["g3", "AND"], ["Y", "OUTPUT"]],
        ["A>g1.a", "B>g1.b", "g1>g2.a", "C>g2.b", "g2>g3.a", "D>g3.b", "g3>Y.a"],
      ),
    },
    allowedTypes: ["AND"],
    maxGates: 3,
    maxDelay: 5,
    par: 3,
    hints: [
      "Find the slowest path: it is D, arriving at 4, then through all three gates.",
      "Which signals are ready early? Combine those first.",
      "D must pass through at least one gate, so 5 is the best possible. Put D at the very last gate.",
    ],
  };
})();

const fitClock: Challenge = (() => {
  const wires = [
    "A>F1.d", "CLK>F1.clk", "CLK>F2.clk",
    "F1>g1.a", "B>g1.b", "g1>g2.a", "C>g2.b", "g2>g3.a", "D>g3.b", "g3>F2.d",
    "F2>Y.a",
  ];
  const parts: [string, string][] = [
    ["A", "INPUT"], ["B", "INPUT"], ["C", "INPUT"], ["D", "INPUT"], ["CLK", "CLOCK"],
    ["F1", "DFF"], ["F2", "DFF"], ["g1", "AND"], ["g2", "AND"], ["g3", "AND"], ["Y", "OUTPUT"],
  ];
  const chain = build(parts, wires);
  return {
    id: "fit-the-clock",
    title: "Fit the clock period",
    kind: "optimize",
    roles: ["physical", "post-silicon", "logic-design"],
    difficulty: 3,
    prompt:
      "F2 captures F1·B·C·D on every clock edge. The clock period is 4 time units. Each AND takes 1, a flip-flop takes 1 from clock edge to output (clock-to-Q) " +
      "and needs its input stable 1 before the next edge (setup). As wired, the data arrives too late for F2 and the chip would fail timing. " +
      "Rearrange the three ANDs, without changing what F2 captures, so every path meets the period. " +
      "Read the slack on the Timing panel: slack = required time - arrival time.",
    start: startFrom(chain, {
      A: [40, 40], B: [40, 150], C: [40, 260], D: [40, 370], CLK: [40, 480],
      F1: [220, 20], g1: [380, 110], g2: [500, 200], g3: [620, 290], F2: [780, 230], Y: [940, 250],
    }),
    goal: { kind: "equivalentNextState", reference: chain },
    allowedTypes: ["AND"],
    maxGates: 3,
    period: 4,
    par: 3,
    hints: [
      "Find the failing endpoint in the Timing panel: the path from F1 through all three gates.",
      "Data must reach F2 by period - setup = 4 - 1 = 3. F1's output is only valid at time 1, so it can pass through at most 2 gates.",
      "F1's output is valid at time 1, later than B, C and D (valid at 0). Which signal should go through the fewest gates?",
    ],
  };
})();

/** 2-bit counter with enable E. F1's toggle gate is the bug site: XOR counts, OR gets stuck. */
function counterCircuit(f1Gate: "XOR" | "OR"): Circuit {
  return build(
    [
      ["E", "INPUT"], ["CLK", "CLOCK"], ["F0", "DFF"], ["F1", "DFF"],
      ["x0", "XOR"], ["a0", "AND"], ["x1", f1Gate], ["Q0", "OUTPUT"], ["Q1", "OUTPUT"],
    ],
    [
      "E>x0.b", "F0>x0.a", "x0>F0.d", "F0>a0.a", "E>a0.b", "F1>x1.a", "a0>x1.b", "x1>F1.d",
      "CLK>F0.clk", "CLK>F1.clk", "F0>Q0.a", "F1>Q1.a",
    ],
  );
}

const counterTrap: Challenge = {
  id: "counter-trap",
  title: "The counter that cannot come home",
  kind: "debug",
  roles: ["verification", "post-silicon", "logic-design"],
  difficulty: 2,
  prompt:
    "A 2-bit counter with enable E should step 00 → 01 → 10 → 11 → 00 on every clock edge where E = 1, and hold when E = 0. " +
    "In the lab it counts up to 10, then just flips between 10 and 11 and never wraps back to 00. " +
    "Open the State diagram tab to see the machine, find the states that can never return to the reset state 00, and fix the logic.",
  start: startFrom(counterCircuit("OR"), {
    E: [40, 60], CLK: [40, 340], x0: [240, 40], a0: [240, 150], F0: [420, 30], x1: [420, 180], F1: [600, 170],
    Q0: [780, 40], Q1: [780, 190],
  }),
  goal: { kind: "equivalentNextState", reference: counterCircuit("XOR") },
  allowedTypes: ["AND", "OR", "XOR", "NOT"],
  fsm: { order: ["F1", "F0"], reset: "00", noTraps: true },
  maxGates: 4,
  par: 3,
  hints: [
    "In the State diagram, look at which states have arrows leading back toward 00. Which ones don't?",
    "Write the next-state table for E = 1. From 10 the counter must go to 11, and from 11 back to 00.",
    "F1 must toggle (flip) when F0 = 1 and E = 1. Which gate flips a bit when its other input is 1?",
  ],
};

/** 00 -> 01 -> 10 -> 00 sequencer. `f0Gate` picks what unused state 11 does: XNOR locks it, NOR sends it to 10. */
function sequencerCircuit(f0Gate: "XNOR" | "NOR"): Circuit {
  return build(
    [
      ["RUN", "INPUT"], ["CLK", "CLOCK"], ["F1", "DFF"], ["F0", "DFF"],
      ["m1", "MUX2"], ["x", f0Gate], ["m0", "MUX2"], ["Q1", "OUTPUT"], ["Q0", "OUTPUT"],
    ],
    [
      "RUN>m1.s", "F1>m1.d0", "F0>m1.d1", "m1>F1.d",
      "F1>x.a", "F0>x.b", "x>m0.d1", "RUN>m0.s", "F0>m0.d0", "m0>F0.d",
      "CLK>F1.clk", "CLK>F0.clk", "F1>Q1.a", "F0>Q0.a",
    ],
  );
}

const unusedState: Challenge = {
  id: "unused-state",
  title: "The unused state",
  kind: "debug",
  roles: ["verification", "post-silicon", "logic-design"],
  difficulty: 3,
  prompt:
    "A sequencer steps 00 → 01 → 10 → 00 each time RUN = 1 at a clock edge, and holds when RUN = 0. State 11 is never supposed to happen, so the designer never decided what it does. " +
    "But power-up noise or a glitch could put the machine there. As built, 11 maps to itself, so the machine would be locked up for good. " +
    "Change the logic so that state 11 can always find its way back to 00, without changing any legal move.",
  start: startFrom(sequencerCircuit("XNOR"), {
    RUN: [40, 60], CLK: [40, 340], m1: [300, 30], x: [300, 190], m0: [460, 170], F1: [620, 40], F0: [620, 210],
    Q1: [790, 50], Q0: [790, 220],
  }),
  goal: { kind: "fsmBehavior", reference: sequencerCircuit("NOR") },
  allowedTypes: ["AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR", "MUX2"],
  fsm: { order: ["F1", "F0"], reset: "00", allRecover: true },
  maxGates: 5,
  par: 3,
  hints: [
    "In the State diagram, state 11 is drawn dashed (never reached) and red (cannot return). Where does its arrow go?",
    "With RUN = 1 the legal moves are 00→01, 01→10, 10→00. Only state 11's move is up to you.",
    "Compare F0's next-state gate at state 11: XNOR gives 1 there. What single gate gives 1 only for 00?",
  ],
};

export const challenges: Challenge[] = [
  xorFromNand,
  absorption,
  fixHalfAdder,
  floatingMux,
  majority3,
  fullAdder,
  mux4,
  balanceTree,
  staticHazard,
  lateArrival,
  fitClock,
  counterTrap,
  unusedState,
].map((c) => ({ ...c, explanation: explanations[c.id] ?? [] }));

export const getChallenge = (id: string): Challenge | undefined => challenges.find((c) => c.id === id);
