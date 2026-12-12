import { getChallenge } from "@chip/challenges";
import type { Interview } from "../types";

// The state-machine step reuses the "unused state" level; its fix is derived from the level's own circuit.
const sequencerStart = getChallenge("unused-state")!.start;
const sequencerFixed = {
  ...sequencerStart,
  nodes: sequencerStart.nodes.map((n) => (n.id === "x" ? { ...n, type: "NOR" } : n)),
};

export const postSiliconInterview: Interview = {
  id: "post-silicon-hangs",
  title: "It hangs on some boards",
  role: "post-silicon",
  difficulty: 3,
  blurb: "A chip that passed simulation hangs on a few boards. Find out why, fix it, and prove your diagnosis.",
  intro: [
    "Hi, thanks for joining. Imagine you're in the lab on a bring-up team. A new chip passed every simulation, but on a few boards it hangs shortly after power-up.",
    "I'll walk you through the investigation. Think out loud, like you would with a colleague at the bench.",
  ],
  steps: [
    {
      id: "hypotheses",
      kind: "explain",
      say: [
        { action: "puts the chip's sequencer on the whiteboard, since that's one of the blocks that hangs" },
        "It passed simulation, but fails on some boards only. What are your first hypotheses?",
      ],
      board: [{ op: "replace", start: sequencerStart }],
      rubric: {
        concepts: [
          {
            id: "state",
            label: "Reset or a bad starting state",
            patterns: [
              "\\breset\\b",
              "initiali[sz]",
              "power[- ]?(up|on)",
              "unused state",
              "illegal state",
              "lock[- ]?up",
              "stuck state",
              "uninitiali[sz]ed",
              "\\bfsm\\b",
              "state machine",
            ],
            hint: "Think about the state the logic is in right after power-up. Does simulation start it the same way real silicon does?",
          },
          {
            id: "timing",
            label: "Timing or metastability",
            patterns: [
              "timing",
              "setup",
              "\\bhold\\b",
              "metastab",
              "clock domain",
              "\\bcdc\\b",
              "temperature",
              "voltage",
              "process",
              "margin",
              "critical path",
              "too slow",
            ],
            hint: "Think about things that depend on the physical chip: its speed, its voltage, its temperature.",
          },
          {
            id: "environment",
            label: "The board environment",
            patterns: ["power supply", "supply noise", "noise", "glitch", "jitter", "clock quality", "on the board", "signal integrity"],
            required: false,
            hint: "What about the board itself: its power, its clock, its reset line?",
          },
        ],
      },
      hints: [
        "Simulation assumes a clean start and ideal timing. What does real silicon do differently?",
        "A hang often means a stuck state or a marginal timing path. Which would you check first?",
      ],
      onPass: ["Good, you separated the state-and-reset side from the timing side. 'Hangs' makes me suspect a stuck state first, so let's look at that."],
      model:
        "It passed simulation but fails only on some boards, so I'd look at what simulation doesn't model. First, state and reset: flip-flops power up unknown, so a bad reset sequence or an unused state in a state machine can leave the design stuck. Second, timing: a marginal setup or hold path that fails on slower or hotter parts, or metastability at a clock-domain crossing. Third, the board environment: supply noise or a glitchy clock or reset on those boards. A 'hang' suggests a stuck state, so I'd start with reset and the state machines.",
      teaches: "Think beyond simulation: reset and bad states, timing and metastability, and the board environment.",
    },

    {
      id: "fix-lockup",
      kind: "build",
      say: [
        "On the bench you find the sequencer can land in state 11, which is never supposed to happen, and it never leaves. Fix the logic so it can always recover, without changing any legal move.",
      ],
      build: { challengeId: "unused-state" },
      solution: sequencerFixed,
      describe: {
        concepts: [
          {
            id: "state11",
            label: "State 11 is the problem",
            patterns: ["\\b11\\b", "unused state", "illegal state", "lock[- ]?up", "stuck"],
            hint: "Which state is the machine stuck in?",
          },
          {
            id: "recover",
            label: "Make it flow back into the normal sequence",
            patterns: [
              "recover",
              "go(es)? back",
              "return",
              "\\breset\\b",
              "escape",
              "\\bexit",
              "leads? (in)?to",
              "go(es)? (in)?to",
              "next state",
              "\\bnor\\b",
            ],
            hint: "Where should that unused state go next, so the machine gets back to normal operation?",
          },
        ],
      },
      hints: [
        "Which state is the machine stuck in? Is it one the design normally uses?",
        "Make that unused state flow back into the normal sequence.",
      ],
      onPass: ["Good. Unused states must recover: otherwise one glitch or a bad power-up can hang the chip until someone power-cycles it."],
      model:
        "State 11 is unused, but it can be entered at power-up or by noise, and it maps back to itself, so the machine locks up. I'd change the next-state logic so 11 goes into the legal loop (for example 11 goes to 10 and then to 00), without changing any legal transition.",
      teaches: "Unused states must recover into the legal sequence, or one glitch can hang the chip.",
      reviewChallengeId: "unused-state",
    },

    {
      id: "hot-and-low-voltage",
      kind: "explain",
      say: [
        "Good. A second problem: another set of boards only fails when the chip is hot or the supply voltage is low. Which timing check does that point to, and would slowing the clock help?",
      ],
      rubric: {
        concepts: [
          {
            id: "setup",
            label: "Setup violation on a slow path",
            patterns: [
              "\\bsetup\\b",
              "critical path",
              "slow(er)? (paths?|gates?|logic|silicon)",
              "max(imum)? delay",
              "too slow",
              "path (delay )?(is )?too long",
              "gates? (are|get|become) slower",
            ],
            hint: "When the chip is hot or the voltage is low, do gates get faster or slower? Which timing check is hurt by slow paths?",
          },
          {
            id: "slow-clock",
            label: "Yes: a slower clock gives the path more time",
            patterns: [
              "slow(er|ing)?( down)?( the)? clock",
              "lower(ing)?( the)? (clock )?(frequency|speed)",
              "reduc(e|ing)( the)? (clock )?(frequency|speed)",
              "longer (clock )?period",
              "increas(e|ing)( the)? (clock )?period",
              "drop(ping)?( the)? (clock )?(frequency|speed)",
            ],
            hint: "If a path is too slow for the clock period, what would a longer period do?",
          },
        ],
        misconceptions: [
          {
            id: "slow-clock-wont-help",
            patterns: [
              "(slow(er|ing)?|lower(ing)?)[^.;]{0,25}clock[^.;]{0,20}(won'?t|wouldn'?t|will not|would not|doesn'?t|does not|not) help",
            ],
            reply: "Think again: setup is checked against the clock period, so a longer period does give a slow path more time.",
          },
        ],
      },
      hints: [
        "Hot or low-voltage silicon is slower. Which of the two timing checks does a slow path break?",
        "Setup is checked against the next edge, so the clock period matters to it.",
      ],
      onPass: ["Right: slow silicon breaks setup, and because setup is measured against the clock period, slowing the clock buys it back. The real fix is a faster path, but that is your fastest workaround in the lab."],
      model:
        "Hot or low-voltage silicon is slower, so gates take longer and the slowest paths can miss setup time: this points to a setup violation on a critical path. Yes, slowing the clock helps, because a longer period gives the slow path more time, though it costs performance. The real fix is to speed up or restructure that path.",
      teaches: "Slow silicon causes setup failures, and a longer clock period gives paths more time.",
      reviewChallengeId: "fit-the-clock",
    },

    {
      id: "clock-crossing",
      kind: "explain",
      say: [
        "A third family of boards works for hours and then fails at random. It only happens in a block that receives a signal from a different clock domain. What's going on, and how do you fix it?",
      ],
      rubric: {
        concepts: [
          {
            id: "metastability",
            label: "Metastability",
            patterns: [
              "metastab",
              "meta-?stable",
              "unstable",
              "setup (and|or) hold",
              "sampled (while|as|when) (it )?(chang|transition)",
              "asynchronous (signal|input)",
            ],
            hint: "What happens to a flip-flop when its input changes right at the clock edge?",
          },
          {
            id: "synchronizer",
            label: "Synchronize the crossing",
            patterns: [
              "synchroni[sz]er",
              "two[- ]flop",
              "double[- ]flop",
              "2[- ]?(ff|flop)",
              "two flip[- ]?flops",
              "handshake",
              "async(hronous)? fifo",
              "gray[- ]?code",
              "clock[- ]domain crossing",
              "\\bcdc\\b",
            ],
            hint: "How do you give a signal that might be metastable time to settle before the rest of the logic uses it?",
          },
        ],
      },
      hints: [
        "The signal can change at any moment relative to the receiving clock. What can that do to the first flip-flop?",
        "The usual fix is a chain of flip-flops that gives the first one a whole clock period to settle.",
      ],
      onPass: ["That's the textbook answer: a signal crossing clock domains can go metastable, and you contain it with a synchronizer, or a handshake or async FIFO for multi-bit data."],
      model:
        "A signal crossing between unrelated clock domains can change right at the receiving flop's clock edge, violating setup and hold and driving it metastable: its output hovers between 0 and 1 for a while and can be read inconsistently, which causes rare, random failures. The fix is a proper clock-domain crossing: pass single-bit signals through a two-flop synchronizer so the first flop can settle, and use a handshake or an asynchronous FIFO with gray-coded pointers for multi-bit data.",
      teaches: "Clock-domain crossings cause metastability: use synchronizers, handshakes or async FIFOs.",
    },

    {
      id: "confirm-on-bench",
      kind: "explain",
      say: ["Before anyone changes the design: how would you confirm your diagnosis on the bench?"],
      rubric: {
        concepts: [
          {
            id: "observe",
            label: "Observe the failing state",
            patterns: [
              "scope",
              "oscilloscope",
              "logic analy[sz]er",
              "probe",
              "jtag",
              "\\bscan\\b",
              "debug (port|mode|interface)",
              "\\btrace\\b",
              "read (out|back)",
            ],
            hint: "How would you actually look at the state or the signals on a failing board?",
          },
          {
            id: "vary",
            label: "Vary one condition at a time",
            patterns: [
              "\\bvar(y|ying)\\b",
              "sweep",
              "shmoo",
              "change (the )?(voltage|temperature|frequency|clock)",
              "(voltage|temperature|frequency) (sweep|corner)",
              "one (thing|variable|condition|parameter) at a time",
              "reproduc",
            ],
            hint: "How would you tell a timing problem from a reset or state problem?",
          },
        ],
      },
      hints: [
        "First get the failure to happen on demand, then look at what state the chip is in when it does.",
        "Change one condition at a time (voltage, temperature, clock) and see which one moves the failure.",
      ],
      onPass: ["Exactly: reproduce it, observe the state, then vary one condition at a time. That separates a timing problem from a reset or state problem before anyone touches the design."],
      model:
        "I'd reproduce the failure on a failing board and observe the state: probe or scan out the state machine and the reset with a scope, a logic analyser, or the chip's debug and JTAG interface. Then I'd vary one condition at a time (a shmoo of voltage, temperature and clock frequency) to see which one moves the failure, which separates a timing problem from a reset or state problem.",
      teaches: "Confirm a diagnosis by reproducing, observing the state, and varying one condition at a time.",
    },
  ],
};
