import { describe, expect, it } from "vitest";
import { extractNumbers, gradeAnswer, normalize, validateRubric, type Rubric } from "../src";

describe("normalize", () => {
  it("lowercases, straightens quotes and collapses whitespace", () => {
    expect(normalize("  It’s   EDGE-triggered \n now ")).toBe("it's edge-triggered now");
  });
});

describe("extractNumbers", () => {
  it("reads digits, negatives and decimals", () => {
    expect(extractNumbers("8")).toEqual([8]);
    expect(extractNumbers("the slack is -1")).toEqual([-1]);
    expect(extractNumbers("about 0.5 of the clock")).toEqual([0.5]);
    expect(extractNumbers("")).toEqual([]);
  });

  it("evaluates powers in every common spelling", () => {
    expect(extractNumbers("2^3")).toEqual([8]);
    expect(extractNumbers("2**3")).toEqual([8]);
    expect(extractNumbers("2 to the 3")).toEqual([8]);
    expect(extractNumbers("2 to the power of 3")).toEqual([8]);
    expect(extractNumbers("2^64")).toEqual([2 ** 64]);
  });

  it("reads fractions and number words", () => {
    expect(extractNumbers("1/2")).toEqual([0.5]);
    expect(extractNumbers("it runs at half the speed")).toEqual([0.5]);
    expect(extractNumbers("divide by two")).toEqual([2]);
    expect(extractNumbers("eight vectors")).toEqual([8]);
    expect(extractNumbers("thirty-two bit")).toEqual([32]);
    expect(extractNumbers("thirty two bit")).toEqual([32]);
    expect(extractNumbers("sixty four")).toEqual([64]);
    expect(extractNumbers("twenty")).toEqual([20]);
    expect(extractNumbers("minus one")).toEqual([-1]);
    expect(extractNumbers("the slack is −1")).toEqual([-1]); // the true minus sign, as in a pasted formula
    expect(extractNumbers("3 − 4 = −1")).toEqual([3, 4, -1]);
  });

  it("counts each stretch of text once and keeps order of appearance by pass", () => {
    expect(extractNumbers("2^3 = 8")).toEqual([8, 8]);
    expect(extractNumbers("32-bit adder")).toEqual([32]);
    expect(extractNumbers("3-4")).toEqual([3, 4]);
    expect(extractNumbers("twenty-one")).toEqual([21]);
  });
});

