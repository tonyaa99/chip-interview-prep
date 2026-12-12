/** Display names shared by the challenge and interview screens. */
export const KIND_LABEL = { implement: "Build", optimize: "Optimize", debug: "Debug" } as const;

export const ROLE_LABEL = {
  "logic-design": "Logic Design",
  verification: "Verification",
  "post-silicon": "Post-Silicon",
  physical: "Physical",
} as const;

/** Difficulty 1 to 3 as filled and empty dots. */
export const dots = (n: number): string => "●".repeat(n) + "○".repeat(3 - n);
