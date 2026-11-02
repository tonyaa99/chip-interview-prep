import { describe, expect, it } from "vitest";
import { and, buf, mux2, nand, nor, not, or, resolve, xnor, xor, type Logic4 } from "../src/logic4";

const V: Logic4[] = [0, 1, "X", "Z"];

describe("2-input gates on known values", () => {
  const known: [0 | 1, 0 | 1][] = [[0, 0], [0, 1], [1, 0], [1, 1]];
  it("AND", () => expect(known.map(([a, b]) => and(a, b))).toEqual([0, 0, 0, 1]));
  it("OR", () => expect(known.map(([a, b]) => or(a, b))).toEqual([0, 1, 1, 1]));
  it("XOR", () => expect(known.map(([a, b]) => xor(a, b))).toEqual([0, 1, 1, 0]));
  it("NAND", () => expect(known.map(([a, b]) => nand(a, b))).toEqual([1, 1, 1, 0]));
  it("NOR", () => expect(known.map(([a, b]) => nor(a, b))).toEqual([1, 0, 0, 0]));
  it("XNOR", () => expect(known.map(([a, b]) => xnor(a, b))).toEqual([1, 0, 0, 1]));
});

describe("X/Z propagation", () => {
  it("controlling values dominate X", () => {
    expect(and(0, "X")).toBe(0);
    expect(or(1, "X")).toBe(1);
    expect(nand(0, "X")).toBe(1);
    expect(nor(1, "X")).toBe(0);
  });
  it("non-controlling values propagate X", () => {
    expect(and(1, "X")).toBe("X");
    expect(or(0, "X")).toBe("X");
    expect(xor(1, "X")).toBe("X");
    expect(not("X")).toBe("X");
  });
  it("Z on an input reads as X", () => {
    for (const v of V) expect(buf(v)).toBe(v === "Z" ? "X" : v);
    expect(and(1, "Z")).toBe("X");
    expect(and(0, "Z")).toBe(0);
  });
  it("variadic gates", () => {
    expect(and(1, 1, 1)).toBe(1);
    expect(and(1, 1, 0)).toBe(0);
    expect(or(0, 0, 1)).toBe(1);
    expect(xor(1, 1, 1)).toBe(1);
  });
});

describe("mux2", () => {
  it("selects with known sel", () => {
    expect(mux2(0, 0, 1)).toBe(0);
    expect(mux2(1, 0, 1)).toBe(1);
  });
  it("unknown sel: agreeing inputs pass through, else X", () => {
    expect(mux2("X", 1, 1)).toBe(1);
    expect(mux2("X", 0, 1)).toBe("X");
    expect(mux2("X", "X", "X")).toBe("X");
  });
});

describe("resolve (tri-state bus)", () => {
  it("no drivers floats", () => expect(resolve([])).toBe("Z"));
  it("single active driver wins over Z", () => expect(resolve(["Z", 1, "Z"])).toBe(1));
  it("agreeing drivers keep value", () => expect(resolve([1, 1])).toBe(1));
  it("conflicting drivers give X (contention)", () => expect(resolve([0, 1])).toBe("X"));
});
