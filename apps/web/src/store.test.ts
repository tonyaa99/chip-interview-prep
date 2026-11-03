import { describe, expect, it } from "vitest";
import { getChallenge, grade } from "@chip/challenges";
import { deserialize, serialize, toCircuit, useStore } from "./store";

describe("save / load", () => {
  it("round-trips a circuit", () => {
    const s = useStore.getState();
    s.clear();
    s.addNode("INPUT");
    s.addNode("NOT");
    s.addNode("OUTPUT");
    s.onConnect({ source: "A", sourceHandle: "y", target: "NOT1", targetHandle: "a" });
    s.onConnect({ source: "NOT1", sourceHandle: "y", target: "Y1", targetHandle: "a" });
    s.toggleInput("A");

    const { nodes, edges } = useStore.getState();
    const saved = JSON.parse(JSON.stringify(serialize(nodes, edges)));
    const back = deserialize(saved);
    expect(back.nodes.map((n) => n.id).sort()).toEqual(["A", "NOT1", "Y1"]);
    expect(back.edges).toHaveLength(2);
    expect(back.nodes.find((n) => n.id === "A")?.data.value).toBe(1);
  });

  it("rejects bad files", () => {
    expect(() => deserialize({})).toThrow();
    expect(() => deserialize({ version: 99, nodes: [], edges: [] })).toThrow(/version/);
    expect(() => deserialize({ version: 1, nodes: [{ id: "x", type: "FLUX" }], edges: [] })).toThrow(/unknown/i);
  });
});

describe("sequential state in the store", () => {
  it("toggle flop: X until reset, then Q flips on each rising edge; waveform records it", () => {
    const s = useStore.getState();
    s.clear();
    for (const t of ["CLOCK", "INPUT", "DFF", "NOT", "OUTPUT"]) useStore.getState().addNode(t);
    const c = (src: string, sh: string, dst: string, dh: string) =>
      useStore.getState().onConnect({ source: src, sourceHandle: sh, target: dst, targetHandle: dh });
    c("CLOCK1", "y", "DFF1", "clk");
    c("A", "y", "DFF1", "rst");
    c("DFF1", "q", "NOT1", "a");
    c("NOT1", "y", "DFF1", "d");
    c("DFF1", "q", "Y1", "a");

    const q = () => useStore.getState().sim.outputs.Y1;
    expect(q()).toBe("X"); // uninitialized

    useStore.getState().toggleInput("A"); // RST=1 -> Q=0 immediately
    expect(q()).toBe(0);
    useStore.getState().toggleInput("A"); // RST=0

    const seen: unknown[] = [];
    for (let i = 0; i < 8; i++) {
      useStore.getState().tickClock();
      seen.push(q());
    }
    // 8 half-cycles = 4 rising edges: 0 -> 1 -> 0 -> 1 -> 0 (changes only on rising edges)
    expect(seen).toEqual([1, 1, 0, 0, 1, 1, 0, 0]);
    expect(useStore.getState().trace.length).toBeGreaterThan(8);

    useStore.getState().resetSim(); // back to power-up
    expect(q()).toBe("X");
  });
});

describe("challenge mode", () => {
  it("loads a level's start circuit, grades a fix, and records progress", () => {
    useStore.getState().enterChallenge("floating-mux");
    let s = useStore.getState();
    expect(s.mode).toBe("challenge");
    expect(s.nodes.map((n) => n.id).sort()).toEqual(["A", "B", "S", "Y", "m"]);
    expect(s.sim.outputs.Y).toBe(0); // S=0 selects the wired D0, so the bug is hidden...
    s.toggleInput("S");
    s = useStore.getState();
    expect(s.sim.outputs.Y).toBe("X"); // ...until S=1 selects the floating D1

    const ch = getChallenge("floating-mux")!;
    expect(grade(ch, toCircuit(s.nodes, s.edges)).passed).toBe(false);

    s.onConnect({ source: "B", sourceHandle: "y", target: "m", targetHandle: "d1" });
    s = useStore.getState();
    const result = grade(ch, toCircuit(s.nodes, s.edges));
    expect(result.passed).toBe(true);
    s.recordResult(ch.id, result);
    expect(useStore.getState().progress["floating-mux"]).toMatchObject({ passed: true, rating: "optimal", bestGates: 1 });

    // Failing attempts never erase progress.
    useStore.getState().recordResult(ch.id, { passed: false, checks: [], gateCount: 9, depth: 9 });
    expect(useStore.getState().progress["floating-mux"]?.bestGates).toBe(1);

    useStore.getState().resetChallenge(); // back to the broken start
    expect(useStore.getState().edges).toHaveLength(3);
    useStore.getState().toggleInput("S");
    expect(useStore.getState().sim.outputs.Y).toBe("X");

    useStore.getState().enterSandbox();
    expect(useStore.getState().mode).toBe("sandbox");
    expect(useStore.getState().challengeId).toBeNull();
  });
});

describe("undo / redo", () => {
  it("undoes and redoes adding a node and deleting it with its wires", () => {
    const s = useStore.getState();
    s.clear();
    s.addNode("INPUT");
    s.addNode("NOT");
    s.onConnect({ source: "A", sourceHandle: "y", target: "NOT1", targetHandle: "a" });
    expect(useStore.getState().edges).toHaveLength(1);

    useStore.getState().onNodesChange([{ type: "remove", id: "NOT1" }]);
    expect(useStore.getState().nodes).toHaveLength(1);
    expect(useStore.getState().edges).toHaveLength(0);

    useStore.getState().undo(); // restores node AND wire in one step
    expect(useStore.getState().nodes).toHaveLength(2);
    expect(useStore.getState().edges).toHaveLength(1);

    useStore.getState().redo();
    expect(useStore.getState().nodes).toHaveLength(1);
  });
});
