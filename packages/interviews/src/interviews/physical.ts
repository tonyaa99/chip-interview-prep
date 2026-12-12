import type { Challenge } from "@chip/challenges";
import { getChallenge } from "@chip/challenges";
import { board, circuitOf, wire } from "../helpers";
import type { Interview } from "../types";

// ---- Circuits ------------------------------------------------------------------------------------

/** The "fit the clock period" circuit: F2 captures F1 AND B AND C AND D through a chain of three ANDs. */
const fitStart = getChallenge("fit-the-clock")!.start;

/** Regroup the three ANDs as ((x AND y) AND z) AND w, keeping the flops, inputs and clock. */
function regrouped(start: typeof fitStart, order: [string, string, string, string]) {
  const [x, y, z, w] = order;
  const pin = (id: string) => (id === "F1" ? "q" : "y");
  return {
    ...start,
    edges: [
      wire("A", "y", "F1", "d"), wire("CLK", "y", "F1", "clk"), wire("CLK", "y", "F2", "clk"),
      wire(x, pin(x), "g1", "a"), wire(y, pin(y), "g1", "b"),
      wire("g1", "y", "g2", "a"), wire(z, pin(z), "g2", "b"),
      wire("g2", "y", "g3", "a"), wire(w, pin(w), "g3", "b"),
      wire("g3", "y", "F2", "d"), wire("F2", "q", "Y", "a"),
    ],
  };
}

/** Step 2 solved: the late flip-flop output goes through only the last gate. */
const fitSolved = regrouped(fitStart, ["B", "C", "D", "F1"]);

/** Step 3's circuit: the same, but input D now arrives late (time 4) and the period is 6. */
const lateStart = { ...fitStart, nodes: fitStart.nodes.map((n) => (n.id === "D" ? { ...n, arrival: 4 } : n)) };
/** Step 3 solved: D, the latest signal, goes through only the last gate. */
const lateSolved = { ...regrouped(lateStart, ["B", "C", "F1", "D"]) };

const lateSpec: Challenge = {
  id: "int-late-d",
  title: "Late input D",
  kind: "optimize",
  roles: ["physical"],
  difficulty: 3,
  prompt: "D now arrives at time 4 and the clock period is 6. Make timing pass again.",
  start: lateStart,
  goal: { kind: "equivalentNextState", reference: circuitOf(fitStart) },
  allowedTypes: ["AND"],
  maxGates: 3,
  period: 6,
  par: 3,
  hints: [],
};

