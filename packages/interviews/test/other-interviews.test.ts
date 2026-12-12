import { describe, expect, it } from "vitest";
import { grade } from "@chip/challenges";
import {
  challengeFor,
  circuitOf,
  getInterview,
  gradeAnswer,
  interviews,
  startSession,
  submitBuild,
  submitExplain,
  summarize,
  type Rubric,
} from "../src";

/** Grade `text` against one step of one interview (its rubric, or its describe fallback). */
function check(interviewId: string, stepId: string, text: string) {
  const step = getInterview(interviewId)!.steps.find((s) => s.id === stepId)!;
  const rubric: Rubric = step.kind === "explain" ? step.rubric : step.describe!;
  return gradeAnswer(rubric, text);
}
const missing = (id: string, step: string, text: string) => check(id, step, text).missing.map((m) => m.id);

describe("every interview can be completed perfectly through the session engine", () => {
  for (const iv of interviews) {
    it(`${iv.id}: model answers and reference circuits score 100`, () => {
      let s = startSession(iv).session;
      while (!s.finished) {
        const step = iv.steps[s.stepIndex]!;
        s =
          step.kind === "explain"
            ? submitExplain(iv, s, step.model).session
            : submitBuild(iv, s, grade(challengeFor(step)!, circuitOf(step.solution!))).session;
      }
      expect(s.results.map((r) => r.outcome)).toEqual(iv.steps.map(() => "clean"));
      expect(summarize(iv, s.results)).toMatchObject({ percent: 100, rating: "Strong", review: [] });
    });

    it(`${iv.id}: someone who knows nothing still reaches the end, scoring 0`, () => {
      let s = startSession(iv).session;
      let guard = 0;
      while (!s.finished && guard++ < 50) {
        const step = iv.steps[s.stepIndex]!;
        if (step.kind === "explain") {
          s = submitExplain(iv, submitExplain(iv, s, "I really have no idea about this one, sorry").session, "Still nothing, genuinely cannot say").session;
        } else {
          const fail = { passed: false, checks: [{ id: "function", label: "Behaves correctly", ok: false }], gateCount: 0, depth: 0 };
          s = submitBuild(iv, submitBuild(iv, s, fail).session, fail).session;
        }
      }
      expect(s.finished).toBe(true);
      expect(summarize(iv, s.results).percent).toBe(0);
    });
  }
});

describe("verification: Prove it works", () => {
  const V = "verification-prove-it";

  it("counting vectors: needs the number 8 in any spelling, not just talk", () => {
    for (const t of ["2^3 = 8 combinations", "Eight input combinations, so the whole truth table.", "There are 8 test vectors to apply."]) {
      expect(check(V, "count-vectors", t).passed, t).toBe(true);
    }
    for (const t of ["You need 4 combinations, one per data input.", "I'd test a handful of representative cases.", "Three inputs, so three tests."]) {
      const g = check(V, "count-vectors", t);
      expect(g.passed, t).toBe(false);
      expect(g.missingNumbers.map((n) => n.label)).toEqual(["8 combinations"]);
    }
  });

  it("wide adder: says why exhaustive is out AND what to do instead", () => {
    expect(check(V, "wide-adder", "You can't test it exhaustively because 2^65 combinations is too many, so use random and directed tests with a reference model.").passed).toBe(true);
    expect(missing(V, "wide-adder", "It is infeasible to test every single combination of those inputs.")).toEqual(["strategy"]);
    expect(missing(V, "wide-adder", "Use constrained random tests with a scoreboard and measure coverage.")).toEqual(["infeasible"]);
    expect(check(V, "wide-adder", "Impossible to be exhaustive, so I'd use random tests and formal proof.").bonus).toEqual(["Formal verification"]);
  });

  it("find-floating (describe): 'unconnected' alone does not count as having said how to fix it", () => {
    expect(check(V, "find-floating", "D1 is unconnected, so I would connect B to it.").passed).toBe(true);
    expect(missing(V, "find-floating", "Something is unconnected on that mux somewhere.")).toEqual(["fix"]);
    expect(missing(V, "find-floating", "I would wire something to the input.")).toEqual(["unconnected"]);
  });

  it("why it passed: coverage and automatic checks", () => {
    expect(check(V, "why-it-passed", "The tests had poor coverage because S=1 was never tested; lint and X checks would catch an unconnected pin.").passed).toBe(true);
    expect(check(V, "why-it-passed", "Honestly the tests were just weak and not very good.").passed).toBe(false);
  });

  it("no-wrap (describe) and the assertion question", () => {
    expect(check(V, "find-no-wrap", "The OR gate on bit 1 means it sticks at 1 and never wraps.").passed).toBe(true);
    expect(missing(V, "find-no-wrap", "There is an OR gate feeding the second bit.")).toEqual(["stuck"]);
    expect(check(V, "assertion", "I'd write an assertion that the counter eventually returns to zero.").passed).toBe(true);
    expect(missing(V, "assertion", "I'd write an assertion on the output value.")).toEqual(["liveness"]);
    expect(missing(V, "assertion", "It should eventually return to zero after reaching eleven.")).toEqual(["assertion"]);
  });
});

