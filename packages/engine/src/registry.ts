import * as L from "./logic4";
import type { CombDef, ComponentDef, Params } from "./netlist";

const registry = new Map<string, ComponentDef>();

export function registerComponent(type: string, def: ComponentDef): void {
  registry.set(type, def);
}

export function getComponentDef(type: string): ComponentDef | undefined {
  return registry.get(type);
}

export function componentTypes(): string[] {
  return [...registry.keys()];
}

const gate2 = (fn: (a: L.Logic4, b: L.Logic4) => L.Logic4): CombDef => ({
  inputs: ["a", "b"],
  outputs: ["y"],
  evaluate: (i) => ({ y: fn(i.a!, i.b!) }),
});

const sourceValue = (p: Params): L.Logic4 => {
  const v = p.value;
  return v === 1 || v === "1" ? 1 : v === "X" ? "X" : v === "Z" ? "Z" : 0;
};

/** External input switch: drives `value` (0, 1, or "X"/"Z" as string). */
registerComponent("INPUT", { inputs: [], outputs: ["y"], evaluate: (_i, p) => ({ y: sourceValue(p) }) });

/** Clock source. Electrically just a driven signal; the app toggles it over time. */
registerComponent("CLOCK", { inputs: [], outputs: ["y"], evaluate: (_i, p) => ({ y: sourceValue(p) }) });

const initQ = (p: Params): L.Logic4 => (p.init === 1 || p.init === "1" ? 1 : p.init === 0 || p.init === "0" ? 0 : "X");
const norm = (v: L.Logic4): 0 | 1 | "X" => (v === "Z" ? "X" : v);

/**
 * Rising-edge D flip-flop with active-high asynchronous reset.
 * Starts as `init` (default X = uninitialized). Unconnected `rst` reads 0.
 */
registerComponent("DFF", {
  kind: "seq",
  inputs: ["d", "clk", "rst"],
  outputs: ["q"],
  defaults: { rst: 0 },
  // `seen` is 0 until the first update: at power-up there is no previous clock level,
  // so a clock that starts high is not an edge.
  initialState: (p) => ({ q: initQ(p), clkPrev: "X", seen: 0 }),
  outputsOf: (s) => ({ q: s.q! }),
  update: (s, i) => {
    const clk = norm(i.clk!);
    const prev = s.seen === 1 ? s.clkPrev! : clk;
    let q = s.q!;
    if (prev === 0 && clk === 1) {
      q = norm(i.d!); // clean rising edge: capture D
    } else if ((prev === 0 && clk === "X") || (prev === "X" && clk === 1)) {
      // The clock may or may not have risen: the flop is only safe if D already equals Q.
      q = norm(i.d!) === q ? q : "X";
    }
    const rst = norm(i.rst!);
    if (rst === 1) q = 0;
    else if (rst === "X" && q !== 0) q = "X";
    return { q, clkPrev: clk, seen: 1 };
  },
});

/** Level-sensitive D latch: transparent while `en` is 1, holds while `en` is 0. */
registerComponent("DLATCH", {
  kind: "seq",
  inputs: ["d", "en"],
  outputs: ["q"],
  initialState: (p) => ({ q: initQ(p) }),
  outputsOf: (s) => ({ q: s.q! }),
  update: (s, i) => {
    const en = norm(i.en!);
    const d = norm(i.d!);
    if (en === 1) return { q: d };
    if (en === 0) return { q: s.q! };
    return { q: d === s.q ? s.q! : "X" };
  },
});

/** LED / probe. Passes its input through so it can be read like any pin. */
registerComponent("OUTPUT", {
  inputs: ["a"],
  outputs: [],
  evaluate: () => ({}),
});

registerComponent("BUF", { inputs: ["a"], outputs: ["y"], evaluate: (i) => ({ y: L.buf(i.a!) }) });
registerComponent("NOT", { inputs: ["a"], outputs: ["y"], evaluate: (i) => ({ y: L.not(i.a!) }) });
registerComponent("AND", gate2((a, b) => L.and(a, b)));
registerComponent("OR", gate2((a, b) => L.or(a, b)));
registerComponent("NAND", gate2((a, b) => L.nand(a, b)));
registerComponent("NOR", gate2((a, b) => L.nor(a, b)));
registerComponent("XOR", gate2((a, b) => L.xor(a, b)));
registerComponent("XNOR", gate2((a, b) => L.xnor(a, b)));
registerComponent("MUX2", {
  inputs: ["s", "d0", "d1"],
  outputs: ["y"],
  evaluate: (i) => ({ y: L.mux2(i.s!, i.d0!, i.d1!) }),
});