export const physicalInterview: Interview = {
  id: "physical-close-timing",
  title: "Close timing",
  role: "physical",
  difficulty: 3,
  blurb: "Compute slack, fix a failing path, adapt when an input arrives late, and handle a hold violation.",
  intro: [
    "Hi! I'd like to talk about timing closure, which is a big part of physical design.",
    "I'll show you a path that doesn't meet timing, and I'll change the conditions as we go.",
  ],
  steps: [
    {
      id: "compute-slack",
      kind: "explain",
      say: [
        { action: "puts a register-to-register path on the whiteboard and sets the clock period to 4" },
        "Flip-flop F1 feeds three AND gates in a chain, then flip-flop F2. The clock period is 4. Clock-to-Q is 1, each AND takes 1, and setup is 1. What is the setup slack on the path from F1 to F2, and is timing met?",
      ],
      board: [{ op: "replace", start: fitStart }, { op: "setPeriod", value: 4 }],
      rubric: {
        concepts: [
          {
            id: "violated",
            label: "Negative slack means timing is violated",
            patterns: ["violat", "\\bfail", "not met", "negative", "too slow", "\\bmiss", "doesn'?t (meet|pass)", "does not (meet|pass)", "short by"],
            hint: "Is the slack positive or negative? What does that mean for the path?",
          },
        ],
        numbers: [
          {
            label: "slack of -1",
            value: -1,
            hint: "Slack = required time - arrival time. Arrival = clock-to-Q plus the gate delays. Required = the period minus the setup time.",
          },
        ],
      },
      hints: [
        "Arrival is clock-to-Q plus the three gate delays. Required is the period minus setup.",
        "Arrival = 1 + 3 = 4. Required = 4 - 1 = 3. Slack = required - arrival.",
      ],
      onPass: ["Right: arrival 4, required 3, slack -1. A negative slack means the path is too slow for the clock, so timing fails by one unit."],
      model:
        "Arrival time is clock-to-Q 1 plus three gates of 1, so 4. Required time is the period 4 minus the setup time 1, so 3. Slack = required - arrival = 3 - 4 = -1. It's negative, so setup timing is violated.",
      teaches: "Slack = required - arrival, where arrival = clock-to-Q + logic delay and required = period - setup.",
      reviewChallengeId: "fit-the-clock",
    },

    {
      id: "fix-path",
      kind: "build",
      say: ["Now fix it. Rearrange the three ANDs, without changing what F2 captures, so every path meets the period."],
      build: { challengeId: "fit-the-clock" },
      solution: fitSolved,
      describe: {
        concepts: [
          {
            id: "late-signal",
            label: "F1's output is the latest signal",
            patterns: ["late(st)?", "clock[- ]to[- ]q", "\\bf1\\b", "arrives? later"],
            hint: "Which signal reaches the logic last, and why?",
          },
          {
            id: "fewer-gates",
            label: "Put it through fewer gates",
            patterns: ["last gate", "fewer gates", "fewest gates", "fewer levels", "shorter path", "less logic", "closer to", "re-?(group|order|associate|structure)", "re-?balanc"],
            hint: "Where in the chain of ANDs should the latest signal enter?",
          },
        ],
      },
      hints: [
        "Which signal is the latest to arrive, and where does it enter the chain?",
        "AND is associative, so you can regroup. The latest signal should pass through the fewest gates.",
      ],
      onPass: ["That meets timing with zero slack: F1's late output now goes through just one gate."],
      model:
        "F1's output is the latest signal because of clock-to-Q, so I'd regroup the ANDs so it passes through only the last gate: ((B AND C) AND D) AND F1. AND is associative, so the function is unchanged, but the path from F1 now has one gate instead of three, and the arrival at F2 drops from 4 to 3, which meets the required time.",
      teaches: "Re-associate logic so the latest-arriving signal goes through the fewest gates.",
      reviewChallengeId: "fit-the-clock",
    },

    {
      id: "late-input",
      kind: "build",
      say: [
        "Good. But the design changed.",
        { action: "makes input D arrive at time 4 instead of 0, and sets the clock period to 6" },
        "D now comes from a slow block. Your arrangement no longer meets timing. Fix it again.",
      ],
      build: { spec: lateSpec },
      board: [
        { op: "setParam", id: "D", key: "arrival", value: 4 },
        { op: "setPeriod", value: 6 },
      ],
      solution: lateSolved,
      describe: {
        concepts: [
          {
            id: "d-last",
            label: "D, the latest signal, goes through only the last gate",
            patterns: ["\\bd\\b.{0,40}\\blast\\b", "last (gate|stage)", "latest (signal|input|arrival)", "closest to (the )?(flop|output|f2)"],
            hint: "D is the latest signal now. Where in the chain should it enter?",
          },
        ],
      },
      hints: [
        "Which signal is the latest now, and what is the earliest it can possibly be valid at F2?",
        "Regroup so D only passes through the final gate. It arrives at 4, so the best you can do is 4 + 1 = 5.",
      ],
      onPass: ["Right: D arrives at 4 and goes through one gate, so F2 sees it at 5, which just meets the period minus setup. The best arrangement depends on which signal is late."],
      model:
        "D is now the latest signal (time 4), so it should go through just the last gate: ((B AND C) AND F1) AND D. Then D's path is one gate (4 + 1 = 5), which just meets the required time of the period 6 minus setup 1. Nothing can beat 5, because D can't arrive at F2 before 4 plus one gate.",
      teaches: "The best arrangement depends on arrival times: put the latest signal closest to the output.",
      reviewChallengeId: "late-arrival",
    },

    {
      id: "hold-violation",
      kind: "explain",
      say: [
        "A different block shows a hold violation. How would you fix it, and why won't simply slowing the clock help?",
      ],
      rubric: {
        concepts: [
          {
            id: "add-delay",
            label: "Add delay to the fast path",
            patterns: [
              "add (a )?(some )?(delay|buffers?)",
              "insert (a )?(some )?(delay|buffers?)",
              "delay (the )?(data|path)",
              "hold[- ]?fix",
              "buffers?",
              "padding",
              "increase (the )?delay",
              "lengthen",
            ],
            hint: "Hold means data changes too soon after the clock edge. What do you do to a path that is too fast?",
          },
          {
            id: "not-period",
            label: "Hold doesn't depend on the clock period",
            patterns: [
              "same edge",
              "not (about|related to|dependent on) (the )?(clock )?(period|frequency)",
              "independent of (the )?(clock )?(period|frequency)",
              "doesn'?t depend on (the )?(clock )?(period|frequency)",
              "does not depend on (the )?(clock )?(period|frequency)",
              "(period|frequency) (doesn'?t|does not|won'?t|will not) (matter|help|change)",
              "(slowing|changing)( down)? the clock (doesn'?t|does not|won'?t|will not) (help|fix)",
              "\\brace\\b",
            ],
            hint: "Is hold checked against the next edge or the SAME edge? Does the clock period enter into it?",
          },
        ],
      },
      hints: [
        "Setup is checked against the next edge; think about which edge hold is checked against.",
        "Hold is a race between new data and the same clock edge. What fixes a race where the data is too quick?",
      ],
      onPass: ["That's it. Hold is the nasty one: it doesn't depend on the clock frequency, so you can't slow your way out of it after tape-out. You fix it by adding delay."],
      model:
        "Hold is about data changing too soon after the same clock edge: the data path is too fast, so the new data races through before the flop has captured the old value. The fix is to add delay to that path, for example by inserting buffers (hold fixing). Slowing the clock doesn't help, because hold is checked against the same edge and doesn't depend on the clock period, which is why hold violations are so costly after tape-out.",
      teaches: "Hold violations are fixed by adding delay; slowing the clock doesn't help.",
    },

    {
      id: "tradeoffs",
      kind: "explain",
      say: [
        "Last question. You can't restructure the logic any more and a path still fails setup. What other options do you have, and what does each one cost?",
      ],
      rubric: {
        concepts: [
          {
            id: "pipeline",
            label: "Pipeline or retime",
            patterns: ["pipelin", "register (stage|slice)", "retim", "split( the)? (path|logic)", "add (a )?(register|flop|stage)"],
            hint: "What if you split the long path into two shorter ones with a register between them?",
          },
          {
            id: "sizing",
            label: "Faster cells or upsizing",
            patterns: ["upsiz", "size (up|the gates)", "faster (cells|gates)", "low[- ]?vt", "\\blvt\\b", "drive strength", "stronger", "bigger (gates|cells)"],
            hint: "What if the gates on the path themselves were faster?",
          },
          {
            id: "costs",
            label: "Each option has a cost",
            patterns: ["\\barea\\b", "\\bpower\\b", "latency", "leakage", "cost", "trade[- ]?off"],
            required: false,
            hint: "What does each of those cost you?",
          },
        ],
      },
      hints: [
        "You can make the path shorter, or the gates on it faster. What does each involve?",
        "Pipelining adds a register stage; upsizing swaps in faster cells. Both cost something.",
      ],
      onPass: ["Good. Each option trades timing against something else: pipelining costs latency and area, faster cells cost area and leakage, and lowering the clock costs performance."],
      model:
        "Options: pipeline the path by adding a register stage (or retime registers across the logic) so each stage is shorter, which costs an extra cycle of latency and some area; upsize or swap in faster cells (lower-Vt, stronger drive), which costs area and leakage power; or, as a last resort, lower the clock frequency, which costs performance. Each fix trades timing against area, power or latency.",
      teaches: "Timing fixes trade speed against area, power and latency.",
    },
  ],
};
