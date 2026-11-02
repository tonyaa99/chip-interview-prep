import { Background, Controls, MiniMap, ReactFlow, type Edge } from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { truthTable } from "@chip/engine";
import { GateNode, valueColor } from "./GateNode";
import { deserialize, serialize, toCircuit, useStore, type GateNode as GateNodeType } from "./store";

const nodeTypes = { gate: GateNode };

const PALETTE: { title: string; types: string[] }[] = [
  { title: "I/O", types: ["INPUT", "OUTPUT"] },
  { title: "Gates", types: ["BUF", "NOT", "AND", "OR", "NAND", "NOR", "XOR", "XNOR"] },
  { title: "Mux", types: ["MUX2"] },
];

/** Hover text for palette buttons. */
const DESCRIPTIONS: Record<string, string> = {
  INPUT: "Switch you can toggle: drives 0 or 1",
  OUTPUT: "LED: shows the value on its input",
  BUF: "Buffer: output = input (no logic change; used for drive strength and delay)",
  NOT: "Inverter: output = NOT input",
  AND: "1 only when both inputs are 1",
  OR: "1 when at least one input is 1",
  NAND: "NOT AND: 0 only when both inputs are 1",
  NOR: "NOT OR: 1 only when both inputs are 0",
  XOR: "1 when the inputs differ",
  XNOR: "1 when the inputs are equal",
  MUX2: "2-to-1 multiplexer: SEL=0 outputs D0, SEL=1 outputs D1",
};

function halfAdderExample(): { nodes: GateNodeType[]; edges: Edge[] } {
  const n = (id: string, type: string, x: number, y: number, extra = {}): GateNodeType => ({
    id, type: "gate", position: { x, y }, data: { type, ...extra },
  });
  const e = (s: string, t: string, th: string): Edge => ({
    id: `${s}-${t}-${th}`, source: s, sourceHandle: "y", target: t, targetHandle: th,
  });
  return {
    nodes: [
      n("A", "INPUT", 40, 60, { value: 0 }), n("B", "INPUT", 40, 200, { value: 0 }),
      n("XOR1", "XOR", 260, 60), n("AND1", "AND", 260, 200),
      n("SUM", "OUTPUT", 480, 60), n("CARRY", "OUTPUT", 480, 200),
    ],
    edges: [
      e("A", "XOR1", "a"), e("B", "XOR1", "b"), e("A", "AND1", "a"), e("B", "AND1", "b"),
      e("XOR1", "SUM", "a"), e("AND1", "CARRY", "a"),
    ],
  };
}

function TruthTable() {
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const issues = useStore((s) => s.sim.issues);
  const table = useMemo(() => {
    const circuit = toCircuit(nodes, edges);
    const inputs = circuit.components.filter((c) => c.type === "INPUT").length;
    const outputs = circuit.components.filter((c) => c.type === "OUTPUT").length;
    if (!inputs || !outputs) return { note: "Add at least one INPUT and one OUTPUT." } as const;
    if (inputs > 6) return { note: "Truth table shown for up to 6 inputs." } as const;
    if (issues.some((i) => i.level === "error")) return { note: "Fix wiring errors first." } as const;
    return { rows: truthTable(circuit) } as const;
  }, [nodes, edges, issues]);

  if ("note" in table) return <p className="muted">{table.note}</p>;
  const inKeys = Object.keys(table.rows[0]!.inputs);
  const outKeys = Object.keys(table.rows[0]!.outputs).sort();
  return (
    <table className="tt">
      <thead>
        <tr>
          {inKeys.map((k) => <th key={k}>{k}</th>)}
          <th className="sep" />
          {outKeys.map((k) => <th key={k}>{k}</th>)}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((r, i) => (
          <tr key={i}>
            {inKeys.map((k) => <td key={k}>{r.inputs[k]}</td>)}
            <td className="sep" />
            {outKeys.map((k) => (
              <td key={k} style={{ color: valueColor(r.outputs[k]) }}>{String(r.outputs[k])}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const {
    nodes, edges, sim, past, future,
    onNodesChange, onEdgesChange, onConnect, isValidConnection,
    addNode, load, clear, undo, redo, checkpoint,
  } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  // Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const snap = deserialize(JSON.parse(await file.text()));
      load(snap.nodes, snap.edges);
      setFileError(null);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Could not read file");
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  // Color each wire by the value it carries.
  const styledEdges = useMemo(
    () =>
      edges.map((e) => ({
        ...e,
        style: { stroke: valueColor(sim.values[`${e.source}.${e.sourceHandle ?? "y"}`]), strokeWidth: 2.5 },
      })),
    [edges, sim],
  );

  return (
    <div className="app">
      <aside className="side">
        <h1>Logic Sandbox</h1>
        {PALETTE.map((g) => (
          <section key={g.title}>
            <h2>{g.title}</h2>
            <div className="palette">
              {g.types.map((t) => (
                <button key={t} title={DESCRIPTIONS[t]} onClick={() => addNode(t)}>{t}</button>
              ))}
            </div>
          </section>
        ))}
        <section>
          <h2>Workspace</h2>
          <div className="palette">
            <button onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)">Undo</button>
            <button onClick={redo} disabled={!future.length} title="Redo (Ctrl+Y)">Redo</button>
            <button onClick={() => downloadJson("circuit.json", serialize(nodes, edges))}>Save file</button>
            <button onClick={() => fileRef.current?.click()}>Open file</button>
            <button onClick={() => { const ex = halfAdderExample(); load(ex.nodes, ex.edges); }}>Half adder example</button>
            <button onClick={clear}>Clear</button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          {fileError && <p className="muted" style={{ color: "#ef4444" }}>{fileError}</p>}
          <p className="muted small" style={{ marginTop: 6 }}>Your circuit is also autosaved in this browser.</p>
        </section>
        <section>
          <h2>Truth table</h2>
          <TruthTable />
        </section>
        <section>
          <h2>Issues</h2>
          {sim.issues.length === 0 ? (
            <p className="muted">None</p>
          ) : (
            <ul className="issues">
              {sim.issues.map((i, k) => (
                <li key={k} className={i.level}>{i.message}</li>
              ))}
            </ul>
          )}
        </section>
        <p className="muted small">
          Click a palette item to add it. Drag from an output dot to an input dot to wire. Click an input to toggle it.
          Select + Backspace deletes.
        </p>
      </aside>
      <main className="canvas">
        <ReactFlow
          nodes={nodes}
          edges={styledEdges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeDragStart={checkpoint}
          isValidConnection={isValidConnection}
          fitView
          colorMode="dark"
        >
          <Background />
          <Controls />
          <MiniMap pannable zoomable />
        </ReactFlow>
      </main>
    </div>
  );
}
