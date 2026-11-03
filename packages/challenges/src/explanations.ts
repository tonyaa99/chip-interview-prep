import type { ExplanationSection } from "./types";

/**
 * Worked explanations, keyed by challenge id. Notation: X' is NOT X, X·Y is AND,
 * X + Y is OR, X⊕Y is XOR. These are spoilers: the UI hides them until asked.
 */
export const explanations: Record<string, ExplanationSection[]> = {
  "xor-from-nand": [
    {
      title: "Target",
      body:
        "XOR is 1 when the inputs differ:  A⊕B = A·B' + A'·B.\n" +
        "NAND(x, y) = (x·y)'. We need to reach the XOR function using only that one operation.",
    },
    {
      title: "Method 1: derive it with Boolean algebra",
      body:
        "Let n1 = NAND(A, B) = (A·B)'. By De Morgan, n1 = A' + B'.\n\n" +
        "Now AND n1 with each input:\n" +
        "  A·n1 = A·(A' + B') = A·A' + A·B' = 0 + A·B' = A·B'\n" +
        "  B·n1 = B·(A' + B') = A'·B\n\n" +
        "These are exactly the two terms of XOR, so A⊕B = A·n1 + B·n1.\n\n" +
        "Next, build that OR out of NANDs. Define\n" +
        "  n2 = NAND(A, n1) = (A·n1)'\n" +
        "  n3 = NAND(B, n1) = (B·n1)'\n" +
        "and note that NAND of two inverted terms is an OR (De Morgan):\n" +
        "  NAND(n2, n3) = (n2·n3)' = ((A·n1)'·(B·n1)')' = A·n1 + B·n1 = A⊕B  ✓",
    },
    {
      title: "Method 2: the brute-force route (and why it is worse)",
      body:
        "Every gate converts to NANDs: NOT x = NAND(x, x) (1 gate), AND = NAND + NOT (2 gates), OR = three NANDs.\n" +
        "Converting A·B' + A'·B directly: 2 NOTs + 2 ANDs + 1 OR = 2 + 4 + 3 = 9 NANDs.\n" +
        "The algebra above is better because n1 is shared by both terms: 4 NANDs total.",
    },
    {
      title: "Check with a truth table",
      mono: true,
      body:
        " A B | n1=(AB)' | n2=(A·n1)' | n3=(B·n1)' | Y=NAND(n2,n3)\n" +
        " 0 0 |    1     |     1      |     1      |      0\n" +
        " 0 1 |    1     |     1      |     0      |      1\n" +
        " 1 0 |    1     |     0      |     1      |      1\n" +
        " 1 1 |    0     |     1      |     1      |      0",
    },
    {
      title: "Takeaway",
      body:
        "NAND (and NOR) are universal: any logic function can be built from one of them, which is why standard-cell libraries and CMOS (NAND = 4 transistors) lean on them. " +
        "Reusing a shared sub-term (n1) is the main way to cut gate count.",
    },
  ],

  absorption: [
    {
      title: "Algebraic simplification",
      body:
        "Y = A·B + A·B·C\n" +
        "  = A·B·(1 + C)      factor out the common term A·B\n" +
        "  = A·B·1            because 1 + C = 1 (anything OR 1 is 1)\n" +
        "  = A·B\n\n" +
        "This is the absorption law:  X + X·Z = X  (here X = A·B and Z = C).",
    },
    {
      title: "Plain-logic argument",
      body:
        "Case A·B = 1: the first term is already 1, so Y = 1 whatever C is.\n" +
        "Case A·B = 0: both terms contain A·B, so both are 0 and Y = 0.\n" +
        "In both cases Y = A·B, and C never matters.",
    },
    {
      title: "Karnaugh map",
      mono: true,
      body:
        "          BC\n" +
        "        00 01 11 10\n" +
        "  A=0 |  0  0  0  0\n" +
        "  A=1 |  0  0  1  1\n\n" +
        "The only 1s are A=1, B=1 with C = 0 or 1. One group of two cells covers both,\n" +
        "and C changes inside the group, so it drops out: Y = A·B.",
    },
    {
      title: "Takeaway",
      body:
        "Three gates became one: less area, less power and a shorter path. Logic synthesis tools do this kind of reduction automatically, " +
        "but redundant logic left in hand-written RTL is still a classic interview question.",
    },
  ],

  "fix-half-adder": [
    {
      title: "What a half adder must do",
      body:
        "It adds two bits. 1 + 1 = 10 in binary, so the result needs a sum bit and a carry bit:\n" +
        "  SUM = A⊕B   (1 when exactly one input is 1)\n" +
        "  CARRY = A·B (1 only when both are 1)",
    },
    {
      title: "Debug by comparing against the truth table",
      mono: true,
      body:
        " A B | expected SUM CARRY | this circuit: CARRY (OR gate)\n" +
        " 0 0 |          0    0    |   0\n" +
        " 0 1 |          1    0    |   1   <- wrong\n" +
        " 1 0 |          1    0    |   1   <- wrong\n" +
        " 1 1 |          0    1    |   1",
    },
    {
      title: "Reasoning to the fault",
      body:
        "1. SUM matches on every row, so the XOR and its wiring are fine. Judge each output separately to shrink the search.\n" +
        "2. CARRY is wrong only on the rows where exactly one input is 1.\n" +
        "3. AND and OR differ exactly on those rows (OR gives 1, AND gives 0), and agree on 00 and 11.\n" +
        "4. So the gate is the right shape but the wrong function: replace the OR with an AND.",
    },
    {
      title: "Takeaway",
      body:
        "In bring-up and verification, find the smallest set of failing input patterns, then ask which gate behaves differently on exactly those patterns. " +
        "Here the failing patterns (01, 10) are the ones where AND and OR disagree. Also useful to remember: in a larger adder, A·B is the 'generate' term and A⊕B is the 'propagate' term.",
    },
  ],

  "floating-mux": [
    {
      title: "What the mux should compute",
      body: "Y = S'·A + S·B   (S = 0 picks A, S = 1 picks B)",
    },
    {
      title: "Why the bug only sometimes shows",
      mono: true,
      body:
        " S | selected input | Y with D1 floating\n" +
        " 0 | D0 = A         | A        (looks fine)\n" +
        " 1 | D1 = nothing   | X        (unknown)\n\n" +
        "An unconnected input has no driver, so it reads as unknown (X, or Z at the pin, which a gate input treats as X).\n" +
        "With S = 0 the floating pin is never selected, so the bug is invisible. Flip S to 1 and the output is X.",
    },
    {
      title: "In gate form",
      body:
        "With S = 1: Y = S'·A + S·D1 = 0·A + 1·X = 0 + X = X.\n" +
        "The unknown does not vanish because nothing forces the result: OR with a 0 passes the X straight through. " +
        "(An X is only hidden when a controlling value is present: 0 on an AND, or 1 on an OR.)",
    },
    {
      title: "Fix",
      body: "Connect B to D1. Then S = 0 gives A and S = 1 gives B for every A and B.",
    },
    {
      title: "Takeaway (verification)",
      body:
        "This bug passes any test that never sets S = 1. Directed tests must cover every select value, and a lint or simulation check for unconnected inputs and X on outputs catches it early. " +
        "In real silicon a floating input is worse: it can float to either value, oscillate, or draw extra current.",
    },
  ],

  majority3: [
    {
      title: "Truth table and minterms",
      mono: true,
      body:
        " A B C | Y\n" +
        " 0 0 0 | 0\n" +
        " 0 0 1 | 0\n" +
        " 0 1 0 | 0\n" +
        " 0 1 1 | 1   minterm 3\n" +
        " 1 0 0 | 0\n" +
        " 1 0 1 | 1   minterm 5\n" +
        " 1 1 0 | 1   minterm 6\n" +
        " 1 1 1 | 1   minterm 7",
    },
    {
      title: "Karnaugh map",
      mono: true,
      body:
        "          BC\n" +
        "        00 01 11 10\n" +
        "  A=0 |  0  0  1  0\n" +
        "  A=1 |  0  1  1  1\n\n" +
        "Three groups of two cover all the 1s:\n" +
        "  A=1, BC=11/10  ->  A·B\n" +
        "  A=1, BC=01/11  ->  A·C\n" +
        "  A=0/1, BC=11   ->  B·C\n" +
        "Minimal sum of products: Y = A·B + A·C + B·C",
    },
    {
      title: "Cost of the sum of products: 5 gates",
      body: "Three AND gates (A·B, A·C, B·C) plus two 2-input ORs to combine three terms = 5 gates.",
    },
    {
      title: "Better: factor out a common input (4 gates)",
      body:
        "Y = A·B + A·C + B·C = A·B + C·(A + B)\n\n" +
        "  g1 = A·B\n" +
        "  g2 = A + B\n" +
        "  g3 = C·g2\n" +
        "  Y  = g1 + g3\n\n" +
        "Why it works: if A and B are both 1, g1 makes Y = 1. If exactly one of them is 1, g2 = 1 and C decides. If neither is 1, both g1 and g3 are 0.\n" +
        "K-maps give the minimum number of product terms, not the minimum gates. Factoring (multi-level logic) can beat the two-level form.",
    },
    {
      title: "Another view: the XOR form",
      body:
        "Y = A·B + C·(A⊕B).  If A⊕B = 1 exactly one of A, B is 1, so the majority equals C. If A = B the majority equals A, which is A·B.\n" +
        "This is the carry-out of a full adder, and it reuses the A⊕B that the sum already needs.",
    },
  ],

  "full-adder": [
    {
      title: "What it computes",
      body:
        "Add three bits A + B + CIN. The total t is 0 to 3. SUM = t mod 2 (the low bit) and COUT = t div 2 (1 when t is 2 or 3).",
    },
    {
      title: "Truth table",
      mono: true,
      body:
        " A B CIN | t | COUT SUM\n" +
        " 0 0  0  | 0 |  0    0\n" +
        " 0 0  1  | 1 |  0    1\n" +
        " 0 1  0  | 1 |  0    1\n" +
        " 0 1  1  | 2 |  1    0\n" +
        " 1 0  0  | 1 |  0    1\n" +
        " 1 0  1  | 2 |  1    0\n" +
        " 1 1  0  | 2 |  1    0\n" +
        " 1 1  1  | 3 |  1    1",
    },
    {
      title: "SUM = parity",
      body:
        "SUM is 1 when an odd number of inputs are 1, which is exactly the XOR of all three:\n" +
        "  SUM = A⊕B⊕CIN  = (A⊕B)⊕CIN\n" +
        "(XOR is associative, so two 2-input XOR gates in a row do it.)",
    },
    {
      title: "COUT = majority",
      body:
        "COUT is 1 when at least two inputs are 1:  COUT = A·B + A·CIN + B·CIN.\n" +
        "Using the same factoring as the majority-gate level:\n" +
        "  COUT = A·B + CIN·(A⊕B)\n" +
        "Reuse x1 = A⊕B from the sum.",
    },
    {
      title: "Built from two half adders (5 gates)",
      mono: true,
      body:
        "  x1 = A ⊕ B        a1 = A · B        <- half adder #1\n" +
        "  SUM  = x1 ⊕ CIN   a2 = x1 · CIN     <- half adder #2\n" +
        "  COUT = a1 + a2\n\n" +
        "The two carries a1 and a2 can never both be 1 (if A·B = 1 then A⊕B = 0), so a plain OR is correct.\n" +
        "Total: 2 XOR + 2 AND + 1 OR = 5 gates.",
    },
    {
      title: "Alternative: use a mux (not allowed here)",
      body:
        "COUT = (A⊕B) ? CIN : A.  When A⊕B = 1 the inputs differ so the carry is decided by CIN. When A⊕B = 0 the inputs are equal, so the carry equals A (both 0 gives 0, both 1 gives 1).\n" +
        "That is 2 XOR + 1 MUX2. Mux-based carry logic is common in real adders, but a mux is larger than a simple gate, so this level fixes the allowed parts and keeps the comparison fair.",
    },
    {
      title: "Takeaway",
      body:
        "Chain n of these (COUT into the next CIN) to make an n-bit ripple-carry adder. The carry path is the critical path, which is why faster adders (carry-lookahead, carry-select) exist.",
    },
  ],

  mux4: [
    {
      title: "What a 4:1 mux computes",
      mono: true,
      body:
        " S1 S0 | Y\n" +
        "  0  0 | D0\n" +
        "  0  1 | D1\n" +
        "  1  0 | D2\n" +
        "  1  1 | D3\n\n" +
        "Y = S1'·S0'·D0 + S1'·S0·D1 + S1·S0'·D2 + S1·S0·D3",
    },
    {
      title: "Shannon expansion: one select bit at a time",
      body:
        "Any function can be split on a variable:  f = S0'·f(S0=0) + S0·f(S0=1).\n" +
        "That is exactly what a 2:1 mux does: it picks between its two data inputs according to its select. So splitting Y on S0 gives\n" +
        "  Y(S1 = 0) = S0 ? D1 : D0\n" +
        "  Y(S1 = 1) = S0 ? D3 : D2\n" +
        "and then splitting on S1 picks between those two results:\n" +
        "  m0 = MUX(S0; D0, D1)\n" +
        "  m1 = MUX(S0; D2, D3)\n" +
        "  Y  = MUX(S1; m0, m1)",
    },
    {
      title: "Why 3 muxes is the minimum",
      body:
        "Each 2:1 mux merges two signals into one, reducing the signal count by exactly 1. We start with 4 data signals and need 1 output, so we need at least 4 - 1 = 3 muxes.\n" +
        "In general a 2^n : 1 mux needs 2^n - 1 two-input muxes (a binary tree of depth n).",
    },
    {
      title: "Alternative order",
      body:
        "You can split on S1 first instead: m0 = MUX(S1; D0, D2), m1 = MUX(S1; D1, D3), Y = MUX(S0; m0, m1). It computes the same function with the same 3 muxes. Both have depth 2.",
    },
  ],

  "balance-tree": [
    {
      title: "Associativity lets us regroup",
      body:
        "AND is associative and commutative, so the grouping of Y = A·B·C·D can change without changing the result:\n" +
        "  ((A·B)·C)·D  =  (A·B)·(C·D)",
    },
    {
      title: "Compare the two shapes",
      mono: true,
      body:
        "  Chain:  Y = ((A·B)·C)·D     A and B pass through 3 gates\n" +
        "  Tree:   Y = (A·B)·(C·D)     every input passes through 2 gates\n\n" +
        "  Longest path:  chain 3 gates,  tree 2 gates\n" +
        "  Gate count:    chain 3,        tree 3  (same)",
    },
    {
      title: "Why 2 is the best possible depth",
      body:
        "A 2-input gate combines at most 2 signals per level, so after d levels at most 2^d inputs can influence the output.\n" +
        "For 4 inputs: 2^d >= 4, so d >= log2(4) = 2. The balanced tree reaches this bound.\n" +
        "In general an n-input associative function needs depth ceil(log2 n) with a tree, versus n - 1 for a chain. Gate count is n - 1 either way.",
    },
    {
      title: "Why it matters (timing)",
      body:
        "The clock period is limited by the slowest path. If each gate takes t_g, the chain's worst path is about 3·t_g and the tree's is 2·t_g, a 33% reduction with no extra area.",
    },
    {
      title: "Catch: unequal arrival times",
      body:
        "Balancing assumes all inputs arrive together. If one input (say D) arrives late, the best structure puts that signal at the last gate (closest to the output) and combines the early signals first. " +
        "That is how timing-driven synthesis restructures logic.",
    },
  ],

  "static-hazard": [
    {
      title: "The function is right, the timing is not",
      body:
        "Y = A·B + A'·C. With B = C = 1 the function says Y = A + A' = 1 no matter what A does, so Y should never move. " +
        "But the logic on the two sides of the OR is not equally fast: the A' term has to go through the inverter first.",
    },
    {
      title: "Trace it: A falls at t = 0, every gate takes 1",
      mono: true,
      body:
        "  time     before   t=0   t=1   t=2   t=3\n" +
        "  A          1       0     0     0     0\n" +
        "  A' (n)     0       0     1     1     1\n" +
        "  g1 = A·B   1       1     0     0     0     <- falls at t=1\n" +
        "  g2 = A'·C  0       0     0     1     1     <- rises at t=2 (inverter + AND)\n" +
        "  Y          1       1     1     0     1     <- GLITCH\n\n" +
        "At t=1 both product terms are 0, so the OR sees (0, 0) and schedules Y = 0. By the time g2 rises at t=2, Y has already fallen. " +
        "Y drops to 0 for one time unit and recovers at t=3. This is a static-1 hazard: the output should stay at 1 but pulses to 0.",
    },
    {
      title: "Why it happens: the Karnaugh map",
      mono: true,
      body:
        "          BC\n" +
        "        00 01 11 10\n" +
        "  A=0 |  0  1  1  0      <- A'·C covers (A=0, BC=01 and 11)\n" +
        "  A=1 |  0  0  1  1      <- A·B  covers (A=1, BC=11 and 10)\n\n" +
        "The two groups touch at BC = 11, but no single group contains both (A=0,BC=11) and (A=1,BC=11).\n" +
        "Flipping A while B = C = 1 steps from one group to the other, and for an instant neither product term is active.\n" +
        "General rule: a two-level AND-OR circuit has a static-1 hazard for every pair of adjacent 1-cells that no single product term covers.",
    },
    {
      title: "The fix: add the consensus term",
      body:
        "Add a product term that covers the gap: B·C.\n" +
        "  Y = A·B + A'·C + B·C\n\n" +
        "It does not change the function. By the consensus theorem, X·Y + X'·Z + Y·Z = X·Y + X'·Z. Proof: B·C = B·C·(A + A') = A·B·C + A'·B·C, and A·B·C is already covered by A·B, " +
        "A'·B·C by A'·C. So the new term is logically redundant.\n\n" +
        "But it is exactly the term that stays 1 while A flips (B = C = 1), so the final OR always has one steady 1 on its inputs and the output cannot dip.",
    },
    {
      title: "A tempting shortcut that fails: product of sums",
      body:
        "The same function can be written Y = (A + C)·(A' + B). It uses only 4 gates (one NOT, two ORs, one AND), and it is hazard-free for the case above (B = C = 1).\n\n" +
        "But it has the dual problem. With B = C = 0 the function is Y = 0, and flipping A makes A and A' cross over: when A rises, (A + C) turns on before (A' + B) turns off, " +
        "so both factors are 1 for a moment and Y pulses to 1. That is a static-0 hazard.\n\n" +
        "That is why the grader tests every single-input change, not just the one in the story. Sum-of-products logic can have static-1 hazards (fixed with consensus terms); " +
        "product-of-sums logic can have static-0 hazards (fixed with the dual consensus factor). Fixing one form does not fix the other.",
    },
    {
      title: "Cost and a subtlety",
      body:
        "The hazard-free version needs 6 gates instead of 4: NOT, three ANDs and two ORs (a 3-input OR as two 2-input ORs). " +
        "If you look at the first OR you will see it still glitches internally. That is fine: the second OR also receives the steady B·C term, which masks it. " +
        "Only the output matters. The Timing tab lists such masked glitches separately from visible ones.",
    },
    {
      title: "Takeaways (post-silicon and design interviews)",
      body:
        "• Static-1 hazard: output should stay 1 but dips to 0 (AND-OR logic). Static-0 hazard is the dual in OR-AND logic (fixed by adding a product-of-sums consensus term). Dynamic hazard: an output that should change once changes three or more times.\n" +
        "• This repairs a single input changing. If several inputs change at the same moment, the glitch can come from the function itself (a function hazard) and no extra gate can remove it.\n" +
        "• In fully synchronous design hazards are harmless, because the logic settles before the next clock edge. They bite on signals that act immediately: asynchronous resets and sets, clock gating, latch enables, and anything driving an edge-sensitive input.\n" +
        "• Synthesis tools see the consensus term as redundant and delete it, so hazard-free logic usually needs special constraints or hand-instantiated cells.",
    },
  ],

  "late-arrival": [
    {
      title: "Arrival time rule",
      body:
        "The time a gate's output is valid is the latest arrival among its inputs, plus the gate delay:\n" +
        "  arrival(out) = max(arrival(inputs)) + delay\n" +
        "Here every AND takes 1, A, B, C arrive at 0 and D arrives at 4.",
    },
    {
      title: "Three arrangements of the same three ANDs",
      mono: true,
      body:
        "  As given:  ((D·A)·B)·C\n" +
        "     g1 = max(4, 0) + 1 = 5\n" +
        "     g2 = max(5, 0) + 1 = 6\n" +
        "     g3 = max(6, 0) + 1 = 7        Y valid at 7\n\n" +
        "  Balanced:  (A·B)·(C·D)\n" +
        "     g1 = max(0, 0) + 1 = 1\n" +
        "     g2 = max(0, 4) + 1 = 5\n" +
        "     g3 = max(1, 5) + 1 = 6        Y valid at 6\n\n" +
        "  D last:    ((A·B)·C)·D\n" +
        "     g1 = max(0, 0) + 1 = 1\n" +
        "     g2 = max(1, 0) + 1 = 2\n" +
        "     g3 = max(2, 4) + 1 = 5        Y valid at 5",
    },
    {
      title: "Why 5 is the best possible",
      body:
        "D is valid at 4 and has to pass through at least one gate to reach Y, so Y cannot be valid before 4 + 1 = 5. " +
        "Putting D at the last gate achieves that bound; everything else is hidden under D's own delay.",
    },
    {
      title: "The general method",
      body:
        "For an associative operation with equal gate delays: repeatedly combine the two earliest-arriving signals into one (a Huffman-style greedy). " +
        "Here: arrivals {0, 0, 0, 4}. Combine 0 and 0 -> 1. Now {0, 1, 4}: combine 0 and 1 -> 2. Now {2, 4}: combine -> 5.\n\n" +
        "When every input arrives together, this greedy produces the balanced tree from the earlier level (depth ceil(log2 n)). " +
        "With unequal arrivals the best shape becomes lopsided, with the late signal nearest the output. So 'balanced' is only optimal when the inputs are.",
    },
    {
      title: "Takeaways (physical design and timing)",
      body:
        "• Static timing analysis computes exactly this: arrival times pushed forward through the gates, compared against a required time. Slack = required - arrival; negative slack means the path is too slow.\n" +
        "• Fixing a failing path can be as cheap as re-associating logic so late signals see fewer gates. Timing-driven synthesis and ECOs do this routinely.\n" +
        "• Late signals in real chips come from long wires, big fan-out, other pipeline stages, or slow macros like memories.",
    },
  ],

  "fit-the-clock": [
    {
      title: "The clock-period budget",
      body:
        "Between two flip-flops, a signal has one clock period to get from the launching flop to the capturing flop:\n\n" +
        "  T  >=  t_clk-to-Q  +  t_logic  +  t_setup\n\n" +
        "Launch: at the clock edge F1's output becomes valid after clk-to-Q (1). Logic: the signal travels through the gates (t_logic). " +
        "Capture: it must be stable t_setup (1) before the next edge. The shortest legal period is set by the slowest such path, so it limits the chip's clock frequency (f_max = 1 / T_min).",
    },
    {
      title: "Why the starting circuit fails",
      mono: true,
      body:
        "  As wired: F2.d = ((F1.q · B) · C) · D\n\n" +
        "  F1.q valid at 0 + 1  = 1        (B, C, D are valid at 0)\n" +
        "  g1 = max(1, 0) + 1   = 2\n" +
        "  g2 = max(2, 0) + 1   = 3\n" +
        "  g3 = max(3, 0) + 1   = 4        arrival at F2.d = 4\n\n" +
        "  required = period - setup = 4 - 1 = 3\n" +
        "  slack    = required - arrival = 3 - 4 = -1     <- violates setup by 1",
    },
    {
      title: "The fix: put the late signal last",
      mono: true,
      body:
        "  F2.d = ((B · C) · D) · F1.q\n\n" +
        "  g1 = max(0, 0) + 1 = 1\n" +
        "  g2 = max(1, 0) + 1 = 2\n" +
        "  g3 = max(2, 1) + 1 = 3          arrival at F2.d = 3\n\n" +
        "  slack = 3 - 3 = 0                timing met (just)\n\n" +
        "F1.q is the latest-arriving signal (time 1, because of clock-to-Q), so it should pass through the fewest gates. " +
        "(B·C)·(D·F1.q) also works: g1 = 1, g2 = max(0, 1) + 1 = 2, g3 = max(1, 2) + 1 = 3. This is the same arrival-time reasoning as 'The late signal', except that here the late signal comes from a flip-flop's clock-to-Q.",
    },
    {
      title: "Why the function is unchanged",
      body:
        "AND is associative and commutative, so any grouping computes F1.q · B · C · D. The grader checks the next-state logic exactly: for every setting of the inputs and stored bits, the data into each flip-flop must match the original. " +
        "(A plain output comparison would be meaningless here, because flip-flops start unknown.)",
    },
    {
      title: "Try it in the timing diagram",
      body:
        "Open the Timing diagram tab, set a clock period, and run a clock. If data changes less than the setup time before a rising edge, the tool reports a setup violation and the flip-flop's output goes unknown (X): " +
        "on real silicon the flop can go metastable and settle to either value, unpredictably.",
    },
    {
      title: "Setup vs hold: a classic interview question",
      body:
        "• Setup violation: data arrives too LATE before the edge. Fix: make the path faster (restructure logic, fewer or faster gates, pipelining) or slow the clock (lower frequency).\n" +
        "• Hold violation: data changes too SOON after the edge (the old value did not stay long enough). Fix: add delay to the short path (insert buffers). Slowing the clock does NOT help, because hold is about the same edge, not the period.\n" +
        "• Because of that asymmetry, a hold failure on a finished chip is far worse than a setup failure: setup can be worked around by lowering the clock frequency; hold cannot.",
    },
    {
      title: "Other ways to meet timing",
      body:
        "• Restructure the logic (this level).\n" +
        "• Pipelining: split a long path with an extra register stage so each stage is shorter (costs a cycle of latency and some area).\n" +
        "• Retiming: move registers across logic to balance stage delays.\n" +
        "• Faster cells or higher drive strength, at the cost of area and power.\n" +
        "• Lower the clock frequency, which is the fallback when nothing else is possible.",
    },
  ],

  "counter-trap": [
    {
      title: "The machine, as a table",
      body:
        "The two flip-flops hold the state (F1 F0). On each clock edge the next-state logic computes the next value of both from the current state and the input E. " +
        "A correct 2-bit counter with enable:",
      mono: false,
    },
    {
      title: "Correct next-state table",
      mono: true,
      body:
        "  state F1F0 |  E=0   E=1\n" +
        "  -----------+-----------\n" +
        "     00      |  00    01\n" +
        "     01      |  01    10\n" +
        "     10      |  10    11\n" +
        "     11      |  11    00      <- wraps around",
    },
    {
      title: "Deriving the logic: toggling is XOR",
      body:
        "F0 flips every time E = 1:  F0' = F0 ⊕ E.\n" +
        "F1 flips when F0 is 1 and E = 1 (a carry from the low bit):  F1' = F1 ⊕ (F0·E).\n\n" +
        "XOR is the right gate because 'flip a bit when t = 1' means: new = old if t = 0, new = NOT old if t = 1, which is exactly old ⊕ t. " +
        "(This is how a toggle flip-flop works: Q⁺ = Q ⊕ T.) Gates: one XOR + one AND + one XOR = 3.",
    },
    {
      title: "What the bug does",
      body:
        "The lab version uses OR for F1:  F1' = F1 + (F0·E).  OR can set F1 but can never clear it: once F1 = 1 it stays 1 forever.",
    },
    {
      title: "Buggy table (E = 1)",
      mono: true,
      body:
        "  state F1F0 |  E=1\n" +
        "  -----------+------\n" +
        "     00      |  01\n" +
        "     01      |  10\n" +
        "     10      |  11\n" +
        "     11      |  10      <- should be 00. F1 stays 1, so we bounce 10 <-> 11 forever",
    },
    {
      title: "How stuck-state analysis finds it",
      body:
        "1. List every state and every transition (the tables above). That is the state graph.\n" +
        "2. Reachable states: walk forward from the reset state 00. Here all four are reachable, so nothing looks wrong.\n" +
        "3. Recovery: walk the arrows backward from 00 to find every state that can eventually get back to it. In the buggy machine only 00 itself qualifies.\n" +
        "4. States 01, 10 and 11 are reachable but cannot return: they are traps. The machine leaves the idle state and can never come home.\n\n" +
        "Open the State diagram tab: the trapped states are drawn in red.",
    },
    {
      title: "Why this bug survives casual testing",
      body:
        "For the first few counts the machine behaves exactly like a correct counter (00, 01, 10, 11). " +
        "A test that stops before the first wrap-around passes. The failure only shows when you run past 11 and expect 00, which is why wrap-around and 'return to idle' are standard cases to cover.",
    },
    {
      title: "Takeaways (verification and post-silicon)",
      body:
        "• Safety vs liveness: a safety property says 'nothing bad ever happens'. 'The machine can always get back to idle' is a liveness property, and it is the kind that hangs and lock-ups violate.\n" +
        "• Reachability alone is not enough. Here every state is reachable, yet three are traps.\n" +
        "• In practice this is checked with assertions and simulation coverage (did every state and transition get exercised, including wrap-around?), and formally with model checking. 'The chip hangs after N events' bugs in the lab are very often a trap like this one.",
    },
  ],

  "unused-state": [
    {
      title: "The intended machine and the part nobody specified",
      mono: true,
      body:
        "  state F1F0 |  RUN=0   RUN=1\n" +
        "  -----------+---------------\n" +
        "     00      |   00      01\n" +
        "     01      |   01      10\n" +
        "     10      |   10      00\n" +
        "     11      |    ?       ?       <- unused: the specification never says",
    },
    {
      title: "Don't-cares decide the logic",
      body:
        "Two flip-flops can store 4 values, but the machine only uses 3. The 4th (11) is a 'don't care': any behavior is allowed there, so whoever derives the logic picks whatever makes it smallest. " +
        "That choice is invisible in normal operation, because the machine never enters 11.",
    },
    {
      title: "Two ways to fill in state 11 (RUN = 1)",
      mono: true,
      body:
        "  F1 F0 | F1' | F0' with XNOR | F0' with NOR\n" +
        "   0  0 |  0  |      1       |      1\n" +
        "   0  1 |  1  |      0       |      0\n" +
        "   1  0 |  0  |      0       |      0\n" +
        "   1  1 |  1  |      1       |      0       <- the only row that differs\n\n" +
        "F1' = F0 works for every row. For F0', the legal rows need 1 for 00 and 0 for 01 and 10. Both XNOR and NOR do that. Only state 11 differs:\n" +
        "  XNOR sends 11 to 11 (F1'=1, F0'=1): a lock-up, it can never leave.\n" +
        "  NOR sends 11 to 10 (F1'=1, F0'=0) and from 10 the machine continues 10 → 00: it recovers.",
    },
    {
      title: "Why unused states still matter",
      body:
        "Real machines can land in an unused state: flip-flops power up in random states on real silicon, a noise spike or radiation hit can flip a bit (a single-event upset), a reset or clock glitch can corrupt the state, " +
        "and scan or test modes can load arbitrary values. If the unused state is a lock-up, the chip hangs and only a power cycle fixes it. A 'self-correcting' (safe) FSM sends every unused state back into the legal loop.",
    },
    {
      title: "What the grader checks",
      body:
        "1. Legal behavior is unchanged: from every state the reference can reach from 00 (that is 00, 01 and 10), your next states must match for both RUN values. State 11 is free to differ, which is what makes the fix possible.\n" +
        "2. Every state, including 11, can reach the reset state 00. 'Can reach' means there is some path, so 11 holding while RUN = 0 is fine as long as RUN = 1 leads it home.",
    },
    {
      title: "Several fixes work",
      body:
        "• Swap the XNOR for a NOR (3 gates): 11 → 10 → 00. This is the smallest fix.\n" +
        "• Route 11 straight to 00 using extra gates (next F1 = F0 AND (NOT F1), next F0 = NOR of the two bits): 5 gates, also correct, just bigger.\n" +
        "In RTL this is the 'default' branch of a state-machine case statement: 'default: state <= IDLE'. Be aware that synthesis tools may optimize an unreachable default away unless you ask for a safe-FSM mode, " +
        "and one-hot encodings need extra logic to detect illegal combinations (zero hot, or two hot).",
    },
    {
      title: "Takeaways (design and verification interviews)",
      body:
        "• Always specify what every unused state does, or prove it cannot be entered.\n" +
        "• Reachable-from-reset analysis tells you which states are 'legal'; recovery analysis tells you whether the illegal ones are safe.\n" +
        "• If a design 'works in simulation but hangs on silicon', ask whether power-up or noise could have put it in an unused state.",
    },
  ],
};
