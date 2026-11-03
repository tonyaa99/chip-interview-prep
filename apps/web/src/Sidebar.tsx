import { useReactFlow } from "@xyflow/react";
import { challenges, getChallenge } from "@chip/challenges";
import { ChallengePanel, LevelList } from "./ChallengePanel";
import { GateShape } from "./GateShape";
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
  const mode = useStore((s) => s.mode);
  const challengeId = useStore((s) => s.challengeId);
  const count = useStore((s) => s.nodes.length);
  const addNode = useStore((s) => s.addNode);
  const place = useCenterPlacement();
  const challenge = mode === "challenge" && challengeId ? getChallenge(challengeId) : undefined;
  const groups = challenge ? [{ title: "Parts", types: challenge.allowedTypes }] : PALETTE;

  return (
    <>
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

/** Left column: mode tabs, challenge list, parts palette and the analysis panels. */
export function Sidebar() {
  const mode = useStore((s) => s.mode);
  const challengeId = useStore((s) => s.challengeId);
  const enterSandbox = useStore((s) => s.enterSandbox);
  const enterChallenge = useStore((s) => s.enterChallenge);
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const setHelpOpen = useUi((s) => s.setHelpOpen);
  const { errors, warnings } = useIssueCounts();
  const challenge = mode === "challenge";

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
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={!challenge} className={!challenge ? "on" : ""} onClick={enterSandbox}>
          Sandbox
        </button>
        <button
          role="tab"
          aria-selected={challenge}
          className={challenge ? "on" : ""}
          onClick={() => enterChallenge(challengeId ?? challenges[0]!.id)}
        >
          Challenges
        </button>
      </div>

      {challenge && <LevelList />}
      {challenge && <ChallengePanel />}

      <Section id="parts" title="Parts">
        <Palette />
      </Section>
      {!challenge && (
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
    </aside>
  );
}
