/** Drag-and-drop type used when dragging a palette tile onto the canvas. */
export const PART_MIME = "application/x-chip-part";

/** Sandbox palette groups, in display order. */
export const PALETTE: { title: string; types: string[] }[] = [
  { title: "I/O", types: ["INPUT", "OUTPUT"] },
  { title: "Gates", types: ["BUF", "NOT", "AND", "OR", "NAND", "NOR", "XOR", "XNOR"] },
  { title: "Mux", types: ["MUX2"] },
  { title: "Sequential", types: ["CLOCK", "DFF", "DLATCH"] },
];

/** Hover text for palette tiles. */
export const DESCRIPTIONS: Record<string, string> = {
  INPUT: "Switch you can toggle: drives 0 or 1",
  OUTPUT: "LED: shows the value on its input",
  BUF: "Buffer: output = input (no logic change; used for drive strength and delay)",
  NOT: "Inverter: output = NOT input",
  AND: "1 only when both inputs are 1",
  OR: "1 when at least one input is 1",
  NAND: "NOT AND: 0 only when both inputs are 1",
  NOR: "NOT OR: 1 only when both inputs are 0",
  XOR: "1 when the inputs differ",
  XNOR: "1 when the inputs are equal",
  MUX2: "2-to-1 multiplexer: SEL=0 outputs D0, SEL=1 outputs D1",
  CLOCK: "Clock source: click it to toggle, or use Step / Run in the Clock panel",
  DFF: "D flip-flop: on each rising clock edge (0 to 1) Q takes D, then holds. RST=1 forces Q=0 immediately. Starts as X (unknown) until clocked or reset",
  DLATCH: "D latch: while EN=1 Q follows D (transparent); while EN=0 Q holds",
};
