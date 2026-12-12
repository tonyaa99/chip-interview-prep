import { describe, expect, it } from "vitest";
import { ratingFor, scoreFor, summarize, type Interview, type StepResult } from "../src";

const step = (id: string, extra: object = {}) => ({
  id,
  kind: "explain" as const,
  say: ["q"],
  rubric: { concepts: [{ id: "c", label: "c", patterns: ["c"], hint: "h" }] },
  hints: [],
  onPass: [],
  model: "m",
  teaches: `teaches ${id}`,
  ...extra,
});

const interview: Interview = {
  id: "t",
  title: "T",
  role: "logic-design",
  difficulty: 1,
  blurb: "b",
  intro: [],
  steps: [step("s1"), step("s2", { reviewChallengeId: "xor-from-nand" }), step("s3"), step("s4")],
};

const result = (stepId: string, outcome: StepResult["outcome"], assisted = false): StepResult => ({
  stepId,
  outcome,
  score: scoreFor(outcome, assisted),
  attempts: assisted ? 1 : 0,
  hintsUsed: 0,
});

describe("scoreFor", () => {
  it("gives the documented points", () => {
    expect(scoreFor("clean", false)).toBe(100);
    expect(scoreFor("retry", true)).toBe(75);
    expect(scoreFor("described", false)).toBe(60);
    expect(scoreFor("described", true)).toBe(45);
    expect(scoreFor("missed", true)).toBe(0);
    expect(scoreFor("skipped", false)).toBe(0);
  });
});

describe("ratingFor", () => {
  it("uses the thresholds 85 / 65 / 40", () => {
    expect([100, 85, 84, 65, 64, 40, 39, 0].map(ratingFor)).toEqual([
      "Strong", "Strong", "Solid", "Solid", "Developing", "Developing", "Needs work", "Needs work",
    ]);
  });
});

describe("summarize", () => {
  it("averages the steps and lists everything that was not a clean pass, in order", () => {
    const s = summarize(interview, [result("s1", "clean"), result("s2", "retry", true), result("s3", "described"), result("s4", "missed", true)]);
    expect(s.percent).toBe(59); // (100 + 75 + 60 + 0) / 4 = 58.75
    expect(s.rating).toBe("Developing");
    expect(s.counts).toEqual({ clean: 1, retry: 1, described: 1, missed: 1, skipped: 0 });
    expect(s.review.map((r) => r.stepId)).toEqual(["s2", "s3", "s4"]);
    expect(s.review[0]).toEqual({
      stepId: "s2", outcome: "retry", score: 75, teaches: "teaches s2", reviewChallengeId: "xor-from-nand",
    });
    expect(s.review[1]).not.toHaveProperty("reviewChallengeId");
  });

  it("a perfect run is Strong with nothing to review", () => {
    const s = summarize(interview, interview.steps.map((st) => result(st.id, "clean")));
    expect(s.percent).toBe(100);
    expect(s.rating).toBe("Strong");
    expect(s.review).toEqual([]);
  });

  it("steps with no result yet count as zero, so a half-finished interview scores low", () => {
    const s = summarize(interview, [result("s1", "clean"), result("s2", "clean")]);
    expect(s.percent).toBe(50);
    expect(s.rating).toBe("Developing");
  });
});
