import { getChallenge } from "@chip/challenges";
import { board, part, wire } from "../helpers";
import type { Interview } from "../types";

/** A correct 2:1 mux for the opening question. */
const goodMux = board(
  [
    part("S", "INPUT", 40, 40, { value: 0 }),
    part("A", "INPUT", 40, 140, { value: 0 }),
    part("B", "INPUT", 40, 240, { value: 0 }),
    part("m", "MUX2", 260, 110),
    part("Y", "OUTPUT", 460, 140),
  ],
  [wire("S", "y", "m", "s"), wire("A", "y", "m", "d0"), wire("B", "y", "m", "d1"), wire("m", "y", "Y", "a")],
);

// The two debugging steps reuse existing challenge levels. Their reference fixes are derived from the
// level's own starting circuit so the two stay in sync.
const floatingMuxStart = getChallenge("floating-mux")!.start;
const floatingMuxFixed = { ...floatingMuxStart, edges: [...floatingMuxStart.edges, wire("B", "y", "m", "d1")] };

const counterTrapStart = getChallenge("counter-trap")!.start;
const counterTrapFixed = {
  ...counterTrapStart,
  nodes: counterTrapStart.nodes.map((n) => (n.id === "x1" ? { ...n, type: "XOR" } : n)),
};

export const verificationInterview: Interview = {
  id: "verification-prove-it",
  title: "Prove it works",
  role: "verification",
  difficulty: 2,
  blurb: "How do you know a design is correct? From counting test vectors to catching a counter that never wraps.",
  intro: [
    "Hi! I'm going to ask you about verification: how you decide a design is correct and how you find bugs that tests miss.",
    "I'll put circuits on the whiteboard as we go. Some questions are about reasoning, some ask you to find and fix a bug.",
  ],
  steps: [
    {
      id: "count-vectors",
      kind: "explain",
      say: [
        { action: "puts a 2-to-1 mux on the whiteboard with select S and data inputs A and B" },
        "Let's start simple. If you wanted to test this mux exhaustively, how many different input combinations would you need to apply?",
      ],
      board: [{ op: "replace", start: goodMux }],
      rubric: {
        concepts: [
          {
            id: "combos",
            label: "Count the input combinations",
            patterns: ["combinations?", "vectors?", "test cases?", "patterns?", "all (the )?(input|possible)", "truth table", "exhaustive", "inputs?"],
            hint: "Count every combination of 0s and 1s on the inputs.",
          },
        ],
        numbers: [
          {
            label: "8 combinations",
            value: 8,
            hint: "The mux has three inputs: S, A and B. How many different 0/1 combinations do three inputs have?",
          },
        ],
      },
      hints: [
        "Toggle the three switches and count how many different settings there are.",
        "Each input is 0 or 1, so three inputs give 2 x 2 x 2 combinations.",
      ],
      onPass: ["Right: three inputs, so 2^3 = 8 combinations. For a block this small you simply cover the whole truth table."],
      model:
        "The mux has three inputs (S, A and B), so there are 2^3 = 8 input combinations. Applying all eight is an exhaustive test, which is cheap for a block this small: you just cover its whole truth table.",
      teaches: "Exhaustive testing needs 2^n input combinations for n inputs.",
    },

    {
      id: "wide-adder",
      kind: "explain",
      say: [
        "Good. Now a 32-bit adder with a carry-in: that's 65 inputs. Can you test it exhaustively? And if not, what do you do instead?",
      ],
      rubric: {
        concepts: [
          {
            id: "infeasible",
            label: "Exhaustive testing is infeasible",
            patterns: [
              "infeasible",
              "impossible",
              "too (many|large|long)",
              "can('?|no)t",
              "not feasible",
              "not practical",
              "astronomical",
              "exponential",
              "2\\^65",
              "lifetime",
              "never finish",
            ],
            hint: "Think about how many combinations 65 inputs have, and how long simulating them would take.",
          },
          {
            id: "strategy",
            label: "Choose tests smartly",
            patterns: [
              "random",
              "constrained",
              "directed",
              "corner[- ]?cases?",
              "formal",
              "equivalence",
              "reference model",
              "scoreboard",
              "coverage",
              "assertions?",
              "boundary",
            ],
            hint: "If you can't test everything, how do you decide what to test, and how do you know what you've covered?",
          },
          {
            id: "formal",
            label: "Formal verification",
            patterns: ["formal", "proof", "prove", "property check"],
            required: false,
            hint: "Is there a way to prove it for all inputs without simulating them one by one?",
          },
        ],
      },
      hints: [
        "65 inputs means 2^65 combinations. Roughly how long would that take at a billion per second?",
        "Mix directed corner cases, constrained-random tests checked against a reference model, and coverage to see what you hit.",
      ],
      onPass: [
        "Exactly. You can't be exhaustive, so you combine targeted tests with random ones, measure coverage, and use formal tools where you need a proof.",
      ],
      model:
        "65 inputs give 2^65 combinations, around 3.7e19, which is far too many to simulate: even at a billion vectors per second it would take over a thousand years. So you can't be exhaustive. Instead I'd combine directed tests for corner cases (zero, all ones, carry chains, overflow), constrained-random vectors checked against a reference model or scoreboard, functional coverage to know what has actually been exercised, and formal equivalence or property checking where a proof is needed.",
      teaches: "When exhaustive testing is impossible: directed corner cases, constrained-random with a reference model, coverage, and formal.",
    },

    {
      id: "find-floating",
      kind: "build",
      say: [
        { action: "swaps in a different mux circuit that was signed off after some tests" },
        "This mux passed every test your colleague wrote. But when the select goes high, the output goes unknown. Find out why and fix it.",
      ],
      build: { challengeId: "floating-mux" },
      solution: floatingMuxFixed,
      describe: {
        concepts: [
          {
            id: "unconnected",
            label: "An input is unconnected",
            patterns: ["unconnected", "floating", "not connected", "missing (a )?(wire|connection)", "\\bd1\\b", "open input", "undriven", "no (wire|driver)"],
            hint: "Look closely at every input pin of the mux. Is anything not connected?",
          },
          {
            id: "fix",
            label: "Connect it",
            patterns: ["(?<!un)connect", "\\bwire", "\\btie", "\\bdrive"], // "unconnected" is the problem, not the fix
            hint: "How would you fix an input that has no driver?",
          },
        ],
      },
      hints: ["Toggle S to 1 and watch Y.", "Which input of the mux is selected when S = 1? Is anything wired to it?"],
      onPass: ["Right: D1 was floating, so selecting it gave an unknown. With S = 0 the connected input was used and everything looked fine."],
      model:
        "The mux's D1 input is unconnected (floating), so when S = 1 the output is X. With S = 0 it selects the connected D0 and everything looks correct. I'd connect B to D1.",
      teaches: "A floating input reads as X and only shows up when that input is actually selected.",
      reviewChallengeId: "floating-mux",
    },

    {
      id: "why-it-passed",
      kind: "explain",
      say: ["Your colleague's tests only ever set S = 0, and they all passed. What does that tell you about the tests, and how would you have caught this bug?"],
      rubric: {
        concepts: [
          {
            id: "coverage",
            label: "The tests never exercised S = 1 (coverage)",
            patterns: [
              "coverage",
              "never (set|exercised|tested|covered|applied|selected)",
              "only (tested|set|used|tried)",
              "missed",
              "all (the )?(select|input) values",
              "both values",
              "corner",
            ],
            hint: "Which input values did those tests ever apply? What was never exercised?",
          },
          {
            id: "detect",
            label: "Automatic checks would catch it",
            patterns: [
              "x[- ]?(check|checks|propagation)",
              "assert",
              "check(ing)? (for )?x\\b",
              "lint",
              "unconnected",
              "floating",
              "random",
              "exhaustive",
              "reference model",
              "scoreboard",
            ],
            hint: "What automatic check would flag an X on an output, or an unconnected pin?",
          },
        ],
      },
      hints: [
        "A passing test only proves the cases it actually applied. Which case was missing?",
        "Think about functional coverage on the select, plus checks that outputs are never X and lint for unconnected pins.",
      ],
      onPass: ["Exactly: a passing test only proves what it exercised. Coverage tells you what you missed, and automatic X and lint checks catch this class of bug without anyone thinking of it."],
      model:
        "The tests had poor coverage: S = 1 was never exercised, so the floating D1 input was never selected. Functional coverage on every select value would have shown the hole; assertions that outputs are never X, plus lint for unconnected pins, would catch it automatically; and randomized or exhaustive stimulus on such a small block would have found it straight away.",
      teaches: "A passing test only proves what it exercised: use coverage, X checks and lint.",
    },

    {
      id: "find-no-wrap",
      kind: "build",
      say: [
        { action: "puts a 2-bit counter with enable on the whiteboard" },
        "Next one. This counter should step 00, 01, 10, 11 and wrap back to 00 when enabled. It passed a test that counts up to 10. In the lab it never wraps. Find the bug and fix it.",
      ],
      build: { challengeId: "counter-trap" },
      solution: counterTrapFixed,
      describe: {
        concepts: [
          {
            id: "or",
            label: "Bit 1 uses OR instead of XOR",
            patterns: ["\\bor\\b", "xor", "wrong gate", "should be (an )?xor"],
            hint: "Look at the gate on bit 1's input. Is it the right kind of gate for something that must toggle?",
          },
          {
            id: "stuck",
            label: "Once it becomes 1 it can never clear",
            patterns: ["stuck", "never (wraps|returns|resets|clears)", "sticks?", "stays (at )?1", "can('?|no)t (go|return|clear)"],
            hint: "What does that bit do once it becomes 1?",
          },
        ],
      },
      hints: [
        "Step the counter through four enabled clocks. Where does it go after 11?",
        "Look at the gate feeding bit 1. Can it ever bring that bit back to 0?",
      ],
      onPass: ["That's it. An OR can set a bit but never clear it. This kind of bug only shows after the counter wraps, which is why a test that stops at 10 never found it."],
      model:
        "Bit 1 uses an OR gate, so once it becomes 1 it can never clear: the counter gets stuck bouncing between 10 and 11 and never wraps to 00. It should be an XOR so the bit toggles.",
      teaches: "Counter bugs that only appear after wrap-around.",
      reviewChallengeId: "counter-trap",
    },

    {
      id: "assertion",
      kind: "explain",
      say: ["What check could have caught that automatically, in simulation or with a formal tool?"],
      rubric: {
        concepts: [
          {
            id: "assertion",
            label: "State it as an assertion or property",
            patterns: ["assert", "propert(y|ies)", "\\bsva\\b", "monitor", "invariant", "checker"],
            hint: "What rule would you write down that the design must always obey?",
          },
          {
            id: "liveness",
            label: "The counter must always be able to return to zero (liveness)",
            patterns: [
              "wrap",
              "returns? to (zero|idle|reset|00)",
              "eventually",
              "liveness",
              "always (be able to )?(get|go|return)",
              "reach(es)? (idle|reset|zero|00)",
              "never (get )?stuck",
              "no (dead ?end|deadlock|trap)",
              "go(es)? back",
              "comes? back",
            ],
            hint: "Think about the state the counter should keep coming back to. What must always eventually happen?",
          },
          {
            id: "cover",
            label: "Cover the wrap-around",
            patterns: ["\\bcover", "coverage", "wrap[- ]?around"],
            required: false,
            hint: "How would you know the tests ever exercised the wrap-around?",
          },
        ],
      },
      hints: [
        "Think about a liveness property: something that must eventually happen.",
        "What should the counter always be able to do after it reaches 11?",
      ],
      onPass: ["Good: a liveness assertion that it can always get back to zero. Formal tools can prove that, or hand you the trapped states when it fails."],
      model:
        "I'd assert a liveness property: from any reachable state the counter must eventually return to zero (it wraps), so it can never get stuck. In simulation an assertion that after 11 with enable the next value is 00, plus a coverage point on the wrap-around transition, would flag it. Formal tools can prove the 'can always return to idle' property or show the trapped states directly.",
      teaches: "Write liveness assertions: the design can always get back to its idle state.",
      reviewChallengeId: "counter-trap",
    },
  ],
};
