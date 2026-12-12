# Clean wire corners Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wires draw with clean, equal round corners and different signals stay visibly apart.

**Architecture:** `routing.ts` keeps choosing each wire's track (and now a loop's bottom row); a new pure
`wirePoints` turns the real pin positions plus that route into orthogonal waypoints, and `wirePath`
draws them with each corner radius clamped to half its shorter neighbouring segment. `RoutedEdge`
stops using `getSmoothStepPath`.

**Tech Stack:** TypeScript, React Flow (`@xyflow/react`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-12-wire-corners-design.md`

## Global Constraints
- Different-net tracks at least `SPACING = 16` apart where their vertical runs overlap.
- Corner radius `RADIUS = 8`, clamped to half of each adjacent segment.
- Routing stays pure and deterministic (no DOM).

## Review Focus
- A forward wire whose pins differ in height by a few px: must be a small smooth S, not a kink.
- Feedback wire from a flop's Q back to a gate on the same row: loop must pass below both parts.
- Mux select wire with the source above the mux: must come round and enter from below.
- Dragging a node: path uses React Flow's live handle coordinates, so it never lags the pin.
- Track x outside the pins' span (node moved since routing): clamped between source and target.

---

### Task 1: Path geometry and spacing

**Files:**
- Modify: `apps/web/src/routing.ts`, `apps/web/src/RoutedEdge.tsx`
- Test: `apps/web/src/routing.test.ts`

**Interfaces:**
- Produces: `Route = { centerX?: number; offset: number; loopY?: number }`;
  `wirePoints(ends: {sx, sy, tx, ty, targetSide: Side}, route?: Route): [number, number][]`;
  `wirePath(points: [number, number][], radius = RADIUS): string`.

- [ ] Tests: `wirePath([[0,0],[50,0],[50,40],[100,40]])` is `"M0 0L42 0Q50 0 50 8L50 32Q50 40 58 40L100 40"`;
  a 4px jog gives radius 2; duplicate/collinear points are dropped; forward `wirePoints` x never
  decreases and all segments are axis-aligned; loops get `loopY` below both nodes and distinct
  values; mux select ends with a vertical segment entering upward; collisions checked at full `SPACING`.
- [ ] Run `pnpm --filter @chip/web exec vitest run src/routing.test.ts`: new tests fail.
- [ ] Implement; `RoutedEdge` draws `wirePath(wirePoints(...))`.
- [ ] Run web tests, `pnpm typecheck`, `pnpm test`, `pnpm --filter @chip/web build`: all pass.
- [ ] Screenshot the canvas in light and dark themes and check the corners by eye.
