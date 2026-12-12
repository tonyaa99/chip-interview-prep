import { summarize, type Interview, type Outcome, type Session } from "@chip/interviews";
import { useInterviews } from "./interviewStore";
import { useStore } from "./store";

const OUTCOME: Record<Outcome, { icon: string; label: string; cls: string }> = {
  clean: { icon: "✓", label: "Clean pass", cls: "ok" },
  retry: { icon: "✓", label: "Right after a hint or a retry", cls: "ok2" },
  described: { icon: "✎", label: "Described it, did not build it", cls: "part" },
  missed: { icon: "✗", label: "Missed", cls: "bad" },
  skipped: { icon: "↷", label: "Skipped", cls: "bad" },
};

const RATING_NOTE = {
  Strong: "You handled the follow-ups well.",
  Solid: "A good result, with a few places to tighten up.",
  Developing: "You have the basics. The review list below is the place to start.",
  "Needs work": "Worth another pass. Use the review list, then try the interview again.",
} as const;

/** The end-of-interview summary: score, how each question went, and what to review. */
export function Scorecard({ interview, session }: { interview: Interview; session: Session }) {
  const restart = useInterviews((s) => s.restart);
  const leave = useInterviews((s) => s.leave);
  const enterChallenge = useStore((s) => s.enterChallenge);
  const summary = summarize(interview, session.results);

  return (
    <section className="scorecard" aria-label="Interview results">
      <h3>Interview complete</h3>
      <div className="score-big">
        <span className="score-pct">{summary.percent}%</span>
        <span className="score-rating">{summary.rating}</span>
      </div>
      <p className="muted">{RATING_NOTE[summary.rating]}</p>

      <ol className="score-steps">
        {interview.steps.map((step) => {
          const r = session.results.find((x) => x.stepId === step.id);
          const o = r ? OUTCOME[r.outcome] : undefined;
          return (
            <li key={step.id}>
              <span className={`score-icon ${o?.cls ?? "bad"}`} title={o?.label} aria-label={o?.label}>
                {o?.icon ?? "–"}
              </span>
              <span className="score-text">
                {step.teaches}
                <span className="muted small-inline"> {o?.label}{r ? ` · ${r.score} points` : ""}</span>
              </span>
            </li>
          );
        })}
      </ol>

      {summary.review.length > 0 && (
        <>
          <h4>What to review</h4>
          <ul className="review">
            {summary.review.map((item) => (
              <li key={item.stepId}>
                <span>{item.teaches}</span>
                {item.reviewChallengeId && (
                  <button onClick={() => enterChallenge(item.reviewChallengeId!)} title="Open the related challenge level">
                    Practice
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="iv-actions">
        <button className="primary" onClick={restart}>Try again</button>
        <button onClick={leave}>Back to interviews</button>
      </div>
    </section>
  );
}
