import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { challenges } from "@chip/challenges";
import { notify, useToasts } from "./notifications";
import { nextChallengeId, summarizeProgress } from "./progress";
import { isTyping, SHORTCUTS } from "./shortcuts";
import { useStore, type GateNode } from "./store";
import { BOTTOM_MAX, BOTTOM_MIN, clampBottom, DEFAULT_PREFS, parsePrefs, useUi } from "./ui";

const s = () => useStore.getState();

/** Select exactly these node ids (React Flow "select" changes, as a click would send). */
function select(...ids: string[]) {
  s().onNodesChange(s().nodes.map((n) => ({ type: "select" as const, id: n.id, selected: ids.includes(n.id) })));
}

const connect = (source: string, sh: string, target: string, th: string) =>
  s().onConnect({ source, sourceHandle: sh, target, targetHandle: th });

/** A -> NOT1 -> Y1, plus AND1 fed by A (a wire that leaves any selection of A and NOT1). */
function build() {
  s().enterSandbox();
  s().clear();
  for (const t of ["INPUT", "NOT", "OUTPUT", "AND"]) s().addNode(t);
  connect("A", "y", "NOT1", "a");
  connect("NOT1", "y", "Y1", "a");
  connect("A", "y", "AND1", "a");
}

describe("placing parts", () => {
  beforeEach(build);

  it("snaps a dropped part to the 16px grid and selects only the new part", () => {
    s().addNode("OR", { x: 101, y: 55 });
    const or = s().nodes.find((n) => n.id === "OR1")!;
    expect(or.position).toEqual({ x: 96, y: 48 });
    expect(s().nodes.filter((n) => n.selected).map((n) => n.id)).toEqual(["OR1"]);
  });

  it("falls back to a staggered spot when no position is given", () => {
    const before = s().nodes.length;
    s().addNode("XOR");
    expect(s().nodes).toHaveLength(before + 1);
    expect(s().nodes.find((n) => n.id === "XOR1")!.position.x).toBeGreaterThan(0);
  });

  it("new wires use the routed (right-angled) edge type", () => {
    expect(s().edges.length).toBeGreaterThan(0);
    for (const e of s().edges) expect(e.type).toBe("routed");
  });
});

describe("copy, paste and duplicate", () => {
  beforeEach(build);

  it("copies the selection and the wires between selected parts only", () => {
    select("A", "NOT1");
    expect(s().copySelection()).toBe(2);
    expect(s().clipboard!.nodes.map((n) => n.id).sort()).toEqual(["A", "NOT1"]);
    expect(s().clipboard!.edges.map((e) => `${e.source}>${e.target}`)).toEqual(["A>NOT1"]); // not A>AND1, not NOT1>Y1
  });

  it("pastes as new, selected parts with fresh ids and the internal wire re-attached, in one undo step", () => {
    select("A", "NOT1");
    s().copySelection();
    const historyBefore = s().past.length;

    expect(s().paste()).toBe(2);
    const ids = s().nodes.map((n) => n.id).sort();
    expect(ids).toEqual(["A", "AND1", "B", "NOT1", "NOT2", "Y1"]); // B = next free INPUT letter, NOT2 = next NOT
    expect(s().edges.some((e) => e.source === "B" && e.target === "NOT2" && e.targetHandle === "a")).toBe(true);
    expect(s().edges).toHaveLength(4); // 3 original + the one copied wire; nothing leaks to AND1 or Y1
    expect(s().nodes.filter((n) => n.selected).map((n) => n.id).sort()).toEqual(["B", "NOT2"]);
    expect(s().past.length).toBe(historyBefore + 1);

    s().undo();
    expect(s().nodes).toHaveLength(4);
    expect(s().edges).toHaveLength(3);
  });

  it("repeated pastes cascade instead of landing on top of each other", () => {
    select("NOT1");
    s().copySelection();
    s().paste();
    s().paste();
    const copies = s().nodes.filter((n) => n.id.startsWith("NOT") && n.id !== "NOT1").sort((a, b) => a.id.localeCompare(b.id));
    expect(copies).toHaveLength(2);
    expect(copies[1]!.position.x - copies[0]!.position.x).toBe(24);
  });

  it("duplicate copies and pastes in one go; with nothing selected it does nothing", () => {
    select("AND1");
    expect(s().duplicateSelection()).toBe(1);
    expect(s().nodes.some((n) => n.id === "AND2")).toBe(true);
    select();
    expect(s().duplicateSelection()).toBe(0);
  });

  it("selectAll selects every part", () => {
    select();
    s().selectAll();
    expect(s().nodes.every((n) => n.selected)).toBe(true);
  });

  it("in a challenge, paste only adds parts the level allows", () => {
    s().enterChallenge("xor-from-nand"); // allowed parts: NAND only
    const stray = (type: string): GateNode => ({ id: "zz", type: "gate", position: { x: 0, y: 0 }, data: { type } });
    const count = s().nodes.length;

    useStore.setState({ clipboard: { nodes: [stray("AND"), stray("INPUT")], edges: [] }, pasteCount: 0 });
    expect(s().paste()).toBe(0);
    expect(s().nodes).toHaveLength(count);

    useStore.setState({ clipboard: { nodes: [stray("NAND")], edges: [] }, pasteCount: 0 });
    expect(s().paste()).toBe(1);
    expect(s().nodes).toHaveLength(count + 1);
  });
});

