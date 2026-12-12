import { grade, type StartCircuit } from "@chip/challenges";
import { scoreBand, track } from "./analytics";
import {
  applyBoardChanges,
  challengeFor,
  currentStep,
  describeInstead,
  getInterview,
  interviews,
  ratingFor,
  replayBoard,
  skipStep,
  startSession,
  submitBuild,
  submitExplain,
  summarize,
  useHint as hintFor,
  type Interview,
  type Session,
  type Update,
} from "@chip/interviews";
import { create } from "zustand";
import { INTERVIEW_KEY, parseInterviewData, type InterviewData, type InterviewRecord } from "./interviewData";
import { deserialize, serialize, toCircuit, useStore } from "./store";

function loadData(): InterviewData {
  try {
    return parseInterviewData(localStorage.getItem(INTERVIEW_KEY), interviews);
  } catch {
    return { records: {}, sessions: {} }; // storage unavailable (private window, tests)
  }
}

function saveData(d: InterviewData): void {
  try {
    localStorage.setItem(INTERVIEW_KEY, JSON.stringify(d));
  } catch {
    /* storage unavailable: progress lasts for this visit only */
  }
}

const EMPTY: StartCircuit = { version: 1, nodes: [], edges: [] };

/** Put the whiteboard for a step on screen: apply the interviewer's changes to what is there now. */
function applyBoard(interview: Interview, update: Update): void {
  if (!update.stepStarted && update.board.length === 0) return;
  const st = useStore.getState();
  const current: StartCircuit = { ...serialize(st.nodes, st.edges), version: 1 };
  const next = applyBoardChanges({ circuit: current, period: st.period }, update.board);

  const step = interview.steps[update.session.stepIndex];
  const ch = step ? challengeFor(step) : undefined;
  const snap = deserialize(next.circuit ?? EMPTY);
  st.loadForInterview(snap.nodes, snap.edges, {
    interviewId: interview.id,
    allowedTypes: ch?.allowedTypes ?? null,
    period: next.period ?? ch?.period ?? null,
  });
}

/** Bring back the whiteboard of a resumed interview: the player's own saved work, else a rebuilt one. */
function restoreBoard(interview: Interview, session: Session): void {
  const st = useStore.getState();
  const step = currentStep(interview, session);
  const ch = step ? challengeFor(step) : undefined;
  const replay = replayBoard(interview, session.stepIndex);
  const opts = { allowedTypes: ch?.allowedTypes ?? null, period: replay.period ?? ch?.period ?? null };
  if (st.restoreInterviewBoard(interview.id, opts)) return;
  const snap = deserialize(replay.circuit ?? EMPTY);
  st.loadForInterview(snap.nodes, snap.edges, { interviewId: interview.id, ...opts });
}

interface InterviewState extends InterviewData {
  /** The interview being taken, or null while the picker is showing. */
  activeId: string | null;
  session: Session | null;
  /** Switch to the Interview section (resuming the open interview, if any). */
  enterTab: () => void;
  /** Start an interview, or resume it if it was left unfinished. */
  open: (id: string) => void;
  /** Back to the picker. An unfinished interview is kept so it can be resumed. */
  leave: () => void;
  /** Start the open interview again from the beginning (the best score is kept). */
  restart: () => void;
  answer: (text: string) => void;
  checkCircuit: () => void;
  hint: () => void;
  describe: () => void;
  skip: () => void;
}

export const useInterviews = create<InterviewState>((set, get) => {
  const persist = () => saveData({ records: get().records, sessions: get().sessions });

  /** Store a session update, record the result if it finished, and refresh the whiteboard. */
  const apply = (interview: Interview, update: Update) => {
    const s = update.session;
    const sessions = { ...get().sessions };
    const records = { ...get().records };
    if (s.finished) {
      delete sessions[interview.id];
      const percent = summarize(interview, s.results).percent;
      if (!get().session?.finished) track("interview-finish", { interview: interview.id, score: scoreBand(percent), rating: ratingFor(percent) });
      const prev = records[interview.id];
      const best = Math.max(prev?.best ?? 0, percent);
      const rec: InterviewRecord = { best, rating: ratingFor(best), runs: (prev?.runs ?? 0) + 1, lastAt: Date.now() };
      records[interview.id] = rec;
    } else {
      sessions[interview.id] = s;
    }
    set({ session: s, sessions, records });
    persist();
    applyBoard(interview, update);
  };

  /** The open interview and session, or null if there are none. */
  const open = (): { interview: Interview; session: Session } | null => {
    const { activeId, session } = get();
    const interview = activeId ? getInterview(activeId) : undefined;
    return interview && session ? { interview, session } : null;
  };

  const begin = (interview: Interview) => {
    const update = startSession(interview);
    set({ activeId: interview.id, session: update.session });
    useStore.getState().loadForInterview([], [], { interviewId: interview.id, allowedTypes: null, period: null });
    apply(interview, update);
  };

  return {
    ...loadData(),
    activeId: null,
    session: null,

    enterTab: () => {
      const cur = open();
      if (cur) restoreBoard(cur.interview, cur.session);
      else useStore.getState().enterInterview();
    },

    open: (id) => {
      const interview = getInterview(id);
      if (!interview) return;
      const saved = get().sessions[id];
      track("interview-start", { interview: id, resumed: !!saved });
      if (saved) {
        set({ activeId: id, session: saved });
        restoreBoard(interview, saved);
      } else {
        begin(interview);
      }
    },

    leave: () => {
      set({ activeId: null, session: null });
      useStore.getState().enterInterview();
    },

    restart: () => {
      const cur = open();
      if (!cur) return;
      const sessions = { ...get().sessions };
      delete sessions[cur.interview.id];
      set({ sessions });
      track("interview-start", { interview: cur.interview.id, resumed: false });
      begin(cur.interview);
    },

    answer: (text) => {
      const cur = open();
      if (cur) apply(cur.interview, submitExplain(cur.interview, cur.session, text));
    },

    checkCircuit: () => {
      const cur = open();
      if (!cur) return;
      const step = currentStep(cur.interview, cur.session);
      const ch = step ? challengeFor(step) : undefined;
      if (!ch || cur.session.describing) return;
      const { nodes, edges } = useStore.getState();
      apply(cur.interview, submitBuild(cur.interview, cur.session, grade(ch, toCircuit(nodes, edges))));
    },

    hint: () => {
      const cur = open();
      if (!cur) return;
      track("interview-hint", { interview: cur.interview.id, step: cur.session.stepIndex + 1 });
      apply(cur.interview, hintFor(cur.interview, cur.session));
    },

    describe: () => {
      const cur = open();
      if (cur) apply(cur.interview, describeInstead(cur.interview, cur.session));
    },

    skip: () => {
      const cur = open();
      if (!cur) return;
      track("interview-skip", { interview: cur.interview.id, step: cur.session.stepIndex + 1 });
      apply(cur.interview, skipStep(cur.interview, cur.session));
    },
  };
});
