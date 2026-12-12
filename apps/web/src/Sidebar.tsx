import { useReactFlow } from "@xyflow/react";
import { track } from "./analytics";
import { challenges } from "@chip/challenges";
import { ChallengePanel, LevelList } from "./ChallengePanel";
import { GateShape } from "./GateShape";
import { InterviewList, InterviewProgress } from "./InterviewList";
import { useInterviews } from "./interviewStore";
import { ClockControls, IssuesList, TruthTable, useIssueCounts } from "./Panels";
import { DESCRIPTIONS, PALETTE, PART_MIME } from "./parts";
import { Section } from "./Section";
import { useStore } from "./store";
import { TimingPanel } from "./Timing";
import { useUi } from "./ui";

/** The flow-space point at the middle of the visible canvas, nudged so repeated clicks don't stack exactly. */
function useCenterPlacement() {
  const rf = useReactFlow();
  return (stagger: number) => {
    const el = document.querySelector(".react-flow");
    const r = el?.getBoundingClientRect();
    const screen = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 400, y: 300 };
    const p = rf.screenToFlowPosition(screen);
    const off = (stagger % 6) * 16;
    return { x: p.x - 48 + off, y: p.y - 32 + off };
  };
}

function Palette() {
  const allowedTypes = useStore((s) => s.allowedTypes);
  const count = useStore((s) => s.nodes.length);
  const addNode = useStore((s) => s.addNode);
  const place = useCenterPlacement();
  // A challenge level or an interview step can limit the parts; otherwise everything is offered.
  const groups = allowedTypes ? [{ title: "Parts", types: allowedTypes }] : PALETTE;

  return (
    <>
      {allowedTypes && allowedTypes.length === 0 && <p className="muted">No new parts are needed for this step.</p>}
      {groups.map((g) => (
        <div key={g.title} className="palette-group">
          {groups.length > 1 && <h3 className="palette-title">{g.title}</h3>}
          <div className="palette">
            {g.types.map((t) => (
              <button
                key={t}
                className="tile"
                title={`${DESCRIPTIONS[t] ?? t}. Click to place it, or drag it onto the canvas.`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(PART_MIME, t);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => addNode(t, place(count))}
              >
                <GateShape type={t} scale={0.5} />
                <span className="tile-name">{t}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

/** Left column: mode tabs, then whatever the current section needs (levels, interview list, parts, panels). */
export function Sidebar() {
  const mode = useStore((s) => s.mode);
  const challengeId = useStore((s) => s.challengeId);
  const enterSandbox = useStore((s) => s.enterSandbox);
  const enterChallenge = useStore((s) => s.enterChallenge);
  const enterInterviewTab = useInterviews((s) => s.enterTab);
  const interviewActive = useInterviews((s) => s.activeId !== null);
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const setHelpOpen = useUi((s) => s.setHelpOpen);
  const { errors, warnings } = useIssueCounts();
  const challenge = mode === "challenge";
  const interview = mode === "interview";
  // The interview picker has no whiteboard, so the building tools only appear once an interview is open.
  const showTools = !interview || interviewActive;

  const issueBadge =
    errors + warnings === 0 ? (
      <span className="badge ok">0</span>
    ) : (
      <span className={`badge ${errors ? "bad" : "warn"}`} title={`${errors} errors, ${warnings} warnings`}>
        {errors + warnings}
      </span>
    );

  return (
    <aside className={`side${collapsed ? " collapsed" : ""}`} aria-label="Sidebar" aria-hidden={collapsed}>
      <div className="side-head">
        <h1>Logic Lab</h1>
        <span className="side-credit">by Anthony Aronovich</span>
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === "sandbox"} className={mode === "sandbox" ? "on" : ""} onClick={() => { track("section-open", { section: "sandbox" }); enterSandbox(); }}>
          Sandbox
        </button>
        <button
          role="tab"
          aria-selected={challenge}
          className={challenge ? "on" : ""}
          onClick={() => {
            track("section-open", { section: "challenges" });
            enterChallenge(challengeId ?? challenges[0]!.id);
          }}
        >
          Challenges
        </button>
        <button
          role="tab"
          aria-selected={interview}
          className={interview ? "on" : ""}
          onClick={() => {
            track("section-open", { section: "interview" });
            enterInterviewTab();
          }}
          title="Interview questions (beta): a mock interview that goes deeper as you answer"
        >
          Interview
          <span className="beta-badge tab-badge" aria-label="beta">Beta</span>
        </button>
      </div>

      {challenge && <LevelList />}
      {challenge && <ChallengePanel />}
      {interview && !interviewActive && <InterviewList />}
      {interview && interviewActive && <InterviewProgress />}

      {showTools && (
        <>
          <Section id="parts" title="Parts">
            <Palette />
          </Section>
          {mode !== "challenge" && (
            <Section id="clock" title="Clock">
              <ClockControls />
            </Section>
          )}
          <Section id="timing" title="Timing">
            <TimingPanel />
          </Section>
          <Section id="truth" title="Truth table" defaultOpen={false}>
            <TruthTable />
          </Section>
          <Section id="issues" title="Issues" badge={issueBadge}>
            <IssuesList />
          </Section>
          <p className="muted small">
            Wire parts by dragging from an output dot to an input dot.{" "}
            <button className="link" onClick={() => setHelpOpen(true)}>
              Keyboard shortcuts
            </button>
          </p>
        </>
      )}
    </aside>
  );
}
