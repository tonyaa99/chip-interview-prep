import { useEffect, useMemo, useState } from "react";
import { getComponentDef, truthTable } from "@chip/engine";
import { valueColor } from "./signal";
import { toCircuit, useStore } from "./store";

/** Exhaustive truth table of the current combinational circuit (up to 6 inputs). */
export function TruthTable() {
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

/** Problems the simulator found: wiring errors, floating inputs, loops. */
export function IssuesList() {
  const issues = useStore((s) => s.sim.issues);
  if (issues.length === 0) return <p className="muted">No problems found.</p>;
  return (
    <ul className="issues">
      {issues.map((i, k) => (
        <li key={k} className={i.level}>{i.message}</li>
      ))}
    </ul>
  );
}

/** Counts for the Issues header badge. */
export function useIssueCounts(): { errors: number; warnings: number } {
  const issues = useStore((s) => s.sim.issues);
  return {
    errors: issues.filter((i) => i.level === "error").length,
    warnings: issues.filter((i) => i.level === "warning").length,
  };
}

/** Step / run the clock and reset flip-flop state. Stops running when the section goes away. */
export function ClockControls() {
  const nodes = useStore((s) => s.nodes);
  const tickClock = useStore((s) => s.tickClock);
  const resetSim = useStore((s) => s.resetSim);
  const [running, setRunning] = useState(false);
  const [speedMs, setSpeedMs] = useState(600);
  const hasClock = nodes.some((n) => n.data.type === "CLOCK");

  // "Run": toggle every CLOCK once per half-period.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(tickClock, speedMs / 2);
    return () => clearInterval(t);
  }, [running, speedMs, tickClock]);

  return (
    <>
      <div className="clockbar">
        <button onClick={tickClock} disabled={!hasClock || running} title="Toggle every clock once (half a period)">
          Step ½ cycle
        </button>
        <button onClick={() => setRunning((r) => !r)} disabled={!hasClock}>
          {running ? "Stop" : "Run"}
        </button>
        <button
          onClick={() => {
            setRunning(false);
            resetSim();
          }}
          title="Flip-flops and latches back to power-up (X) and clear the waveform"
        >
          Reset state
        </button>
      </div>
      <div className="clockbar">
        <label htmlFor="speed">Period {speedMs} ms</label>
        <input id="speed" type="range" min={200} max={2000} step={100} value={speedMs} onChange={(e) => setSpeedMs(Number(e.target.value))} />
      </div>
      {!hasClock && <p className="muted">Add a CLOCK to enable.</p>}
    </>
  );
}
