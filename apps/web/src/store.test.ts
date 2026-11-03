import { describe, expect, it } from "vitest";
import { getChallenge, grade } from "@chip/challenges";
import { analyzeFsm, extractFsm } from "@chip/engine";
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

describe("timing in the store", () => {
  const build = () => {
    const s = useStore.getState();
    s.clear();
    for (const t of ["INPUT", "AND", "OUTPUT"]) useStore.getState().addNode(t);
    useStore.getState().onConnect({ source: "A", sourceHandle: "y", target: "AND1", targetHandle: "a" });
    useStore.getState().onConnect({ source: "AND1", sourceHandle: "y", target: "Y1", targetHandle: "a" });
  };

  it("tracks the critical path and reacts to delay edits, with undo", () => {
    build();
    expect(useStore.getState().timing?.critical?.arrival).toBe(1);
    useStore.getState().setNodeParam("AND1", "delay", 4);
    expect(useStore.getState().timing?.critical?.arrival).toBe(4);
    expect(useStore.getState().timing?.critical?.path).toEqual(["A", "AND1", "Y1"]);
    useStore.getState().undo();
    expect(useStore.getState().timing?.critical?.arrival).toBe(1);
    useStore.getState().setNodeParam("AND1", "delay", undefined); // clearing returns to the default
    expect(useStore.getState().nodes.find((n) => n.id === "AND1")?.data.delay).toBeUndefined();
  });

  it("computes slack against a clock period", () => {
    build();
    useStore.getState().setNodeParam("AND1", "delay", 4);
    useStore.getState().setPeriod(3);
    expect(useStore.getState().timing?.met).toBe(false);
    expect(useStore.getState().timing?.worstSlack).toBe(-1);
    useStore.getState().setPeriod(null);
    expect(useStore.getState().timing?.met).toBeUndefined();
  });

  it("saves delay and arrival, and ignores invalid values from a file", () => {
    build();
    useStore.getState().setNodeParam("AND1", "delay", 2.5);
    useStore.getState().setNodeParam("A", "arrival", 3);
    const { nodes, edges } = useStore.getState();
    const back = deserialize(JSON.parse(JSON.stringify(serialize(nodes, edges))));
    expect(back.nodes.find((n) => n.id === "AND1")?.data.delay).toBe(2.5);
    expect(back.nodes.find((n) => n.id === "A")?.data.arrival).toBe(3);

    const bad = deserialize({
      version: 1,
      nodes: [{ id: "g", type: "AND", x: 0, y: 0, delay: -5, arrival: "soon" }],
      edges: [],
    });
    expect(bad.nodes[0]!.data.delay).toBeUndefined();
    expect(bad.nodes[0]!.data.arrival).toBeUndefined();
  });

  it("a clocked challenge applies its period so slack is live, and clears it for the sandbox", () => {
    useStore.getState().enterChallenge("fit-the-clock");
    let s = useStore.getState();
    expect(s.period).toBe(4);
    expect(s.timing?.met).toBe(false);
    expect(s.timing?.worstSlack).toBe(-1);
    expect(s.timing?.critical?.path).toEqual(["F1", "g1", "g2", "g3", "F2"]);

    // Rewire so F1 feeds the last gate: ((B·C)·D)·F1 meets the period.
    const drop = (id: string) => useStore.getState().onEdgesChange([{ type: "remove", id }]);
    const edgeId = (src: string, dst: string) => useStore.getState().edges.find((e) => e.source === src && e.target === dst)!.id;
    drop(edgeId("F1", "g1"));
    drop(edgeId("B", "g1"));
    drop(edgeId("D", "g3"));
    const c = (src: string, sh: string, dst: string, dh: string) =>
      useStore.getState().onConnect({ source: src, sourceHandle: sh, target: dst, targetHandle: dh });
    c("B", "y", "g1", "a");
    c("C", "y", "g1", "b");
    // g2 already has g1 on "a" and C on "b": swap C for D there
    drop(edgeId("C", "g2"));
    c("D", "y", "g2", "b");
    c("F1", "q", "g3", "b");
    s = useStore.getState();
    expect(s.timing?.met).toBe(true);
    expect(s.timing?.critical?.arrival).toBe(3);

    useStore.getState().enterSandbox();
    expect(useStore.getState().period).toBeNull();
  });

  it("a challenge loads its input arrival times and shows the real critical path", () => {
    useStore.getState().enterChallenge("late-arrival");
    const s = useStore.getState();
    expect(s.nodes.find((n) => n.id === "D")?.data.arrival).toBe(4);
    expect(s.timing?.critical?.arrival).toBe(7);
    expect(s.timing?.critical?.path).toEqual(["D", "g1", "g2", "g3", "Y"]);
  });
});

describe("state machine levels in the store", () => {
  it("counter-trap loads the buggy counter whose reachable states cannot return to 00", () => {
    useStore.getState().enterChallenge("counter-trap");
    const { nodes, edges } = useStore.getState();
    const r = extractFsm(toCircuit(nodes, edges), { order: ["F1", "F0"] });
    if ("error" in r) throw new Error(r.error);
    expect(r.fsm.table).toEqual([[0, 1], [1, 2], [2, 3], [3, 2]]);
    expect(analyzeFsm(r.fsm, 0).traps).toEqual([1, 2, 3]);
  });

  it("unused-state loads a sequencer where state 11 is a lock-up", () => {
    useStore.getState().enterChallenge("unused-state");
    const { nodes, edges } = useStore.getState();
    const r = extractFsm(toCircuit(nodes, edges), { order: ["F1", "F0"] });
    if ("error" in r) throw new Error(r.error);
    const a = analyzeFsm(r.fsm, 0);
    expect(a.unreachable).toEqual([3]);
    expect(a.lockups).toEqual([3]);
    expect(a.traps).toEqual([]);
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
