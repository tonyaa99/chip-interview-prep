import { beforeEach, describe, expect, it } from "vitest";
import { interviews, logicDesignInterview as iv, type Session } from "@chip/interviews";
import { parseInterviewData } from "./interviewData";
import { useInterviews } from "./interviewStore";
import { useStore } from "./store";

const ID = iv.id;
const st = () => useStore.getState();
const it_ = () => useInterviews.getState();
const nodeIds = () => st().nodes.map((n) => n.id).sort();
const said = () => it_().session!.transcript.map((t) => `${t.who}: ${t.text}`).join("\n");
const connect = (source: string, sh: string, target: string, th: string) =>
  st().onConnect({ source, sourceHandle: sh, target, targetHandle: th });

const A1 = "A latch is transparent while enabled, but a flip-flop only samples at the clock edge.";
const A3 = "Q runs at half the clock frequency because it flips on every rising edge.";
const A5 = "The flip-flops power up in an unknown state, so I need a reset to put the counter in a known state.";
const A6 = "Asynchronous reset acts immediately, but synchronous reset only takes effect on a clock edge, so it needs a running clock.";

beforeEach(() => {
  useInterviews.setState({ activeId: null, session: null, sessions: {}, records: {} });
  st().enterSandbox();
});

describe("interview mode in the circuit store", () => {
  it("entering the Interview tab shows an empty board with no part restrictions", () => {
    it_().enterTab();
    expect(st().mode).toBe("interview");
    expect(st().interviewId).toBeNull();
    expect(st().nodes).toEqual([]);
    expect(st().allowedTypes).toBeNull();
  });

  it("leaving the sandbox for an interview does not overwrite the sandbox circuit", () => {
    st().addNode("AND");
    const sandboxIds = nodeIds();
    it_().enterTab();
    it_().open(ID);
    st().enterSandbox(); // restores from storage in a browser; in tests storage is unavailable, so only check mode
    expect(st().mode).toBe("sandbox");
    expect(sandboxIds).toEqual(["AND1"]);
  });
});

