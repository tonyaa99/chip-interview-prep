import { describe, expect, it } from "vitest";
import { getChallenge, grade } from "@chip/challenges";
import {
  applyBoardChanges,
  boardFor,
  challengeFor,
  circuitOf,
  gradeAnswer,
  logicDesignInterview as iv,
  part,
  startSession,
  submitBuild,
  submitExplain,
  summarize,
  wire,
  type ExplainStep,
  type BuildStep,
  type Rubric,
} from "../src";

const step = (id: string) => iv.steps.find((s) => s.id === id)!;
const rubricOf = (id: string): Rubric => {
  const s = step(id);
  return s.kind === "explain" ? s.rubric : s.describe!;
};
const check = (id: string, text: string) => gradeAnswer(rubricOf(id), text);

describe("latch vs flip-flop", () => {
  it("accepts differently worded correct answers", () => {
    expect(check("latch-vs-flop", "A latch is transparent while enabled, but a flip-flop only samples at the clock edge.").passed).toBe(true);
    expect(check("latch-vs-flop", "Flip-flops capture on the rising edge; latches are level sensitive and follow the input.").passed).toBe(true);
  });

  it("a half answer says which half is missing", () => {
    const g = check("latch-vs-flop", "The flip-flop samples on the rising edge of the clock.");
    expect(g.passed).toBe(false);
    expect(g.missing.map((m) => m.id)).toEqual(["level"]);
    expect(check("latch-vs-flop", "A latch is transparent while its enable is high.").missing.map((m) => m.id)).toEqual(["edge"]);
  });

  it("catches 'they are the same' and swapped definitions, with the specific pushback", () => {
    expect(check("latch-vs-flop", "They are the same thing really, both just store a bit.").misconception?.id).toBe("same");
    const swapped = check("latch-vs-flop", "A latch is edge triggered and a flip-flop is level sensitive.");
    expect(swapped.misconception?.id).toBe("swapped");
    expect(swapped.passed).toBe(false);
  });
});

describe("toggle (build, with a describe fallback)", () => {
  it("accepts a written description of the right idea", () => {
    expect(check("toggle", "I'd put a NOT gate on Q and feed it back to D.").passed).toBe(true);
    expect(check("toggle", "Invert the output and connect it back into the D input.").passed).toBe(true);
  });

  it("a partial description names what is missing", () => {
    const g = check("toggle", "I would add an inverter somewhere in the design.");
    expect(g.passed).toBe(false);
    expect(g.missing.map((m) => m.id)).toEqual(["feedback"]);
  });

  it("the starting board has no D wire, and one NOT from Q to D solves it", () => {
    const s = step("toggle") as BuildStep;
    const ch = challengeFor(s)!;
    const start = applyBoardChanges({ circuit: null, period: undefined }, boardFor(s)).circuit!;
    expect(grade(ch, circuitOf(start)).passed).toBe(false);
    const solved = grade(ch, circuitOf(s.solution!));
    expect(solved.passed).toBe(true);
    expect(solved.rating).toBe("optimal"); // 1 gate = par
  });

  it("any wiring that is not a toggle is rejected (e.g. D tied to Q, which just holds)", () => {
    const s = step("toggle") as BuildStep;
    const ch = challengeFor(s)!;
    const holds = { ...s.solution!, nodes: s.solution!.nodes.filter((n) => n.id !== "n"), edges: [...s.solution!.edges.filter((e) => e.source !== "n" && e.target !== "n"), wire("F0", "q", "F0", "d")] };
    expect(grade(ch, circuitOf(holds)).passed).toBe(false);
  });
});

describe("toggle rate", () => {
  it("accepts 'half', 'divide by 2', '1/2' and 'two clock cycles'", () => {
    for (const text of [
      "Q runs at half the clock frequency because it flips on every rising edge.",
      "It is a divide-by-2, so the frequency halves.",
      "The output frequency is 1/2 of the clock.",
      "It takes two clock cycles for Q to complete one cycle.",
      "Q is divided by 2 compared with the clock.",
    ]) {
      expect(check("toggle-rate", text).passed, text).toBe(true);
    }
  });

  it("pushes back on 'same speed' and 'double', and does not accept a vague answer", () => {
    expect(check("toggle-rate", "Q runs at the same frequency as the clock.").misconception?.id).toBe("same-or-double");
    expect(check("toggle-rate", "Q has double the frequency of the clock.").misconception?.id).toBe("same-or-double");
    expect(check("toggle-rate", "It just flips on every edge of the clock.").passed).toBe(false);
  });

  it("credits the 'flips on every edge' reason as a bonus", () => {
    expect(check("toggle-rate", "Half the clock frequency, since it flips on every rising edge.").bonus).toEqual(["It flips on every edge"]);
  });
});

