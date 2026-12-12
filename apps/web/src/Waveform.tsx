import { useEffect, useRef, useState } from "react";
import type { Logic4 } from "@chip/engine";
import { Icon } from "./Icon";
import { valueColor } from "./signal";
import { useStore } from "./store";
import { useUi } from "./ui";
import { moveTo, nudge, orderSignals, useWaveSignals } from "./waveSignals";
import { ZoomControls } from "./ZoomControls";

const BASE_ROW_H = 30;
const BASE_STEP_W = 26;
const BASE_PAD = 6;
const SIGNAL_MIME = "application/x-chip-signal";

/** Dropdown to show or hide each signal. Closes on outside click or Escape. */
function SignalsMenu({ all, shown }: { all: string[]; shown: number }) {
  const hidden = useWaveSignals((s) => s.hidden);
  const toggle = useWaveSignals((s) => s.toggle);
  const setHidden = useWaveSignals((s) => s.setHidden);
  const showAll = useWaveSignals((s) => s.showAll);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <button aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="Choose which signals to show">
        Signals ({shown}/{all.length})
      </button>
      {open && (
        <div className="menu-list signal-menu" role="group" aria-label="Visible signals">
          <div className="signal-menu-actions">
            <button onClick={showAll}>Show all</button>
            <button onClick={() => setHidden(all, true)}>Hide all</button>
          </div>
          <div className="signal-menu-items">
            {all.map((n) => (
              <label key={n}>
                <input type="checkbox" checked={!hidden[n]} onChange={() => toggle(n)} />
                <span>{n}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Event-based timing diagram: one column per change (input toggle, clock edge, edit).
 * Rows can be hidden, dragged into a new order, and the whole view zoomed.
 */
export function Waveform() {
  const trace = useStore((s) => s.trace);
  const clearTrace = useStore((s) => s.clearTrace);
  const zoom = useUi((s) => s.waveZoom);
  const setWaveZoom = useUi((s) => s.setWaveZoom);
  const hidden = useWaveSignals((s) => s.hidden);
  const order = useWaveSignals((s) => s.order);
  const toggle = useWaveSignals((s) => s.toggle);
  const setOrder = useWaveSignals((s) => s.setOrder);
  const scroller = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const ROW_H = Math.round(BASE_ROW_H * zoom);
  const STEP_W = BASE_STEP_W * zoom;
  const PAD = Math.max(4, Math.round(BASE_PAD * zoom));

  const last = trace[trace.length - 1];
  const all = orderSignals(last ? Object.keys(last) : [], order);
  const names = all.filter((n) => !hidden[n]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [trace.length, zoom]);

  const y = (row: number, v: Logic4) => row * ROW_H + (v === 1 ? PAD : v === 0 ? ROW_H - PAD : ROW_H / 2);

  const endDrag = () => {
    setDragging(null);
    setOver(null);
  };

  return (
    <div className="wave">
      <div className="wave-head">
        <span>Waveform</span>
        <span className="muted">each column = one change (toggle, clock edge, edit)</span>
        <div className="wave-actions">
          {all.length > 0 && <SignalsMenu all={all} shown={names.length} />}
          <ZoomControls value={zoom} onChange={setWaveZoom} label="waveform" />
          <button onClick={clearTrace}>Clear waveform</button>
        </div>
      </div>

      {all.length === 0 ? (
        <p className="muted" style={{ padding: "6px 10px" }}>Add components to see signals here.</p>
      ) : names.length === 0 ? (
        <p className="muted" style={{ padding: "6px 10px" }}>
          Every signal is hidden. Open <strong>Signals</strong> and choose which ones to show.
        </p>
      ) : (
        <div className="wave-body">
          <div className="wave-labels" style={{ height: names.length * ROW_H }}>
            {names.map((n) => (
              <div
                key={n}
                className={`wave-label${dragging === n ? " dragging" : ""}${over === n && dragging !== n ? " over" : ""}`}
                style={{ height: ROW_H }}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(SIGNAL_MIME, n);
                  e.dataTransfer.effectAllowed = "move";
                  setDragging(n);
                }}
                onDragEnd={endDrag}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(SIGNAL_MIME)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setOver(n);
                }}
                onDragLeave={() => setOver((o) => (o === n ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = e.dataTransfer.getData(SIGNAL_MIME);
                  if (from) setOrder(moveTo(all, from, n));
                  endDrag();
                }}
              >
                <button
                  className="wave-grip"
                  title="Drag to reorder, or press Alt + Up / Down"
                  aria-label={`Move ${n}. Drag it, or press Alt and an arrow key.`}
                  onKeyDown={(e) => {
                    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                      e.preventDefault();
                      setOrder(nudge(all, names, n, e.key === "ArrowUp" ? -1 : 1));
                    }
                  }}
                >
                  <Icon name="grip" size={12} />
                </button>
                <span className="wave-name" title={n}>{n}</span>
                <button className="wave-eye" title="Hide this signal" aria-label={`Hide ${n}`} onClick={() => toggle(n)}>
                  <Icon name="eyeOff" size={12} />
                </button>
              </div>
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
