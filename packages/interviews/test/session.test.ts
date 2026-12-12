import { describe, expect, it } from "vitest";
import { getChallenge, type GradeResult } from "@chip/challenges";
import {
  applyBoardChanges,
  boardFor,
  challengeFor,
  currentStep,
  describeInstead,
  MAX_ATTEMPTS,
  skipStep,
  startSession,
  submitBuild,
  submitExplain,
  summarize,
  useHint,
  type BuildStep,
  type ExplainStep,
  type Interview,
  type Session,
  type Update,
} from "../src";

const e1: ExplainStep = {
  id: "e1",
  kind: "explain",
  say: ["What is the difference between a latch and a flip-flop?"],
  rubric: {
    concepts: [
      { id: "edge", label: "edge", patterns: ["\\bedge\\b"], hint: "Think about WHEN each one samples." },
      { id: "level", label: "level", patterns: ["\\blevel\\b", "transparent"], hint: "What does a latch do while enabled?" },
      { id: "glitch", label: "glitch immunity", patterns: ["glitch"], required: false, hint: "h" },
    ],
    misconceptions: [{ id: "same", patterns: ["same thing"], reply: "They are not the same thing." }],
  },
  hints: ["Hint one", "Hint two"],
  onPass: ["Good, that's the core of it."],
  model: "MODEL e1: a flip-flop is edge triggered, a latch is level sensitive.",
  teaches: "t1",
};

const b1: BuildStep = {
  id: "b1",
  kind: "build",
  say: ["Build an XOR from NAND gates only."],
  build: { challengeId: "xor-from-nand" },
  describe: { concepts: [{ id: "nand", label: "nand", patterns: ["nand"], hint: "Which gate is universal?" }] },
  hints: ["Start with NAND(A, B)."],
  onPass: ["Nice build."],
  model: "MODEL b1: four NANDs.",
  teaches: "t2",
  reviewChallengeId: "xor-from-nand",
};

const e2: ExplainStep = {
  id: "e2",
  kind: "explain",
  say: ["Now suppose D is slow.", { action: "sets input D to arrive at time 4" }],
  board: [{ op: "setParam", id: "D", key: "arrival", value: 4 }, { op: "setPeriod", value: 6 }],
  rubric: { concepts: [{ id: "late", label: "late", patterns: ["\\blate\\b"], hint: "Which signal is the late one?" }] },
  hints: [],
  onPass: ["Right."],
  model: "MODEL e2: put the late signal last.",
  teaches: "t3",
};

const interview: Interview = {
  id: "fixture",
  title: "Fixture",
  role: "logic-design",
  difficulty: 1,
  blurb: "b",
  intro: ["Hi, I'm your interviewer."],
  steps: [e1, b1, e2],
};

const GOOD_E1 = "A flip-flop is edge triggered. A latch is level sensitive and transparent.";
const WRONG = "I think they are about the same speed.";
const passResult: GradeResult = { passed: true, checks: [{ id: "function", label: "Behaves correctly", ok: true }], gateCount: 4, depth: 3, rating: "optimal" };
const failResult: GradeResult = {
  passed: false,
  checks: [
    { id: "function", label: "Behaves correctly", ok: false, detail: "With A=0 B=1: expected Y=1, got Y=0" },
    { id: "gates", label: "At most 5 gates", ok: false, detail: "You used 6" },
    { id: "loops", label: "No combinational loops", ok: false },
  ],
  gateCount: 6,
  depth: 3,
};

const texts = (u: Update) => u.session.transcript.map((t) => `${t.who}: ${t.text}`);

describe("starting", () => {
  it("shows the intro and the first question, with no whiteboard change for an explain step", () => {
    const u = startSession(interview);
    expect(texts(u)).toEqual(["interviewer: Hi, I'm your interviewer.", "interviewer: What is the difference between a latch and a flip-flop?"]);
    expect(u.session.stepIndex).toBe(0);
    expect(u.stepStarted).toBe(true);
    expect(u.board).toEqual([]);
    expect(u.session.finished).toBe(false);
  });
});

