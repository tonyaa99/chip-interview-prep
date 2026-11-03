import type { ReactNode } from "react";
import { getComponentDef, type Logic4 } from "@chip/engine";
import { valueColor, valueText } from "./signal";

/**
 * Schematic symbols (ANSI/IEEE distinctive shapes). Each symbol is a fixed-size box; every pin sits
 * exactly on the box edge so React Flow handles line up with the drawn leads.
 */
export type Side = "left" | "right" | "bottom";

export interface Pin {
  /** Position on the box edge: x = 0 for left, x = w for right, y = h for bottom. */
  x: number;
  y: number;
  side: Side;
  /** Where the lead meets the body: an x for left/right pins, a y for bottom pins. */
  attach: number;
}

export interface ShapeLabel {
  text: string;
  x: number;
  y: number;
  anchor?: "start" | "middle" | "end";
}

interface Ctx {
  /** Value on the component's (first) output, or on its input for OUTPUT. Undefined in static icons. */
  out: Logic4 | undefined;
  lit: boolean;
  onToggle?: () => void;
}

export interface ShapeSpec {
  w: number;
  h: number;
  pins: Record<string, Pin>;
  body: (c: Ctx) => ReactNode;
  labels?: ShapeLabel[];
}

// ---- building blocks ------------------------------------------------------

const Body = ({ d, lit }: { d: string; lit: boolean }) => <path className={`shape-body${lit ? " lit" : ""}`} d={d} />;
const Bubble = ({ cx, cy }: { cx: number; cy: number }) => <circle className="shape-bubble" cx={cx} cy={cy} r={4} />;

const AND_D = "M18 6 H46 A26 26 0 0 1 46 58 H18 Z";
const OR_D = "M16 6 C40 6 62 14 74 32 C62 50 40 58 16 58 C24 46 24 18 16 6 Z";
const XOR_ARC = "M10 6 C18 18 18 46 10 58";

const left = (y: number, attach: number): Pin => ({ x: 0, y, side: "left", attach });
const right = (y: number, w: number, attach: number): Pin => ({ x: w, y, side: "right", attach });

/** Box for the two-input, one-output gates. */
const gate2 = (inAttach: number, outAttach: number, body: (c: Ctx) => ReactNode): ShapeSpec => ({
  w: 96,
  h: 64,
  pins: { a: left(22, inAttach), b: left(42, inAttach), y: right(32, 96, outAttach) },
  body,
});

const gate1 = (outAttach: number, body: (c: Ctx) => ReactNode): ShapeSpec => ({
  w: 96,
  h: 64,
  pins: { a: left(32, 22), y: right(32, 96, outAttach) },
  body,
});

export const SHAPES: Record<string, ShapeSpec> = {
  AND: gate2(18, 72, ({ lit }) => <Body d={AND_D} lit={lit} />),
  NAND: gate2(18, 80, ({ lit }) => (
    <>
      <Body d={AND_D} lit={lit} />
      <Bubble cx={76} cy={32} />
    </>
  )),
  OR: gate2(22, 74, ({ lit }) => <Body d={OR_D} lit={lit} />),
  NOR: gate2(22, 82, ({ lit }) => (
    <>
      <Body d={OR_D} lit={lit} />
      <Bubble cx={78} cy={32} />
    </>
  )),
  XOR: gate2(16, 74, ({ lit }) => (
    <>
      <Body d={OR_D} lit={lit} />
      <path className="shape-arc" d={XOR_ARC} />
    </>
  )),
  XNOR: gate2(16, 82, ({ lit }) => (
    <>
      <Body d={OR_D} lit={lit} />
      <path className="shape-arc" d={XOR_ARC} />
      <Bubble cx={78} cy={32} />
    </>
  )),
  NOT: gate1(78, ({ lit }) => (
    <>
      <Body d="M22 8 L22 56 L70 32 Z" lit={lit} />
      <Bubble cx={74} cy={32} />
    </>
  )),
  BUF: gate1(78, ({ lit }) => <Body d="M22 8 L22 56 L78 32 Z" lit={lit} />),

  // 2-to-1 mux: trapezoid, select enters from the bottom.
  MUX2: {
    w: 96,
    h: 80,
    pins: {
      d0: left(24, 22),
      d1: left(56, 22),
      s: { x: 48, y: 80, side: "bottom", attach: 68 },
      y: right(40, 96, 74),
    },
    body: ({ lit }) => <Body d="M22 6 L74 18 L74 62 L22 74 Z" lit={lit} />,
    labels: [
      { text: "0", x: 28, y: 27 },
      { text: "1", x: 28, y: 59 },
      { text: "SEL", x: 48, y: 61, anchor: "middle" },
    ],
  },

  // D flip-flop: clock notch on CLK, asynchronous reset below.
  DFF: {
    w: 96,
    h: 80,
    pins: { d: left(22, 22), clk: left(40, 22), rst: left(58, 22), q: right(22, 96, 74) },
    body: ({ lit }) => (
      <>
        <Body d="M22 6 H74 V74 H22 Z" lit={lit} />
        <path className="shape-arc" d="M22 33 L30 40 L22 47" />
      </>
    ),
    labels: [
      { text: "D", x: 28, y: 25 },
      { text: "RST", x: 28, y: 61 },
      { text: "Q", x: 68, y: 25, anchor: "end" },
    ],
  },

  // D latch: level-sensitive, so no clock notch.
  DLATCH: {
    w: 96,
    h: 64,
    pins: { d: left(22, 22), en: left(42, 22), q: right(22, 96, 74) },
    body: ({ lit }) => <Body d="M22 6 H74 V58 H22 Z" lit={lit} />,
    labels: [
      { text: "D", x: 28, y: 25 },
      { text: "EN", x: 28, y: 45 },
      { text: "Q", x: 68, y: 25, anchor: "end" },
    ],
  },

  // Sources and sinks.
  INPUT: {
    w: 84,
    h: 48,
    pins: { y: right(24, 84, 60) },
    body: ({ out, onToggle }) => {
      const on = out === 1;
      return (
        <g
          className="nodrag shape-switch"
          role="switch"
          aria-checked={on}
          aria-label="Input switch"
          tabIndex={0}
          onClick={onToggle}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onToggle?.();
            }
          }}
        >
          <rect className={`shape-body${on ? " lit" : ""}`} x={6} y={8} width={54} height={32} rx={16} />
          <circle cx={on ? 44 : 22} cy={24} r={11} style={{ fill: valueColor(out) }} />
          <text className="shape-value" x={on ? 22 : 44} y={28} textAnchor="middle">
            {valueText(out)}
          </text>
        </g>
      );
    },
  },
  CLOCK: {
    w: 84,
    h: 48,
    pins: { y: right(24, 84, 60) },
    body: ({ out, onToggle }) => (
      <g
        className="nodrag shape-switch"
        role="switch"
        aria-checked={out === 1}
        aria-label="Clock"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle?.();
          }
        }}
      >
        <rect className={`shape-body${out === 1 ? " lit" : ""}`} x={6} y={8} width={54} height={32} rx={6} />
        <path className="shape-wave" d="M12 32 H20 V16 H32 V32 H44 V16 H54" style={{ stroke: valueColor(out) }} />
      </g>
    ),
  },
  OUTPUT: {
    w: 84,
    h: 48,
    pins: { a: left(24, 26) },
    body: ({ out }) => (
      <>
        <circle className={`shape-led${out === 1 ? " on" : ""}`} cx={40} cy={24} r={14} style={{ fill: valueColor(out) }} />
        <text className="shape-value dark" x={40} y={28} textAnchor="middle">
          {valueText(out)}
        </text>
      </>
    ),
  },
};

