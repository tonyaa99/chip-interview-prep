import { describe, expect, it } from "vitest";
import { componentTypes, getComponentDef } from "@chip/engine";
import { litPin, SHAPES, shapeFor } from "./GateShape";

describe("gate shape table", () => {
  const types = componentTypes();

  it("has a drawn symbol for every registered component type", () => {
    expect(types.length).toBeGreaterThan(10);
    for (const t of types) expect(SHAPES[t], `no shape for ${t}`).toBeDefined();
  });

  it("has no shapes for types the engine does not know", () => {
    for (const t of Object.keys(SHAPES)) expect(types, `stale shape ${t}`).toContain(t);
  });

  for (const type of types) {
    describe(type, () => {
      const def = getComponentDef(type)!;
      const spec = shapeFor(type);

      it("has exactly the engine's pins", () => {
        expect(Object.keys(spec.pins).sort()).toEqual([...def.inputs, ...def.outputs].sort());
      });

      it("puts inputs on the left or bottom and outputs on the right", () => {
        for (const p of def.inputs) expect(["left", "bottom"], `${type}.${p}`).toContain(spec.pins[p]!.side);
        for (const p of def.outputs) expect(spec.pins[p]!.side, `${type}.${p}`).toBe("right");
      });

      it("keeps every pin on its box edge so wire handles meet the drawn lead", () => {
        for (const [id, p] of Object.entries(spec.pins)) {
          if (p.side === "left") expect(p.x, `${type}.${id}`).toBe(0);
          if (p.side === "right") expect(p.x, `${type}.${id}`).toBe(spec.w);
          if (p.side === "bottom") expect(p.y, `${type}.${id}`).toBe(spec.h);
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(spec.w);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThanOrEqual(spec.h);
        }
      });

      it("meets the body inside the box (lead has positive length)", () => {
        for (const [id, p] of Object.entries(spec.pins)) {
          if (p.side === "left") expect(p.attach, `${type}.${id}`).toBeGreaterThan(0);
          if (p.side === "right") expect(p.attach, `${type}.${id}`).toBeLessThan(spec.w);
          if (p.side === "bottom") expect(p.attach, `${type}.${id}`).toBeLessThan(spec.h);
        }
      });

      it("does not stack two pins on the same point", () => {
        const spots = Object.values(spec.pins).map((p) => `${p.x},${p.y}`);
        expect(new Set(spots).size).toBe(spots.length);
      });

      it("has a pin that decides the lit look", () => {
        const pin = litPin(type);
        expect(pin).toBeDefined();
        expect(spec.pins[pin!]).toBeDefined();
      });
    });
  }

  it("the mux select enters from the bottom and keeps its pin ids", () => {
    const mux = SHAPES.MUX2!;
    expect(mux.pins.s!.side).toBe("bottom");
    expect(Object.keys(mux.pins).sort()).toEqual(["d0", "d1", "s", "y"]);
  });

  it("falls back to a labelled box for an unknown type instead of crashing", () => {
    const spec = shapeFor("NOT_A_REAL_PART");
    expect(spec.w).toBeGreaterThan(0);
    expect(Object.keys(spec.pins)).toEqual([]);
  });
});