describe("explain steps", () => {
  const start = () => startSession(interview).session;

  it("a correct first answer is a clean pass and the interviewer goes deeper", () => {
    const u = submitExplain(interview, start(), GOOD_E1);
    expect(u.session.results).toEqual([{ stepId: "e1", outcome: "clean", score: 100, attempts: 0, hintsUsed: 0 }]);
    const t = texts(u);
    expect(t).toContain("you: " + GOOD_E1);
    expect(t).toContain("interviewer: Good, that's the core of it.");
    expect(t.at(-1)).toBe("interviewer: Build an XOR from NAND gates only."); // the next question follows immediately
    expect(u.session.stepIndex).toBe(1);
    expect(u.stepStarted).toBe(true);
    expect(u.board[0]!.op).toBe("replace"); // build step loads the reused level's start circuit
  });

  it("a wrong answer gets a nudge naming what is missing and costs nothing yet", () => {
    const u = submitExplain(interview, start(), WRONG);
    expect(u.session.stepIndex).toBe(0);
    expect(u.session.attempts).toBe(1);
    expect(u.session.results).toEqual([]);
    const t = texts(u).join("\n");
    expect(t).toContain("Think about WHEN each one samples.");
    expect(t).toContain("What does a latch do while enabled?");
    expect(t).toContain("Try again.");
    expect(u.stepStarted).toBe(false);
  });

  it("right after one wrong try is a 'retry' pass worth 75", () => {
    const u1 = submitExplain(interview, start(), WRONG);
    const u2 = submitExplain(interview, u1.session, GOOD_E1);
    expect(u2.session.results[0]).toMatchObject({ outcome: "retry", score: 75, attempts: 1 });
  });

  it("a partial answer names only the missing idea and says you are on the right track", () => {
    const u = submitExplain(interview, start(), "A flip-flop samples on the clock edge and then holds the value.");
    const t = texts(u).join("\n");
    expect(t).toContain("on the right track");
    expect(t).toContain("What does a latch do while enabled?");
    expect(t).not.toContain("WHEN each one samples");
  });

  it("two wrong answers reveal the model answer, score 0 and move on", () => {
    expect(MAX_ATTEMPTS).toBe(2);
    const u1 = submitExplain(interview, start(), WRONG);
    const u2 = submitExplain(interview, u1.session, "No idea, maybe it is about power?");
    expect(u2.session.results[0]).toMatchObject({ outcome: "missed", score: 0, attempts: 2 });
    const t = texts(u2);
    expect(t).toContain("interviewer: " + e1.model);
    expect(t.at(-1)).toBe("interviewer: Build an XOR from NAND gates only.");
    expect(u2.session.stepIndex).toBe(1);
  });

  it("a known misconception gets the specific pushback, even if the right words are present", () => {
    const u = submitExplain(interview, start(), "It is edge triggered and level sensitive but really it is the same thing.");
    expect(texts(u).join("\n")).toContain("They are not the same thing.");
    expect(u.session.attempts).toBe(1);
  });

  it("empty and 'I don't know' answers ask for more instead of passing", () => {
    const u = submitExplain(interview, start(), "idk");
    expect(texts(u).join("\n")).toContain("fuller answer");
    expect(u.session.results).toEqual([]);
    const blank = submitExplain(interview, start(), "   ");
    expect(blank.session.transcript.some((t) => t.who === "you" && t.text === "(no answer)")).toBe(true);
  });

  it("acknowledges extra ideas the player volunteered", () => {
    const u = submitExplain(interview, start(), GOOD_E1 + " The flop also ignores glitches between edges.");
    expect(texts(u).join("\n")).toContain("good that you also brought up glitch immunity");
  });
});

