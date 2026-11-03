import { challenges } from "@chip/challenges";
import { useStore } from "./store";
import { useUi } from "./ui";

/** First-run card shown over an empty sandbox. Dismissing it (either button) is remembered. */
export function Welcome() {
  const dismiss = useUi((s) => s.dismissWelcome);
  const enterChallenge = useStore((s) => s.enterChallenge);
  return (
    <div className="welcome" role="dialog" aria-label="Welcome">
      <h2>Welcome to Logic Lab</h2>
      <p>
        Build digital circuits and see them run, then test yourself with {challenges.length} interview-style challenges
        covering logic design, verification, timing and state machines.
      </p>
      <div className="welcome-actions">
        <button
          className="primary"
          onClick={() => {
            dismiss();
            enterChallenge(challenges[0]!.id);
          }}
        >
          Try a challenge
        </button>
        <button onClick={dismiss}>Explore the sandbox</button>
      </div>
      <p className="muted small-inline">Tip: press ? any time for keyboard shortcuts.</p>
    </div>
  );
}
