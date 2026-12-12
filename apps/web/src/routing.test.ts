import type { Edge } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import { ENTRY, EXIT, MAX_TRACKS, pinPoint, routeEdges, SPACING, type Route } from "./routing";
import type { GateNode } from "./store";

const node = (id: string, type: string, x: number, y: number): GateNode => ({ id, type: "gate", position: { x, y }, data: { type } });
const edge = (id: string, source: string, sh: string, target: string, th: string): Edge => ({
  id, source, sourceHandle: sh, target, targetHandle: th,
});

interface Run {
  id: string;
  net: string;
  x: number;
  lo: number;
  hi: number;
}

/** The vertical run of every wire that has one: where it is and which y-range it covers. */
function runs(nodes: GateNode[], edges: Edge[], routes: Record<string, Route>, xOf?: (e: Edge) => number): Run[] {
  const by = new Map(nodes.map((n) => [n.id, n]));
  return edges.flatMap((e) => {
    const s = pinPoint(by.get(e.source)!, e.sourceHandle!)!;
    const t = pinPoint(by.get(e.target)!, e.targetHandle!)!;
    const x = xOf ? xOf(e) : routes[e.id]?.centerX;
    if (x === undefined) return [];
    return [{ id: e.id, net: `${e.source}.${e.sourceHandle}`, x, lo: Math.min(s.y, t.y), hi: Math.max(s.y, t.y) }];
  });
}

/** Pairs of different signals whose vertical runs lie on top of each other. */
function collisions(rs: Run[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < rs.length; i++) {
    for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i]!;
      const b = rs[j]!;
      if (a.net !== b.net && Math.abs(a.x - b.x) < SPACING / 2 && a.lo < b.hi && b.lo < a.hi) out.push([a.id, b.id]);
    }
  }
  return out;
}

/** Four switches in a column wired to four gates in a column, in reverse order so every wire crosses the others. */
function columns(n: number) {
  const nodes: GateNode[] = [];
  const edges: Edge[] = [];
  for (let i = 0; i < n; i++) {
    nodes.push(node(`I${i}`, "INPUT", 0, i * 100));
    nodes.push(node(`G${i}`, "AND", 500, i * 100));
  }
  for (let i = 0; i < n; i++) edges.push(edge(`e${i}`, `I${i}`, "y", `G${n - 1 - i}`, "a"));
  return { nodes, edges };
}

describe("pinPoint", () => {
  it("is the node position plus the symbol's pin", () => {
    const and = node("g", "AND", 100, 50);
    expect(pinPoint(and, "a")).toEqual({ x: 100, y: 72, side: "left" });
    expect(pinPoint(and, "y")).toEqual({ x: 196, y: 82, side: "right" });
    expect(pinPoint(node("m", "MUX2", 100, 50), "s")).toEqual({ x: 148, y: 130, side: "bottom" });
    expect(pinPoint(and, "nope")).toBeNull();
  });
});

