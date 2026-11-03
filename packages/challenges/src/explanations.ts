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
};
