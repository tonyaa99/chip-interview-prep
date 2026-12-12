import type { Challenge } from "@chip/challenges";
import { board, circuitOf, part, wire } from "../helpers";
import type { Interview } from "../types";

// ---- Circuits on the whiteboard --------------------------------------------------------------

/** Step 1: a latch and a flip-flop wired to the same data and clock, so the difference can be seen. */
const latchVsFlop = board(
  [
    part("D", "INPUT", 40, 40, { value: 0 }),
    part("CLK", "CLOCK", 40, 200, { value: 0 }),
    part("L", "DLATCH", 240, 30),
    part("F", "DFF", 240, 160),
    part("QL", "OUTPUT", 440, 40),
    part("QF", "OUTPUT", 440, 170),
  ],
  [
    wire("D", "y", "L", "d"), wire("CLK", "y", "L", "en"),
    wire("D", "y", "F", "d"), wire("CLK", "y", "F", "clk"),
    wire("L", "q", "QL", "a"), wire("F", "q", "QF", "a"),
  ],
);

/** Step 2: a flip-flop with its clock and reset wired. D is left for the player. */
const toggleStart = board(
  [
    part("CLK", "CLOCK", 40, 60, { value: 0 }),
    part("RST", "INPUT", 40, 200, { value: 0 }),
    part("F0", "DFF", 240, 60),
    part("Q0", "OUTPUT", 440, 70),
  ],
  [wire("CLK", "y", "F0", "clk"), wire("RST", "y", "F0", "rst"), wire("F0", "q", "Q0", "a")],
);

/** Step 2 solved: D = NOT Q. */
const toggleSolution = board(
  [...toggleStart.nodes, part("n", "NOT", 240, 240)],
  [...toggleStart.edges, wire("F0", "q", "n", "a"), wire("n", "y", "F0", "d")],
);

/** What the interviewer adds in step 4: an enable, a second flip-flop and its output. */
const counterAdditions = {
  nodes: [part("E", "INPUT", 40, 330, { value: 0 }), part("F1", "DFF", 240, 280), part("Q1", "OUTPUT", 440, 290)],
  edges: [wire("CLK", "y", "F1", "clk"), wire("RST", "y", "F1", "rst"), wire("F1", "q", "Q1", "a")],
};

/** Step 4 as it starts for a fresh board (used by the grader for the supplied parts). */
const counterStart = board(
  [...toggleStart.nodes, ...counterAdditions.nodes],
  [...toggleStart.edges, ...counterAdditions.edges],
);

/** Step 4 solved: bit 0 toggles on E, bit 1 toggles on the carry (F0 and E). */
const counterSolution = board(
  [
    part("CLK", "CLOCK", 40, 40, { value: 0 }),
    part("RST", "INPUT", 40, 160, { value: 0 }),
    part("E", "INPUT", 40, 290, { value: 0 }),
    part("x0", "XOR", 200, 30),
    part("a0", "AND", 200, 170),
    part("x1", "XOR", 200, 290),
    part("F0", "DFF", 380, 50),
    part("F1", "DFF", 380, 250),
    part("Q0", "OUTPUT", 540, 60),
    part("Q1", "OUTPUT", 540, 260),
  ],
  [
    wire("CLK", "y", "F0", "clk"), wire("CLK", "y", "F1", "clk"),
    wire("RST", "y", "F0", "rst"), wire("RST", "y", "F1", "rst"),
    wire("F0", "q", "x0", "a"), wire("E", "y", "x0", "b"), wire("x0", "y", "F0", "d"),
    wire("F0", "q", "a0", "a"), wire("E", "y", "a0", "b"),
    wire("F1", "q", "x1", "a"), wire("a0", "y", "x1", "b"), wire("x1", "y", "F1", "d"),
    wire("F0", "q", "Q0", "a"), wire("F1", "q", "Q1", "a"),
  ],
);

// ---- Build specs (graded by the same grader as the challenge levels) ---------------------------

const toggleSpec: Challenge = {
  id: "int-toggle",
  title: "Toggle flip-flop",
  kind: "implement",
  roles: ["logic-design"],
  difficulty: 1,
  prompt: "Make the flip-flop's output flip on every rising clock edge.",
  start: toggleStart,
  goal: { kind: "equivalentNextState", reference: circuitOf(toggleSolution) },
  allowedTypes: ["NOT"],
  maxGates: 1,
  par: 1,
  hints: [],
};

