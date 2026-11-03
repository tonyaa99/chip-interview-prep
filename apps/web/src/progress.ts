import { challenges } from "@chip/challenges";
import type { LevelProgress } from "./store";

const ALL_IDS = challenges.map((c) => c.id);

export interface ProgressSummary {
  total: number;
  solved: number;
  /** Solved with the best-known solution size. */
  optimal: number;
}

/** How many levels are solved, counting only levels that exist (old saved ids are ignored). */
export function summarizeProgress(progress: Record<string, LevelProgress>, ids: string[] = ALL_IDS): ProgressSummary {
  let solved = 0;
  let optimal = 0;
  for (const id of ids) {
    const p = progress[id];
    if (!p?.passed) continue;
    solved++;
    if (p.rating === "optimal") optimal++;
  }
  return { total: ids.length, solved, optimal };
}

/** The level after `id`, or null if `id` is last (or unknown). */
export function nextChallengeId(id: string | null, ids: string[] = ALL_IDS): string | null {
  if (id === null) return null;
  const i = ids.indexOf(id);
  return i >= 0 && i + 1 < ids.length ? ids[i + 1]! : null;
}