describe("gradeAnswer", () => {
  const rubric: Rubric = {
    concepts: [
      { id: "edge", label: "edge-triggered", patterns: ["\\bedge\\b", "\\brising\\b"], hint: "Think about WHEN each one samples." },
      { id: "level", label: "level-sensitive latch", patterns: ["\\blevel\\b", "transparent"], hint: "What does a latch do while enabled?" },
      { id: "glitch", label: "glitch immunity", patterns: ["glitch"], required: false, hint: "Think about noise on the input." },
    ],
    misconceptions: [
      { id: "same", patterns: ["\\bsame thing\\b", "no difference"], reply: "They are not the same: one is edge triggered, the other level sensitive." },
    ],
  };

  it("passes an answer that covers every required idea", () => {
    const g = gradeAnswer(rubric, "A flip-flop is edge triggered, sampling on the rising edge. A latch is level sensitive and transparent while enabled.");
    expect(g.passed).toBe(true);
    expect(g.covered).toEqual(["edge", "level"]);
    expect(g.missing).toEqual([]);
    expect(g.progress).toBe(1);
    expect(g.bonus).toEqual([]);
  });

  it("is case-insensitive and tolerates curly quotes", () => {
    const g = gradeAnswer(rubric, "It’s EDGE triggered for a flip-flop, but a LATCH is transparent when enabled.");
    expect(g.passed).toBe(true);
  });

  it("reports optional ideas as a bonus without requiring them", () => {
    const g = gradeAnswer(rubric, "Edge triggered flip-flop versus a level sensitive latch, and the flop ignores glitches between edges.");
    expect(g.passed).toBe(true);
    expect(g.bonus).toEqual(["glitch immunity"]);
  });

  it("a partial answer names the missing idea and its hint, with progress", () => {
    const g = gradeAnswer(rubric, "A flip-flop samples its input on the clock edge and then holds it.");
    expect(g.passed).toBe(false);
    expect(g.missing.map((c) => c.id)).toEqual(["level"]);
    expect(g.missing[0]!.hint).toBe("What does a latch do while enabled?");
    expect(g.progress).toBe(0.5);
  });

  it("a known wrong belief fails the answer even when the right words are present", () => {
    const g = gradeAnswer(rubric, "It is edge triggered and the latch is level sensitive, but there is no difference in practice.");
    expect(g.passed).toBe(false);
    expect(g.misconception?.id).toBe("same");
    expect(g.missing).toEqual([]); // the ideas were there; the belief is what fails it
  });

  it("never passes empty, 'I don't know', or one-word answers", () => {
    for (const text of ["", "   ", "I don't know", "edge", "idk lol"]) {
      expect(gradeAnswer(rubric, text).passed, JSON.stringify(text)).toBe(false);
    }
  });

  it("a too-short answer fails even if it hits the single required idea", () => {
    const single: Rubric = { concepts: [{ id: "edge", label: "edge", patterns: ["edge"], hint: "h" }] };
    expect(gradeAnswer(single, "rising edge triggered").tooShort).toBe(true);
    expect(gradeAnswer(single, "rising edge triggered").passed).toBe(false);
    expect(gradeAnswer(single, "it is edge triggered").passed).toBe(true);
    expect(gradeAnswer({ ...single, minWords: 1 }, "edge").passed).toBe(true);
  });

  it("checks required numbers, in any spelling", () => {
    const counting: Rubric = {
      concepts: [{ id: "vectors", label: "vectors", patterns: ["vector", "test"], hint: "h" }],
      numbers: [{ label: "vector count", value: 8, hint: "Three inputs: how many combinations?" }],
    };
    expect(gradeAnswer(counting, "You need 2^3 = 8 test vectors to cover it").passed).toBe(true);
    expect(gradeAnswer(counting, "You need eight test vectors in total").passed).toBe(true);
    expect(gradeAnswer(counting, "You need 2 to the 3 vectors for this mux").passed).toBe(true);

    const wrong = gradeAnswer(counting, "You need about six test vectors in total");
    expect(wrong.passed).toBe(false);
    expect(wrong.missingNumbers.map((n) => n.label)).toEqual(["vector count"]);
    expect(wrong.progress).toBe(0.5);
  });

  it("honors a number tolerance", () => {
    const r: Rubric = {
      concepts: [{ id: "f", label: "f", patterns: ["frequency"], hint: "h" }],
      numbers: [{ label: "ratio", value: 0.5, tolerance: 0.01, hint: "h" }],
    };
    expect(gradeAnswer(r, "The frequency ratio is 0.505 of the clock").passed).toBe(true);
    expect(gradeAnswer(r, "The frequency ratio is 0.6 of the clock").passed).toBe(false);
  });

  it("is deterministic", () => {
    const text = "A flip-flop is edge triggered. A latch is level sensitive.";
    expect(gradeAnswer(rubric, text)).toEqual(gradeAnswer(rubric, text));
  });
});

describe("validateRubric", () => {
  it("accepts a good rubric", () => {
    expect(validateRubric({ concepts: [{ id: "a", label: "A", patterns: ["a"], hint: "h" }] })).toEqual([]);
  });

  it("flags bad regexes, duplicates, missing hints and rubrics that require nothing", () => {
    const problems = validateRubric({
      concepts: [
        { id: "a", label: "A", patterns: ["("], hint: "h" },
        { id: "a", label: "A2", patterns: [], hint: " " },
      ],
      misconceptions: [{ id: "m", patterns: ["[unclosed"], reply: "r" }],
    });
    expect(problems.some((p) => p.includes("invalid regex: ("))).toBe(true);
    expect(problems.some((p) => p.includes("invalid regex: [unclosed"))).toBe(true);
    expect(problems).toContain('duplicate concept id "a"');
    expect(problems).toContain('concept "a" has no patterns');
    expect(problems).toContain('concept "a" has no hint');

    expect(validateRubric({ concepts: [{ id: "x", label: "X", patterns: ["x"], hint: "h", required: false }] })).toContain(
      "nothing is required, so every long-enough answer would pass",
    );
  });
});
