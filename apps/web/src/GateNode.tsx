import { Handle, Position, type NodeProps } from "@xyflow/react";
import { DEFAULT_GATE_DELAY, getComponentDef, type Logic4 } from "@chip/engine";
import { GateShape, shapeFor, type Side } from "./GateShape";
import { valueColor, valueText } from "./signal";
import { hasValue, useStore, type GateNode as GateNodeType } from "./store";

// Re-exported so existing imports keep working; the implementation lives in signal.ts.
export { valueColor } from "./signal";

const POSITION: Record<Side, Position> = { left: Position.Left, right: Position.Right, bottom: Position.Bottom };

export function GateNode({ id, data }: NodeProps<GateNodeType>) {
  const def = getComponentDef(data.type);
  const sim = useStore((s) => s.sim);
  const toggleInput = useStore((s) => s.toggleInput);
  const onCritical = useStore((s) => s.timing?.critical?.path.includes(id) ?? false);
  if (!def) return <div className="gate-wrap">Unknown: {data.type}</div>;

  const spec = shapeFor(data.type);
  const bottomPin = Object.values(spec.pins).find((p) => p.side === "bottom");
  const isInput = hasValue(data.type); // INPUT switch or CLOCK
  const isOutput = data.type === "OUTPUT";

  // Every pin's current value, keyed by pin id.
  const values: Record<string, Logic4 | undefined> = {};
  for (const pin of Object.keys(spec.pins)) values[pin] = sim.values[`${id}.${pin}`];

  // Live explanation under the mux and flip-flops.
  const sel = values.s;
  const note =
    data.type === "MUX2"
      ? sel === 0
        ? "picks D0"
        : sel === 1
          ? "picks D1"
          : "SEL unknown"
      : def.kind === "seq"
        ? `stores ${valueText(values.q)}`
        : null;

  return (
    <div
      className={`gate-wrap${onCritical ? " gate-critical" : ""}`}
      style={{ width: spec.w, height: spec.h }}
      title={`${data.type} ${id}`}
    >
      <GateShape type={data.type} values={values} {...(isInput ? { onToggle: () => toggleInput(id) } : {})} />

      {isInput && data.arrival !== undefined && data.arrival > 0 && (
        <span className="delay-badge" title="Arrival time (when this input becomes valid)">
          @{data.arrival}
        </span>
      )}
      {!isInput && !isOutput && (
        <span
          className={`delay-badge${data.delay !== undefined ? " custom" : ""}`}
          title={def.kind === "seq" ? "Clock-to-Q delay" : "Propagation delay"}
        >
          Δ{data.delay ?? DEFAULT_GATE_DELAY}
        </span>
      )}

      {Object.entries(spec.pins).map(([pin, p]) => {
        const isSource = def.outputs.includes(pin);
        return (
          <Handle
            key={pin}
            id={pin}
            type={isSource ? "source" : "target"}
            position={POSITION[p.side]}
            style={{
              ...(p.side === "bottom" ? { left: p.x } : { top: p.y }),
              background: valueColor(values[pin]),
            }}
            title={`${id}.${pin} = ${valueText(values[pin])}`}
          />
        );
      })}

      {/* A pin on the bottom edge (mux select) has a wire coming straight down, so the caption steps aside. */}
      <div
        className="gate-caption"
        style={
          bottomPin
            ? { top: spec.h + 1, left: bottomPin.x + 8, right: "auto", alignItems: "flex-start" }
            : { top: spec.h + 1 }
        }
      >
        <span className="gate-id">{data.type === "CLOCK" ? `⏱ ${id}` : id}</span>
        {note && <span className="gate-note">{note}</span>}
      </div>
    </div>
  );
}
