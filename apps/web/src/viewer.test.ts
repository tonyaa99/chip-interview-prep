import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "./store";
import { DEFAULT_PREFS, parsePrefs, useUi } from "./ui";
import { moveTo, nudge, orderSignals, useWaveSignals } from "./waveSignals";
import { clampZoom, zoomIn, zoomOut, zoomPercent, ZOOM_DEFAULT, ZOOM_LEVELS, ZOOM_MAX, ZOOM_MIN } from "./zoom";

describe("zoom steps", () => {
  it("steps through the levels and stops at the ends", () => {
    expect(zoomIn(1)).toBe(1.15);
    expect(zoomOut(1)).toBe(0.9);
    expect(zoomIn(ZOOM_MAX)).toBe(ZOOM_MAX);
    expect(zoomOut(ZOOM_MIN)).toBe(ZOOM_MIN);
  });

  it("from a value between steps, goes to the next step in that direction", () => {
    expect(zoomIn(1.05)).toBe(1.15);
    expect(zoomOut(1.05)).toBe(1);
  });

  it("walking all the way in and all the way out visits every level in order", () => {
    const up: number[] = [ZOOM_MIN];
    while (up[up.length - 1]! < ZOOM_MAX) up.push(zoomIn(up[up.length - 1]!));
    expect(up).toEqual([...ZOOM_LEVELS]);
    const down: number[] = [ZOOM_MAX];
    while (down[down.length - 1]! > ZOOM_MIN) down.push(zoomOut(down[down.length - 1]!));
    expect(down).toEqual([...ZOOM_LEVELS].reverse());
  });

  it("clamps and rounds a zoom factor, and formats it as a percentage", () => {
    expect(clampZoom(9)).toBe(ZOOM_MAX);
    expect(clampZoom(0.1)).toBe(ZOOM_MIN);
    expect(clampZoom(1.2345)).toBe(1.23);
    expect(zoomPercent(1)).toBe("100%");
    expect(zoomPercent(1.15)).toBe("115%");
    expect(ZOOM_DEFAULT).toBe(1);
  });
});

describe("saved zoom preferences", () => {
  it("defaults to 100% and reads valid values", () => {
    expect(DEFAULT_PREFS.panelZoom).toBe(1);
    expect(DEFAULT_PREFS.waveZoom).toBe(1);
    expect(parsePrefs('{"panelZoom":1.5,"waveZoom":0.75}')).toMatchObject({ panelZoom: 1.5, waveZoom: 0.75 });
  });

  it("clamps out-of-range numbers and ignores junk", () => {
    expect(parsePrefs('{"panelZoom":50,"waveZoom":0}')).toMatchObject({ panelZoom: ZOOM_MAX, waveZoom: ZOOM_MIN });
    expect(parsePrefs('{"panelZoom":"big","waveZoom":null}')).toMatchObject({ panelZoom: 1, waveZoom: 1 });
  });

  it("the setters clamp too", () => {
    useUi.getState().setPanelZoom(10);
    expect(useUi.getState().panelZoom).toBe(ZOOM_MAX);
    useUi.getState().setWaveZoom(1.3);
    expect(useUi.getState().waveZoom).toBe(1.3);
    useUi.getState().setPanelZoom(1);
    useUi.getState().setWaveZoom(1);
  });
});

describe("waveform signal order", () => {
  it("orderSignals puts the player's order first, drops signals that are gone, and appends new ones", () => {
    expect(orderSignals(["A", "B", "C", "D"], [])).toEqual(["A", "B", "C", "D"]);
    expect(orderSignals(["A", "B", "C", "D"], ["C", "A"])).toEqual(["C", "A", "B", "D"]);
    expect(orderSignals(["A", "B"], ["Z", "B", "Y"])).toEqual(["B", "A"]); // Z and Y no longer exist
  });

  it("moveTo puts a row where the target was, moving up or down", () => {
    expect(moveTo(["A", "B", "C", "D"], "A", "C")).toEqual(["B", "C", "A", "D"]);
    expect(moveTo(["A", "B", "C", "D"], "D", "B")).toEqual(["A", "D", "B", "C"]);
    expect(moveTo(["A", "B", "C"], "B", "B")).toEqual(["A", "B", "C"]); // dropped on itself
    expect(moveTo(["A", "B"], "Z", "A")).toEqual(["A", "B"]); // unknown names change nothing
  });

  it("nudge moves a row one place among the visible rows, stepping over hidden ones", () => {
    const all = ["A", "B", "C", "D"];
    expect(nudge(all, all, "B", -1)).toEqual(["B", "A", "C", "D"]);
    expect(nudge(all, all, "B", 1)).toEqual(["A", "C", "B", "D"]);
    expect(nudge(all, all, "A", -1)).toEqual(all); // already first
    expect(nudge(all, all, "D", 1)).toEqual(all); // already last
    // B is hidden: moving A down lands it after C, skipping B.
    expect(nudge(all, ["A", "C", "D"], "A", 1)).toEqual(["B", "C", "A", "D"]);
  });
});

describe("waveform hide / show", () => {
  beforeEach(() => useWaveSignals.getState().reset());

  it("toggles individual signals and hides or shows many at once", () => {
    const w = () => useWaveSignals.getState();
    w().toggle("A");
    expect(w().hidden).toEqual({ A: true });
    w().toggle("A");
    expect(w().hidden).toEqual({});
    w().setHidden(["A", "B", "C"], true);
    expect(Object.keys(w().hidden).sort()).toEqual(["A", "B", "C"]);
    w().setHidden(["B"], false);
    expect(Object.keys(w().hidden).sort()).toEqual(["A", "C"]);
    w().showAll();
    expect(w().hidden).toEqual({});
  });

  it("is temporary: loading a different circuit clears the hidden signals and the custom order", () => {
    const w = () => useWaveSignals.getState();
    w().setHidden(["A"], true);
    w().setOrder(["B", "A"]);
    useStore.getState().addNode("AND"); // an ordinary edit keeps your setup
    expect(w().hidden).toEqual({ A: true });
    expect(w().order).toEqual(["B", "A"]);

    useStore.getState().clear(); // a whole new circuit
    expect(w().hidden).toEqual({});
    expect(w().order).toEqual([]);
  });
});
