import type { Interview, Outcome, StepResult } from "./types";

/** Points for how a step went. */
export const SCORES = {
  /** Right first time, no hint. */
  clean: 100,
  /** Right after a hint or a retry. */
  retry: 75,
  /** Could not build it but described the approach correctly. */
  described: 60,
  /** Described it, but only after a retry or a hint. */
  describedAssisted: 45,
  /** Ran out of tries; the model answer was shown. */
  missed: 0,
  skipped: 0,
} as const;

/** Score for a finished step. `assisted` means a wrong attempt or a hint came first. */
export function scoreFor(outcome: Outcome, assisted: boolean): number {
  switch (outcome) {
    case "clean":
      return SCORES.clean;
    case "retry":
      return SCORES.retry;
    case "described":
      return assisted ? SCORES.describedAssisted : SCORES.described;
    case "missed":
      return SCORES.missed;
    case "skipped":
      return SCORES.skipped;
  }
}

export type Rating = "Strong" | "Solid" | "Developing" | "Needs work";

export function ratingFor(percent: number): Rating {
  return percent >= 85 ? "Strong" : percent >= 65 ? "Solid" : percent >= 40 ? "Developing" : "Needs work";
}

export interface ReviewItem {
  stepId: string;
  outcome: Outcome;
  score: number;
  /** What the step was testing. */
  teaches: string;
  /** Challenge level worth revisiting. */
  reviewChallengeId?: string;
}

export interface Summary {
  /** Average step score, 0 to 100. Steps with no result count as 0. */
  percent: number;
  rating: Rating;
  /** Steps that were not clean passes, in interview order. */
  review: ReviewItem[];
  counts: Record<Outcome, number>;
}

/** Roll a session's step results up into a scorecard. */
export function summarize(interview: Interview, results: StepResult[]): Summary {
  const byStep = new Map(results.map((r) => [r.stepId, r]));
  const counts: Record<Outcome, number> = { clean: 0, retry: 0, described: 0, missed: 0, skipped: 0 };
  const review: ReviewItem[] = [];
  let total = 0;
  for (const step of interview.steps) {
    const r = byStep.get(step.id);
    if (!r) continue;
    counts[r.outcome]++;
    total += r.score;
    if (r.score < 100) {
      review.push({
        stepId: step.id,
        outcome: r.outcome,
        score: r.score,
        teaches: step.teaches,
        ...(step.reviewChallengeId ? { reviewChallengeId: step.reviewChallengeId } : {}),
      });
    }
  }
  const percent = interview.steps.length ? Math.round(total / interview.steps.length) : 0;
  return { percent, rating: ratingFor(percent), review, counts };
}
