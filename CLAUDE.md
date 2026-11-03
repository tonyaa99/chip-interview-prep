# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Interactive logic-circuit simulator for semiconductor interview prep (Logic Design, Verification, Post-Silicon, Physical roles). **Phase 1** (current): Sandbox mode plus Challenge/puzzle levels. **Phase 2** (later): staged interview simulations with user progression. Sandbox, the challenge system (10 seed levels, grader, Challenge UI) and propagation-delay/timing analysis are built. Not built yet: latches in the timed simulator, FSM stuck-state analysis (planned challenge type), Phase 2.

## Commands

pnpm workspace (Node + pnpm 12; on this Windows machine pnpm was installed via `npm i -g pnpm`, and `pnpm-workspace.yaml` needs `allowBuilds: esbuild: true` or installs fail on ignored build scripts).

```
pnpm install
pnpm test                                   # all packages (vitest run)
pnpm typecheck                              # tsc --noEmit in every package
pnpm --filter @chip/engine test             # one package
pnpm --filter @chip/engine exec vitest run test/seq.test.ts       # one file
pnpm --filter @chip/engine exec vitest run -t "swap values"       # one test by name
pnpm --filter @chip/web dev                 # Vite dev server, http://localhost:5173
pnpm --filter @chip/web build               # tsc + vite build
```

No linter or formatter is configured. TypeScript is strict with `noUncheckedIndexedAccess` (hence the `!` on record/array lookups in the engine).

## Architecture

Core principle: **the engine is a pure, UI-free TypeScript library** (`packages/engine`). The web app, and later challenges/grading and Phase 2, are shells over the same netlist + engine. Keep DOM/React out of the engine.

- **Netlist (`engine/src/netlist.ts`)** is the single serializable source of truth: `Circuit { components[], wires[] }`, wires go output pin -> input pin. No layout data. The React Flow graph in the web app is only a view and is compiled to a `Circuit` by `toCircuit()` in `apps/web/src/store.ts`.
- **Registry (`engine/src/registry.ts`)** defines component types. A def is either `CombDef` (`evaluate(inputs, params)`) or `SeqDef` (`kind: "seq"`: `initialState`, `outputsOf(state)`, `update(state, inputs)`). New components are registered here, not special-cased in the simulator. `defaults` gives unconnected pins a value (e.g. DFF `rst` reads 0) instead of X. `INPUT` and `CLOCK` are both driven sources whose value comes from `params.value` or an override.
- **4-state logic (`engine/src/logic4.ts`)**: values are `0 | 1 | "X" | "Z"`. A gate input of Z reads as X; controlling values dominate X (`and(0,X)=0`); `mux2` with unknown select returns the data value if both inputs agree; `resolve()` merges tri-state drivers (conflict -> X).
- **Simulation (`engine/src/sim.ts`)** is pure and functional:
  - `evaluate(circuit, overrides, states)` settles combinational logic in topological order (Kahn). Leftover nodes are in or downstream of a combinational loop and resolve to X with a warning.
  - Wires into sequential components are NOT dependency edges, and sequential outputs come only from stored state, so feedback through a flop (counters, toggle) is legal while feedback through plain gates is flagged as a loop.
  - `step(circuit, overrides, prevStates)` is what callers use after any change: evaluate, let every sequential element `update` from the same settled snapshot (this is what prevents flop races), re-evaluate, and repeat until stable (max 32 rounds; handles ripple clocks). State is threaded through by the caller (`SeqStates`), the engine holds none.
  - `simulate()` is `step` from power-up state. `validate()` reports structural errors (multiple drivers, bad pins, unknown types); `evaluate` returns early on errors.
