/**
 * 4-state logic: 0, 1, X (unknown), Z (high impedance).
 * Z on a gate input is treated as X (a floating input reads as unknown).
 */
export type Logic4 = 0 | 1 | "X" | "Z";

export const L0: Logic4 = 0;
export const L1: Logic4 = 1;
export const LX: Logic4 = "X";
export const LZ: Logic4 = "Z";

/** Normalize a gate input: Z reads as X. */
const n = (a: Logic4): 0 | 1 | "X" => (a === "Z" ? "X" : a);

export function not(a: Logic4): Logic4 {
  const v = n(a);
  return v === "X" ? "X" : v === 0 ? 1 : 0;
}

/** Variadic AND: any 0 dominates; otherwise any X/Z gives X; else 1. */
export function and(...xs: Logic4[]): Logic4 {
  let unknown = false;
  for (const x of xs) {
    const v = n(x);
    if (v === 0) return 0;
    if (v === "X") unknown = true;
  }
  return unknown ? "X" : 1;
}

/** Variadic OR: any 1 dominates; otherwise any X/Z gives X; else 0. */
export function or(...xs: Logic4[]): Logic4 {
  let unknown = false;
  for (const x of xs) {
    const v = n(x);
    if (v === 1) return 1;
    if (v === "X") unknown = true;
  }
  return unknown ? "X" : 0;
}

/** Variadic XOR: any X/Z gives X; else parity. */
export function xor(...xs: Logic4[]): Logic4 {
  let parity = 0;
  for (const x of xs) {
    const v = n(x);
    if (v === "X") return "X";
    parity ^= v;
  }
  return parity === 1 ? 1 : 0;
}

export const nand = (...xs: Logic4[]): Logic4 => not(and(...xs));
export const nor = (...xs: Logic4[]): Logic4 => not(or(...xs));
export const xnor = (...xs: Logic4[]): Logic4 => not(xor(...xs));
export const buf = (a: Logic4): Logic4 => n(a);

/**
 * 2:1 mux. If sel is unknown but both data inputs agree on a known value,
 * the output is that value (no X pessimism); otherwise X.
 */
export function mux2(sel: Logic4, d0: Logic4, d1: Logic4): Logic4 {
  const s = n(sel);
  if (s === 0) return buf(d0);
  if (s === 1) return buf(d1);
  const a = n(d0);
  const b = n(d1);
  return a !== "X" && a === b ? a : "X";
}

/** Resolve multiple drivers on one net (tri-state bus). */
export function resolve(drivers: Logic4[]): Logic4 {
  let out: Logic4 = "Z";
  for (const d of drivers) {
    if (d === "Z") continue;
    if (out === "Z") out = d;
    else if (out !== d) return "X"; // contention
  }
  return out;
}