describe("counter (build with carry-over)", () => {
  const s = step("counter") as BuildStep;
  const ch = challengeFor(s)!;

  it("the interviewer ADDS to the player's toggle circuit instead of replacing it", () => {
    const toggle = step("toggle") as BuildStep;
    const board = applyBoardChanges({ circuit: toggle.solution!, period: undefined }, boardFor(s)).circuit!;
    const ids = board.nodes.map((n) => n.id).sort();
    expect(ids).toEqual(["CLK", "E", "F0", "F1", "Q0", "Q1", "RST", "n"].sort()); // their NOT gate "n" is still there
    expect(grade(ch, circuitOf(board)).passed).toBe(false); // it still toggles on every edge, ignoring E
  });

  it("solves with XOR, AND, XOR (3 gates, the par)", () => {
    const r = grade(ch, circuitOf(s.solution!));
    expect(r.passed).toBe(true);
    expect(r.rating).toBe("optimal");
    expect(r.gateCount).toBe(3);
  });

  it("rejects a counter that ignores the enable, or whose second bit never carries", () => {
    const noEnable = {
      ...s.solution!,
      edges: s.solution!.edges.map((e) => (e.source === "E" && e.target === "x0" ? wire("RST", "y", "x0", "b") : e)),
    };
    expect(grade(ch, circuitOf(noEnable)).checks.find((c) => c.id === "function")!.ok).toBe(false);

    const noCarry = { ...s.solution!, edges: s.solution!.edges.map((e) => (e.source === "a0" ? wire("E", "y", "x1", "b") : e)) };
    expect(grade(ch, circuitOf(noCarry)).checks.find((c) => c.id === "function")!.ok).toBe(false);
  });

  it("a described answer needs both the toggle idea and the carry", () => {
    expect(check("counter", "Bit 0 is XORed with E to toggle, and bit 1 toggles using an AND of bit 0 and E as the carry.").passed).toBe(true);
    expect(check("counter", "I would use an XOR to toggle each bit with the enable.").missing.map((m) => m.id)).toEqual(["carry"]);
  });
});

describe("power-up", () => {
  it("accepts reset plus unknown power-up state", () => {
    expect(check("power-up", "The flip-flops power up in an unknown state, so I need a reset to put the counter in a known state.").passed).toBe(true);
    expect(check("power-up", "Uninitialised flops are random at power on, so make sure reset is applied.").passed).toBe(true);
  });

  it("names the missing half of a partial answer", () => {
    expect(check("power-up", "I would add a reset to the design to fix it.").missing.map((m) => m.id)).toEqual(["unknown"]);
    expect(check("power-up", "The flops could be in any random state when they start up.").missing.map((m) => m.id)).toEqual(["reset"]);
  });

  it("pushes back on 'flip-flops always start at zero' and rejects unrelated guesses", () => {
    expect(check("power-up", "Flip-flops always start at 0 so it must be the clock.").misconception?.id).toBe("starts-at-zero");
    expect(check("power-up", "Maybe the clock frequency is simply too high for the board.").passed).toBe(false);
  });
});

describe("reset style", () => {
  it("needs both kinds described, and credits the release discussion", () => {
    const good = check("reset-style", "Asynchronous reset acts immediately, but synchronous reset only takes effect on a clock edge, so it needs a running clock.");
    expect(good.passed).toBe(true);
    expect(good.bonus).toEqual([]);
    expect(check("reset-style", "Async reset works immediately but you must synchronize its release, whereas a sync reset waits for the clock edge.").bonus).toEqual([
      "Reset release must be synchronized",
    ]);
  });

  it("an answer about only one kind is missing the other", () => {
    expect(check("reset-style", "Asynchronous reset is immediate and does not need a clock.").missing.map((m) => m.id)).toEqual(["sync"]);
    expect(check("reset-style", "A synchronous reset only acts on the next clock edge.").missing.map((m) => m.id)).toEqual(["async"]);
  });
});