const counterSpec: Challenge = {
  id: "int-counter",
  title: "2-bit counter with enable",
  kind: "implement",
  roles: ["logic-design"],
  difficulty: 2,
  prompt: "Count 00, 01, 10, 11 and wrap, advancing only on clock edges where E is high.",
  start: counterStart,
  goal: { kind: "equivalentNextState", reference: circuitOf(counterSolution) },
  allowedTypes: ["AND", "OR", "XOR", "NOT"],
  maxGates: 4,
  par: 3,
  hints: [],
};

// ---- The interview -----------------------------------------------------------------------------

export const logicDesignInterview: Interview = {
  id: "logic-design-counter",
  title: "From a toggle to a counter",
  role: "logic-design",
  difficulty: 2,
  blurb: "A flip-flop warm-up that grows into a counter, then into what goes wrong at power-up.",
  intro: [
    "Hi, thanks for coming in. I'll ask you a few questions about sequential logic, and I'll use the whiteboard to change things as we go.",
    "Think out loud. If you get stuck I can give you a nudge.",
  ],
  steps: [
    {
      id: "latch-vs-flop",
      kind: "explain",
      say: [
        { action: "draws a latch and a flip-flop on the whiteboard, with the same data input and the same clock" },
        "Let's warm up. Toggle D and step the clock to see how the two behave. What's the difference between a latch and a flip-flop?",
      ],
      board: [{ op: "replace", start: latchVsFlop }],
      rubric: {
        concepts: [
          {
            id: "edge",
            label: "The flip-flop samples on a clock edge",
            patterns: ["\\bedges?\\b", "\\brising\\b", "\\bfalling\\b", "clock transition", "\\binstant\\b"],
            hint: "Think about WHEN a flip-flop looks at its input: for a whole stretch of time, or at one instant?",
          },
          {
            id: "level",
            label: "The latch is level-sensitive (transparent)",
            patterns: [
              "\\blevels?\\b",
              "transparent",
              "follows? (the )?(input|d)\\b",
              "(while|as long as|when) (the )?(enable|clock|gate|en)\\b[^.]{0,25}(high|1|active|asserted|on)\\b",
            ],
            hint: "A latch has an enable. What does Q do for as long as the enable is high?",
          },
        ],
        misconceptions: [
          {
            id: "same",
            patterns: ["\\bsame thing\\b", "\\bno (real )?difference\\b", "\\bthey are the same\\b", "\\bidentical\\b"],
            reply: "They really aren't the same. One captures its input at an instant, the other follows it for a whole window. Which is which?",
          },
          {
            id: "swapped",
            patterns: [
              "\\blatch(es)?\\b[^.;,]{0,25}\\b(is|are)\\s+(rising[- ]|falling[- ])?edge[- ]?(triggered|sensitive)",
              "\\bflip[- ]?flops?\\b[^.;,]{0,25}\\b(is|are)\\s+(level|transparent)",
            ],
            reply: "I think you've got those the wrong way round. Which of the two only looks at its input at the clock edge?",
          },
        ],
      },
      hints: [
        "Look at the two outputs when D changes while the clock is high. Do they react the same way?",
        "A latch has an enable. What happens to Q for as long as the enable is high?",
      ],
      onPass: ["Exactly. Edge-triggered flip-flops are the building block of synchronous design, so that distinction comes up everywhere."],
      model:
        "A latch is level-sensitive: while its enable is high it is transparent and Q follows D, then it holds when the enable goes low. A flip-flop is edge-triggered: it samples D only at the clock edge (for example the rising edge) and holds that value the rest of the time. A flip-flop is usually built from two latches back to back (master-slave).",
      teaches: "A latch is level-sensitive and transparent; a flip-flop is edge-triggered.",
    },

    {
      id: "toggle",
      kind: "build",
      say: [
        { action: "clears the board and leaves a clock, a reset switch and a single D flip-flop" },
        "Good. Now let's build something. Make this flip-flop toggle: its output Q should flip on every rising clock edge. Pulse RST first so it starts from a known value.",
      ],
      build: { spec: toggleSpec },
      board: [{ op: "replace", start: toggleStart }],
      solution: toggleSolution,
      describe: {
        concepts: [
          {
            id: "invert",
            label: "Invert the output",
            patterns: ["\\bnot\\b", "invert", "complement", "opposite", "negat"],
            hint: "What should D be if you want Q to flip every time?",
          },
          {
            id: "feedback",
            label: "Feed it back to D",
            patterns: [
              "\\bfeed",
              "fed back",
              "back (in)?to",
              "connect",
              "\\bloop",
              "\\bwire",
              "\\bd (input|pin)\\b",
              "to d\\b",
              "between q and d",
              "d\\s*=\\s*(not|!|~)",
              "q (to|into|back to) d\\b",
            ],
            hint: "Where does that inverted value need to go?",
          },
        ],
      },
      hints: [
        "A flip-flop copies D to Q at the edge. What should D be if you want Q to flip?",
        "Feed the inverted Q back into D.",
      ],
      onPass: ["That's the classic toggle: D is always NOT Q, so every edge flips it."],
      model:
        "Put one NOT gate between Q and D, so D = NOT Q. On every rising clock edge the flip-flop captures the inverse of its current output, so Q toggles.",
      teaches: "Feedback through a flip-flop: D = NOT Q makes a toggle.",
    },

    {
      id: "toggle-rate",
      kind: "explain",
      say: ["Run the clock for a few cycles and watch Q. How does the frequency of Q compare with the clock, and why?"],
      rubric: {
        concepts: [
          {
            id: "half",
            label: "Q runs at half the clock frequency",
            patterns: [
              "\\bhalf\\b",
              "divide[sd]?[- ]?(by)?[- ]?(2|two)\\b",
              "÷ ?2",
              "/ ?2\\b",
              "1/2",
              "twice (as )?(slow|long)",
              "every (other|second)",
              "two (clock )?(cycles|periods|edges)",
              "frequency (is )?(halved|cut)",
              "slower by (a factor of )?(2|two)",
            ],
            hint: "Count how many clock edges go by before Q is back where it started.",
          },
          {
            id: "every-edge",
            label: "It flips on every edge",
            patterns: ["\\bevery (rising )?edge\\b", "\\beach (rising )?edge\\b", "toggles?", "flips?", "one (rising )?edge (per|each)"],
            required: false,
            hint: "Why does it take that long? Think about what happens on each edge.",
          },
        ],
        misconceptions: [
          {
            id: "same-or-double",
            patterns: [
              "\\bsame (frequency|speed|rate)\\b",
              "\\bas fast as the clock\\b",
              "\\b(double|twice)( the)? (frequency|speed|rate)\\b",
            ],
            reply: "Watch the waveform again: how many clock edges go by before Q is back where it started?",
          },
        ],
      },
      hints: [
        "Q flips on a rising edge. How many rising edges does it take to go high and then low again?",
        "A full cycle of Q needs two rising clock edges.",
      ],
      onPass: ["Right, it's a divide-by-two. Chain a few of these and you've got a binary counter, which is where we're going."],
      model:
        "Q changes only on rising clock edges and flips each time, so it takes two clock cycles for Q to go high and low again. Q's frequency is half the clock frequency: it's a divide-by-2.",
      teaches: "A toggle flip-flop divides the clock frequency by two.",
    },

    {
      id: "counter",
      kind: "build",
      say: [
        "That's a divider. But I need a proper 2-bit counter: it should count 00, 01, 10, 11 and wrap around, advancing only on clock edges where an enable E is high.",
        { action: "adds an enable switch E, a second flip-flop F1 with its output Q1, and a reset wire for F1" },
        "Change your circuit so it does that.",
      ],
      build: { spec: counterSpec },
      board: [{ op: "add", ...counterAdditions }],
      solution: counterSolution,
      describe: {
        concepts: [
          {
            id: "toggle",
            label: "Bit 0 toggles when enabled",
            patterns: ["\\bxor\\b", "toggl", "\\bflips?\\b"],
            hint: "Bit 0 should flip whenever E is high. Which gate flips a bit when its other input is 1?",
          },
          {
            id: "carry",
            label: "Bit 1 toggles on the carry",
            patterns: ["\\band\\b", "carry", "\\bboth\\b", "lower bit"],
            hint: "When should bit 1 flip? Only when bit 0 is already 1 and E is high.",
          },
        ],
      },
      hints: [
        "Bit 0 should flip whenever E is high. Which gate flips a bit when its other input is 1?",
        "Bit 1 should flip only when bit 0 is 1 and E is high.",
        "D0 = Q0 XOR E, and D1 = Q1 XOR (Q0 AND E).",
      ],
      onPass: ["Good. Bit 0 toggles on E, and bit 1 toggles on the carry from bit 0. That's exactly how a binary counter works."],
      model:
        "Bit 0: D0 = Q0 XOR E, so it flips whenever E is high. Bit 1: D1 = Q1 XOR (Q0 AND E), so it flips only when bit 0 is 1 and E is high (that's the carry). Three gates in total: XOR, AND, XOR.",
      teaches: "Counter logic: each bit toggles when every lower bit is 1 and the enable is high.",
      reviewChallengeId: "counter-trap",
    },

    {
      id: "power-up",
      kind: "explain",
      say: [
        "It passes simulation. But on a few boards, right after power-up, the counter shows garbage or seems stuck. What do you suspect, and what does it tell you about the design?",
      ],
      rubric: {
        concepts: [
          {
            id: "reset",
            label: "Reset / initialisation",
            patterns: ["\\breset\\b", "initiali[sz]", "known (state|value)", "power[- ]?(up|on)", "\\bboot"],
            hint: "What value do the flip-flops hold the moment power comes on?",
          },
          {
            id: "unknown",
            label: "Flip-flops power up in an unknown state",
            patterns: [
              "unknown",
              "\\bx\\b",
              "random",
              "undefined",
              "arbitrary",
              "uninitiali[sz]ed",
              "indeterminate",
              "either (0|1|zero|one)",
              "(0|zero) or (1|one)",
              "metastab",
            ],
            hint: "Are flip-flops guaranteed to start at 0? What does the X in the simulator stand for?",
          },
          {
            id: "illegal",
            label: "Illegal or unused states",
            patterns: ["illegal state", "unused state", "lock[- ]?up", "dead[- ]?(end|lock)"],
            required: false,
            hint: "What if the machine powers up in a state the design never expects?",
          },
        ],
        misconceptions: [
          {
            id: "starts-at-zero",
            patterns: ["\\balways (start|power up|come up)\\b[^.;]{0,20}\\b(0|zero)\\b"],
            reply: "Real flip-flops don't wake up at zero. They can power up as either value, and that is exactly the problem.",
          },
        ],
      },
      hints: [
        "Think about what value a flip-flop holds the instant power is applied.",
        "Is it guaranteed to be 0? That's what the X means in the simulator.",
      ],
      onPass: [
        "Yes. Never rely on power-up values: if a state matters, reset it. The simulator shows unknown flops as X for exactly that reason.",
      ],
      model:
        "In simulation the state is whatever you set, but real flip-flops power up in an arbitrary, unknown state (0 or 1). If reset isn't asserted properly at power-up, the counter can start anywhere, and on some boards it starts in a state the design never expected, so it misbehaves. I'd check that reset really is asserted and released correctly at power-up, and that every state element is initialised.",
      teaches: "Flip-flops power up in an unknown state, so a design needs an explicit reset.",
      reviewChallengeId: "unused-state",
    },

    {
      id: "reset-style",
      kind: "explain",
      say: [
        "Last question. Your design has a reset. Would you make it asynchronous or synchronous, and what are the trade-offs?",
      ],
      rubric: {
        concepts: [
          {
            id: "async",
            label: "Asynchronous reset acts immediately, without the clock",
            patterns: [
              "\\basync",
              "immediately",
              "without (waiting for )?(the )?clock",
              "regardless of (the )?clock",
              "doesn't need (a )?clock",
              "independent of (the )?clock",
            ],
            hint: "Think about whether the reset needs the clock to be running to take effect.",
          },
          {
            id: "sync",
            label: "Synchronous reset acts only on a clock edge",
            patterns: [
              "\\bsync(hronous)?\\b",
              "on (the|a) (next )?(clock )?edge",
              "(?<!not )(?<!n't )needs? (a )?(running )?clock", // "doesn't need a clock" describes async, not sync
              "only (at|on) (the )?clock",
              "with the clock",
              "waits? for (the )?clock",
            ],
            hint: "What happens if the reset only takes effect on a clock edge?",
          },
          {
            id: "release",
            label: "Reset release must be synchronized",
            patterns: [
              "de-?assert",
              "release",
              "recovery",
              "removal",
              "synchroni[sz]er",
              "synchroni[sz]e (the )?(release|de-?assertion)",
              "glitch",
            ],
            required: false,
            hint: "What can go wrong at the moment the reset is released?",
          },
        ],
      },
      hints: [
        "Compare what each kind needs: does one of them need a running clock?",
        "One acts immediately; the other only on a clock edge. Each has a catch when the reset is released or glitches.",
      ],
      onPass: [
        "That's the trade-off: asynchronous is immediate but its release must be synchronized, synchronous is clean for timing but needs a clock. Many designs assert asynchronously and release synchronously.",
      ],
      model:
        "An asynchronous reset forces the flip-flops immediately, regardless of the clock, which is good for reaching a known state at power-up before the clock is even running. But its release must be synchronized to the clock (recovery and removal timing), or flops can leave reset at different times, and a glitch on the line can reset the design by accident. A synchronous reset only takes effect on a clock edge, so it needs a running clock and adds logic to the data path, but the clock filters glitches and timing analysis is simpler. A common compromise is asynchronous assertion with synchronized release.",
      teaches: "Async vs sync reset: immediate but glitch-prone and needs a synchronized release, versus clean but needs a clock.",
    },
  ],
};