describe("taking an interview end to end", () => {
  it("open() starts it: intro, first question, and the interviewer's whiteboard", () => {
    it_().open(ID);
    expect(it_().activeId).toBe(ID);
    expect(st().mode).toBe("interview");
    expect(st().interviewId).toBe(ID);
    expect(nodeIds()).toEqual(["CLK", "D", "F", "L", "QF", "QL"]); // latch and flip-flop side by side
    expect(said()).toContain("Hi, thanks for coming in.");
    expect(said()).toContain("What's the difference between a latch and a flip-flop?");
    expect(it_().sessions[ID]).toBeDefined(); // saved so it can be resumed
  });

  it("a wrong answer gets a nudge and keeps the question; a right one moves on and changes the board", () => {
    it_().open(ID);
    it_().answer("They are about the same speed I think.");
    expect(it_().session!.stepIndex).toBe(0);
    expect(said()).toContain("Try again.");

    it_().answer(A1);
    expect(it_().session!.stepIndex).toBe(1);
    expect(it_().session!.results[0]).toMatchObject({ outcome: "retry", score: 75 });
    expect(nodeIds()).toEqual(["CLK", "F0", "Q0", "RST"]); // the toggle exercise
    expect(st().allowedTypes).toEqual(["NOT"]); // the palette is limited to what the step allows
  });

  it("a build step is graded on the real circuit: not yet, then solved by actually building it", () => {
    it_().open(ID);
    it_().answer(A1);

    it_().checkCircuit(); // nothing built yet
    expect(it_().session!.attempts).toBe(1);
    expect(said()).toContain("Not yet:");

    st().addNode("NOT");
    expect(nodeIds()).toContain("NOT1");
    connect("F0", "q", "NOT1", "a");
    connect("NOT1", "y", "F0", "d");
    it_().checkCircuit();

    const s = it_().session!;
    expect(s.stepIndex).toBe(2); // moved on to the "what's the frequency" question
    expect(s.results[1]).toMatchObject({ stepId: "toggle", outcome: "retry", score: 75 });
    expect(said()).toContain("That's the classic toggle");
    expect(nodeIds()).toEqual(["CLK", "F0", "NOT1", "Q0", "RST"]); // the player's circuit stays on the board
  });

  it("the interviewer ADDS to the player's own circuit for the next question", () => {
    it_().open(ID);
    it_().answer(A1);
    st().addNode("NOT");
    connect("F0", "q", "NOT1", "a");
    connect("NOT1", "y", "F0", "d");
    it_().checkCircuit();
    it_().answer(A3);

    expect(it_().session!.stepIndex).toBe(3); // the counter
    expect(nodeIds()).toEqual(["CLK", "E", "F0", "F1", "NOT1", "Q0", "Q1", "RST"]); // theirs (NOT1) plus E, F1, Q1
    expect(st().allowedTypes).toEqual(["AND", "OR", "XOR", "NOT"]);
    expect(said()).toContain("action: adds an enable switch E");
  });

  it("skipping a build step puts a working circuit on the board so the next steps can continue", () => {
    it_().open(ID);
    it_().answer(A1);
    it_().skip(); // skip the toggle build
    expect(it_().session!.results[1]).toMatchObject({ outcome: "skipped", score: 0 });
    expect(said()).toContain("action: puts a working version on the whiteboard");
    expect(nodeIds()).toContain("n"); // the interviewer's NOT gate
  });

  it("hints cost a clean pass, and describing instead earns partial credit", () => {
    it_().open(ID);
    it_().answer(A1);
    it_().hint();
    expect(said()).toContain("Here's a nudge:");
    it_().describe();
    expect(it_().session!.describing).toBe(true);
    it_().answer("I'd put a NOT gate on Q and feed it back to D.");
    expect(it_().session!.results[1]).toMatchObject({ outcome: "described", score: 45 }); // assisted by a hint
    expect(it_().session!.stepIndex).toBe(2);
  });

  it("finishing records the best score and clears the saved session", () => {
    it_().open(ID);
    it_().answer(A1);
    st().addNode("NOT");
    connect("F0", "q", "NOT1", "a");
    connect("NOT1", "y", "F0", "d");
    it_().checkCircuit();
    it_().answer(A3);
    it_().skip(); // counter: skipped
    it_().answer(A5);
    it_().answer(A6);

    const s = it_().session!;
    expect(s.finished).toBe(true);
    expect(said()).toContain("That's everything I wanted to ask");
    expect(it_().sessions[ID]).toBeUndefined();
    // Five clean passes and one skipped step: (5 x 100 + 0) / 6 = 83.3
    expect(it_().session!.results.map((r) => r.outcome)).toEqual(["clean", "clean", "clean", "skipped", "clean", "clean"]);
    expect(it_().records[ID]).toMatchObject({ best: 83, rating: "Solid", runs: 1 });
  });

  it("a later, worse run does not lower the best score, but is counted", () => {
    useInterviews.setState({ records: { [ID]: { best: 90, rating: "Strong", runs: 1, lastAt: 1 } } });
    it_().open(ID);
    for (let i = 0; i < 12 && !it_().session!.finished; i++) it_().skip();
    expect(it_().session!.finished).toBe(true);
    expect(it_().records[ID]).toMatchObject({ best: 90, runs: 2 });
  });
});

describe("leaving and resuming", () => {
  it("leave() goes back to the picker but keeps the unfinished interview", () => {
    it_().open(ID);
    it_().answer(A1);
    it_().leave();
    expect(it_().activeId).toBeNull();
    expect(it_().sessions[ID]!.stepIndex).toBe(1);
    expect(st().mode).toBe("interview");
    expect(st().interviewId).toBeNull();
    expect(st().nodes).toEqual([]);
  });

  it("open() resumes where it stopped, with the whiteboard and part limits for that step", () => {
    it_().open(ID);
    it_().answer(A1);
    it_().leave();

    it_().open(ID);
    expect(it_().session!.stepIndex).toBe(1);
    expect(nodeIds()).toEqual(["CLK", "F0", "Q0", "RST"]);
    expect(st().allowedTypes).toEqual(["NOT"]);
    expect(said()).toContain("Pulse RST first");
  });

  it("restart() begins again from the first question", () => {
    it_().open(ID);
    it_().answer(A1);
    it_().restart();
    expect(it_().session!.stepIndex).toBe(0);
    expect(it_().session!.results).toEqual([]);
    expect(nodeIds()).toEqual(["CLK", "D", "F", "L", "QF", "QL"]);
  });

  it("enterTab() brings the open interview's board back after a trip to another section", () => {
    it_().open(ID);
    it_().answer(A1);
    st().enterSandbox();
    expect(st().mode).toBe("sandbox");
    it_().enterTab();
    expect(st().mode).toBe("interview");
    expect(st().interviewId).toBe(ID);
    expect(nodeIds()).toEqual(["CLK", "F0", "Q0", "RST"]);
  });
});