describe("re-fitting the view", () => {
  it("layoutVersion changes when a whole circuit is swapped in, not on ordinary edits", () => {
    s().enterSandbox();
    const v0 = s().layoutVersion;
    s().addNode("AND");
    s().addNode("INPUT");
    expect(s().layoutVersion).toBe(v0); // adding parts must not move the camera

    s().clear();
    const v1 = s().layoutVersion;
    expect(v1).toBeGreaterThan(v0);
    s().enterChallenge("majority3");
    const v2 = s().layoutVersion;
    expect(v2).toBeGreaterThan(v1);
    s().resetChallenge();
    expect(s().layoutVersion).toBeGreaterThan(v2);
  });
});

describe("toasts", () => {
  afterEach(() => {
    vi.useRealTimers();
    useToasts.setState({ toasts: [] });
  });

  it("shows a message and dismisses it automatically", () => {
    vi.useFakeTimers();
    useToasts.setState({ toasts: [] });
    notify.success("Saved");
    expect(useToasts.getState().toasts.map((t) => t.text)).toEqual(["Saved"]);
    vi.advanceTimersByTime(4100);
    expect(useToasts.getState().toasts).toEqual([]);
  });

  it("errors are marked as errors and stay a little longer", () => {
    vi.useFakeTimers();
    useToasts.setState({ toasts: [] });
    notify.error("Could not open that file");
    expect(useToasts.getState().toasts[0]!.kind).toBe("error");
    vi.advanceTimersByTime(4100);
    expect(useToasts.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(2100);
    expect(useToasts.getState().toasts).toHaveLength(0);
  });

  it("keeps at most four on screen and can be dismissed by hand", () => {
    vi.useFakeTimers();
    useToasts.setState({ toasts: [] });
    const ids = [1, 2, 3, 4, 5].map((n) => useToasts.getState().push("info", `m${n}`));
    expect(useToasts.getState().toasts.map((t) => t.text)).toEqual(["m2", "m3", "m4", "m5"]);
    useToasts.getState().dismiss(ids[4]!);
    expect(useToasts.getState().toasts.map((t) => t.text)).toEqual(["m2", "m3", "m4"]);
  });
});

describe("challenge progress helpers", () => {
  const ids = challenges.map((c) => c.id);

  it("counts solved and optimal levels, ignoring ids that no longer exist", () => {
    const p = {
      [ids[0]!]: { passed: true, rating: "optimal" as const, bestGates: 4 },
      [ids[1]!]: { passed: true, rating: "solved" as const, bestGates: 3 },
      "retired-level": { passed: true, rating: "optimal" as const, bestGates: 1 },
    };
    expect(summarizeProgress(p)).toEqual({ total: ids.length, solved: 2, optimal: 1 });
    expect(summarizeProgress({})).toEqual({ total: ids.length, solved: 0, optimal: 0 });
  });

  it("finds the next level, and stops at the last", () => {
    expect(nextChallengeId(ids[0]!)).toBe(ids[1]);
    expect(nextChallengeId(ids[ids.length - 1]!)).toBeNull();
    expect(nextChallengeId("nope")).toBeNull();
    expect(nextChallengeId(null)).toBeNull();
  });
});

describe("shortcuts", () => {
  it("never steals keys while the user is typing", () => {
    const el = (tagName: string, extra = {}) => ({ tagName, ...extra }) as unknown as EventTarget;
    expect(isTyping(el("INPUT"))).toBe(true);
    expect(isTyping(el("TEXTAREA"))).toBe(true);
    expect(isTyping(el("SELECT"))).toBe(true);
    expect(isTyping(el("DIV", { isContentEditable: true }))).toBe(true);
    expect(isTyping(el("DIV"))).toBe(false);
    expect(isTyping(null)).toBe(false);
  });

  it("lists each shortcut once", () => {
    const keys = SHORTCUTS.map((x) => x.keys);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.some((k) => k.includes("Ctrl + Z"))).toBe(true);
  });
});

