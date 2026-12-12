import type { AnswerGrade, Rubric } from "./types";

/** Lowercase, straighten quotes, collapse whitespace. All pattern matching runs on this. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-") // en dash, em dash and the true minus sign all read as "-"
    .replace(/\s+/g, " ")
    .trim();
}

const wordCount = (text: string): number => text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, half: 0.5, quarter: 0.25,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const UNIT_WORDS = Object.keys(UNITS).join("|");
const TENS_WORDS = Object.keys(TENS).join("|");
const SMALL_DIGIT_WORDS = "one|two|three|four|five|six|seven|eight|nine";

/**
 * Every number stated in a piece of text, in order. Understands digits ("8", "-1", "0.5"), powers
 * ("2^3", "2**3", "2 to the 3"), fractions ("1/2"), and number words ("eight", "thirty-two",
 * "half", "minus one"). Each stretch of text is counted once.
 */
export function extractNumbers(text: string): number[] {
  let t = normalize(text);
  const out: number[] = [];

  const consume = (source: string, value: (m: RegExpExecArray) => number | null) => {
    const re = new RegExp(source, "g");
    const spans: [number, number][] = [];
    for (let m = re.exec(t); m !== null; m = re.exec(t)) {
      const v = value(m);
      if (v !== null && Number.isFinite(v)) {
        out.push(v);
        spans.push([m.index, m.index + m[0].length]);
      }
      if (m[0].length === 0) re.lastIndex++;
    }
    for (const [a, b] of spans.reverse()) t = t.slice(0, a) + " ".repeat(b - a) + t.slice(b);
  };

  consume(String.raw`(\d+(?:\.\d+)?)\s*(?:\^|\*\*)\s*(-?\d+)`, (m) => Number(m[1]) ** Number(m[2]));
  consume(String.raw`(\d+)\s+to the (?:power (?:of )?)?(\d+)`, (m) => Number(m[1]) ** Number(m[2]));
  consume(String.raw`(\d+)\s*/\s*(\d+)`, (m) => (Number(m[2]) === 0 ? null : Number(m[1]) / Number(m[2])));
  consume(String.raw`\b(${TENS_WORDS})[\s-]+(${SMALL_DIGIT_WORDS})\b`, (m) => TENS[m[1]!]! + UNITS[m[2]!]!);
  consume(String.raw`\b(${TENS_WORDS})\b`, (m) => TENS[m[1]!]!);
  consume(String.raw`\b(?:minus|negative) (${UNIT_WORDS})\b`, (m) => -UNITS[m[1]!]!);
  consume(String.raw`(?<![\d.])-?\d+(?:\.\d+)?`, (m) => Number(m[0]));
  consume(String.raw`\b(${UNIT_WORDS})\b`, (m) => UNITS[m[1]!]!);
  return out;
}

const compiled = new Map<string, RegExp>();
function re(source: string): RegExp {
  let r = compiled.get(source);
  if (!r) {
    r = new RegExp(source, "i");
    compiled.set(source, r);
  }
  return r;
}
const anyMatch = (patterns: string[], text: string): boolean => patterns.some((p) => re(p).test(text));

/**
 * Check a typed answer against a rubric. Deterministic: the same text always gets the same result.
 * It looks for ideas (regex patterns), required numbers and known misconceptions; it does not
 * understand meaning, which is why a wrong belief can be flagged explicitly and why the interview
 * lets you retry after a hint.
 */
export function gradeAnswer(rubric: Rubric, answer: string): AnswerGrade {
  const text = normalize(answer);
  const tooShort = wordCount(text) < (rubric.minWords ?? 4);

  const covered = rubric.concepts.filter((c) => anyMatch(c.patterns, text));
  const coveredIds = new Set(covered.map((c) => c.id));
  const missing = rubric.concepts.filter((c) => (c.required ?? true) && !coveredIds.has(c.id));
  const bonus = covered.filter((c) => c.required === false).map((c) => c.label);

  const stated = extractNumbers(answer);
  const missingNumbers = (rubric.numbers ?? []).filter(
    (n) => !stated.some((x) => Math.abs(x - n.value) <= (n.tolerance ?? 1e-4)),
  );

  const misconception = rubric.misconceptions?.find((m) => anyMatch(m.patterns, text));

  const needed = rubric.concepts.filter((c) => c.required ?? true).length + (rubric.numbers?.length ?? 0);
  const have = needed - missing.length - missingNumbers.length;

  return {
    passed: !tooShort && !misconception && missing.length === 0 && missingNumbers.length === 0,
    covered: covered.map((c) => c.id),
    missing,
    missingNumbers,
    bonus,
    ...(misconception ? { misconception } : {}),
    tooShort,
    progress: needed === 0 ? 1 : have / needed,
  };
}

/** Problems with a rubric's definition (bad regex, duplicate ids, nothing to check). Empty = fine. */
export function validateRubric(rubric: Rubric): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const c of rubric.concepts) {
    if (ids.has(c.id)) problems.push(`duplicate concept id "${c.id}"`);
    ids.add(c.id);
    if (c.patterns.length === 0) problems.push(`concept "${c.id}" has no patterns`);
    if (!c.hint.trim()) problems.push(`concept "${c.id}" has no hint`);
  }
  const sources = [...rubric.concepts.flatMap((c) => c.patterns), ...(rubric.misconceptions ?? []).flatMap((m) => m.patterns)];
  for (const s of sources) {
    try {
      new RegExp(s, "i");
    } catch {
      problems.push(`invalid regex: ${s}`);
    }
  }
  const required = rubric.concepts.filter((c) => c.required ?? true).length + (rubric.numbers?.length ?? 0);
  if (required === 0) problems.push("nothing is required, so every long-enough answer would pass");
  return problems;
}