describe("hints", () => {
  const start = () => startSession(interview).session;

  it("give nudges in order and make the best possible result a 'retry'", () => {
    const u1 = useHint(interview, start());
    expect(texts(u1).at(-1)).toBe("interviewer: Here's a nudge: Hint one");
    const u2 = useHint(interview, u1.session);
    expect(texts(u2).at(-1)).toBe("interviewer: Here's a nudge: Hint two");
    const u3 = useHint(interview, u2.session);
    expect(texts(u3).at(-1)).toBe("interviewer: That's all the help I can give you on this one.");
    expect(u3.session.hintsUsed).toBe(2); // asking past the end costs nothing more

    const done = submitExplain(interview, u1.session, GOOD_E1);
    expect(done.session.results[0]).toMatchObject({ outcome: "retry", score: 75, hintsUsed: 1, attempts: 0 });
  });
});

describe("build steps", () => {
  /** A session sitting on the build step (step 1). */
  const atBuild = () => submitExplain(interview, startSession(interview).session, GOOD_E1).session;

  it("exposes the level to grade against and the board to load", () => {
    const s = atBuild();
    expect(currentStep(interview, s)?.id).toBe("b1");
    expect(challengeFor(b1)?.id).toBe("xor-from-nand");
    expect(boardFor(b1)).toEqual([{ op: "replace", start: getChallenge("xor-from-nand")!.start }]);
    expect(challengeFor(e1)).toBeUndefined();
  });

  it("a passing circuit is a clean pass", () => {
    const u = submitBuild(interview, atBuild(), passResult);
    expect(u.session.results.at(-1)).toMatchObject({ stepId: "b1", outcome: "clean", score: 100 });
    expect(texts(u)).toContain("interviewer: Nice build.");
    expect(u.session.stepIndex).toBe(2);
  });

  it("a failing circuit reports the first two failing checks with their details", () => {
    const u = submitBuild(interview, atBuild(), failResult);
    const t = texts(u).join("\n");
    expect(t).toContain("Not yet: Behaves correctly. With A=0 B=1: expected Y=1, got Y=0.");
    expect(t).toContain("Not yet: At most 5 gates. You used 6.");
    expect(t).not.toContain("No combinational loops"); // only the first two
    expect(u.session.attempts).toBe(1);
  });

  it("fail then pass is a 'retry'; two fails reveal the model answer", () => {
    const u1 = submitBuild(interview, atBuild(), failResult);
    expect(submitBuild(interview, u1.session, passResult).session.results.at(-1)).toMatchObject({ outcome: "retry", score: 75 });

    const missed = submitBuild(interview, u1.session, failResult);
    expect(missed.session.results.at(-1)).toMatchObject({ stepId: "b1", outcome: "missed", score: 0 });
    expect(texts(missed)).toContain("interviewer: " + b1.model);
  });

  it("describing instead earns partial credit and the interviewer notes it", () => {
    const d = describeInstead(interview, atBuild());
    expect(d.session.describing).toBe(true);
    const u = submitExplain(interview, d.session, "I would use four NAND gates, reusing the first one in the other two.");
    expect(u.session.results.at(-1)).toMatchObject({ stepId: "b1", outcome: "described", score: 60 });
    expect(texts(u).join("\n")).toContain("I'd rather have seen it built");
    expect(u.session.describing).toBe(false); // reset for the next step
  });

  it("describing after a failed build or a hint is worth less", () => {
    const failed = submitBuild(interview, atBuild(), failResult).session;
    const d = describeInstead(interview, failed);
    const u = submitExplain(interview, d.session, "I would use four NAND gates, reusing the first one in the other two.");
    expect(u.session.results.at(-1)).toMatchObject({ outcome: "described", score: 45 });
  });

  it("a wrong description gets a nudge, and a build can't be submitted while describing", () => {
    const d = describeInstead(interview, atBuild());
    const wrong = submitExplain(interview, d.session, "I would just wire up some gates somehow.");
    expect(texts(wrong).join("\n")).toContain("Which gate is universal?");
    expect(submitBuild(interview, wrong.session, passResult).session).toBe(wrong.session); // ignored
  });

  it("insists on a build when the step has no description fallback", () => {
    const noFallback: Interview = { ...interview, steps: [{ ...b1, describe: undefined } as BuildStep, e2] };
    const s = startSession(noFallback).session;
    const u = describeInstead(noFallback, s);
    expect(u.session.describing).toBe(false);
    expect(texts(u).at(-1)).toBe("interviewer: I do need to see this one built. Give it another try.");
    expect(submitExplain(noFallback, s, "I would use four NAND gates here").session).toBe(s); // text is not accepted
  });
});

