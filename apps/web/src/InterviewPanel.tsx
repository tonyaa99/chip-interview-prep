import { useEffect, useRef, useState } from "react";
import { currentStep, getInterview, MAX_ATTEMPTS, type Entry, type Interview, type Session } from "@chip/interviews";
import type { CSSProperties } from "react";
import { useInterviews } from "./interviewStore";
import { Scorecard } from "./Scorecard";
import { useUi } from "./ui";
import { ZoomControls } from "./ZoomControls";

interface Message {
  who: Entry["who"];
  lines: string[];
}

/** Consecutive interviewer lines read as one reply, so they share a bubble. */
export function groupMessages(entries: Entry[]): Message[] {
  const out: Message[] = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (e.who === "interviewer" && last?.who === "interviewer") last.lines.push(e.text);
    else out.push({ who: e.who, lines: [e.text] });
  }
  return out;
}

function Bubble({ message }: { message: Message }) {
  if (message.who === "action") {
    return (
      <div className="msg action">
        <em>The interviewer {message.lines.join(" ")}.</em>
      </div>
    );
  }
  return (
    <div className={`msg ${message.who}`}>
      <span className="msg-who">{message.who === "you" ? "You" : "Interviewer"}</span>
      {message.lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}

/** The conversation so far, newest at the bottom. Announced to screen readers as it grows. */
function Transcript({ session }: { session: Session }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [session.transcript.length]);
  return (
    <div className="iv-log" role="log" aria-live="polite" aria-label="Interview conversation" ref={ref}>
      {groupMessages(session.transcript).map((m, i) => (
        <Bubble key={i} message={m} />
      ))}
    </div>
  );
}

/** What the player can do right now: type an answer, or check the circuit they built. */
function Controls({ interview, session }: { interview: Interview; session: Session }) {
  const answer = useInterviews((s) => s.answer);
  const checkCircuit = useInterviews((s) => s.checkCircuit);
  const hint = useInterviews((s) => s.hint);
  const describe = useInterviews((s) => s.describe);
  const skip = useInterviews((s) => s.skip);
  const [text, setText] = useState("");
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const step = currentStep(interview, session);
  const building = step?.kind === "build" && !session.describing;

  // Put the cursor in the answer box whenever a written answer is expected.
  useEffect(() => {
    if (!building) areaRef.current?.focus();
  }, [building, session.stepIndex, session.transcript.length]);

  if (!step) return null;
  const hintsLeft = step.hints.length - session.hintsUsed;

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    answer(t);
    setText("");
  };

  return (
    <div className="iv-controls">
      {building ? (
        <>
          <p className="muted">Build or change the circuit on the whiteboard, then ask the interviewer to check it.</p>
          <div className="iv-actions">
            <button className="primary" onClick={checkCircuit}>Check my circuit</button>
            <button onClick={hint} disabled={hintsLeft <= 0} title="A hint means this can no longer be a clean pass">
              Hint ({session.hintsUsed}/{step.hints.length})
            </button>
            {step.kind === "build" && step.describe && (
              <button onClick={describe} title="Explain your approach in words for partial credit">
                I can't get it working: describe it
              </button>
            )}
            <button onClick={skip}>Skip</button>
          </div>
        </>
      ) : (
        <>
          <textarea
            ref={areaRef}
            value={text}
            rows={4}
            aria-label="Your answer"
            placeholder={session.describing ? "Describe how you would build it, in your own words…" : "Type your answer in your own words…"}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
          />
          <div className="iv-actions">
            <button className="primary" onClick={submit} disabled={!text.trim()}>Submit answer</button>
            <button onClick={hint} disabled={hintsLeft <= 0} title="A hint means this can no longer be a clean pass">
              Hint ({session.hintsUsed}/{step.hints.length})
            </button>
            <button onClick={skip}>Skip</button>
            <span className="muted small-inline">Ctrl+Enter to submit</span>
          </div>
        </>
      )}
      <p className="muted small-inline">
        Question {session.stepIndex + 1} of {interview.steps.length}
        {session.attempts > 0 && ` · attempt ${Math.min(session.attempts + 1, MAX_ATTEMPTS)} of ${MAX_ATTEMPTS}`}
        {session.describing && " · describing instead of building"}
      </p>
    </div>
  );
}

/** The right-hand panel of the Interview section: the conversation, and the answer controls or scorecard. */
export function InterviewPanel() {
  const activeId = useInterviews((s) => s.activeId);
  const session = useInterviews((s) => s.session);
  const interview = activeId ? getInterview(activeId) : undefined;
  const zoom = useUi((s) => s.panelZoom);
  const setPanelZoom = useUi((s) => s.setPanelZoom);
  const scale = { ["--iv-zoom"]: zoom } as CSSProperties;

  if (!interview || !session) {
    return (
      <aside className="iv-panel iv-empty" aria-label="Interview">
        <h2>Interview questions</h2>
        <p>Pick an interview on the left to begin.</p>
        <p className="muted">
          A mock interviewer will ask you questions, react to your answers, and change the circuit on the whiteboard
          to take the question deeper. Some steps ask you to build or fix a circuit for real.
        </p>
      </aside>
    );
  }

  return (
    <aside className="iv-panel" aria-label="Interview" style={scale}>
      <header className="iv-head">
        <div>
          <div className="iv-kicker">Interview</div>
          <h2>{interview.title}</h2>
        </div>
        <ZoomControls value={zoom} onChange={setPanelZoom} label="conversation" />
      </header>
      <Transcript session={session} />
      {session.finished ? <Scorecard interview={interview} session={session} /> : <Controls interview={interview} session={session} />}
    </aside>
  );
}
