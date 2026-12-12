import { create } from "zustand";
import { useStore } from "./store";

/** `names` arranged by a saved order: ordered names that still exist first, then any others in their natural order. */
export function orderSignals(names: string[], order: string[]): string[] {
  const have = new Set(names);
  const first = order.filter((n) => have.has(n));
  const placed = new Set(first);
  return [...first, ...names.filter((n) => !placed.has(n))];
}

/** Move `name` to the place where `target` is now (so dragging a row onto another row swaps their positions). */
export function moveTo(list: string[], name: string, target: string): string[] {
  const from = list.indexOf(name);
  const to = list.indexOf(target);
  if (from < 0 || to < 0 || from === to) return list;
  const rest = list.filter((n) => n !== name);
  rest.splice(from < to ? rest.indexOf(target) + 1 : rest.indexOf(target), 0, name);
  return rest;
}

/** Move `name` one place up (-1) or down (+1) among the signals that are visible, stepping over hidden ones. */
export function nudge(list: string[], visible: string[], name: string, dir: -1 | 1): string[] {
  const i = visible.indexOf(name);
  const neighbour = visible[i + dir];
  return i < 0 || neighbour === undefined ? list : moveTo(list, name, neighbour);
}

interface WaveState {
  /** Signals hidden from the waveform. Temporary: it is not saved and resets when a new circuit is loaded. */
  hidden: Record<string, true>;
  /** The order the player has arranged (names that no longer exist are ignored). */
  order: string[];
  toggle: (name: string) => void;
  setHidden: (names: string[], hide: boolean) => void;
  showAll: () => void;
  setOrder: (order: string[]) => void;
  reset: () => void;
}

export const useWaveSignals = create<WaveState>((set) => ({
  hidden: {},
  order: [],
  toggle: (name) =>
    set((s) => {
      const hidden = { ...s.hidden };
      if (hidden[name]) delete hidden[name];
      else hidden[name] = true;
      return { hidden };
    }),
  setHidden: (names, hide) =>
    set((s) => {
      const hidden = { ...s.hidden };
      for (const n of names) {
        if (hide) hidden[n] = true;
        else delete hidden[n];
      }
      return { hidden };
    }),
  showAll: () => set({ hidden: {} }),
  setOrder: (order) => set({ order }),
  reset: () => set({ hidden: {}, order: [] }),
}));

// A different circuit has different signals (and reused names like "A" mean something else), so start fresh.
useStore.subscribe((s, prev) => {
  if (s.layoutVersion !== prev.layoutVersion) useWaveSignals.getState().reset();
});