describe("saved interface preferences", () => {
  it("reads every field and falls back per field when one is bad", () => {
    const p = parsePrefs(
      JSON.stringify({
        themePref: "light",
        sidebarCollapsed: true,
        sections: { parts: false, issues: true, junk: "yes" },
        bottomHeight: 420,
        bottomCollapsed: true,
        seenWelcome: true,
        panelZoom: 1.5,
        waveZoom: 0.75,
      }),
    );
    expect(p).toEqual({
      themePref: "light",
      sidebarCollapsed: true,
      sections: { parts: false, issues: true }, // the non-boolean entry is dropped
      bottomHeight: 420,
      bottomCollapsed: true,
      seenWelcome: true,
      panelZoom: 1.5,
      waveZoom: 0.75,
    });

    const partial = parsePrefs('{"sidebarCollapsed":"nope","bottomHeight":"tall","themePref":"dark"}');
    expect(partial.themePref).toBe("dark");
    expect(partial.sidebarCollapsed).toBe(DEFAULT_PREFS.sidebarCollapsed);
    expect(partial.bottomHeight).toBe(DEFAULT_PREFS.bottomHeight);
  });

  it("clamps the bottom panel height", () => {
    expect(clampBottom(5)).toBe(BOTTOM_MIN);
    expect(clampBottom(99999)).toBe(BOTTOM_MAX);
    expect(parsePrefs('{"bottomHeight":1}').bottomHeight).toBe(BOTTOM_MIN);
    useUi.getState().setBottomHeight(5000);
    expect(useUi.getState().bottomHeight).toBe(BOTTOM_MAX);
    useUi.getState().setBottomHeight(DEFAULT_PREFS.bottomHeight);
  });

  it("remembers sidebar, sections, bottom panel and the welcome card", () => {
    const ui = useUi.getState();
    ui.toggleSidebar();
    expect(useUi.getState().sidebarCollapsed).toBe(true);
    ui.toggleSidebar();
    ui.setSection("truth", true);
    expect(useUi.getState().sections.truth).toBe(true);
    ui.toggleBottom();
    expect(useUi.getState().bottomCollapsed).toBe(true);
    ui.toggleBottom();
    ui.dismissWelcome();
    expect(useUi.getState().seenWelcome).toBe(true);
    useUi.setState({ seenWelcome: false, sections: {} });
  });
});
