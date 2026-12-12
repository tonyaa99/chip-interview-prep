import { getChallenge } from "@chip/challenges";
import { getInterview } from "@chip/interviews";
import { useState, type FormEvent } from "react";
import {
  KIND_LABELS,
  MAX_MESSAGE,
  MAX_NAME,
  sendFeedback,
  shortBrowser,
  validateFeedback,
  whereLabel,
  type Feedback,
  type FeedbackKind,
} from "./feedback";
import { useInterviews } from "./interviewStore";
import { Modal } from "./Modal";
import { useStore } from "./store";
import { useUi } from "./ui";

/** Where the person is right now, read once when the form opens. */
function currentWhere(): string {
  const s = useStore.getState();
  const challengeId = s.challengeId;
  const interviewId = useInterviews.getState().activeId;
  return whereLabel({
    mode: s.mode,
    challengeTitle: challengeId ? (getChallenge(challengeId)?.title ?? null) : null,
    interviewTitle: interviewId ? (getInterview(interviewId)?.title ?? null) : null,
  });
}

const KINDS: { kind: FeedbackKind; hint: string }[] = [
  { kind: "question", hint: "Ask the developer something" },
  { kind: "problem", hint: "Something is broken or confusing" },
  { kind: "idea", hint: "Something to add or improve" },
  { kind: "general", hint: "What you think of it" },
];

function FeedbackForm({ onClose }: { onClose: () => void }) {
  const [where] = useState(currentWhere);
  const [browser] = useState(() => shortBrowser(typeof navigator === "undefined" ? "" : navigator.userAgent));
  const [rating, setRating] = useState(0);
  const [kind, setKind] = useState<FeedbackKind>("question");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"editing" | "sending" | "sent">("editing");
  const [errors, setErrors] = useState<string[]>([]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const feedback: Feedback = { name, rating, kind, message, email, where, browser };
    const problems = validateFeedback(feedback);
    setErrors(problems);
    if (problems.length) return;
    if (import.meta.env.DEV) {
      setErrors(["Not sent: messages are only delivered from the live site on Netlify, not from the local dev server."]);
      return;
    }
    setStatus("sending");
    try {
      await sendFeedback(feedback);
      setStatus("sent");
    } catch (err) {
      setStatus("editing");
      setErrors([err instanceof Error ? err.message : "Your message could not be sent."]);
    }
  };

  if (status === "sent") {
    return (
      <div className="fb-thanks">
        <p>
          <strong>Thank you{name.trim() ? `, ${name.trim()}` : ""}!</strong> Your message was sent.
          {email.trim() ? " If it needs a reply, you will hear back by email." : ""}
        </p>
        <button className="primary" onClick={onClose}>
          Close
        </button>
      </div>
    );
  }

  return (
    <form className="fb-form" onSubmit={submit} noValidate>
      <p className="muted">
        Have a question, found a problem, or want to share an idea? Your message goes straight to the developer. Leave
        your email if you would like a reply.
      </p>

      <div className="fb-row">
        <label className="fb-field">
          <span>Name (optional)</span>
          <input type="text" value={name} maxLength={MAX_NAME} autoComplete="name" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="fb-field">
          <span>Email (optional, for a reply)</span>
          <input type="email" value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
        </label>
      </div>

      <fieldset className="fb-field">
        <legend>How would you rate the app? (optional)</legend>
        <div className="fb-stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={n <= rating ? "fb-star on" : "fb-star"}
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              aria-pressed={n === rating}
              onClick={() => setRating(n === rating ? 0 : n)}
            >
              {n <= rating ? "★" : "☆"}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="fb-field">
        <legend>What is it about?</legend>
        <div className="fb-kinds" role="radiogroup">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              role="radio"
              aria-checked={kind === k.kind}
              className={kind === k.kind ? "on" : ""}
              title={k.hint}
              onClick={() => setKind(k.kind)}
            >
              {KIND_LABELS[k.kind]}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="fb-field">
        <span>Message</span>
        <textarea
          value={message}
          maxLength={MAX_MESSAGE}
          rows={5}
          placeholder={
            kind === "question"
              ? "What would you like to ask?"
              : kind === "problem"
              ? "What happened, and what did you expect instead?"
              : kind === "idea"
                ? "What would you like to see added or changed?"
                : "Tell us what you think"
          }
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>

      <p className="muted fb-context">
        Also sent, to help fix problems: <strong>{where}</strong>, {browser}.
      </p>

      {errors.length > 0 && (
        <ul className="fb-errors" role="alert">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}

      <div className="fb-actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : "Send message"}
        </button>
      </div>
    </form>
  );
}

export function FeedbackModal() {
  const open = useUi((s) => s.feedbackOpen);
  const setOpen = useUi((s) => s.setFeedbackOpen);
  if (!open) return null;
  return (
    <Modal kicker="Contact" title="Get in touch" onClose={() => setOpen(false)} width={520}>
      <FeedbackForm onClose={() => setOpen(false)} />
    </Modal>
  );
}
