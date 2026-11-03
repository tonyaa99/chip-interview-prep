import { useMemo, useState } from "react";
import { getChallenge } from "@chip/challenges";
import {
  analyzeFsm,
  describeInputs,
  extractFsm,
  fsmEdges,
  getComponentDef,
  parseState,
  stateLabel,
  type Fsm,
  type FsmAnalysis,
} from "@chip/engine";
import { toCircuit, useStore } from "./store";

const NODE_R = 22;
const MAX_FLOPS = 4;
const MAX_INPUTS = 6;

type Pt = { x: number; y: number };
const add = (a: Pt, b: Pt, k = 1): Pt => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const norm = (v: Pt): Pt => {
  const d = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / d, y: v.y / d };
};

/** Colors a state by what the analysis found out about it. */
function look(a: FsmAnalysis, s: number) {
  const reachable = a.reachable.includes(s);
  const stuck = a.cannotReturn.includes(s);
  return {
    fill: stuck ? "var(--bad-bg)" : "var(--raised)",
    stroke: stuck ? "var(--hazard)" : reachable ? "var(--signal-0)" : "var(--signal-z)",
    dashed: !reachable,
  };
}

function Diagram({ fsm, a }: { fsm: Fsm; a: FsmAnalysis }) {
  const n = fsm.table.length;
  const R = n <= 2 ? 70 : n <= 4 ? 95 : 125;
  const size = 2 * (R + NODE_R + 52);
  const c: Pt = { x: size / 2, y: size / 2 };
  const nodes = Array.from({ length: n }, (_, i) => {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { i, ang, p: { x: c.x + R * Math.cos(ang), y: c.y + R * Math.sin(ang) } };
  });
  const edges = fsmEdges(fsm);
  const hasReverse = (e: { from: number; to: number | null }) =>
    e.to !== null && e.to !== e.from && edges.some((o) => o.from === e.to && o.to === e.from);

  return (
    <svg width={size} height={size} role="img" aria-label="State diagram">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--text-muted)" />
        </marker>
      </defs>

      {edges.map((e, k) => {
        if (e.to === null) return null;
        const from = nodes[e.from]!;
        const to = nodes[e.to]!;
        const label = describeInputs(fsm, e.inputs);
        const trap = a.cannotReturn.includes(e.from);
        const stroke = trap ? "var(--hazard)" : "var(--text-muted)";

        if (e.to === e.from) {
          const u = { x: Math.cos(from.ang), y: Math.sin(from.ang) };
          const t = { x: -u.y, y: u.x };
          const s = add(from.p, add(u, t, -0.5), NODE_R);
          const en = add(from.p, add(u, t, 0.5), NODE_R);
          const out = add(from.p, u, NODE_R + 44);
          return (
            <g key={k}>
              <path
                d={`M ${s.x} ${s.y} C ${s.x + u.x * 46 + t.x * -14} ${s.y + u.y * 46 + t.y * -14} ${en.x + u.x * 46 + t.x * 14} ${en.y + u.y * 46 + t.y * 14} ${en.x} ${en.y}`}
                fill="none"
                stroke={stroke}
                strokeWidth={1.6}
                markerEnd="url(#arrow)"
              />
              {label && (
                <text x={out.x} y={out.y} textAnchor="middle" dominantBaseline="middle" fontSize={11} fill="var(--text)">
                  {label}
                </text>
              )}
            </g>
          );
        }

        const mid = { x: (from.p.x + to.p.x) / 2, y: (from.p.y + to.p.y) / 2 };
        const dir = norm({ x: to.p.x - from.p.x, y: to.p.y - from.p.y });
        const perp = { x: -dir.y, y: dir.x };
        const bend = hasReverse(e) ? 26 : 0;
        const ctrl = add(mid, perp, bend * 2);
        const s = add(from.p, norm({ x: ctrl.x - from.p.x, y: ctrl.y - from.p.y }), NODE_R);
        const en = add(to.p, norm({ x: ctrl.x - to.p.x, y: ctrl.y - to.p.y }), NODE_R + 3);
        const lp = add({ x: (s.x + 2 * ctrl.x + en.x) / 4, y: (s.y + 2 * ctrl.y + en.y) / 4 }, perp, bend ? 11 : 11);
        return (
          <g key={k}>
            <path d={`M ${s.x} ${s.y} Q ${ctrl.x} ${ctrl.y} ${en.x} ${en.y}`} fill="none" stroke={stroke} strokeWidth={1.6} markerEnd="url(#arrow)" />
            {label && (
              <text x={lp.x} y={lp.y} textAnchor="middle" dominantBaseline="middle" fontSize={11} fill="var(--text)">
                {label}
              </text>
            )}
          </g>
        );
      })}

      {nodes.map(({ i, p }) => {
        const l = look(a, i);
        return (
          <g key={i}>
            {i === a.reset && <circle cx={p.x} cy={p.y} r={NODE_R + 5} fill="none" stroke="var(--accent)" strokeWidth={2} />}
            <circle cx={p.x} cy={p.y} r={NODE_R} fill={l.fill} stroke={l.stroke} strokeWidth={2} strokeDasharray={l.dashed ? "5 4" : undefined} />
            <text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle" fontSize={14} fontWeight={700} fill="var(--text)" fontFamily="ui-monospace, Consolas, monospace">
              {stateLabel(fsm, i)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Extracts the machine formed by the circuit's flip-flops and shows how its states connect. */
export function StateDiagram() {
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const challengeId = useStore((s) => s.challengeId);
  const [pickedReset, setPickedReset] = useState("");

  const cfg = challengeId ? getChallenge(challengeId)?.fsm : undefined;

  const view = useMemo(() => {
    const flops = nodes.filter((n) => getComponentDef(n.data.type)?.kind === "seq");
    const inputs = nodes.filter((n) => n.data.type === "INPUT").length;
    if (flops.length === 0) return { msg: "Add D flip-flops (DFF) to see the state machine they form." } as const;
    if (flops.length > MAX_FLOPS || inputs > MAX_INPUTS) {
      return { msg: `Shown for up to ${MAX_FLOPS} flip-flops and ${MAX_INPUTS} inputs (this circuit has ${flops.length} and ${inputs}).` } as const;
    }
    const r = extractFsm(toCircuit(nodes, edges), cfg ? { order: cfg.order } : {});
    if ("error" in r) return { msg: r.error } as const;
    return { fsm: r.fsm } as const;
  }, [nodes, edges, cfg]);

  if ("msg" in view) return <p className="muted" style={{ padding: "8px 12px" }}>{view.msg}</p>;

  const { fsm } = view;
  const n = fsm.flops.length;
  const fixedReset = cfg?.reset ?? (cfg ? "0".repeat(n) : undefined);
  const resetText = fixedReset ?? (parseState(fsm, pickedReset) !== null ? pickedReset : "0".repeat(n));
  const reset = parseState(fsm, resetText) ?? 0;
  const a = analyzeFsm(fsm, reset);
  const list = (xs: number[]) => xs.map((s) => stateLabel(fsm, s)).join(", ");

  return (
    <div className="statediagram">
      <div className="sd-graph">
        <Diagram fsm={fsm} a={a} />
      </div>
      <div className="sd-info">
        <div className="muted">
          State bits (left to right): <strong>{fsm.flops.join(" ")}</strong>
          {fsm.inputs.length > 0 && (
            <>
              {" "}· inputs: <strong>{fsm.inputs.join(" ")}</strong>
            </>
          )}
        </div>

        <label className="sd-reset">
          Reset state
          {fixedReset ? (
            <strong>{resetText}</strong>
          ) : (
            <select value={resetText} onChange={(e) => setPickedReset(e.target.value)}>
              {Array.from({ length: fsm.table.length }, (_, s) => (
                <option key={s} value={stateLabel(fsm, s)}>{stateLabel(fsm, s)}</option>
              ))}
            </select>
          )}
          <span className="muted">(blue ring)</span>
        </label>

        <ul className="sd-findings">
          <li>Reachable from reset: <strong>{list(a.reachable)}</strong></li>
          {a.unreachable.length > 0 ? (
            <li>Never reached (unused): <strong>{list(a.unreachable)}</strong> <span className="muted">(dashed)</span></li>
          ) : (
            <li className="ok">✓ Every state is reachable.</li>
          )}
          {a.traps.length > 0 ? (
            <li className="bad">
              ✗ Dead end: {list(a.traps)} can never get back to {resetText}.
              {a.absorbing.some((s) => a.traps.includes(s)) && ` (${list(a.absorbing.filter((s) => a.traps.includes(s)))} never leaves itself.)`}
            </li>
          ) : (
            <li className="ok">✓ Every reachable state can get back to {resetText}.</li>
          )}
          {a.lockups.length > 0 && (
            <li className="warn">
              ⚠ Lock-up: unused {a.lockups.length === 1 ? "state" : "states"} {list(a.lockups)} can never reach {resetText}. If noise or
              power-up ever puts the machine there, it hangs.
            </li>
          )}
          {a.unknown.length > 0 && (
            <li className="bad">✗ Unknown (X) next state from {list(a.unknown)}: check for unconnected or undriven pins.</li>
          )}
        </ul>
        <div className="muted small-inline">
          Red = cannot get back to reset. Dashed = never reached from reset. Each arrow is one clock edge, labelled with the input values that cause it.
        </div>
      </div>
    </div>
  );
}
