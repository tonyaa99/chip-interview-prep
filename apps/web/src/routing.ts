import type { Edge } from "@xyflow/react";
import { shapeFor, type Side } from "./GateShape";
import type { GateNode } from "./store";

/**
 * Wire routing. React Flow's stepped wires put their vertical run halfway between the two pins, so
 * every wire between the same two columns lands on one vertical line and they can no longer be told
 * apart. Here each wire gets its own vertical "track" near its destination, chosen so wires carrying
 * different signals never share a track where their runs overlap. Wires from the same output (one
 * signal fanning out) may share a track, like a bus, since they are electrically one wire.
 */
export type Route = {
  /** X of the wire's vertical run. Undefined = let React Flow decide. */
  centerX?: number;
  /** How far the wire runs straight out of a pin before turning. Distinct values separate looping wires. */
  offset: number;
  /** For a feedback wire: the y of its return leg, below both parts. */
  loopY?: number;
};

/** Closest a vertical track may be to the destination pin. */
export const ENTRY = 18;
/** Gap between neighbouring tracks of different signals: wide enough that two wires never read as one. */
export const SPACING = 16;
/** Corner radius of a wire bend (smaller where a segment is too short for it). */
export const RADIUS = 8;
/** Straight run out of a source pin before the first turn. */
export const EXIT = 14;
/** Most tracks tried per destination before giving up and sharing one. */
export const MAX_TRACKS = 16;
/** Extra padding on a vertical run when checking for overlap. */
const CLEARANCE = 6;
const BASE_OFFSET = 20;
/** Gap between the lower of a feedback wire's two parts and its return leg: clears the two-line label under a part. */
const LOOP_GAP = 36;

interface Pt {
  x: number;
  y: number;
  side: Side;
}

/** Where a pin is on the canvas, from the node's position and its symbol's pin table. Null for an unknown pin. */
export function pinPoint(node: Pick<GateNode, "position" | "data">, pin: string): Pt | null {
  const p = shapeFor(node.data.type).pins[pin];
  return p ? { x: node.position.x + p.x, y: node.position.y + p.y, side: p.side } : null;
}

interface Item {
  id: string;
  /** The output pin the wire starts from. Wires with the same net carry the same signal. */
  net: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
}

interface Placed {
  x: number;
  lo: number;
  hi: number;
  net: string;
}

/**
 * Decide the route of every wire. Pure and deterministic: the same circuit always routes the same way.
 * Returns a route per edge id; edges whose nodes or pins are unknown are skipped.
 */
