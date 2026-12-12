import type { Interview, Rating, Session, StepResult } from "@chip/interviews";

/** How the best run of an interview went. */
export interface InterviewRecord {
  /** Best score so far, 0 to 100. */
  best: number;
  rating: Rating;
  /** How many times it has been completed. */
  runs: number;
  /** When it was last completed (ms since the epoch). */
  lastAt: number;
}

/** Everything remembered about interviews between visits. */
export interface InterviewData {
  records: Record<string, InterviewRecord>;
  /** Interviews that were started but not finished, so they can be resumed. */
  sessions: Record<string, Session>;
}

export const INTERVIEW_KEY = "chip-interviews-v1";

const RATINGS: Rating[] = ["Strong", "Solid", "Developing", "Needs work"];
const OUTCOMES: StepResult["outcome"][] = ["clean", "retry", "described", "missed", "skipped"];
const WHO = ["interviewer", "you", "action"];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

function validRecord(v: unknown): InterviewRecord | null {
  if (!isObj(v)) return null;
  const { best, rating, runs, lastAt } = v;
  if (typeof best !== "number" || !(best >= 0 && best <= 100)) return null;
  if (!RATINGS.includes(rating as Rating)) return null;
  if (!isCount(runs) || typeof lastAt !== "number") return null;
  return { best, rating: rating as Rating, runs, lastAt };
}

/** A saved session is only trusted if it still fits the interview as it is written now. */
function validSession(v: unknown, interview: Interview): Session | null {
  if (!isObj(v) || v.interviewId !== interview.id || v.finished === true) return null;
  const { stepIndex, attempts, hintsUsed, describing, results, transcript } = v;
  if (!isCount(stepIndex) || stepIndex >= interview.steps.length) return null;
  if (!isCount(attempts) || !isCount(hintsUsed) || typeof describing !== "boolean") return null;
  if (!Array.isArray(results) || !Array.isArray(transcript)) return null;

  const stepIds = new Set(interview.steps.map((s) => s.id));
  const okResults = results.every(
    (r) =>
      isObj(r) &&
      typeof r.stepId === "string" &&
      stepIds.has(r.stepId) &&
      OUTCOMES.includes(r.outcome as StepResult["outcome"]) &&
      typeof r.score === "number" &&
      isCount(r.attempts) &&
      isCount(r.hintsUsed),
  );
  const okTranscript = transcript.every((t) => isObj(t) && WHO.includes(t.who as string) && typeof t.text === "string");
  // The finished steps must be exactly the ones before the current step.
  if (!okResults || !okTranscript || results.length !== stepIndex) return null;

  return {
    interviewId: interview.id,
    stepIndex,
    attempts,
    hintsUsed,
    describing,
    finished: false,
    results: results as StepResult[],
    transcript: transcript as Session["transcript"],
  };
}

/** Read saved interview data from untrusted text, dropping anything that is corrupt or out of date. */
export function parseInterviewData(raw: string | null, interviews: Interview[]): InterviewData {
  const out: InterviewData = { records: {}, sessions: {} };
  if (!raw) return out;
  let j: unknown;
  try {
    j = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!isObj(j)) return out;

  if (isObj(j.records)) {
    for (const interview of interviews) {
      const r = validRecord(j.records[interview.id]);
      if (r) out.records[interview.id] = r;
    }
  }
  if (isObj(j.sessions)) {
    for (const interview of interviews) {
      const s = validSession(j.sessions[interview.id], interview);
      if (s) out.sessions[interview.id] = s;
    }
  }
  return out;
}
