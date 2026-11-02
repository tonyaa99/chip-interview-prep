import { Handle, Position, type NodeProps } from "@xyflow/react";
import { getComponentDef, type Logic4 } from "@chip/engine";
import { useStore, type GateNode as GateNodeType } from "./store";

export const valueColor = (v: Logic4 | undefined): string =>
  v === 1 ? "#22c55e" : v === 0 ? "#475569" : v === "Z" ? "#94a3b8" : "#f59e0b";

const label = (v: Logic4 | undefined) => (v === undefined ? "?" : String(v));

export function GateNode({ id, data }: NodeProps<GateNodeType>) {
  const def = getComponentDef(data.type);
  const sim = useStore((s) => s.sim);
  const toggleInput = useStore((s) => s.toggleInput);
  if (!def) return <div className="gate">Unknown: {data.type}</div>;

  const outVal = def.outputs[0] ? sim.values[`${id}.${def.outputs[0]}`] : undefined;
  const inVal = sim.values[`${id}.a`];
  const rows = Math.max(def.inputs.length, def.outputs.length, 1);
  const height = 28 + rows * 22;
  const pos = (i: number, n: number) => `${((i + 1) / (n + 1)) * 100}%`;

  const isInput = data.type === "INPUT";
  const isOutput = data.type === "OUTPUT";

  return (
    <div
      className={`gate ${isInput ? "gate-input" : ""} ${isOutput ? "gate-output" : ""}`}
      style={{ height, borderColor: isOutput ? valueColor(inVal) : undefined }}
    >
      {def.inputs.map((p, i) => (
        <Handle
          key={p}
          id={p}
          type="target"
          position={Position.Left}
          style={{ top: pos(i, def.inputs.length), background: valueColor(sim.values[`${id}.${p}`]) }}
          title={`${id}.${p} = ${label(sim.values[`${id}.${p}`])}`}
        />
      ))}

      <div className="gate-body">
        <div className="gate-type">{isInput || isOutput ? id : data.type}</div>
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
      </div>

      {def.outputs.map((p, i) => (
        <Handle
          key={p}
          id={p}
          type="source"
          position={Position.Right}
          style={{ top: pos(i, def.outputs.length), background: valueColor(sim.values[`${id}.${p}`]) }}
          title={`${id}.${p} = ${label(sim.values[`${id}.${p}`])}`}
        />
      ))}
    </div>
  );
}
