import { BottomPanel } from "./BottomPanel";
import { Canvas } from "./Canvas";
import { HelpModal } from "./Help";
import { Sidebar } from "./Sidebar";
import { useShortcuts } from "./shortcuts";
import { Toaster } from "./Toast";

export function App() {
  useShortcuts();
  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <Canvas />
        <BottomPanel />
      </div>
      <Toaster />
      <HelpModal />
    </div>
  );
}
