# Clean wire corners and spacing — design

## Why
Wires on the canvas are hard to follow. Corners come out as odd kinked shapes instead of round
bends, and wires carrying different signals sit so close they read as one line.

## Cause
- `RoutedEdge` draws with React Flow's `getSmoothStepPath(offset: 20, centerX: tx - 18)`. The
  forced 20px lead into the target is longer than the 18px gap before the vertical track, so the
  path overshoots the track by 2px and doubles back: one 6px corner and one 1px kink. With small
  vertical gaps both corners crumple.
- Tracks for different nets may be 10px apart (`SPACING`, clash test `< SPACING/2`).

## Goals
- Every corner is a proper round bend. No backtracking or self-overlap in any wire.
- A short vertical jog becomes a smooth S (corner radius shrinks evenly to fit), never a kink.
- Wires of different signals are visibly separate (at least 16px between their tracks).
- Same-net wires may still share a track (fan-out trunk).

## Non-goals
Obstacle avoidance around parts, junction dots, crossing minimisation.

## Approaches
1. **Own orthogonal path builder (chosen).** `routeEdges` already decides every wire's geometry;
   a pure `wirePath(points, radius)` draws a polyline with each corner radius clamped to half the
   shorter neighbouring segment. Full control, testable without a DOM.
2. Tune `getSmoothStepPath` params (offset < ENTRY). Fixes the common case but the library's
   corner handling still kinks on short jogs and on loops; not ours to test.

## Design
- `routing.ts`: `Route` gains the waypoint list (`points`) for each wire. Forward wires:
  source -> (centerX, sy) -> (centerX, ty) -> target. Feedback wires: out `offset` from the source,
  vertically to clear past both pins, back, and in from the left with the same `offset`.
  Straight and bottom-entry (mux select) wires get simple waypoint lists too.
- `wirePath(points, r)` builds the SVG path: collinear/duplicate points dropped, each corner a
  quadratic bend with radius `min(r, half of each adjacent segment)`.
- `SPACING` 10 -> 16; clash test keeps different nets a full `SPACING` apart.
- `RoutedEdge` uses `wirePath` when `points` is given, falling back to the old call otherwise.
- Tests: no path segment reverses direction; corners never overshoot; different nets' tracks
  are >= 16px apart where their vertical runs overlap.

## Left to the builder
Exact radius (about 8px), feedback-loop clearance, bottom-entry shape.
