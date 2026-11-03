import { useMemo, useState } from "react";
import { challenges, getChallenge, grade, type ExplanationSection, type GradeResult } from "@chip/challenges";
import { metrics } from "@chip/engine";
import { Modal } from "./Modal";
import { nextChallengeId, summarizeProgress } from "./progress";
import { toCircuit, useStore } from "./store";
import { notify } from "./notifications";

const KIND_LABEL = { implement: "Build", optimize: "Optimize", debug: "Debug" } as const;
const ROLE_LABEL = {
  "logic-design": "Logic Design",
  verification: "Verification",
  "post-silicon": "Post-Silicon",
  physical: "Physical",
} as const;

const dots = (n: number) => "●".repeat(n) + "○".repeat(3 - n);

function ExplanationModal({
  title,
  sections,
  onClose,
}: {
  title: string;
  sections: ExplanationSection[];
  onClose: () => void;
}) {
  return (
    <Modal kicker="Explanation" title={title} onClose={onClose}>
      {sections.map((s, i) => (
        <section key={i}>
          <h3>{s.title}</h3>
          <div className={s.mono ? "exp-text mono" : "exp-text"}>{s.body}</div>
        </section>
      ))}
      <p className="modal-note">Notation: X' = NOT X, X·Y = AND, X + Y = OR, X⊕Y = XOR.</p>
    </Modal>
  );
}

