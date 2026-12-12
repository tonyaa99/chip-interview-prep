import { useMemo, useState } from "react";
import {
  DEFAULT_GATE_DELAY,
  clockStimulus,
  getComponentDef,
  simulateTimed,
  type Hazard,
  type Stimulus,
  type TimedResult,
} from "@chip/engine";
import { valueColor } from "./signal";
import { hasValue, toCircuit, useStore } from "./store";
import { useUi } from "./ui";
import { ZoomControls } from "./ZoomControls";

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Number field that commits on Enter/blur, so typing "12" is one undo step, not two. */
function NumberField({
  label,
  value,
  placeholder,
  onCommit,
  title,
}: {
  label: string;
  value: number | undefined;
  placeholder: string;
  onCommit: (v: number | undefined) => void;
  title?: string;
}) {
  const commit = (raw: string) => {
    if (raw.trim() === "") return onCommit(undefined);
    const v = Number(raw);
    if (Number.isFinite(v) && v >= 0) onCommit(v);
  };
  return (
    <label className="numfield" title={title}>
      <span>{label}</span>
      <input
        key={String(value)}
        type="number"
        min={0}
        step={0.5}
        defaultValue={value ?? ""}
        placeholder={placeholder}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </label>
  );
}

/** Sidebar: edit the selected component's delay, see the critical path, check a clock period. */
export function TimingPanel() {
  const nodes = useStore((s) => s.nodes);
  const timing = useStore((s) => s.timing);
  const period = useStore((s) => s.period);
  const setPeriod = useStore((s) => s.setPeriod);
  const setNodeParam = useStore((s) => s.setNodeParam);
  const mode = useStore((s) => s.mode);

  const selected = nodes.find((n) => n.selected);
  const type = selected?.data.type;
  const def = type ? getComponentDef(type) : undefined;
  const editable = mode === "sandbox" && selected && def && type !== "OUTPUT";
  const crit = timing?.critical;
  const failing = timing?.paths.filter((p) => p.slack !== undefined && p.slack < 0) ?? [];

  return (
    <>
      {editable && (
        <div className="selected-box">
          <div className="muted">
            Selected: <strong>{selected.id}</strong> ({type})
          </div>
          {hasValue(type!) ? (
            <NumberField
              label="Arrival"
              value={selected.data.arrival}
              placeholder="0"
              title="When this input becomes valid, for static timing"
              onCommit={(v) => setNodeParam(selected.id, "arrival", v)}
            />
          ) : (
            <NumberField
              label={def.kind === "seq" ? "Clock→Q" : "Delay"}
              value={selected.data.delay}
              placeholder={String(DEFAULT_GATE_DELAY)}
              title="Propagation delay in time units. Leave empty for the default."
              onCommit={(v) => setNodeParam(selected.id, "delay", v)}
            />
          )}
        </div>
      )}
      {!editable && mode === "sandbox" && <p className="muted">Click a gate to edit its delay (default {DEFAULT_GATE_DELAY}).</p>}

      {timing === null ? (
        <p className="muted warn">Combinational loop: path delay is undefined.</p>
      ) : crit ? (
        <div className="crit">
          <div>
            Critical path: <strong>{fmt(crit.arrival)}</strong> time units
          </div>
          <div className="muted path">{crit.path.join(" → ")}</div>
        </div>
      ) : (
        <p className="muted">Connect an input to an output to see the critical path.</p>
      )}

      {mode === "sandbox" && (
        <NumberField
          label="Clock period"
          value={period ?? undefined}
          placeholder="none"
          title="Optional. Shows slack = period − setup − arrival at each flip-flop and output."
          onCommit={(v) => setPeriod(v ?? null)}
        />
      )}
      {mode !== "sandbox" && period !== null && <p className="muted">Clock period for this {mode === "interview" ? "step" : "level"}: {period}</p>}
      {period !== null && timing && (
        <p className={timing.met ? "slack ok" : "slack bad"}>
          {timing.met
            ? `Timing met. Worst slack ${fmt(timing.worstSlack ?? 0)}`
            : `Timing violated: ${failing.map((p) => `${p.endpoint} (slack ${fmt(p.slack!)})`).join(", ")}`}
        </p>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

const BASE_ROW_H = 36;
const BASE_TICK_W = 46;
const PAD = 7;

interface Run {
  /** The input that flipped, or "" for a clock-only run. */
  inputId: string;
  from: 0 | 1;
  events: number;
  result: TimedResult;
}

/** Real-time diagram of one input flipping, with per-gate delays and glitches highlighted. */
export function TimingDiagram() {
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const inputs = nodes.filter((n) => n.data.type === "INPUT");
  const clocks = nodes.filter((n) => n.data.type === "CLOCK");
  const hasClock = clocks.length > 0;
  const [chosen, setChosen] = useState("");
  const [run, setRun] = useState<Run | null>(null);
  const [tChange, setTChange] = useState(1);
  const [period, setPeriod] = useState(8);
  const [cycles, setCycles] = useState(3);
  const zoom = useUi((s) => s.waveZoom);
  const setWaveZoom = useUi((s) => s.setWaveZoom);
  const ROW_H = Math.round(BASE_ROW_H * zoom);
  const TICK_W = BASE_TICK_W * zoom;

  const clockOnly = chosen === "__clock__" && hasClock;
  const inputId = clockOnly ? "" : inputs.some((n) => n.id === chosen) ? chosen : (inputs[0]?.id ?? "");
  const current = inputs.find((n) => n.id === inputId);
  const from: 0 | 1 = current?.data.value === 1 ? 1 : 0;

  const trace = () => {
    const circuit = toCircuit(nodes, edges);
    const initial: Record<string, 0 | 1> = {};
    for (const n of inputs) initial[n.id] = n.data.value === 1 ? 1 : 0;
    for (const c of clocks) initial[c.id] = 0; // every clock starts low and rises first
    const events: Stimulus[] = [];
    if (inputId) events.push({ t: tChange, id: inputId, value: (1 - from) as 0 | 1 });
    for (const c of clocks) events.push(...clockStimulus(c.id, period, cycles));
    const result = simulateTimed(circuit, initial, events);
    setRun({ inputId, from, events: events.length, result });
  };

  const names = useMemo(() => {
    if (!run) return [];
    const rank = (name: string) => {
      const comp = nodes.find((n) => n.id === name.split(".")[0]);
      return comp?.data.type === "INPUT" ? 0 : comp?.data.type === "OUTPUT" ? 2 : 1;
    };
    return Object.keys(run.result.traces).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }, [run, nodes]);

  if (inputs.length === 0 && !hasClock) {
    return <p className="muted" style={{ padding: "8px 12px" }}>Add an INPUT and some gates, then trace what happens when an input flips.</p>;
  }

  const r = run?.result;
  const endT = r ? Math.max(Math.ceil(r.end) + 2, 6) : 6;
  const x = (t: number) => t * TICK_W;
  const y = (row: number, v: string | number) => row * ROW_H + (v === 1 ? PAD : v === 0 ? ROW_H - PAD : ROW_H / 2);

  return (
    <div className="timing">
      <div className="timing-controls">
        <span>Flip</span>
        <select value={clockOnly ? "__clock__" : inputId} onChange={(e) => setChosen(e.target.value)}>
          {inputs.map((n) => (
            <option key={n.id} value={n.id}>{n.id}</option>
          ))}
          {hasClock && <option value="__clock__">(nothing: clock only)</option>}
        </select>
        {inputId && (
          <>
            <span className="muted">from {from} to {1 - from} at t =</span>
            <input className="mini" type="number" min={0} step={0.5} value={tChange}
              onChange={(e) => setTChange(Math.max(0, Number(e.target.value) || 0))} />
          </>
        )}
        {hasClock && (
          <>
            <span className="muted">clock period</span>
            <input className="mini" type="number" min={1} step={0.5} value={period}
              onChange={(e) => setPeriod(Math.max(1, Number(e.target.value) || 1))} />
            <span className="muted">cycles</span>
            <input className="mini" type="number" min={1} max={20} step={1} value={cycles}
              onChange={(e) => setCycles(Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)))} />
          </>
        )}
        <button className="primary" onClick={trace}>Trace with delays</button>
        <ZoomControls value={zoom} onChange={setWaveZoom} label="timing diagram" />
        <span className="muted small-inline">
          Other inputs keep their switch values; clocks start low. Use whole or half numbers. Delays: see the Δ badges.
        </span>
      </div>

      {r && r.issues.length > 0 && <p className="timing-issue">{r.issues.join(" ")}</p>}

      {r && r.issues.length === 0 && (
        <>
          <div className="timing-body">
            <div className="wave-labels" style={{ height: names.length * ROW_H + 22 }}>
              <div style={{ height: 22 }} />
              {names.map((n) => (
                <div key={n} style={{ height: ROW_H }}>{n}</div>
              ))}
            </div>
            <div className="wave-scroll">
              <svg width={x(endT)} height={names.length * ROW_H + 22}>
                {Array.from({ length: Math.floor(endT) + 1 }, (_, t) => (
                  <g key={t}>
                    <line x1={x(t)} x2={x(t)} y1={18} y2={names.length * ROW_H + 22} stroke="var(--grid)" />
                    <text x={x(t) + 3} y={12} fontSize={10} fill="var(--text-muted)">{t}</text>
                  </g>
                ))}
                <g transform="translate(0 22)">
                  {r.violations.map((v, i) => (
                    <g key={`v${i}`}>
                      <line x1={x(v.edgeTime)} x2={x(v.edgeTime)} y1={-4} y2={names.length * ROW_H} stroke="var(--hazard)" strokeDasharray="4 3" strokeWidth={1.5} />
                      <rect
                        x={x(v.kind === "setup" ? v.dChangeTime : v.edgeTime)}
                        y={-4}
                        width={Math.max(Math.abs(x(v.edgeTime) - x(v.dChangeTime)), 3)}
                        height={names.length * ROW_H + 4}
                        fill="var(--hazard)"
                        opacity={0.12}
                      />
                    </g>
                  ))}
                  {names.map((name, row) => {
                    const tr = r.traces[name]!;
                    const hz = [...r.hazards, ...r.internalGlitches].filter((h) => h.signal === name);
                    return (
                      <g key={name}>
                        {hz.map((h, i) => (
                          <rect
                            key={i}
                            x={x(h.start)}
                            y={row * ROW_H + 2}
                            width={Math.max(x(h.end) - x(h.start), 3)}
                            height={ROW_H - 4}
                            fill={r.hazards.includes(h) ? "var(--hazard)" : "var(--signal-x)"}
                            opacity={0.28}
                          />
                        ))}
                        {tr.map((c, i) => {
                          const next = tr[i + 1];
                          const x0 = x(i === 0 ? 0 : c.t);
                          const x1 = x(next ? next.t : endT);
                          const prev = tr[i - 1];
                          if (c.value === "X" || c.value === "Z") {
                            return <rect key={i} x={x0} y={row * ROW_H + PAD} width={x1 - x0} height={ROW_H - 2 * PAD} fill="var(--signal-x)" opacity={0.45} />;
                          }
                          return (
                            <g key={i}>
                              {prev && prev.value !== c.value && prev.value !== "X" && prev.value !== "Z" && (
                                <line x1={x0} x2={x0} y1={y(row, prev.value)} y2={y(row, c.value)} stroke={valueColor(c.value)} strokeWidth={2} />
                              )}
                              <line x1={x0} x2={x1} y1={y(row, c.value)} y2={y(row, c.value)} stroke={valueColor(c.value)} strokeWidth={2} />
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>
          </div>

          <div className="hazards">
            {r.violations.length === 0 ? (
              hasClock && <div className="ok">✓ No setup or hold violations.</div>
            ) : (
              r.violations.map((v, i) => (
                <div key={i} className="bad">
                  ✗ {v.flop}: {v.kind} violation at the clock edge t={v.edgeTime}. Data changed at t={v.dChangeTime},{" "}
                  {v.margin} inside the {v.kind} window, so the output becomes unknown (X).
                </div>
              ))
            )}
            {run && run.events > 1 ? (
              <div className="muted">Glitch detection runs for a single input change with no clock.</div>
            ) : r.hazards.length === 0 ? (
              <span className="ok">✓ No glitches at the outputs for this change.</span>
            ) : (
              r.hazards.map((h) => <HazardLine key={h.signal} h={h} />)
            )}
            {r.internalGlitches.length > 0 && (
              <div className="muted">
                Internal glitches (may be masked before the output): {r.internalGlitches.map((h) => `${h.signal} t=${h.start}–${h.end}`).join(", ")}
              </div>
            )}
          </div>
        </>
      )}
      {!r && <p className="muted" style={{ padding: "6px 12px" }}>Pick an input and press “Trace with delays” to see signals settle over time.</p>}
    </div>
  );
}

function HazardLine({ h }: { h: Hazard }) {
  const other = h.value === 1 ? 0 : 1;
  return (
    <div className="bad">
      ✗ {h.signal}:{" "}
      {h.kind === "static"
        ? `static-${h.value} hazard. It should stay ${h.value} but pulses to ${other} from t=${h.start} to t=${h.end}.`
        : `dynamic hazard. It should change once but changes ${h.changes} times (t=${h.start}–${h.end}).`}
    </div>
  );
}
