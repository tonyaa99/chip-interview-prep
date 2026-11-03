import { Background, Controls, MiniMap, ReactFlow, type Edge } from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { challenges, getChallenge } from "@chip/challenges";
import { getComponentDef, truthTable } from "@chip/engine";
import { ChallengePanel, LevelList } from "./ChallengePanel";
import { GateNode, valueColor } from "./GateNode";
import { Waveform } from "./Waveform";
import { StateDiagram } from "./StateDiagram";
import { TimingDiagram, TimingPanel } from "./Timing";
import { deserialize, serialize, toCircuit, useStore, type GateNode as GateNodeType } from "./store";

const nodeTypes = { gate: GateNode };

const PALETTE: { title: string; types: string[] }[] = [
  { title: "I/O", types: ["INPUT", "OUTPUT"] },
  { title: "Gates", types: ["BUF", "NOT", "AND", "OR", "NAND", "NOR", "XOR", "XNOR"] },
  { title: "Mux", types: ["MUX2"] },
  { title: "Sequential", types: ["CLOCK", "DFF", "DLATCH"] },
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
  CLOCK: "Clock source: click it to toggle, or use Step / Run in the Clock panel",
  DFF: "D flip-flop: on each rising clock edge (0 to 1) Q takes D, then holds. RST=1 forces Q=0 immediately. Starts as X (unknown) until clocked or reset",
  DLATCH: "D latch: while EN=1 Q follows D (transparent); while EN=0 Q holds",
};

/** Toggle flip-flop: D = NOT Q, so Q flips every rising edge (clock divide-by-2). Pulse RST first. */
function toggleFlopExample(): { nodes: GateNodeType[]; edges: Edge[] } {
  const n = (id: string, type: string, x: number, y: number, extra = {}): GateNodeType => ({
    id, type: "gate", position: { x, y }, data: { type, ...extra },
  });
  const e = (s: string, sh: string, t: string, th: string): Edge => ({
    id: `${s}.${sh}-${t}.${th}`, source: s, sourceHandle: sh, target: t, targetHandle: th,
  });
  return {
    nodes: [
      n("CLOCK1", "CLOCK", 40, 60, { value: 0 }), n("RST", "INPUT", 40, 220, { value: 0 }),
      n("NOT1", "NOT", 300, 250), n("DFF1", "DFF", 300, 60), n("Q", "OUTPUT", 520, 80),
    ],
    edges: [
      e("CLOCK1", "y", "DFF1", "clk"), e("RST", "y", "DFF1", "rst"),
      e("DFF1", "q", "NOT1", "a"), e("NOT1", "y", "DFF1", "d"), e("DFF1", "q", "Q", "a"),
    ],
  };
}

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
    if (circuit.components.some((c) => c.type === "CLOCK" || getComponentDef(c.type)?.kind === "seq")) {
      return { note: "Not shown for circuits with a clock, flip-flops or latches: use the waveform instead." } as const;
    }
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
    addNode, load, clear, undo, redo, checkpoint, tickClock, resetSim,
    mode, challengeId, enterSandbox, enterChallenge,
  } = useStore();
  const challenge = mode === "challenge" && challengeId ? getChallenge(challengeId) : undefined;
  const groups = challenge ? [{ title: "Parts", types: challenge.allowedTypes }] : PALETTE;
  const fileRef = useRef<HTMLInputElement>(null);
  const [bottomTab, setBottomTab] = useState<"events" | "timing" | "states">("events");
  const [running, setRunning] = useState(false);
  const [speedMs, setSpeedMs] = useState(600);
  const hasClock = nodes.some((n) => n.data.type === "CLOCK");

  // Clock "Run": toggle every CLOCK once per half-period.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(tickClock, speedMs / 2);
    return () => clearInterval(t);
  }, [running, speedMs, tickClock]);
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
        <h1>Logic Lab</h1>
        <div className="tabs">
          <button className={mode === "sandbox" ? "on" : ""} onClick={() => { setRunning(false); enterSandbox(); }}>
            Sandbox
          </button>
          <button
            className={mode === "challenge" ? "on" : ""}
            onClick={() => { setRunning(false); enterChallenge(challengeId ?? challenges[0]!.id); }}
          >
            Challenges
          </button>
        </div>
        {mode === "challenge" && <LevelList />}
        {mode === "challenge" && <ChallengePanel />}
        {groups.map((g) => (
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
            {!challenge && <button onClick={() => fileRef.current?.click()}>Open file</button>}
            {!challenge && <button onClick={() => { const ex = halfAdderExample(); load(ex.nodes, ex.edges); }}>Half adder example</button>}
            {!challenge && <button onClick={() => { const ex = toggleFlopExample(); load(ex.nodes, ex.edges); }}>Toggle flop example</button>}
            {!challenge && <button onClick={clear}>Clear</button>}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          {fileError && <p className="muted" style={{ color: "#ef4444" }}>{fileError}</p>}
          <p className="muted small" style={{ marginTop: 6 }}>
            {challenge ? "Your work on each challenge is autosaved." : "Your circuit is also autosaved in this browser."}
          </p>
        </section>
        {!challenge && <section>
          <h2>Clock</h2>
          <div className="clockbar">
            <button onClick={tickClock} disabled={!hasClock || running} title="Toggle every clock once (half a period)">
              Step ½ cycle
            </button>
            <button onClick={() => setRunning((r) => !r)} disabled={!hasClock}>
              {running ? "Stop" : "Run"}
            </button>
            <button onClick={() => { setRunning(false); resetSim(); }} title="Flip-flops and latches back to power-up (X) and clear the waveform">
              Reset state
            </button>
          </div>
          <div className="clockbar">
            <label htmlFor="speed">Period {speedMs} ms</label>
            <input id="speed" type="range" min={200} max={2000} step={100} value={speedMs}
              onChange={(e) => setSpeedMs(Number(e.target.value))} />
          </div>
          {!hasClock && <p className="muted">Add a CLOCK to enable.</p>}
        </section>}
        <TimingPanel />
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
      <div className="main">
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
      <div className="bottom">
        <div className="bottom-tabs">
          <button className={bottomTab === "events" ? "on" : ""} onClick={() => setBottomTab("events")}>
            Waveform (events)
          </button>
          <button className={bottomTab === "timing" ? "on" : ""} onClick={() => setBottomTab("timing")}>
            Timing diagram (delays)
          </button>
          <button className={bottomTab === "states" ? "on" : ""} onClick={() => setBottomTab("states")}>
            State diagram (FSM)
          </button>
        </div>
        {bottomTab === "events" ? <Waveform /> : bottomTab === "timing" ? <TimingDiagram /> : <StateDiagram />}
      </div>
      </div>
    </div>
  );
}