export function LevelList() {
  const challengeId = useStore((s) => s.challengeId);
  const progress = useStore((s) => s.progress);
  const enterChallenge = useStore((s) => s.enterChallenge);
  const sum = summarizeProgress(progress);
  return (
    <div className="levels">
      <div className="progress-head">
        <span>
          <strong>{sum.solved}</strong> / {sum.total} solved
        </span>
        {sum.optimal > 0 && <span className="muted">· {sum.optimal} ★ optimal</span>}
      </div>
      <div className="progress-bar" role="progressbar" aria-label="Levels solved" aria-valuemin={0} aria-valuemax={sum.total} aria-valuenow={sum.solved}>
        <span style={{ width: `${sum.total ? (sum.solved / sum.total) * 100 : 0}%` }} />
      </div>
      {challenges.map((c, i) => {
        const p = progress[c.id];
        return (
          <button
            key={c.id}
            className={`level ${c.id === challengeId ? "active" : ""}`}
            onClick={() => enterChallenge(c.id)}
            title={`${KIND_LABEL[c.kind]}${p ? ` · best: ${p.bestGates} gates` : ""}`}
          >
            <span className="level-num">{i + 1}</span>
            <span className="level-title">{c.title}</span>
            <span className="level-dots" aria-label={`Difficulty ${c.difficulty} of 3`}>{dots(c.difficulty)}</span>
            <span className="level-status">{p ? (p.rating === "optimal" ? "★" : "✓") : ""}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Wiring and part types only (ignores switch values), so toggling inputs doesn't clear a result. */
function structure(nodes: ReturnType<typeof useStore.getState>["nodes"], edges: ReturnType<typeof useStore.getState>["edges"]) {
  return JSON.stringify([
    nodes.map((n) => `${n.id}:${n.data.type}`).sort(),
    edges.map((e) => `${e.source}.${e.sourceHandle}>${e.target}.${e.targetHandle}`).sort(),
  ]);
}

export function ChallengePanel() {
  const challengeId = useStore((s) => s.challengeId);
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const progress = useStore((s) => s.progress);
  const timing = useStore((s) => s.timing);
  const recordResult = useStore((s) => s.recordResult);
  const resetChallenge = useStore((s) => s.resetChallenge);
  const enterChallenge = useStore((s) => s.enterChallenge);
  const [shown, setShown] = useState<Record<string, number>>({});
  const [openExp, setOpenExp] = useState<Record<string, boolean>>({});
  const [result, setResult] = useState<{ id: string; sig: string; r: GradeResult } | null>(null);

  const ch = challengeId ? getChallenge(challengeId) : undefined;
  const sig = useMemo(() => structure(nodes, edges), [nodes, edges]);
  const live = useMemo(() => metrics(toCircuit(nodes, edges)), [nodes, edges]);
  if (!ch) return null;

  const current = result && result.id === ch.id && result.sig === sig ? result.r : null;
  const hintsShown = shown[ch.id] ?? 0;
  const best = progress[ch.id];
  const solvedNow = current?.passed === true;
  const expOpen = openExp[ch.id] ?? false;
  const next = nextChallengeId(ch.id);

  const check = () => {
    const r = grade(ch, toCircuit(nodes, edges));
    setResult({ id: ch.id, sig, r });
    recordResult(ch.id, r);
    if (r.passed) notify.success(r.rating === "optimal" ? `Optimal! ${ch.title} solved in ${r.gateCount} gates.` : `Solved: ${ch.title}.`);
  };

  return (
    <div className="challenge">
      <div className="ch-head">
        <h3>{ch.title}</h3>
        <div className="ch-tags">
          <span className="tag">{KIND_LABEL[ch.kind]}</span>
          <span className="tag" title="Difficulty">{dots(ch.difficulty)}</span>
          {ch.roles.map((r) => <span key={r} className="tag role">{ROLE_LABEL[r]}</span>)}
        </div>
      </div>
      <p className="prompt">{ch.prompt}</p>

      <ul className="rules">
        <li>Parts: {ch.allowedTypes.join(", ")}</li>
        {ch.maxGates !== undefined && <li>Max gates: {ch.maxGates}{ch.par !== undefined && ch.par < ch.maxGates ? ` (best known: ${ch.par})` : ""}</li>}
        {ch.maxDepth !== undefined && <li>Max logic depth: {ch.maxDepth}</li>}
        {ch.maxDelay !== undefined && (
          <li>
            Slowest path at most {ch.maxDelay} time units (each gate takes 1; see the Δ and @ badges for delays and
            arrival times)
          </li>
        )}
        {ch.period !== undefined && (
          <li>
            Meet clock period {ch.period}: data must reach each flip-flop by period − setup (setup 1, clock-to-Q 1).
            The Timing panel shows the slack.
          </li>
        )}
        {ch.fsm?.noTraps && (
          <li>Every state the machine can reach must be able to get back to the reset state. The State diagram tab shows it.</li>
        )}
        {ch.fsm?.allRecover && (
          <li>Even unused states must be able to find their way back to the reset state. The State diagram tab shows it.</li>
        )}
        {ch.glitchFree && (
          <li>
            Outputs must not glitch when any single input changes. Use the Timing diagram tab to trace a change.
          </li>
        )}
        <li>
          Your circuit: {live.gateCount} gate{live.gateCount === 1 ? "" : "s"}, depth {live.depth ?? "loop"}
          {timing?.critical ? `, slowest path ${timing.critical.arrival}` : ""}
        </li>
      </ul>

      <div className="palette">
        <button className="primary" onClick={check}>Check solution</button>
        <button onClick={resetChallenge} title="Reload the starting circuit">Reset</button>
        <button
          onClick={() => setShown((s) => ({ ...s, [ch.id]: Math.min(hintsShown + 1, ch.hints.length) }))}
          disabled={hintsShown >= ch.hints.length}
        >
          Hint ({hintsShown}/{ch.hints.length})
        </button>
      </div>

      {hintsShown > 0 && (
        <ol className="hints">
          {ch.hints.slice(0, hintsShown).map((h, i) => <li key={i}>{h}</li>)}
        </ol>
      )}

      {current && (
        <div className={`result ${current.passed ? "pass" : "fail"}`}>
          <strong>
            {current.passed
              ? current.rating === "optimal"
                ? `★ Optimal! ${current.gateCount} gates`
                : `✓ Solved with ${current.gateCount} gates`
              : "Not yet"}
          </strong>
          {current.passed && current.rating === "solved" && ch.par !== undefined && (
            <div className="muted">A {ch.par}-gate solution exists. Can you match it?</div>
          )}
          <ul>
            {current.checks.map((c) => (
              <li key={c.id} className={c.ok ? "ok" : "bad"}>
                {c.ok ? "✓" : "✗"} {c.label}
                {!c.ok && c.detail && <div className="detail">{c.detail}</div>}
              </li>
            ))}
          </ul>
          {current.passed && (
            <div className="next-row">
              {next ? (
                <button className="primary" onClick={() => enterChallenge(next)}>Next level →</button>
              ) : (
                <span className="muted">That was the last level. You have finished them all.</span>
              )}
            </div>
          )}
        </div>
      )}
      {ch.explanation && ch.explanation.length > 0 && (
        <div className="explain">
          <button
            className={solvedNow || best ? "primary" : ""}
            onClick={() => setOpenExp((o) => ({ ...o, [ch.id]: true }))}
          >
            {solvedNow || best ? "Show explanation & theory" : "Show explanation (spoiler)"}
          </button>
          {expOpen && (
            <ExplanationModal
              title={ch.title}
              sections={ch.explanation}
              onClose={() => setOpenExp((o) => ({ ...o, [ch.id]: false }))}
            />
          )}
        </div>
      )}
      {!current && best && (
        <p className="muted">
          Previously {best.rating === "optimal" ? "solved optimally" : "solved"} (best: {best.bestGates} gates).
        </p>
      )}
    </div>
  );
}
