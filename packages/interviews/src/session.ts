import { getChallenge, type Challenge, type GradeResult } from "@chip/challenges";
import { applyBoardChanges, type BoardState } from "./board";
import { gradeAnswer } from "./rubric";
import { scoreFor } from "./scoring";
import type {
  AnswerGrade,
  BuildStep,
  CircuitChange,
  Entry,
  Interview,
  Line,
  Outcome,
  Step,
  StepResult,
} from "./types";

/** Wrong submissions allowed per step. The second miss reveals the model answer and moves on. */
export const MAX_ATTEMPTS = 2;

export interface Session {
  interviewId: string;
  /** Index of the step being asked. Equals `steps.length` once the interview is over. */
  stepIndex: number;
  /** Wrong submissions so far on this step. */
  attempts: number;
  /** Hints used so far on this step. */
  hintsUsed: number;
  /** On a build step: the player chose to describe the approach instead of building it. */
  describing: boolean;
  results: StepResult[];
  transcript: Entry[];
  finished: boolean;
}

/** What a session function returns: the new session, and whiteboard changes the UI must apply now. */
export interface Update {
  session: Session;
  board: CircuitChange[];
  /** True when a new step has just begun (the UI should load that step's parts and constraints). */
  stepStarted: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export const currentStep = (interview: Interview, s: Session): Step | undefined => interview.steps[s.stepIndex];

/** The challenge a build step is graded against (its own spec, or a reused level). */
export function challengeFor(step: Step): Challenge | undefined {
  if (step.kind !== "build") return undefined;
  return "challengeId" in step.build ? getChallenge(step.build.challengeId) : step.build.spec;
}

/** Whiteboard changes for the start of a step: its own `board`, or the reused level's start circuit. */
export function boardFor(step: Step): CircuitChange[] {
  if (step.board) return step.board;
  if (step.kind === "build" && "challengeId" in step.build) {
    const ch = getChallenge(step.build.challengeId);
    if (ch) return [{ op: "replace", start: ch.start }];
  }
  if (step.kind === "build" && "spec" in step.build) return [{ op: "replace", start: step.build.spec.start }];
  return [];
}

const toEntries = (lines: Line[]): Entry[] =>
  lines.map((l) => (typeof l === "string" ? { who: "interviewer" as const, text: l } : { who: "action" as const, text: l.action }));

const say = (text: string): Entry => ({ who: "interviewer", text });

const CLOSING = "That's everything I wanted to ask. Let's go through how it went.";

/** Start the next step (or finish): append its lines and report the board changes. */
function advanceTo(
  interview: Interview,
  s: Session,
  index: number,
  entries: Entry[],
  results: StepResult[],
  preBoard: CircuitChange[] = [],
): Update {
  const base = { ...s, results, attempts: 0, hintsUsed: 0, describing: false };
  const step = interview.steps[index];
  if (!step) {
    return {
      session: { ...base, stepIndex: index, finished: true, transcript: [...s.transcript, ...entries, say(CLOSING)] },
      board: preBoard,
      stepStarted: false,
    };
  }
  return {
    session: { ...base, stepIndex: index, transcript: [...s.transcript, ...entries, ...toEntries(step.say)] },
    board: [...preBoard, ...boardFor(step)],
    stepStarted: true,
  };
}

/** Record how the current step went and move on. */
function finishStep(interview: Interview, s: Session, outcome: Outcome, entries: Entry[]): Update {
  const step = currentStep(interview, s)!;
  const assisted = s.attempts > 0 || s.hintsUsed > 0;
  const result: StepResult = {
    stepId: step.id,
    outcome,
    score: scoreFor(outcome, assisted),
    attempts: s.attempts,
    hintsUsed: s.hintsUsed,
  };
  // If a build step was missed, put a working circuit on the board so later steps can build on it.
  const rescue = step.kind === "build" && (outcome === "missed" || outcome === "skipped") ? step.solution : undefined;
  const preBoard: CircuitChange[] = rescue ? [{ op: "replace", start: rescue }] : [];
  const note: Entry[] = rescue ? [{ who: "action", text: "puts a working version on the whiteboard so we can carry on" }] : [];
  return advanceTo(interview, s, s.stepIndex + 1, [...entries, ...note], [...s.results, result], preBoard);
}

const noChange = (s: Session): Update => ({ session: s, board: [], stepStarted: false });
const withEntries = (s: Session, entries: Entry[], patch: Partial<Session> = {}): Update => ({
  session: { ...s, ...patch, transcript: [...s.transcript, ...entries] },
  board: [],
  stepStarted: false,
});

/** The interviewer reveals the answer when the player runs out of tries or gives up. */
const reveal = (lead: string, model: string): Entry[] => [say(lead), say(model)];

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Begin an interview: the intro, then the first question. */
export function startSession(interview: Interview): Update {
  const empty: Session = {
    interviewId: interview.id,
    stepIndex: 0,
    attempts: 0,
    hintsUsed: 0,
    describing: false,
    results: [],
    transcript: [],
    finished: false,
  };
  return advanceTo(interview, empty, 0, toEntries(interview.intro), []);
}

/** Interviewer words for a failed written answer: pushback for a known misconception, else the missing ideas. */
function nudgeForAnswer(g: AnswerGrade): Entry[] {
  if (g.misconception) return [say(g.misconception.reply), say("Have another go.")];
  if (g.tooShort) return [say("Give me a fuller answer than that: a sentence or two in your own words."), say("Try again.")];
  const hints = [...g.missing.slice(0, 2).map((c) => c.hint), ...g.missingNumbers.slice(0, 1).map((n) => n.hint)].slice(0, 2);
  const opener = g.progress > 0 ? "You're on the right track, but something's missing." : "Hmm, that's not quite what I was after.";
  return [say(opener), ...hints.map(say), say("Try again.")];
}

/** The player submits a written answer (an explain step, or a build step they chose to describe). */
export function submitExplain(interview: Interview, s: Session, text: string): Update {
  const step = currentStep(interview, s);
  if (!step || s.finished) return noChange(s);
  const rubric = step.kind === "explain" ? step.rubric : s.describing ? step.describe : undefined;
  if (!rubric) return noChange(s);

  const you: Entry = { who: "you", text: text.trim() || "(no answer)" };
  const g = gradeAnswer(rubric, text);

  if (g.passed) {
    const outcome: Outcome = s.describing ? "described" : s.attempts === 0 && s.hintsUsed === 0 ? "clean" : "retry";
    const reaction: Entry[] = [
      ...(s.describing ? [say("Fair enough. I'd rather have seen it built, but your reasoning holds up.")] : []),
      ...toEntries(step.onPass),
      ...(g.bonus.length ? [say(`And good that you also brought up ${g.bonus.join(" and ")}.`)] : []),
    ];
    return finishStep(interview, s, outcome, [you, ...reaction]);
  }

  const attempts = s.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) {
    return finishStep(interview, { ...s, attempts }, "missed", [you, ...reveal("Let me tell you how I'd answer that.", step.model)]);
  }
  return withEntries(s, [you, ...nudgeForAnswer(g)], { attempts });
}