describe("running the whole interview", () => {
  const answers: Record<string, string> = {
    "latch-vs-flop": "A latch is transparent while enabled, but a flip-flop only samples at the clock edge.",
    "toggle-rate": "Q runs at half the clock frequency because it flips on every rising edge.",
    "power-up": "The flip-flops power up in an unknown state, so I need a reset to put the counter in a known state.",
    "reset-style": "Asynchronous reset acts immediately, but synchronous reset only takes effect on a clock edge, so it needs a running clock.",
  };

  it("a perfect player scores 100: explain answers, plus the grader's verdict on two builds", () => {
    let s = startSession(iv).session;
    const builds: Record<string, BuildStep> = { toggle: step("toggle") as BuildStep, counter: step("counter") as BuildStep };
    while (!s.finished) {
      const cur = iv.steps[s.stepIndex]!;
      if (cur.kind === "explain") s = submitExplain(iv, s, answers[cur.id]!).session;
      else s = submitBuild(iv, s, grade(challengeFor(builds[cur.id]!)!, circuitOf(builds[cur.id]!.solution!))).session;
    }
    expect(s.results.map((r) => r.outcome)).toEqual(["clean", "clean", "clean", "clean", "clean", "clean"]);
    expect(summarize(iv, s.results)).toMatchObject({ percent: 100, rating: "Strong", review: [] });
  });

  it("a player who keeps missing still reaches the end, with a rescue circuit for the counter", () => {
    let s = startSession(iv).session;
    let sawRescue = false;
    while (!s.finished) {
      const u = submitExplain(iv, s, "I really have no idea about this one, sorry");
      // two misses per step
      const u2 = submitExplain(iv, u.session, "Still no idea, genuinely nothing comes to mind");
      s = (iv.steps[s.stepIndex]!.kind === "explain" ? u2 : submitBuild(iv, submitBuild(iv, s, { passed: false, checks: [{ id: "function", label: "Behaves correctly", ok: false }], gateCount: 0, depth: 0 }).session, { passed: false, checks: [{ id: "function", label: "Behaves correctly", ok: false }], gateCount: 0, depth: 0 })).session;
      if (u2.board.some((c) => c.op === "replace") || s.transcript.some((t) => t.text.includes("working version"))) sawRescue = true;
    }
    expect(s.results.every((r) => r.outcome === "missed")).toBe(true);
    expect(summarize(iv, s.results)).toMatchObject({ percent: 0, rating: "Needs work" });
    expect(sawRescue).toBe(true);
  });

  it("the part helper builds whiteboard parts and the interview board has a clock and DFF in step 1", () => {
    expect(part("X", "AND", 1, 2)).toEqual({ id: "X", type: "AND", x: 1, y: 2 });
    const first = applyBoardChanges({ circuit: null, period: undefined }, boardFor(step("latch-vs-flop"))).circuit!;
    expect(first.nodes.map((n) => n.type).sort()).toEqual(["CLOCK", "DFF", "DLATCH", "INPUT", "OUTPUT", "OUTPUT"]);
  });

  it("explain steps carry types the UI relies on", () => {
    expect((step("latch-vs-flop") as ExplainStep).kind).toBe("explain");
    expect(getChallenge("counter-trap")).toBeDefined();
  });
});

describe("replayBoard (resuming an interview)", () => {
  it("rebuilds the board for a step from the earlier steps' solutions", async () => {
    const { replayBoard } = await import("../src");
    expect(replayBoard(iv, 0).circuit!.nodes.map((n) => n.id).sort()).toEqual(["CLK", "D", "F", "L", "QF", "QL"]);
    // At the counter step: the player's toggle (with its NOT) plus what the interviewer added.
    const counter = replayBoard(iv, iv.steps.findIndex((s) => s.id === "counter"));
    expect(counter.circuit!.nodes.map((n) => n.id).sort()).toEqual(["CLK", "E", "F0", "F1", "Q0", "Q1", "RST", "n"]);
    // After the counter, the board is the counter solution.
    const after = replayBoard(iv, iv.steps.findIndex((s) => s.id === "power-up"));
    expect(after.circuit!.nodes.map((n) => n.id)).toContain("x1");
    expect(replayBoard(iv, 99).circuit).not.toBeNull(); // out-of-range index is clamped, not an error
  });
});