describe("skipping and finishing", () => {
  it("skip shows the model answer, scores 0 and moves on", () => {
    const u = skipStep(interview, startSession(interview).session);
    expect(u.session.results[0]).toMatchObject({ outcome: "skipped", score: 0 });
    expect(texts(u)).toContain("interviewer: " + e1.model);
    expect(u.session.stepIndex).toBe(1);
  });

  it("a full perfect run ends the interview and scores 100", () => {
    let s = startSession(interview).session;
    s = submitExplain(interview, s, GOOD_E1).session;
    s = submitBuild(interview, s, passResult).session;
    const last = submitExplain(interview, s, "D is the late signal, so it goes in last.");
    expect(last.session.finished).toBe(true);
    expect(last.session.stepIndex).toBe(3);
    expect(last.stepStarted).toBe(false);
    expect(last.board).toEqual([]);
    expect(texts(last).at(-1)).toContain("That's everything I wanted to ask");
    expect(summarize(interview, last.session.results)).toMatchObject({ percent: 100, rating: "Strong" });
  });

  it("everything is ignored after the interview is over", () => {
    let s = startSession(interview).session;
    s = submitExplain(interview, s, GOOD_E1).session;
    s = submitBuild(interview, s, passResult).session;
    s = submitExplain(interview, s, "D is the late signal, so it goes in last.").session;
    expect(submitExplain(interview, s, GOOD_E1).session).toBe(s);
    expect(submitBuild(interview, s, passResult).session).toBe(s);
    expect(useHint(interview, s).session).toBe(s);
    expect(skipStep(interview, s).session).toBe(s);
    expect(describeInstead(interview, s).session).toBe(s);
  });

  it("does not mutate the session it was given", () => {
    const s = startSession(interview).session;
    const snapshot = JSON.stringify(s);
    submitExplain(interview, s, GOOD_E1);
    submitExplain(interview, s, WRONG);
    useHint(interview, s);
    expect(JSON.stringify(s)).toBe(snapshot);
  });
});

describe("the interviewer changes the circuit", () => {
  it("a step's board changes are reported when it begins, and the transcript shows the action", () => {
    let s: Session = startSession(interview).session;
    s = submitExplain(interview, s, GOOD_E1).session;
    const u = submitBuild(interview, s, passResult);
    expect(u.board).toEqual(e2.board);
    expect(u.session.transcript.some((t) => t.who === "action" && t.text === "sets input D to arrive at time 4")).toBe(true);
  });
});

describe("applyBoardChanges", () => {
  const start = getChallenge("late-arrival")!.start; // has an INPUT "D" with arrival 4

  it("replace loads a copy of the circuit", () => {
    const next = applyBoardChanges({ circuit: null, period: undefined }, [{ op: "replace", start }]);
    expect(next.circuit).toEqual(start);
    expect(next.circuit).not.toBe(start);
    expect(next.circuit!.nodes[0]).not.toBe(start.nodes[0]);
  });

  it("setParam patches a part by id and leaves the input board untouched", () => {
    const board = { circuit: start, period: undefined };
    const next = applyBoardChanges(board, [{ op: "setParam", id: "A", key: "arrival", value: 3 }, { op: "setParam", id: "g1", key: "delay", value: 2 }]);
    expect(next.circuit!.nodes.find((n) => n.id === "A")!.arrival).toBe(3);
    expect(next.circuit!.nodes.find((n) => n.id === "g1")!.delay).toBe(2);
    expect(start.nodes.find((n) => n.id === "A")!.arrival).toBeUndefined(); // original unchanged
  });

  it("setPeriod sets and clears; an unknown id is skipped instead of failing", () => {
    let st = applyBoardChanges({ circuit: start, period: undefined }, [{ op: "setPeriod", value: 6 }]);
    expect(st.period).toBe(6);
    st = applyBoardChanges(st, [{ op: "setPeriod", value: null }, { op: "setParam", id: "NOPE", key: "delay", value: 9 }]);
    expect(st.period).toBeNull();
    expect(st.circuit).toEqual(start);
  });

  it("setParam on an empty board does nothing", () => {
    expect(applyBoardChanges({ circuit: null, period: undefined }, [{ op: "setParam", id: "A", key: "delay", value: 1 }]).circuit).toBeNull();
  });
});