describe("post-silicon: It hangs on some boards", () => {
  const P = "post-silicon-hangs";

  it("hypotheses: needs both the state/reset side and the timing side", () => {
    expect(check(P, "hypotheses", "I'd check reset and the state machine for a stuck state, and also timing like setup margin.").passed).toBe(true);
    expect(missing(P, "hypotheses", "Probably a reset problem on those boards.")).toEqual(["timing"]);
    expect(missing(P, "hypotheses", "Maybe the timing is marginal on those boards.")).toEqual(["state"]);
    expect(check(P, "hypotheses", "Reset, plus timing, plus supply noise on the board.").bonus).toEqual(["The board environment"]);
  });

  it("lock-up (describe)", () => {
    expect(check(P, "fix-lockup", "State 11 locks up, so I'd make it go to 10 and then back to 00.").passed).toBe(true);
    expect(missing(P, "fix-lockup", "Something is stuck in the sequencer somewhere.")).toEqual(["recover"]);
  });

  it("hot and low voltage: setup, and slowing the clock helps; the opposite claim is pushed back on", () => {
    expect(check(P, "hot-and-low-voltage", "It is a setup violation on the critical path because hot silicon is slower, and slowing the clock would help.").passed).toBe(true);
    expect(missing(P, "hot-and-low-voltage", "It points to a setup violation on the slow path.")).toEqual(["slow-clock"]);
    expect(missing(P, "hot-and-low-voltage", "Slowing the clock would give it more room to finish.")).toEqual(["setup"]);
    const wrong = check(P, "hot-and-low-voltage", "It is a setup violation, but slowing the clock won't help at all.");
    expect(wrong.passed).toBe(false);
    expect(wrong.misconception?.id).toBe("slow-clock-wont-help");
  });

  it("clock crossing and bench confirmation", () => {
    expect(check(P, "clock-crossing", "It's metastability from the clock domain crossing, so use a two-flop synchronizer.").passed).toBe(true);
    expect(missing(P, "clock-crossing", "It is metastability caused by signals changing at the clock edge.")).toEqual(["synchronizer"]);
    expect(missing(P, "clock-crossing", "I would use a synchronizer on that incoming signal.")).toEqual(["metastability"]);
    expect(check(P, "confirm-on-bench", "Reproduce it, probe the state with a scope or JTAG, and sweep voltage and temperature one at a time.").passed).toBe(true);
    expect(missing(P, "confirm-on-bench", "I would probe it with a scope.")).toEqual(["vary"]);
    expect(missing(P, "confirm-on-bench", "Sweep the voltage and the temperature.")).toEqual(["observe"]);
  });
});

describe("physical: Close timing", () => {
  const H = "physical-close-timing";

  it("slack: needs the number -1 (digits, words or a real minus sign) AND the verdict", () => {
    for (const t of [
      "Arrival is 1 + 3 = 4, required is 4 - 1 = 3, so slack is -1 and timing is violated.",
      "Slack is minus one, so it fails.",
      "Required 3 minus arrival 4 gives −1, which means negative slack and a violation.",
    ]) {
      expect(check(H, "compute-slack", t).passed, t).toBe(true);
    }
    const wrongNumber = check(H, "compute-slack", "The slack is 1 and timing is met comfortably.");
    expect(wrongNumber.passed).toBe(false);
    expect(wrongNumber.missingNumbers.map((n) => n.label)).toEqual(["slack of -1"]);
    expect(missing(H, "compute-slack", "The slack is -1 which I computed carefully.")).toEqual(["violated"]);
  });

  it("fix and late-input descriptions", () => {
    expect(check(H, "fix-path", "F1 is the latest signal because of clock-to-Q, so I'd regroup the ANDs so it goes through only the last gate.").passed).toBe(true);
    expect(missing(H, "fix-path", "I would regroup the ANDs somehow.")).toEqual(["late-signal"]);
    expect(check(H, "late-input", "D is the latest signal so it goes through only the last gate.").passed).toBe(true);
    expect(check(H, "late-input", "I'd just change some gates around a bit.").passed).toBe(false);
  });

  it("hold: add delay, and slowing the clock doesn't help", () => {
    expect(check(H, "hold-violation", "Add delay with buffers on the fast path. Slowing the clock doesn't help since hold doesn't depend on the clock period.").passed).toBe(true);
    expect(missing(H, "hold-violation", "Insert buffers to add delay on the path.")).toEqual(["not-period"]);
    expect(missing(H, "hold-violation", "Slowing the clock won't help because it's the same edge.")).toEqual(["add-delay"]);
  });

  it("trade-offs: pipelining and faster cells, with costs as a bonus", () => {
    expect(check(H, "tradeoffs", "You could pipeline the path with a register stage, or upsize the cells, and each costs area or power.").passed).toBe(true);
    expect(missing(H, "tradeoffs", "Pipeline it with another register stage.")).toEqual(["sizing"]);
    expect(missing(H, "tradeoffs", "Upsize the gates on the path.")).toEqual(["pipeline"]);
    expect(check(H, "tradeoffs", "Pipeline it, or upsize the cells, which costs area and power.").bonus).toEqual(["Each option has a cost"]);
  });
});
