import { describe, expect, it } from "vitest";
import { getChallenge, grade } from "@chip/challenges";
import {
  applyBoardChanges,
  boardFor,
  challengeFor,
  circuitOf,
  gradeAnswer,
  interviews,
  validateRubric,
  type BoardState,
  type Rubric,
} from "../src";

/** Answers that must never pass any rubric. */
const NON_ANSWERS = ["", "   ", "I don't know", "idk", "yes", "hmm let me think about that for a while", "no clue honestly"];

describe("interview content (every interview)", () => {
  it("has unique interview ids, and unique step ids inside each interview", () => {
    expect(new Set(interviews.map((i) => i.id)).size).toBe(interviews.length);
    for (const i of interviews) expect(new Set(i.steps.map((s) => s.id)).size, i.id).toBe(i.steps.length);
  });

  for (const interview of interviews) {
    describe(interview.id, () => {
      it("has a title, an intro and 4 to 7 steps", () => {
        expect(interview.title.trim()).not.toBe("");
        expect(interview.blurb.trim()).not.toBe("");
        expect(interview.intro.length).toBeGreaterThan(0);
        expect(interview.steps.length).toBeGreaterThanOrEqual(4);
        expect(interview.steps.length).toBeLessThanOrEqual(7);
      });

      for (const step of interview.steps) {
        describe(`step ${step.id}`, () => {
          it("has everything the interviewer needs to say", () => {
            expect(step.say.length).toBeGreaterThan(0);
            expect(step.hints.length).toBeGreaterThan(0);
            expect(step.onPass.length).toBeGreaterThan(0);
            expect(step.model.trim().length).toBeGreaterThan(40);
            expect(step.teaches.trim()).not.toBe("");
            if (step.reviewChallengeId) expect(getChallenge(step.reviewChallengeId), step.reviewChallengeId).toBeDefined();
          });

          const rubrics: [string, Rubric][] = [];
          if (step.kind === "explain") rubrics.push(["rubric", step.rubric]);
          if (step.kind === "build" && step.describe) rubrics.push(["describe", step.describe]);

          for (const [name, rubric] of rubrics) {
            it(`${name}: is well formed`, () => {
              expect(validateRubric(rubric)).toEqual([]);
            });

            it(`${name}: the model answer passes it (so the answer we show is consistent with the checker)`, () => {
              const g = gradeAnswer(rubric, step.model);
              expect(g.missing.map((m) => m.id), "missing").toEqual([]);
              expect(g.missingNumbers.map((n) => n.label), "numbers").toEqual([]);
              expect(g.misconception?.id, "misconception fired on the model answer").toBeUndefined();
              expect(g.passed).toBe(true);
            });

            it(`${name}: empty, 'I don't know' and other non-answers never pass`, () => {
              for (const text of NON_ANSWERS) expect(gradeAnswer(rubric, text).passed, JSON.stringify(text)).toBe(false);
            });
          }

          if (step.kind === "build") {
            it("grades against a challenge that exists", () => {
              expect(challengeFor(step)).toBeDefined();
            });
          }
        });
      }

      // Walk the interview as a perfect player, to check the whiteboard really supports every build step.
      it("a perfect player's whiteboard: each build step starts unsolved, and its solution passes", () => {
        let state: BoardState = { circuit: null, period: undefined };
        for (const step of interview.steps) {
          state = applyBoardChanges(state, boardFor(step));
          if (step.kind !== "build") continue;
          const ch = challengeFor(step)!;
          expect(state.circuit, `${step.id} has a circuit on the board`).not.toBeNull();
          const before = grade(ch, circuitOf(state.circuit!));
          expect(before.passed, `${step.id} is already solved when it starts`).toBe(false);
          if (step.solution) {
            const after = grade(ch, circuitOf(step.solution));
            expect(after.checks.filter((c) => !c.ok), `${step.id} solution`).toEqual([]);
            expect(after.passed).toBe(true);
            state = { ...state, circuit: step.solution };
          }
        }
      });
    });
  }
});