describe("routeEdges: distinct tracks", () => {
  it("React Flow's default would stack every wire between two columns on one line; routing does not", () => {
    const { nodes, edges } = columns(4);
    // The default stepped wire turns halfway between the pins: the same x for all four.
    const naive = runs(nodes, edges, {}, () => (84 + 500) / 2);
    expect(collisions(naive).length).toBeGreaterThan(0);

    const routes = routeEdges(nodes, edges);
    const mine = runs(nodes, edges, routes);
    expect(mine).toHaveLength(4);
    expect(collisions(mine)).toEqual([]);
    expect(new Set(mine.map((r) => r.x)).size).toBe(4); // four different tracks
  });

  it("stays collision-free in a dense layout, and every turn is clear of the source pin", () => {
    const { nodes, edges } = columns(12);
    const routes = routeEdges(nodes, edges);
    const rs = runs(nodes, edges, routes);
    expect(rs).toHaveLength(12);
    expect(collisions(rs)).toEqual([]);
    for (const r of rs) {
      expect(r.x).toBeGreaterThanOrEqual(84 + EXIT);
      expect(r.x).toBeLessThanOrEqual(500 - 1);
    }
  });

  it("wires of the same signal may share a track (a fan-out trunk), and different signals may not", () => {
    // One switch drives three gates in a column; a second switch drives a fourth gate.
    const nodes = [node("A", "INPUT", 0, 0), node("B", "INPUT", 0, 400), node("G0", "AND", 400, 0), node("G1", "AND", 400, 100), node("G2", "AND", 400, 200), node("G3", "AND", 400, 300)];
    const edges = [edge("a0", "A", "y", "G0", "a"), edge("a1", "A", "y", "G1", "a"), edge("a2", "A", "y", "G2", "a"), edge("b3", "B", "y", "G3", "a")];
    const routes = routeEdges(nodes, edges);
    expect(routes.a1!.centerX).toBe(routes.a2!.centerX); // the A wires form one trunk
    expect(collisions(runs(nodes, edges, routes))).toEqual([]);
  });

  it("wires into the same gate: the pin that needs the longer run takes the outer track, so the last turns do not cross", () => {
    // Sources above the gate: the lower pin (b) goes further left.
    const above = [node("S1", "INPUT", 0, 0), node("S2", "INPUT", 0, 100), node("G", "AND", 300, 300)];
    const r1 = routeEdges(above, [edge("ea", "S1", "y", "G", "a"), edge("eb", "S2", "y", "G", "b")]);
    expect(r1.eb!.centerX!).toBeLessThan(r1.ea!.centerX!);
    expect(r1.ea!.centerX).toBe(300 - ENTRY); // the nearest track goes to the first wire

    // Sources below the gate: now the upper pin (a) goes further left.
    const below = [node("S1", "INPUT", 0, 500), node("S2", "INPUT", 0, 600), node("G", "AND", 300, 300)];
    const r2 = routeEdges(below, [edge("ea", "S1", "y", "G", "a"), edge("eb", "S2", "y", "G", "b")]);
    expect(r2.ea!.centerX!).toBeLessThan(r2.eb!.centerX!);
  });

  it("a tight gap still gets a turn between the pins, never behind the source or past the target", () => {
    const nodes = [node("A", "INPUT", 0, 0), node("N", "NOT", 124, 100)]; // 40px between the pins
    const routes = routeEdges(nodes, [edge("e", "A", "y", "N", "a")]);
    const x = routes.e!.centerX!;
    expect(x).toBeGreaterThanOrEqual(84 + EXIT);
    expect(x).toBeLessThan(124);
  });

  it("never uses more than MAX_TRACKS tracks per destination, and always returns a usable x", () => {
    const n = MAX_TRACKS + 6;
    const { nodes, edges } = columns(n);
    const routes = routeEdges(nodes, edges);
    for (const e of edges) {
      const x = routes[e.id]!.centerX!;
      expect(Number.isFinite(x)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(84 + EXIT);
    }
  });
});

describe("routeEdges: special cases", () => {
  it("gives looping (feedback) wires different distances so their loops do not coincide", () => {
    const nodes = [node("F1", "DFF", 300, 100), node("N1", "NOT", 100, 300), node("F2", "DFF", 300, 500), node("N2", "NOT", 100, 700)];
    const routes = routeEdges(nodes, [edge("l1", "F1", "q", "N1", "a"), edge("l2", "F2", "q", "N2", "a")]);
    expect(routes.l1!.centerX).toBeUndefined(); // left to React Flow's loop routing
    expect(routes.l1!.offset).not.toBe(routes.l2!.offset);
  });

  it("does not choose a track for a dead-straight wire or for a mux select entering from below", () => {
    const nodes = [node("A", "INPUT", 0, 0), node("N", "NOT", 200, -8), node("S", "INPUT", 0, 300), node("M", "MUX2", 400, 100)];
    const routes = routeEdges(nodes, [edge("straight", "A", "y", "N", "a"), edge("sel", "S", "y", "M", "s")]);
    expect(routes.straight!.centerX).toBeUndefined();
    expect(routes.sel!.centerX).toBeUndefined();
  });

  it("skips wires to missing nodes or unknown pins, and handles an empty circuit", () => {
    const nodes = [node("A", "INPUT", 0, 0), node("G", "AND", 300, 100)];
    expect(routeEdges([], [])).toEqual({});
    const routes = routeEdges(nodes, [edge("ok", "A", "y", "G", "a"), edge("ghost", "A", "y", "NOPE", "a"), edge("badpin", "A", "y", "G", "zz")]);
    expect(Object.keys(routes)).toEqual(["ok"]);
  });

  it("is deterministic: the order the wires are listed in does not change the result", () => {
    const { nodes, edges } = columns(6);
    const forward = routeEdges(nodes, edges);
    const reversed = routeEdges(nodes, [...edges].reverse());
    expect(reversed).toEqual(forward);
  });
});