- **DFF clock model**: rising edge is `0 -> 1`; `0 -> X` or `X -> 1` is a *possible* edge and yields X unless D already equals Q. A `seen` flag in the state means the first update only records the clock level, so a clock that starts high at power-up is not an edge. Flops start at X (or `params.init`) to model uninitialized state.
- **Analysis (`engine/src/analysis.ts`)**: `equivalentNextState(a, ref)` is the flip-flop-aware equivalence: it treats every flop's Q as a free input and compares OUTPUTs plus each flop's data/reset pins. Plain `equivalent()` is *vacuous* on circuits with flops (everything powers up X, so X === X), so use the next-state one for any level with registers. `metrics()` (gate count excluding I/O and state elements, longest-path depth; paths restart at flops; `depth: null` on a loop) and `equivalent(a, ref)` (exhaustive, strict about X; INPUT/OUTPUT ids are the interface and must match exactly, with readable "Missing INPUT B" style reasons).
- **Timing (`engine/src/timing.ts`)** is a separate layer; the sandbox's zero-delay `step` is unchanged. Delays are `params.delay` (default 1 for gates, 0 for INPUT/CLOCK/OUTPUT, clock-to-Q for flops); INPUT `params.arrival` and flop `params.setup` feed static timing only.
  - `staticTiming(circuit, {period?})`: longest-path arrival times from inputs/flop outputs to OUTPUTs and flop data pins, with the critical path and slack (`required = period - setup`). Returns null on a combinational loop.
  - `simulateTimed(circuit, initial, stimulus)`: event-driven, **inertial** delay (a pulse shorter than the gate's delay is swallowed; equal width passes). All events at one instant commit before any fan-out is re-evaluated, which is what makes glitches deterministic. Supports D flip-flops (not latches; latches and loops are reported in `issues`): on a rising clock edge Q gets the value D had just *before* that instant, after clock-to-Q; D changing within `setup` before the edge (a change at the edge counts) or within `hold` after it is recorded in `violations` and drives Q to X; `rst` forces 0. CLOCK stimulus is allowed (`clockStimulus()` makes the toggles; clocks start low; use integer/half times so equal times compare equal). `hazards` are only filled for runs with exactly one stimulus event. `hazards` are glitches visible at OUTPUTs and `internalGlitches` are masked ones; `detectHazards` assumes ONE input transition (static = returns to its start value after pulsing, dynamic = 3+ changes).
- **Challenges (`packages/challenges`)**: a `Challenge` is data (`types.ts`): prompt, `start` (same JSON shape as the web save file, so the editor loads it directly), a `goal` (`truthTable` rows or `equivalent` reference circuit), `allowedTypes`, optional `maxGates`/`maxDepth`, and `par` (gate count of the best known solution; meeting it gives the "optimal" rating). `grade(challenge, circuit)` in `grader.ts` is pure and returns a list of named checks (wiring, loops, allowed parts, function, gates, depth) with a first-failing-row detail. Levels are built in `levels.ts` with small helpers (`build`, `startFrom`, `table`). Parts the start circuit supplies (same id and type, e.g. its flops) are always allowed; players can't add new ones. Timing constraints: `period` (every flop input must meet `period - setup`; the store applies it as `period` on entering the level so the Timing panel shows live slack), `maxDelay` (static timing) and `glitchFree` (a transition list, or `"single-input-changes"` which tests every one-input change for every setting of the others). The grader runs these through `canonicalTiming()`, which strips the player's `delay`/`arrival` values and re-applies the start circuit's own arrivals, so editing delays in the UI can't pass a level. **Reference solutions live only in `test/levels.test.ts`** (never shipped to the client); that test asserts every level's start circuit does NOT pass and its reference solution grades `optimal`, so add a solution there whenever you add a level.
- **Web store (`apps/web/src/store.ts`, Zustand)** owns nodes, edges, the latest `sim` result, flop `seq` state, the waveform `trace`, and undo/redo history. All edits go through `settle()`, which calls `step` with the carried-over `seq` state and appends a waveform sample only if the sampled signals changed. Undo snapshots hold only nodes+edges (flop state is re-settled, not restored). `mode` is `sandbox` or `challenge`; each sandbox/challenge autosaves to its own localStorage key (`storageKey()`), and level progress is stored separately (`chip-progress-v1`), updated only by passing results. Autosaves the circuit to localStorage; `serialize`/`deserialize` define the JSON file format (`FORMAT_VERSION`) and validate untrusted files.
- `@chip/engine` is consumed as TS source (`main: src/index.ts`) via `workspace:*`, so there is no engine build step; Vite and tsc read it directly.
- **Waveform** is event-based (one column per change: toggle, clock half-period, edit), not time-based; there are no propagation delays yet.

## Testing notes

Engine tests (`packages/engine/test`) cover gate truth tables incl. X/Z, adders, loop detection, and sequential behavior (flop edges, async reset, shift register, swap race, ripple counter, master-slave latches). `apps/web/src/store.test.ts` tests the store headlessly (no DOM): save/load round-trip, undo/redo, and the toggle-flop flow. There are no UI/component tests.