/** Fallback for a type without a drawn symbol: a labelled box with pins spread down each side. */
function genericShape(type: string): ShapeSpec {
  const def = getComponentDef(type);
  const ins = def?.inputs ?? [];
  const outs = def?.outputs ?? [];
  const h = Math.max(64, 24 + Math.max(ins.length, outs.length, 1) * 18);
  const spread = (n: number, i: number) => ((i + 1) / (n + 1)) * h;
  const pins: Record<string, Pin> = {};
  ins.forEach((p, i) => (pins[p] = left(spread(ins.length, i), 22)));
  outs.forEach((p, i) => (pins[p] = right(spread(outs.length, i), 96, 74)));
  return {
    w: 96,
    h,
    pins,
    body: ({ lit }) => <Body d={`M22 6 H74 V${h - 6} H22 Z`} lit={lit} />,
    labels: [{ text: type, x: 48, y: h / 2 + 3, anchor: "middle" }],
  };
}

export const shapeFor = (type: string): ShapeSpec => SHAPES[type] ?? genericShape(type);

/** The pin whose value decides whether a body looks "lit": the first output, or the input for OUTPUT. */
export function litPin(type: string): string | undefined {
  if (type === "OUTPUT") return "a";
  return getComponentDef(type)?.outputs[0];
}

interface GateShapeProps {
  type: string;
  /** Live pin values keyed by pin id. Omit for a neutral icon. */
  values?: Record<string, Logic4 | undefined>;
  /** Draw size relative to the node size (0.5 for palette icons). */
  scale?: number;
  onToggle?: () => void;
}

/** One component's symbol. Used on the canvas (live colors) and in the palette (neutral). */
export function GateShape({ type, values, scale = 1, onToggle }: GateShapeProps) {
  const spec = shapeFor(type);
  const lp = litPin(type);
  const out = values && lp ? values[lp] : undefined;
  const ctx: Ctx = { out, lit: out === 1, ...(onToggle ? { onToggle } : {}) };

  return (
    <svg
      className="gate-svg"
      width={spec.w * scale}
      height={spec.h * scale}
      viewBox={`0 0 ${spec.w} ${spec.h}`}
      role="img"
      aria-label={type}
    >
      {Object.entries(spec.pins).map(([id, p]) => {
        const stroke = values ? valueColor(values[id]) : "var(--ink)";
        const d =
          p.side === "left"
            ? `M0 ${p.y} H${p.attach}`
            : p.side === "right"
              ? `M${p.attach} ${p.y} H${spec.w}`
              : `M${p.x} ${p.attach} V${spec.h}`;
        return <path key={id} className="shape-lead" d={d} style={{ stroke }} />;
      })}
      {spec.body(ctx)}
      {spec.labels?.map((l, i) => (
        <text key={i} className="shape-label" x={l.x} y={l.y} textAnchor={l.anchor ?? "start"}>
          {l.text}
        </text>
      ))}
    </svg>
  );
}