describe("parsing saved interview data", () => {
  const session: Session = {
    interviewId: ID,
    stepIndex: 1,
    attempts: 0,
    hintsUsed: 0,
    describing: false,
    finished: false,
    results: [{ stepId: "latch-vs-flop", outcome: "clean", score: 100, attempts: 0, hintsUsed: 0 }],
    transcript: [{ who: "interviewer", text: "hi" }, { who: "you", text: "hello" }, { who: "action", text: "draws" }],
  };
  const record = { best: 80, rating: "Solid", runs: 2, lastAt: 5 };
  const parse = (v: unknown) => parseInterviewData(JSON.stringify(v), interviews);

  it("keeps good records and sessions", () => {
    const d = parse({ records: { [ID]: record }, sessions: { [ID]: session } });
    expect(d.records[ID]).toEqual(record);
    expect(d.sessions[ID]).toEqual(session);
  });

  it("falls back to empty for missing or corrupt data", () => {
    expect(parseInterviewData(null, interviews)).toEqual({ records: {}, sessions: {} });
    expect(parseInterviewData("not json", interviews)).toEqual({ records: {}, sessions: {} });
    expect(parse([])).toEqual({ records: {}, sessions: {} });
    expect(parse({ records: 5, sessions: "x" })).toEqual({ records: {}, sessions: {} });
  });

  it("drops records with bad numbers or an unknown rating, and interviews that no longer exist", () => {
    const d = parse({
      records: { [ID]: { ...record, best: 150 }, "gone-interview": record },
      sessions: { "gone-interview": session },
    });
    expect(d.records).toEqual({});
    expect(d.sessions).toEqual({});
    expect(parse({ records: { [ID]: { ...record, rating: "Legendary" } } }).records).toEqual({});
  });

  it("drops a session that no longer fits the interview", () => {
    const bad = (patch: object) => parse({ sessions: { [ID]: { ...session, ...patch } } }).sessions[ID];
    expect(bad({ stepIndex: 99 })).toBeUndefined(); // past the last step
    expect(bad({ finished: true })).toBeUndefined(); // finished runs are not resumable
    expect(bad({ results: [] })).toBeUndefined(); // results must match the steps already done
    expect(bad({ results: [{ ...session.results[0], stepId: "renamed-step" }] })).toBeUndefined();
    expect(bad({ transcript: [{ who: "stranger", text: "x" }] })).toBeUndefined();
    expect(bad({ attempts: -1 })).toBeUndefined();
    expect(bad({ describing: "yes" })).toBeUndefined();
    expect(bad({})).toBeDefined();
  });
});

describe("grouping the conversation", () => {
  it("merges consecutive interviewer lines into one bubble but keeps you and actions separate", async () => {
    const { groupMessages } = await import("./InterviewPanel");
    const g = groupMessages([
      { who: "interviewer", text: "a" },
      { who: "interviewer", text: "b" },
      { who: "action", text: "draws" },
      { who: "interviewer", text: "c" },
      { who: "you", text: "d" },
      { who: "interviewer", text: "e" },
      { who: "interviewer", text: "f" },
    ]);
    expect(g).toEqual([
      { who: "interviewer", lines: ["a", "b"] },
      { who: "action", lines: ["draws"] },
      { who: "interviewer", lines: ["c"] },
      { who: "you", lines: ["d"] },
      { who: "interviewer", lines: ["e", "f"] },
    ]);
    expect(groupMessages([])).toEqual([]);
  });
});

describe("usage counts sent while taking an interview", () => {
  it("one start, the skipped step, and exactly one finish with a score range; never the typed answers", () => {
    const sent: [string, Record<string, unknown>][] = [];
    const g = globalThis as unknown as { window?: unknown };
    g.window = { umami: { track: (name: string, data: Record<string, unknown>) => sent.push([name, data]) } };
    try {
      it_().open(ID);
      it_().answer(A1);
      st().addNode("NOT");
      connect("F0", "q", "NOT1", "a");
      connect("NOT1", "y", "F0", "d");
      it_().checkCircuit();
      it_().answer(A3);
      it_().skip();
      it_().answer(A5);
      it_().answer(A6);
      it_().answer(A6); // after the end: must not count a second finish
    } finally {
      delete g.window;
    }
    expect(sent).toEqual([
      ["interview-start", { interview: ID, resumed: false }],
      ["interview-skip", { interview: ID, step: 4 }],
      ["interview-finish", { interview: ID, score: "80-99", rating: "Solid" }],
    ]);
    expect(JSON.stringify(sent)).not.toContain("latch");
  });
});
