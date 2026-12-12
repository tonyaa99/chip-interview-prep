import { getInterview, interviews, type Outcome } from "@chip/interviews";
import { useInterviews } from "./interviewStore";
import { dots, ROLE_LABEL } from "./labels";

/** The interview picker: every interview with its best score and a Start / Resume / Try again button. */
export function InterviewList() {
  const records = useInterviews((s) => s.records);
  const sessions = useInterviews((s) => s.sessions);
  const open = useInterviews((s) => s.open);

  return (
    <div className="interviews">
      <h2 className="iv-heading">
        Interview questions <span className="beta-badge">Beta</span>
      </h2>
      <p className="muted">
        Sit a mock interview. Answer in your own words. If you are right the interviewer goes deeper, changes the
        circuit, or asks the next harder question. If not, you get a hint and a second try.
      </p>
      {interviews.map((iv) => {
        const rec = records[iv.id];
        const saved = sessions[iv.id];
        return (
          <article key={iv.id} className="iv-card">
            <h3>{iv.title}</h3>
            <div className="ch-tags">
              <span className="tag role">{ROLE_LABEL[iv.role]}</span>
              <span className="tag" title="Difficulty">{dots(iv.difficulty)}</span>
              <span className="tag">{iv.steps.length} questions</span>
            </div>
            <p className="muted">{iv.blurb}</p>
            {rec && (
              <p className="iv-best">
                Best: <strong>{rec.best}%</strong> · {rec.rating}
              </p>
            )}
            <button className="primary" onClick={() => open(iv.id)}>
              {saved ? `Resume (question ${saved.stepIndex + 1} of ${iv.steps.length})` : rec ? "Try again" : "Start interview"}
            </button>
          </article>
        );
      })}
    </div>
  );
}

const DOT_CLASS: Record<Outcome, string> = {
  clean: "ok",
  retry: "ok2",
  described: "part",
  missed: "bad",
  skipped: "bad",
};

/** Sidebar header while an interview is open: its title, one dot per question, and a way out. */
export function InterviewProgress() {
  const activeId = useInterviews((s) => s.activeId);
  const session = useInterviews((s) => s.session);
  const leave = useInterviews((s) => s.leave);
  const interview = activeId ? getInterview(activeId) : undefined;
  if (!interview || !session) return null;

  return (
    <div className="iv-active">
      <div className="iv-active-title">{interview.title}</div>
      <div className="iv-dots" role="img" aria-label={`Question ${Math.min(session.stepIndex + 1, interview.steps.length)} of ${interview.steps.length}`}>
        {interview.steps.map((step, i) => {
          const result = session.results.find((r) => r.stepId === step.id);
          const cls = result ? DOT_CLASS[result.outcome] : i === session.stepIndex && !session.finished ? "now" : "todo";
          return <span key={step.id} className={`iv-dot ${cls}`} title={`Question ${i + 1}`} />;
        })}
      </div>
      <button onClick={leave} title="Go back to the list. You can resume this interview later.">
        Leave interview
      </button>
    </div>
  );
}
