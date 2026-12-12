import { BottomPanel } from "./BottomPanel";
import { Canvas } from "./Canvas";
import { FeedbackModal } from "./FeedbackForm";
import { HelpModal } from "./Help";
import { InterviewPanel } from "./InterviewPanel";
import { Sidebar } from "./Sidebar";
import { useShortcuts } from "./shortcuts";
import { useStore } from "./store";
import { Toaster } from "./Toast";

export function App() {
  useShortcuts();
  const interview = useStore((s) => s.mode === "interview");
  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <Canvas />
        <BottomPanel />
      </div>
      {interview && <InterviewPanel />}
      <Toaster />
      <HelpModal />
      <FeedbackModal />
    </div>
  );
}
