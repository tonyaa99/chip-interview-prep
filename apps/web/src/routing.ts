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
};

/** Closest a vertical track may be to the destination pin. */
export const ENTRY = 18;
/** Gap between neighbouring tracks. */
export const SPACING = 10;
/** Straight run out of a source pin before the first turn. */
export const EXIT = 14;
/** Most tracks tried per destination before giving up and sharing one. */
export const MAX_TRACKS = 16;
/** Extra padding on a vertical run when checking for overlap. */
const CLEARANCE = 6;
const BASE_OFFSET = 20;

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
  const loops: Item[] = [];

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
    else loops.push(item); // the destination is beside or behind the source: a feedback wire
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
      placed.some((p) => p.net !== it.net && Math.abs(p.x - x) < SPACING / 2 && p.lo < hi && lo < p.hi);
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

  // Feedback wires loop around their pins; give each its own distance so the loops do not coincide.
  loops
    .sort((a, b) => a.sy - b.sy || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .forEach((it, i) => {
      routes[it.id] = { offset: BASE_OFFSET + 4 + i * SPACING };
    });

  return routes;
}
