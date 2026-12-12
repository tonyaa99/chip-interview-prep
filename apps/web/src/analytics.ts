/**
 * Anonymous usage counts, sent to Umami (cloud.umami.is). The tracker script in index.html counts page
 * visits by itself and only runs on the live domain (`data-domains`), so local development is never counted.
 *
 * Every event and its details are listed in EventMap, and only short fixed values (ids, labels, numbers)
 * are allowed: never names, emails, typed answers, feedback text or circuits. Adding an event means adding
 * it here, so this file is the complete list of what is sent.
 */

import type { GradeResult } from "@chip/challenges";

export type Section = "sandbox" | "challenges" | "interview";

export interface EventMap {
  /** A mode tab was clicked. */
  "section-open": { section: Section };
  /** A challenge level was opened. */
  "challenge-start": { level: string };
  /** "Check" was pressed on a level. `failed` is the id of the first failing check. */
  "challenge-check": { level: string; result: "passed" | "failed"; rating?: "solved" | "optimal"; failed?: string };
  "interview-start": { interview: string; resumed: boolean };
  "interview-hint": { interview: string; step: number };
  "interview-skip": { interview: string; step: number };
  "interview-finish": { interview: string; score: string; rating: string };
  "example-load": { example: string };
  "file-save": { mode: string };
  "file-open": Record<string, never>;
  "feedback-sent": { kind: string; rating: number };
}

export type EventName = keyof EventMap;

interface Umami {
  track: (name: string, data?: Record<string, string | number | boolean>) => void;
}

const tracker = (): Umami | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { umami?: Umami }).umami;

/** Send one event. Does nothing when the tracker is absent (local dev, blocked by the browser, tests). */
export function track<K extends EventName>(name: K, data: EventMap[K]): void {
  try {
    const u = tracker();
    if (!u) return;
    const clean: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(data)) if (v !== undefined) clean[k] = v as string | number | boolean;
    u.track(name, clean);
  } catch {
    /* analytics must never break the app */
  }
}

/** A score as a 20-point range ("60-79"), enough to see how people do without exact numbers. */
export function scoreBand(percent: number): string {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  if (p === 100) return "100";
  const lo = Math.floor(p / 20) * 20;
  return `${lo}-${lo + 19}`;
}

/** What a press of "Check" on a level reports: passed with its rating, or the first check that failed. */
export function challengeCheckEvent(level: string, r: GradeResult): EventMap["challenge-check"] {
  return r.passed
    ? { level, result: "passed", ...(r.rating ? { rating: r.rating } : {}) }
    : { level, result: "failed", ...(r.checks.find((c) => !c.ok) ? { failed: r.checks.find((c) => !c.ok)!.id } : {}) };
}
