import type { Logic4 } from "./logic4";

/** Reference to one pin of one component. */
export interface PinRef {
  comp: string;
  pin: string;
}

export interface Component {
  id: string;
  type: string;
  /** Type-specific params, e.g. INPUT: { value: 0 | 1 }, DFF: { init: 0 | 1 | "X" }. */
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
export type Params = Record<string, number | string>;

/** Stored state of one sequential component (e.g. { q, clkPrev }). */
export type SeqState = Record<string, Logic4>;
/** Stored state of every sequential component, by component id. */
export type SeqStates = Record<string, SeqState>;

interface BaseDef {
  /** Input pin names, in display order. */
  inputs: string[];
  /** Output pin names, in display order. */
  outputs: string[];
  /** Value an unconnected input pin reads (e.g. an async reset defaults to 0). Others read X. */
  defaults?: PinValues;
}

/** Output is a pure function of the current inputs. */
export interface CombDef extends BaseDef {
  kind?: "comb";
  evaluate(inputs: PinValues, params: Params): PinValues;
}

/**
 * Holds state across time. Outputs come only from stored state, so a feedback path
 * through a flip-flop is not a combinational loop. `update` is called with the settled
 * input values; all sequential components update from the same snapshot (no races).
 */
export interface SeqDef extends BaseDef {
  kind: "seq";
  initialState(params: Params): SeqState;
  outputsOf(state: SeqState): PinValues;
  update(state: SeqState, inputs: PinValues): SeqState;
}

export type ComponentDef = CombDef | SeqDef;

export const pinKey = (p: PinRef): string => `${p.comp}.${p.pin}`;
