import { useEffect, useRef } from "react";
import type { Logic4 } from "@chip/engine";
import { valueColor } from "./signal";
import { useStore } from "./store";

const ROW_H = 30;
const STEP_W = 26;
const PAD = 6;

/** Event-based timing diagram: one column per change (input toggle, clock edge, edit). */
export function Waveform() {
  const trace = useStore((s) => s.trace);
  const clearTrace = useStore((s) => s.clearTrace);
  const scroller = useRef<HTMLDivElement>(null);

  const last = trace[trace.length - 1];
  const names = last ? Object.keys(last) : [];

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [trace.length]);

  const y = (row: number, v: Logic4) =>
    row * ROW_H + (v === 1 ? PAD : v === 0 ? ROW_H - PAD : ROW_H / 2);

  return (
    <div className="wave">
      <div className="wave-head">
        <span>Waveform</span>
        <span className="muted">each column = one change (toggle, clock edge, edit)</span>
        <button onClick={clearTrace}>Clear waveform</button>
      </div>
      {names.length === 0 ? (
        <p className="muted" style={{ padding: "6px 10px" }}>Add components to see signals here.</p>
      ) : (
        <div className="wave-body">
          <div className="wave-labels" style={{ height: names.length * ROW_H }}>
            {names.map((n) => (
              <div key={n} style={{ height: ROW_H }}>{n}</div>
            ))}
          </div>
          <div className="wave-scroll" ref={scroller}>
            <svg width={Math.max(trace.length * STEP_W, 10)} height={names.length * ROW_H}>
              {names.map((name, row) => (
                <g key={name}>
                  <line
                    x1={0}
                    x2={trace.length * STEP_W}
                    y1={(row + 1) * ROW_H}
                    y2={(row + 1) * ROW_H}
                    stroke="var(--grid)"
                  />
                  {trace.map((s, i) => {
                    const v = s[name];
                    if (v === undefined) return null;
                    const x0 = i * STEP_W;
                    const x1 = x0 + STEP_W;
                    const prev = i > 0 ? trace[i - 1]![name] : undefined;
                    if (v === "X") {
                      return (
                        <rect
                          key={i}
                          x={x0}
                          y={row * ROW_H + PAD}
                          width={STEP_W}
                          height={ROW_H - 2 * PAD}
                          fill="var(--signal-x)"
                          opacity={0.45}
                        />
                      );
                    }
                    return (
                      <g key={i}>
                        {prev !== undefined && prev !== v && prev !== "X" && (
                          <line x1={x0} x2={x0} y1={y(row, prev)} y2={y(row, v)} stroke={valueColor(v)} strokeWidth={2} />
                        )}
                        <line x1={x0} x2={x1} y1={y(row, v)} y2={y(row, v)} stroke={valueColor(v)} strokeWidth={2} />
                      </g>
                    );
                  })}
                </g>
              ))}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