export function routeEdges(nodes: Pick<GateNode, "id" | "position" | "data">[], edges: Edge[]): Record<string, Route> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const routes: Record<string, Route> = {};
  const forward: Item[] = [];
  const loops: (Item & { bottom: number })[] = [];

  for (const e of edges) {
    const sn = byId.get(e.source);
    const tn = byId.get(e.target);
    if (!sn || !tn) continue;
    const s = pinPoint(sn, e.sourceHandle ?? "y");
    const t = pinPoint(tn, e.targetHandle ?? "a");
    if (!s || !t) continue;

    const item: Item = { id: e.id, net: `${e.source}.${e.sourceHandle ?? "y"}`, sx: s.x, sy: s.y, tx: t.x, ty: t.y };
    if (t.side === "bottom") routes[e.id] = { offset: BASE_OFFSET }; // enters from below: no vertical track to choose
    else if (Math.abs(s.y - t.y) < 1) routes[e.id] = { offset: BASE_OFFSET }; // dead straight: no vertical run at all
    else if (t.x - s.x >= EXIT * 2) forward.push(item);
    else {
      // The destination is beside or behind the source: a feedback wire. Its return leg runs below both parts.
      const bottom = Math.max(sn.position.y + shapeFor(sn.data.type).h, tn.position.y + shapeFor(tn.data.type).h);
      loops.push({ ...item, bottom });
    }
  }

  // Place the longest-travelling destinations last, and within a destination order the wires so the
  // pin that needs the longer vertical run takes the outer track. That keeps the final turns from crossing.
  const above = (i: Item) => i.sy <= i.ty; // the source is above the pin
  forward.sort(
    (a, b) =>
      a.tx - b.tx ||
      Number(above(b)) - Number(above(a)) ||
      (above(a) ? a.ty - b.ty : b.ty - a.ty) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  const placed: Placed[] = [];
  for (const it of forward) {
    const lo = Math.min(it.sy, it.ty) - CLEARANCE;
    const hi = Math.max(it.sy, it.ty) + CLEARANCE;
    const entry = Math.min(ENTRY, it.tx - it.sx - EXIT);
    const tracks = Math.min(MAX_TRACKS, Math.max(0, Math.floor((it.tx - entry - (it.sx + EXIT)) / SPACING)) + 1);

    const clash = (x: number) =>
      placed.some((p) => p.net !== it.net && Math.abs(p.x - x) < SPACING && p.lo < hi && lo < p.hi);
    let x = it.tx - entry; // nearest track
    for (let k = 0; k < tracks; k++) {
      const candidate = it.tx - entry - k * SPACING;
      if (!clash(candidate)) {
        x = candidate;
        break;
      }
    }
    placed.push({ x, lo, hi, net: it.net });
    routes[it.id] = { centerX: x, offset: BASE_OFFSET };
  }

  // Feedback wires loop around their parts; give each its own distance and row so the loops do not coincide.
  loops
    .sort((a, b) => a.sy - b.sy || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .forEach((it, i) => {
      routes[it.id] = { offset: EXIT + 4 + i * SPACING, loopY: it.bottom + LOOP_GAP + i * SPACING };
    });

  return routes;
}

type P = [number, number];

/** The real pin positions of one wire (React Flow's live handle coordinates) and how it enters its target. */
export interface WireEnds {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  targetSide: Side;
}

/**
 * The corner points of a wire: an orthogonal polyline from the source pin to the target pin, following
 * the track `routeEdges` chose. Uses the live pin positions, so a wire never lags a part being dragged.
 */
export function wirePoints({ sx, sy, tx, ty, targetSide }: WireEnds, route?: Route): P[] {
  const offset = route?.offset ?? BASE_OFFSET;

  if (targetSide === "bottom") {
    // Mux select: come in upward from below the pin.
    if (sy > ty + ENTRY && tx - sx >= EXIT) return [[sx, sy], [tx, sy], [tx, ty]];
    const below = Math.max(sy, ty) + ENTRY;
    const x = tx - sx >= EXIT * 2 ? (sx + tx) / 2 : sx + EXIT;
    return [[sx, sy], [x, sy], [x, below], [tx, below], [tx, ty]];
  }

  if (route?.loopY !== undefined) {
    // Feedback: out to the right, down to the return row, back left past the target, then in.
    const out = sx + offset;
    const back = tx - offset;
    return [[sx, sy], [out, sy], [out, route.loopY], [back, route.loopY], [back, ty], [tx, ty]];
  }

  if (Math.abs(sy - ty) < 1) return [[sx, sy], [tx, ty]];
  if (tx <= sx) {
    // Behind the source but not routed as a loop (e.g. moved since routing): a simple S around the pins.
    const out = sx + offset;
    const back = tx - offset;
    const mid = (sy + ty) / 2;
    return [[sx, sy], [out, sy], [out, mid], [back, mid], [back, ty], [tx, ty]];
  }
  const cx = Math.min(tx, Math.max(sx, route?.centerX ?? (sx + tx) / 2));
  return [[sx, sy], [cx, sy], [cx, ty], [tx, ty]];
}

const num = (v: number) => String(Math.round(v * 100) / 100);

/**
 * SVG path for an orthogonal polyline with round corners. Each corner's radius is `radius`, shrunk to half
 * of the shorter segment beside it, so two bends never overlap. A jog shorter than two radii between runs
 * heading the same way is drawn as one smooth S-curve instead of two cramped corners.
 */
export function wirePath(points: P[], radius = RADIUS): string {
  // Drop repeated points, then points in the middle of a straight run.
  const dedup: P[] = [];
  for (const p of points) {
    const last = dedup.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) dedup.push(p);
  }
  const pts: P[] = [];
  for (const p of dedup) {
    const a = pts.at(-2);
    const b = pts.at(-1);
    if (a && b && ((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1]))) pts[pts.length - 1] = p;
    else pts.push(p);
  }
  if (pts.length === 0) return "";

  const len = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dir = (a: P, b: P): P => {
    const l = len(a, b);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };

  let d = `M${num(pts[0]![0])} ${num(pts[0]![1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1]!;
    const [cx, cy] = pts[i]!;
    const [nx, ny] = pts[i + 1]!;
    // A short jog between two runs heading the same way (an S, not a U-turn): one smooth cubic curve
    // reads better than two tiny corners.
    const after = pts[i + 2];
    if (after && len(pts[i]!, pts[i + 1]!) < radius * 2) {
      const dIn = dir(pts[i - 1]!, pts[i]!);
      const dOut = dir(pts[i + 1]!, after);
      if (dIn[0] === dOut[0] && dIn[1] === dOut[1]) {
        const r = Math.min(radius, len(pts[i - 1]!, pts[i]!) / 2, len(pts[i + 1]!, after) / 2);
        d +=
          `L${num(cx - dIn[0] * r)} ${num(cy - dIn[1] * r)}` +
          `C${num(cx)} ${num(cy)} ${num(nx)} ${num(ny)} ${num(nx + dOut[0] * r)} ${num(ny + dOut[1] * r)}`;
        i++; // the next corner is part of this curve
        continue;
      }
    }
    const inLen = Math.hypot(cx - px, cy - py);
    const outLen = Math.hypot(nx - cx, ny - cy);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const ax = cx - ((cx - px) / inLen) * r;
    const ay = cy - ((cy - py) / inLen) * r;
    const bx = cx + ((nx - cx) / outLen) * r;
    const by = cy + ((ny - cy) / outLen) * r;
    d += `L${num(ax)} ${num(ay)}Q${num(cx)} ${num(cy)} ${num(bx)} ${num(by)}`;
  }
  const end = pts.at(-1)!;
  if (pts.length > 1) d += `L${num(end[0])} ${num(end[1])}`;
  return d;
}