describe("adding parts to the player's circuit", () => {
  const base = getChallenge("late-arrival")!.start;
  const extraNode = { id: "ZZ", type: "INPUT", x: 10, y: 10, value: 0 as const };

  it("adds nodes and wires, skipping ids and wires that already exist", () => {
    const edge = { source: "ZZ", sourceHandle: "y", target: "g1", targetHandle: "a" };
    const once = applyBoardChanges({ circuit: base, period: undefined }, [{ op: "add", nodes: [extraNode, base.nodes[0]!], edges: [edge, base.edges[0]!] }]);
    expect(once.circuit!.nodes).toHaveLength(base.nodes.length + 1); // ZZ added, the duplicate id skipped
    expect(once.circuit!.edges).toHaveLength(base.edges.length + 1);
    expect(once.circuit!.nodes.at(-1)).toEqual(extraNode);
    expect(base.nodes.some((n) => n.id === "ZZ")).toBe(false); // input board untouched
  });

  it("works on an empty board and keeps the player's earlier parts", () => {
    const empty = applyBoardChanges({ circuit: null, period: undefined }, [{ op: "add", nodes: [extraNode], edges: [] }]);
    expect(empty.circuit!.nodes).toEqual([extraNode]);
    const twice = applyBoardChanges(empty, [{ op: "add", nodes: [extraNode], edges: [] }]);
    expect(twice.circuit!.nodes).toHaveLength(1);
  });
});

describe("rescuing a missed build step", () => {
  const solution = getChallenge("xor-from-nand")!.start;
  const withSolution: Interview = { ...interview, steps: [{ ...b1, solution } as BuildStep, e2] };
  const atBuild = () => startSession(withSolution).session;

  it("puts the solution on the whiteboard when the player misses, before the next step's own changes", () => {
    const u1 = submitBuild(withSolution, atBuild(), failResult);
    const u2 = submitBuild(withSolution, u1.session, failResult);
    expect(u2.session.results[0]).toMatchObject({ outcome: "missed" });
    expect(u2.board).toEqual([{ op: "replace", start: solution }, ...e2.board!]);
    expect(texts(u2)).toContain("action: puts a working version on the whiteboard so we can carry on");
  });

  it("does the same when the player skips", () => {
    const u = skipStep(withSolution, atBuild());
    expect(u.board[0]).toEqual({ op: "replace", start: solution });
  });

  it("does nothing when the player passes, or when the step has no solution", () => {
    expect(submitBuild(withSolution, atBuild(), passResult).board).toEqual(e2.board);
    const noSolution: Interview = { ...interview, steps: [b1, e2] };
    const m = skipStep(noSolution, startSession(noSolution).session);
    expect(m.board).toEqual(e2.board);
    expect(texts(m).some((t) => t.includes("working version"))).toBe(false);
  });

  it("is applied when the last step is the one missed, with nothing after it", () => {
    const last: Interview = { ...interview, steps: [{ ...b1, solution } as BuildStep] };
    const u = skipStep(last, startSession(last).session);
    expect(u.session.finished).toBe(true);
    expect(u.board).toEqual([{ op: "replace", start: solution }]);
    expect(u.stepStarted).toBe(false);
  });
});
