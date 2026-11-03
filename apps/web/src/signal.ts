import type { Logic4 } from "@chip/engine";

/** Signal color as a theme variable, so wires, pins and waveforms recolor with the theme. */
export const valueColor = (v: Logic4 | undefined): string =>
  v === 1 ? "var(--signal-1)" : v === 0 ? "var(--signal-0)" : v === "Z" ? "var(--signal-z)" : "var(--signal-x)";

/** "0", "1", "X", "Z", or "?" when there is no value yet. */
export const valueText = (v: Logic4 | undefined): string => (v === undefined ? "?" : String(v));
