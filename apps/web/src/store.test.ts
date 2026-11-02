import { describe, expect, it } from "vitest";
import { deserialize, serialize, useStore } from "./store";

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
