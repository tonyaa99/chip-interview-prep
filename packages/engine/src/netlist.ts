import type { Logic4 } from "./logic4";

/** Reference to one pin of one component. */
export interface PinRef {
  comp: string;
  pin: string;
}

export interface Component {
  id: string;
  type: string;
  /** Type-specific params, e.g. INPUT: { value: 0 | 1 }. */
  params?: Record<string, number | string>;
}

/** A wire always goes from an output pin to an input pin. */
export interface Wire {
  from: PinRef;
  to: PinRef;
}

/** Serializable circuit. Contains no UI/layout data. */
export interface Circuit {
  components: Component[];
  wires: Wire[];
}

export type PinValues = Record<string, Logic4>;

export interface ComponentDef {
  /** Input pin names, in display order. */
  inputs: string[];
  /** Output pin names, in display order. */
  outputs: string[];
  /** Pure combinational function of input pins (and params). */
  evaluate(inputs: PinValues, params: Record<string, number | string>): PinValues;
}

export const pinKey = (p: PinRef): string => `${p.comp}.${p.pin}`;
