import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Fragment } from "react";
import { DEFAULT_GATE_DELAY, getComponentDef, type Logic4 } from "@chip/engine";
import { hasValue, useStore, type GateNode as GateNodeType } from "./store";

export const valueColor = (v: Logic4 | undefined): string =>
  v === 1 ? "#22c55e" : v === 0 ? "#475569" : v === "Z" ? "#94a3b8" : "#f59e0b";

const label = (v: Logic4 | undefined) => (v === undefined ? "?" : String(v));

/** Friendly pin names shown next to the handles (components not listed show no labels). */
const PIN_LABELS: Record<string, Record<string, string>> = {
  MUX2: { s: "SEL", d0: "D0", d1: "D1", y: "Y" },
  DFF: { d: "D", clk: "▷CLK", rst: "RST", q: "Q" },
  DLATCH: { d: "D", en: "EN", q: "Q" },
};

export function GateNode({ id, data }: NodeProps<GateNodeType>) {
  const def = getComponentDef(data.type);
  const sim = useStore((s) => s.sim);
  const toggleInput = useStore((s) => s.toggleInput);
  const onCritical = useStore((s) => s.timing?.critical?.path.includes(id) ?? false);
  if (!def) return <div className="gate">Unknown: {data.type}</div>;

  const outVal = def.outputs[0] ? sim.values[`${id}.${def.outputs[0]}`] : undefined;
  const inVal = sim.values[`${id}.a`];
  const rows = Math.max(def.inputs.length, def.outputs.length, 1);
  const height = Math.max(28 + rows * 22, data.type === "MUX2" || def.kind === "seq" ? 84 : 0);
  const pos = (i: number, n: number) => `${((i + 1) / (n + 1)) * 100}%`;

  const isInput = hasValue(data.type); // INPUT switch or CLOCK
  const isClock = data.type === "CLOCK";
  const isOutput = data.type === "OUTPUT";
  const pinLabels = PIN_LABELS[data.type] ?? {};

  // Live explanation for the mux: which data input is currently selected.
  const sel = sim.values[`${id}.s`];
  const muxNote =
    data.type !== "MUX2" ? null : sel === 0 ? "picks D0" : sel === 1 ? "picks D1" : "SEL unknown";

  return (
    <div
      className={`gate ${isInput ? "gate-input" : ""} ${isClock ? "gate-clock" : ""} ${
        def.kind === "seq" ? "gate-seq" : ""
      } ${isOutput ? "gate-output" : ""} ${onCritical ? "gate-critical" : ""}`}
      style={{ height, borderColor: isOutput ? valueColor(inVal) : undefined }}
    >
      {isInput && data.arrival !== undefined && data.arrival > 0 && (
        <span className="delay-badge" title="Arrival time (when this input becomes valid)">@{data.arrival}</span>
      )}
      {!isInput && !isOutput && (
        <span
          className={`delay-badge ${data.delay !== undefined ? "custom" : ""}`}
          title={def.kind === "seq" ? "Clock-to-Q delay" : "Propagation delay"}
        >
          Δ{data.delay ?? DEFAULT_GATE_DELAY}
        </span>
      )}
      {def.inputs.map((p, i) => (
        <Fragment key={p}>
          <Handle
            id={p}
            type="target"
            position={Position.Left}
            style={{ top: pos(i, def.inputs.length), background: valueColor(sim.values[`${id}.${p}`]) }}
            title={`${id}.${p} = ${label(sim.values[`${id}.${p}`])}`}
          />
          {pinLabels[p] && (
            <span className="pin-label pin-left" style={{ top: pos(i, def.inputs.length) }}>
              {pinLabels[p]}
            </span>
          )}
        </Fragment>
      ))}

      <div className="gate-body">
        <div className="gate-type">{isOutput || data.type === "INPUT" ? id : isClock ? `⏱ ${id}` : data.type}</div>
        {isInput && (
          <button
            className="nodrag toggle"
            style={{ background: valueColor(outVal) }}
            onClick={() => toggleInput(id)}
          >
            {label(outVal)}
          </button>
        )}
        {isOutput && (
          <div className="led" style={{ background: valueColor(inVal) }}>
            {label(inVal)}
          </div>
        )}
        {!isInput && !isOutput && <div className="gate-id">{id}</div>}
        {def.kind === "seq" && (
          <div className="gate-note">stores {label(sim.values[`${id}.q`])}</div>
        )}
        {muxNote && <div className="gate-note">{muxNote}</div>}
      </div>

      {def.outputs.map((p, i) => (
        <Fragment key={p}>
          <Handle
            id={p}
            type="source"
            position={Position.Right}
            style={{ top: pos(i, def.outputs.length), background: valueColor(sim.values[`${id}.${p}`]) }}
            title={`${id}.${p} = ${label(sim.values[`${id}.${p}`])}`}
          />
          {pinLabels[p] && (
            <span className="pin-label pin-right" style={{ top: pos(i, def.outputs.length) }}>
              {pinLabels[p]}
            </span>
          )}
        </Fragment>
      ))}
    </div>
  );
}