/** Interviewer words for a failed build: the first failing checks, in plain terms. */
function nudgeForBuild(r: GradeResult): Entry[] {
  const failing = r.checks.filter((c) => !c.ok).slice(0, 2);
  const lines = failing.map((c) => say(`Not yet: ${c.label}.${c.detail ? ` ${c.detail}.` : ""}`));
  return [...lines, say("Have another look at the circuit and check it again.")];
}

/** The player asks for their circuit to be checked (the UI grades it with the challenge grader). */
export function submitBuild(interview: Interview, s: Session, result: GradeResult): Update {
  const step = currentStep(interview, s);
  if (!step || s.finished || step.kind !== "build" || s.describing) return noChange(s);

  const you: Entry = { who: "you", text: "Here's my circuit. Can you check it?" };
  if (result.passed) {
    const outcome: Outcome = s.attempts === 0 && s.hintsUsed === 0 ? "clean" : "retry";
    return finishStep(interview, s, outcome, [you, ...toEntries(step.onPass)]);
  }

  const attempts = s.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) {
    return finishStep(interview, { ...s, attempts }, "missed", [you, ...reveal("That's not working. Here's how I'd do it.", step.model)]);
  }
  return withEntries(s, [you, ...nudgeForBuild(result)], { attempts });
}

/** The player asks for a hint. It costs points because the step can no longer be a clean pass. */
export function useHint(interview: Interview, s: Session): Update {
  const step = currentStep(interview, s);
  if (!step || s.finished) return noChange(s);
  const hint = step.hints[s.hintsUsed];
  if (hint === undefined) return withEntries(s, [say("That's all the help I can give you on this one.")]);
  return withEntries(s, [say(`Here's a nudge: ${hint}`)], { hintsUsed: s.hintsUsed + 1 });
}

/** On a build step that allows it, switch to describing the approach in words (for partial credit). */
export function describeInstead(interview: Interview, s: Session): Update {
  const step = currentStep(interview, s) as BuildStep | undefined;
  if (!step || s.finished || step.kind !== "build" || s.describing) return noChange(s);
  if (!step.describe) return withEntries(s, [say("I do need to see this one built. Give it another try.")]);
  return withEntries(
    s,
    [say("Okay, talk me through how you'd do it. I'd rather see it built, but I'll take a clear explanation.")],
    { describing: true },
  );
}

/** Give up on the step: the interviewer shows the answer and moves on with no points. */
export function skipStep(interview: Interview, s: Session): Update {
  const step = currentStep(interview, s);
  if (!step || s.finished) return noChange(s);
  const you: Entry = { who: "you", text: "I'd like to skip this one." };
  return finishStep(interview, s, "skipped", [you, ...reveal("No problem. Here's how I'd answer it.", step.model)]);
}

/**
 * The whiteboard a perfect player would have when step `index` is asked: every step's changes up to
 * and including it, with each earlier build step's `solution` standing in for the player's own work.
 * Used to rebuild the board when an interview is resumed and the player's circuit was not saved.
 */
export function replayBoard(interview: Interview, index: number): BoardState {
  let state: BoardState = { circuit: null, period: undefined };
  for (let i = 0; i <= index && i < interview.steps.length; i++) {
    const step = interview.steps[i]!;
    state = applyBoardChanges(state, boardFor(step));
    if (i < index && step.kind === "build" && step.solution) state = { ...state, circuit: step.solution };
  }
  return state;
}
