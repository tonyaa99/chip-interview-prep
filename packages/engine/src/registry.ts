import * as L from "./logic4";
import type { ComponentDef } from "./netlist";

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

const gate2 = (fn: (a: L.Logic4, b: L.Logic4) => L.Logic4): ComponentDef => ({
  inputs: ["a", "b"],
  outputs: ["y"],
  evaluate: (i) => ({ y: fn(i.a!, i.b!) }),
});

/** External input switch: drives `value` (0, 1, or "X"/"Z" as string). */
registerComponent("INPUT", {
  inputs: [],
  outputs: ["y"],
  evaluate: (_i, p) => {
    const v = p.value;
    return { y: v === 1 || v === "1" ? 1 : v === "X" ? "X" : v === "Z" ? "Z" : 0 };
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
