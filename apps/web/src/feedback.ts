/**
 * Contact form logic (the toolbar's "Contact" button; the Netlify form keeps its original name "feedback" so
 * every message, old and new, lands in one submission list). Logic, kept free of React so it can be tested. Submissions go to Netlify Forms: the site
 * posts a URL-encoded body with `form-name` to its own root, and Netlify stores it and emails the owner.
 * Netlify only accepts a form it found in the static HTML at deploy time, so index.html carries a hidden
 * copy of this form whose fields must match FEEDBACK_FIELDS (feedback.test.ts checks that).
 */

export const FORM_NAME = "feedback";

export type FeedbackKind = "question" | "problem" | "idea" | "general";

export const KIND_LABELS: Record<FeedbackKind, string> = {
  question: "Question",
  problem: "Problem",
  idea: "Idea",
  general: "General",
};

export interface Feedback {
  /** Optional, how to address the person in a reply. */
  name: string;
  /** 1-5 stars, 0 = not given. */
  rating: number;
  kind: FeedbackKind;
  message: string;
  /** Optional, for a reply. */
  email: string;
  /** Where in the app the person was, e.g. "Challenges: Half adder". */
  where: string;
  /** Short browser and system, e.g. "Chrome 140 on Windows". */
  browser: string;
}

/** Every field posted to Netlify. `bot-field` is the honeypot: people never see it, spam bots fill it in. */
export const FEEDBACK_FIELDS = ["name", "rating", "kind", "message", "email", "where", "browser", "bot-field"] as const;

export const MIN_MESSAGE = 3;
export const MAX_MESSAGE = 5000;
export const MAX_NAME = 100;

/** Problems with the form, as messages to show. Empty = ready to send. */
export function validateFeedback(f: Feedback): string[] {
  const errors: string[] = [];
  const message = f.message.trim();
  if (message.length < MIN_MESSAGE) errors.push("Please write a message.");
  else if (message.length > MAX_MESSAGE) errors.push(`Please keep the message under ${MAX_MESSAGE} characters.`);
  if (f.name.trim().length > MAX_NAME) errors.push(`Please keep the name under ${MAX_NAME} characters.`);
  const email = f.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("That email address does not look right.");
  return errors;
}

export function encodeFeedback(f: Feedback): string {
  const fields: Record<(typeof FEEDBACK_FIELDS)[number], string> = {
    name: f.name.trim(),
    rating: f.rating >= 1 && f.rating <= 5 ? String(f.rating) : "not given",
    kind: KIND_LABELS[f.kind],
    message: f.message.trim(),
    email: f.email.trim(),
    where: f.where,
    browser: f.browser,
    "bot-field": "",
  };
  return new URLSearchParams({ "form-name": FORM_NAME, ...fields }).toString();
}

/** Post the form to Netlify. Resolves when it was accepted; otherwise throws an Error with a readable message. */
export async function sendFeedback(f: Feedback, fetchFn: typeof fetch = fetch): Promise<void> {
  let res: Response;
  try {
    res = await fetchFn("/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: encodeFeedback(f),
    });
  } catch {
    throw new Error("Your message could not be sent. Please check your internet connection and try again.");
  }
  if (!res.ok) throw new Error(`Your message could not be sent (${res.status}). Please try again later.`);
}

export function whereLabel(s: { mode: string; challengeTitle: string | null; interviewTitle: string | null }): string {
  if (s.mode === "challenge") return `Challenges: ${s.challengeTitle ?? "level list"}`;
  if (s.mode === "interview") return `Interview: ${s.interviewTitle ?? "picking an interview"}`;
  return "Sandbox";
}

/** "Chrome 140 on Windows" from a user-agent string: enough to reproduce a bug, without the noise. */
export function shortBrowser(ua: string): string {
  if (!ua) return "unknown browser";
  const pick = (re: RegExp) => ua.match(re)?.[1];
  const v =
    (pick(/Edg\/(\d+)/) && `Edge ${pick(/Edg\/(\d+)/)}`) ||
    (pick(/Firefox\/(\d+)/) && `Firefox ${pick(/Firefox\/(\d+)/)}`) ||
    (pick(/Chrome\/(\d+)/) && `Chrome ${pick(/Chrome\/(\d+)/)}`) ||
    (/Safari\//.test(ua) && pick(/Version\/(\d+)/) && `Safari ${pick(/Version\/(\d+)/)}`) ||
    "Other browser";
  const os = /iPhone|iPad|iPod/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "another system";
  return `${v} on ${os}`;
}
